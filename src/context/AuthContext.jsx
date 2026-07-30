import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { saveAccountToStorage } from '../components/common/accountStorage';
import { createAffiliateCoupon, resolveCouponCode } from '../services/affiliateService';
import { claimHandle, validateHandleFormat, isHandleAvailable, normalizeHandle } from '../services/handleService';

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

/**
 * Which side of the marketplace a user doc is currently looking at.
 *
 * Since the single-login merge one account can both sell and buy, so `role` no
 * longer answers this — it's frozen at signup and only 'admin' still gates
 * anything. `isExpert` says whether a seller profile exists at all; `activeMode`
 * says which side they last switched to. A doc the backfill hasn't reached yet
 * falls back to its capability, and a buyer can never sit in expert mode.
 */
export function resolveActiveMode(data) {
  if (!data) return 'client';
  if (data.role === 'admin') return 'admin';
  if (!data.isExpert) return 'client';
  return data.activeMode === 'client' ? 'client' : 'expert';
}

/** Has this account set up a seller profile? Tolerates un-backfilled docs. */
export function isSellerAccount(data) {
  if (!data) return false;
  return data.isExpert === true || (data.isExpert === undefined && data.role === 'expert');
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);

  async function signup(email, password, requestedRole = 'expert', additionalData = {}, signupContext = {}) {
    // The standalone `affiliate` role was merged into `client` — every client
    // account carries referral capability now. Anything still asking for an
    // affiliate signup (stale history state, an old bookmark) becomes a client
    // rather than minting an account for a portal that no longer exists.
    const role = requestedRole === 'affiliate' ? 'client' : requestedRole;

    // Only experts claim a handle — it doubles as their public profile URL
    // and their coupon code. Clients have no public profile; their referral
    // code is the generated one minted below.
    const claimsHandle = role === 'expert';
    const requestedHandle = additionalData.handle ? normalizeHandle(additionalData.handle) : '';

    // Pre-check before creating the Auth user, to avoid orphaned accounts on a doomed handle.
    if (claimsHandle && requestedHandle) {
      const { valid, reason } = validateHandleFormat(requestedHandle);
      if (!valid) throw new Error(reason);
      const available = await isHandleAvailable(requestedHandle, null);
      if (!available) throw new Error('That username is taken. Please choose another.');
    }

    // Resolve an entered coupon code (expert handle or affiliate code) before
    // creating the Auth user too — an invalid code blocks signup rather than
    // silently failing after an account already exists.
    let resolvedCoupon = null;
    if (signupContext.couponCode) {
      resolvedCoupon = await resolveCouponCode(signupContext.couponCode);
      if (!resolvedCoupon) throw new Error('That coupon code was not recognized.');
    }

    const { user } = await createUserWithEmailAndPassword(auth, email, password);

    // Person A — set once, for life, only for a new EXPERT onboarded via a
    // valid affiliate coupon at signup. `ownerRole === 'affiliate'` is a CODE
    // TYPE ("generated non-expert coupon"), not the owner's user role — since
    // the merge those codes belong to client accounts.
    const onboardedByAffiliateId = (role === 'expert' && resolvedCoupon?.ownerRole === 'affiliate')
      ? resolvedCoupon.ownerId
      : null;

    // referredByExpertId — set once, for life, from a coupon that resolved to
    // an expert's handle, or from the profile-link signup context if no
    // coupon was entered. The coupon wins if both are present. Never set if
    // the new user is that expert.
    //
    // EXPERT SIGNUPS ONLY. Lifetime attribution is the reward for onboarding a
    // seller, never for bringing in a buyer — a buyer is not tied to whoever
    // referred them for the rest of their life. Whoever brings in a buyer
    // (client or expert alike) earns only when their coupon is used at
    // checkout, one sale at a time.
    const resolvedExpertId = resolvedCoupon?.ownerRole === 'expert' ? resolvedCoupon.ownerId : null;
    const linkExpertId = signupContext.expertId || null;
    const candidateExpertId = role === 'expert' ? (resolvedExpertId || linkExpertId) : null;
    const referredByExpertId = (candidateExpertId && candidateExpertId !== user.uid) ? candidateExpertId : null;

    // EVERY account gets a referral code minted before the user doc is written,
    // so users.couponCode always points at an existing affiliateCodes doc.
    // Experts get one too now: their handle is still a valid coupon, but a
    // generated code survives a handle change, and a user who switches sides
    // shouldn't have their referral identity appear or disappear with the mode.
    const ownCouponCode = await createAffiliateCoupon(user.uid);

    // `isExpert` is the seller gate (see resolveActiveMode above). Signing up
    // as an expert sets it immediately — that's what keeps a referred expert
    // visible in the directory the moment they sign up, before they finish the
    // wizard. The other route in, an existing buyer toggling "switch to
    // expert", deliberately does NOT set it here: that toggle collects nothing,
    // so it only flips once the wizard is actually completed
    // (see completeExpertOnboarding), or an abandoned toggle would publish an
    // empty profile. Signup has already collected a name and a handle.
    const isExpert = role === 'expert';

    const userDoc = {
      uid: user.uid,
      email: user.email,
      role,
      isExpert,
      activeMode: isExpert ? 'expert' : 'client',
      name: additionalData.name || '',
      onboardingComplete: role !== 'expert',
      createdAt: new Date().toISOString(),
      referredByExpertId,
      couponCode: ownCouponCode,
      affiliateEarnings: 0,
      pendingPayout: 0,
      ...(isExpert ? { onboardedByAffiliateId, sellingEarnings: 0 } : {}),
      ...additionalData,
      // Never persist the raw, unclaimed handle here — claimHandle() below is
      // the only code path allowed to write `handle`, so users.handle can
      // never diverge from (or exist without) a matching handles/ registry doc.
      handle: '',
    };

    await setDoc(doc(db, 'users', user.uid), userDoc);

    if (claimsHandle && requestedHandle) {
      try {
        const claimed = await claimHandle({ uid: user.uid, role, oldHandle: null, newHandle: requestedHandle });
        userDoc.handle = claimed;
      } catch (err) {
        console.error('Handle claim failed after signup:', err);
      }
    }

    setUserData(userDoc);
    setUserRole(role);
    saveAccountToStorage(user.uid, userDoc.name, user.email, role);
    return { user, userDoc };
  }

  // An account left on the retired `affiliate` role (missed by
  // scripts/mergeAffiliatesIntoClients.js, or created before it ran) is treated
  // as a client rather than bounced — the affiliate portal it points at no
  // longer exists, so rejecting the login would lock the user out entirely.
  function effectiveRole(role) {
    return role === 'affiliate' ? 'client' : role;
  }

  // One login for every account. There is no role to reconcile against and no
  // portal to be turned away from — whichever side the account can act on is
  // decided after the fact by resolveActiveMode(), and switched at will from
  // the profile menu.
  async function login(email, password) {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const snap = await getDoc(doc(db, 'users', cred.user.uid));
    if (snap.exists()) {
      const data = snap.data();
      saveAccountToStorage(cred.user.uid, data.name, cred.user.email, effectiveRole(data.role));
    }
    return cred;
  }

  async function loginWithGoogle(requestedRole, signupContext = {}) {
    const expectedRole = effectiveRole(requestedRole);
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    const { user } = cred;
    const docRef = doc(db, 'users', user.uid);
    const snap = await getDoc(docRef);

    if (snap.exists()) {
      // An existing account signs straight in regardless of which button was
      // clicked. `requestedRole` only decides what to CREATE below; it never
      // turns anyone away, because a single account covers both sides now.
      const data = snap.data();
      const normalized = { ...data, role: effectiveRole(data.role) };
      setUserRole(normalized.role);
      setUserData(normalized);
      saveAccountToStorage(user.uid, normalized.name, user.email, normalized.role);
      return { cred, userDoc: normalized, isNewAccount: false };
    } else {
      // Called from the shared login form (no role given) by someone with no
      // account yet. Creating one here would have to guess expert vs client, so
      // the login page catches this and asks which kind of profile they want.
      // Unlike the email path, this is unambiguous — we looked their uid up in
      // Firestore and there is genuinely no user doc.
      if (!expectedRole) {
        await signOut(auth);
        const err = new Error('No mindGigs account found for that Google account.');
        err.code = 'mindgigs/no-account';
        err.email = user.email || '';
        throw err;
      }
      // Only experts claim a handle — clients have no public profile.
      const claimsHandle = expectedRole === 'expert';
      const fallbackHandle = user.displayName
        ? normalizeHandle(user.displayName) + Math.floor(Math.random() * 1000)
        : '';

      // Google sign-in is a one-click flow with no separate "submit" step to
      // block, so (unlike signup()) a bad/typo'd coupon here doesn't abort —
      // it just doesn't attach anything, same resilience as the fallback
      // handle claim below.
      let resolvedCoupon = null;
      if (signupContext.couponCode) {
        try {
          resolvedCoupon = await resolveCouponCode(signupContext.couponCode);
        } catch (err) {
          console.error('Coupon lookup failed during Google signup:', err);
        }
      }

      const onboardedByAffiliateId = (expectedRole === 'expert' && resolvedCoupon?.ownerRole === 'affiliate')
        ? resolvedCoupon.ownerId
        : null;
      // Expert signups only — see the matching note in signup(). A buyer is
      // never tied to a referrer for life; that channel is checkout coupons.
      const resolvedExpertId = resolvedCoupon?.ownerRole === 'expert' ? resolvedCoupon.ownerId : null;
      const linkExpertId = signupContext.expertId || null;
      const candidateExpertId = expectedRole === 'expert' ? (resolvedExpertId || linkExpertId) : null;
      const referredByExpertId = (candidateExpertId && candidateExpertId !== user.uid) ? candidateExpertId : null;

      // Minted for every account, expert included — see the matching note in signup().
      const ownCouponCode = await createAffiliateCoupon(user.uid);
      const isExpert = expectedRole === 'expert';

      const userDoc = {
        uid: user.uid,
        email: user.email,
        role: expectedRole,
        isExpert,
        activeMode: isExpert ? 'expert' : 'client',
        name: user.displayName || '',
        // Never persist the raw, unclaimed fallback handle — claimHandle()
        // below is the only code path allowed to write `handle`.
        handle: '',
        onboardingComplete: !isExpert,
        createdAt: new Date().toISOString(),
        image: user.photoURL || '',
        referredByExpertId,
        couponCode: ownCouponCode,
        affiliateEarnings: 0,
        pendingPayout: 0,
        ...(isExpert ? { onboardedByAffiliateId, sellingEarnings: 0 } : {}),
      };
      await setDoc(docRef, userDoc);

      if (claimsHandle && fallbackHandle) {
        try {
          const claimed = await claimHandle({ uid: user.uid, role: expectedRole, oldHandle: null, newHandle: fallbackHandle });
          userDoc.handle = claimed;
        } catch (err) {
          console.error('Handle claim failed after Google signup:', err);
        }
      }

      setUserRole(expectedRole);
      setUserData(userDoc);
      saveAccountToStorage(user.uid, userDoc.name, user.email, expectedRole);
      return { cred, userDoc, isNewAccount: true };
    }
  }

  function logout() {
    setCurrentUser(null);
    setUserData(null);
    setUserRole(null);
    return signOut(auth).catch(() => {});
  }

  async function fetchUserData(uid) {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        // Normalize a legacy `affiliate` doc to `client` for the whole app —
        // routing, dashboards and AccountSwitcher all switch on userData.role,
        // and there is no affiliate portal left for it to point at.
        const data = { ...snap.data(), role: effectiveRole(snap.data().role) };
        setUserRole(data.role);
        setUserData(data);
        saveAccountToStorage(uid, data.name, auth.currentUser?.email || data.email, data.role);
      } else {
        setUserRole(null);
        setUserData(null);
      }
    } catch {
      // silently handle — user will see login screen
    }
  }

  async function refreshUserData() {
    if (currentUser?.uid) await fetchUserData(currentUser.uid);
  }

  /**
   * Flip between the buying and selling views of the same account.
   *
   * Updated in local state first so the dashboard repaints on the click rather
   * than after a Firestore round trip — the persisted copy only exists so the
   * choice survives a reload or a different device. A failed write is logged
   * and swallowed: landing the user in the mode they asked for matters more
   * than remembering it, and the next successful switch re-syncs it.
   *
   * Refuses to put a buyer into expert mode — callers should send someone with
   * no seller profile to the onboarding wizard instead (see startExpertOnboarding).
   */
  async function switchMode(mode) {
    const next = mode === 'expert' ? 'expert' : 'client';
    if (next === 'expert' && !isSellerAccount(userData)) return false;
    if (resolveActiveMode(userData) === next) return true;

    setUserData(prev => (prev ? { ...prev, activeMode: next } : prev));
    if (currentUser?.uid) {
      try {
        await updateDoc(doc(db, 'users', currentUser.uid), { activeMode: next });
      } catch (err) {
        console.error('Failed to persist mode switch:', err);
      }
    }
    return true;
  }

  /**
   * Final step of the become-an-expert wizard for an account that signed up as
   * a buyer. `isExpert` flips HERE rather than when they first clicked "switch
   * to expert" — that click collects nothing, so setting it there would list an
   * empty profile publicly the moment anyone abandoned the wizard.
   *
   * Deliberately does not write the profile fields themselves; OnboardingPage
   * owns that update and calls this once it has succeeded, so a half-written
   * profile can never end up flagged as a live seller.
   */
  async function completeExpertOnboarding() {
    if (!currentUser?.uid) throw new Error('Not signed in.');
    const updates = { isExpert: true, activeMode: 'expert', onboardingComplete: true };
    // sellingEarnings only exists on accounts that signed up as experts —
    // seed it here so the earnings widgets don't read undefined on a converted
    // buyer. Never overwritten for an account that already has a balance.
    if (typeof userData?.sellingEarnings !== 'number') updates.sellingEarnings = 0;
    await updateDoc(doc(db, 'users', currentUser.uid), updates);
    setUserData(prev => (prev ? { ...prev, ...updates } : prev));
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        await fetchUserData(user.uid);
      } else {
        setCurrentUser(null);
        setUserRole(null);
        setUserData(null);
      }
      setLoading(false);
    });
    return unsub;
  }, []);

  return (
    <AuthContext.Provider value={{
      currentUser,
      userRole,
      userData,
      // Derived rather than stored so every consumer agrees on which side the
      // user is looking at, including docs the backfill hasn't reached.
      activeMode: resolveActiveMode(userData),
      isExpert: isSellerAccount(userData),
      authLoading: loading,
      signup,
      login,
      loginWithGoogle,
      logout,
      refreshUserData,
      switchMode,
      completeExpertOnboarding,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

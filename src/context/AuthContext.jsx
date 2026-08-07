import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCustomToken,
  reload,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { saveAccountToStorage } from '../components/common/accountStorage';
import { adminImpersonateUser, endImpersonation } from '../services/adminService';
import { createAffiliateCoupon, resolveCouponCode } from '../services/affiliateService';
import { claimHandle, validateHandleFormat, isHandleAvailable, normalizeHandle } from '../services/handleService';
import { currencyOf } from '../utils/currency';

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
  // Must go through isSellerAccount(), not a bare `data.isExpert` check —
  // a doc scripts/backfillIsExpert.js hasn't reached has no isExpert field at
  // all, and reading it directly pinned every existing expert to client mode
  // with no way out of it.
  if (!isSellerAccount(data)) return 'client';
  return data.activeMode === 'client' ? 'client' : 'expert';
}

/** Has this account declared it sells? Tolerates un-backfilled docs. */
export function isSellerAccount(data) {
  if (!data) return false;
  return data.isExpert === true || (data.isExpert === undefined && data.role === 'expert');
}

/**
 * Is there a finished seller profile behind the expert dashboard?
 *
 * Distinct from isSellerAccount(): an account can have declared it sells (so it
 * can switch modes at all) while the profile itself is still half-built — a
 * signup that never finished the wizard, or a converted buyer who abandoned it.
 * Showing them an expert dashboard with no offers, no bio and nothing to manage
 * is a dead end, so those get routed to the wizard instead.
 */
export function hasCompleteExpertProfile(data) {
  return isSellerAccount(data) && data?.onboardingComplete === true;
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  // uid of the admin who opened this session via "Log in as", or null for an
  // ordinary session. Read from the ID token's `impersonatedBy` claim rather
  // than kept in local storage, so it can't be forged or left behind by a tab
  // that was closed mid-session.
  const [impersonatedBy, setImpersonatedBy] = useState(null);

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

    // ── Lifetime referral attribution ─────────────────────────────────────────
    // ONE field, set once, for life, for EVERY signup — expert or client alike.
    //
    // This replaces the old pair (`onboardedByAffiliateId` + `referredByExpertId`),
    // which only ever applied to expert signups and split hairs between "you
    // onboarded a seller" and "you brought in a buyer". With one account
    // covering both sides, that distinction stopped meaning anything: whoever
    // referred you earns 7.5% of everything you buy AND everything you sell,
    // whichever side you turn out to be on.
    //
    // Two ways in, code wins over link if somehow both are present:
    //   • a referral code typed at signup (a generated code or an expert handle)
    //   • the profile/referral link they arrived through (signupContext.expertId)
    //
    // Never yourself. The coupon CODE is a separate instrument entirely — it
    // gives a discount at checkout and pays per-transaction; it does not create
    // attribution unless it was used here, at signup.
    const referrerFromCode = resolvedCoupon?.ownerId || null;
    const referrerFromLink = signupContext.expertId || null;

    // Check for automatic profile-visit referral. Lowest priority of the three:
    // it's implied by a page view rather than chosen, so an explicitly typed
    // code or an explicitly followed referral link always outranks it.
    let autoReferrerId = null;
    try {
      const storedReferrer = localStorage.getItem('mg_referrer');
      const storedExpiry = localStorage.getItem('mg_referrer_expiry');
      if (storedReferrer && storedExpiry &&
          Number(storedExpiry) > Date.now()) {
        // Don't self-refer
        if (storedReferrer !== user.uid) {
          autoReferrerId = storedReferrer;
        }
      }
    } catch (e) {}

    const candidateReferrer = referrerFromCode || referrerFromLink || autoReferrerId;
    const referredById = (candidateReferrer && candidateReferrer !== user.uid) ? candidateReferrer : null;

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
      referredById,
      couponCode: ownCouponCode,
      affiliateEarnings: 0,
      pendingPayout: 0,
      ...(isExpert ? { sellingEarnings: 0 } : {}),
      ...additionalData,
      // Never persist the raw, unclaimed handle here — claimHandle() below is
      // the only code path allowed to write `handle`, so users.handle can
      // never diverge from (or exist without) a matching handles/ registry doc.
      handle: '',
    };

    await setDoc(doc(db, 'users', user.uid), userDoc);

    // Attribution is on the doc for life now — drop the stored visit so the
    // next account created in this browser isn't credited to the same expert.
    if (autoReferrerId) {
      try {
        localStorage.removeItem('mg_referrer');
        localStorage.removeItem('mg_referrer_handle');
        localStorage.removeItem('mg_referrer_expiry');
      } catch (e) {}
    }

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

      // Check for automatic profile-visit referral — same three-way precedence
      // as signup(): typed code, then followed link, then profile visit.
      let autoReferrerId = null;
      try {
        const storedReferrer = localStorage.getItem('mg_referrer');
        const storedExpiry = localStorage.getItem('mg_referrer_expiry');
        if (storedReferrer && storedExpiry &&
            Number(storedExpiry) > Date.now()) {
          // Don't self-refer
          if (storedReferrer !== user.uid) {
            autoReferrerId = storedReferrer;
          }
        }
      } catch (e) {}

      // One lifetime attribution field for every signup — see the long note in
      // signup() for why the old expert-only pair collapsed into this.
      const candidateReferrer = resolvedCoupon?.ownerId || signupContext.expertId || autoReferrerId || null;
      const referredById = (candidateReferrer && candidateReferrer !== user.uid) ? candidateReferrer : null;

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
        referredById,
        couponCode: ownCouponCode,
        affiliateEarnings: 0,
        pendingPayout: 0,
        ...(isExpert ? { sellingEarnings: 0 } : {}),
      };
      await setDoc(docRef, userDoc);

      // Consumed — see the matching note in signup().
      if (autoReferrerId) {
        try {
          localStorage.removeItem('mg_referrer');
          localStorage.removeItem('mg_referrer_handle');
          localStorage.removeItem('mg_referrer_expiry');
        } catch (e) {}
      }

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
    // Cleared here as well as in the auth listener, so the exit banner can't
    // linger over an empty session in the gap before signOut resolves.
    setImpersonatedBy(null);
    return signOut(auth).catch(() => {});
  }

  /**
   * @param {string} uid
   * @param {{remember?: boolean}} opts  `remember: false` skips the browser's
   *   saved-accounts list — a borrowed session must not leave the person being
   *   viewed sitting in the admin's account switcher afterwards.
   */
  async function fetchUserData(uid, { remember = true } = {}) {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        // Normalize a legacy `affiliate` doc to `client` for the whole app —
        // routing, dashboards and AccountSwitcher all switch on userData.role,
        // and there is no affiliate portal left for it to point at.
        const data = { ...snap.data(), role: effectiveRole(snap.data().role) };

        // Reconcile an email change that happened outside this app: an admin
        // editing the account in the Firebase console, or a stale
        // verifyBeforeUpdateEmail link from the old flow finally being clicked.
        // The current flow (ChangeEmailModal → changeUserEmail) writes both
        // sides server-side, so this is a safety net rather than the mechanism.
        // Keeping it matters because users.email feeds payout requests, the
        // account switcher and booking emails — drift there is not cosmetic.
        const authEmail = auth.currentUser?.email;
        if (authEmail && data.email && authEmail !== data.email) {
          data.email = authEmail;
          // Fire-and-forget: showing the right address now matters more than
          // persisting it, and the next load retries anyway.
          updateDoc(doc(db, 'users', uid), { email: authEmail })
            .catch((err) => console.error('Failed to sync changed email to Firestore:', err));
        }

        setUserRole(data.role);
        setUserData(data);
        if (remember) {
          saveAccountToStorage(uid, data.name, auth.currentUser?.email || data.email, data.role);
        }
      } else {
        setUserRole(null);
        setUserData(null);
      }
    } catch {
      // silently handle — user will see login screen
    }
  }

  async function refreshUserData() {
    if (currentUser?.uid) await fetchUserData(currentUser.uid, { remember: !impersonatedBy });
  }

  /**
   * Re-read the Firebase Auth account itself, then the Firestore doc behind it.
   *
   * Needed after a server-side credential change (ChangeEmailModal): the Admin
   * SDK moved the account, but this tab's `currentUser` is a local snapshot and
   * would keep rendering the old email until something forced it to refetch.
   * onAuthStateChanged does NOT fire for this — the session is unchanged, only
   * its contents are.
   *
   * The ordering matters: reload() mutates the existing user object IN PLACE
   * rather than handing back a new one, so setCurrentUser(auth.currentUser)
   * would be a no-op reference-wise and React would skip the render. The
   * fetchUserData() call underneath always sets a fresh userData object, which
   * is what actually repaints the provider — and by then currentUser.email has
   * already been mutated to the new address.
   */
  async function refreshAuthUser() {
    if (!auth.currentUser) return;
    // Deliberately NOT swallowing this. Changing an email revokes the account's
    // refresh tokens, so reload() throwing auth/user-token-expired is the
    // normal way this fails — and callers must hear about it. Swallowing it
    // meant the fetchUserData below then failed too (silently, by its own
    // design), leaving Settings rendering the old address with nothing
    // anywhere reporting a problem.
    await reload(auth.currentUser);
    await fetchUserData(auth.currentUser.uid, { remember: !impersonatedBy });
  }

  /**
   * Admin only — sign in as another user.
   *
   * The custom token from the backend is a real credential, so this genuinely
   * replaces the admin's session: onAuthStateChanged fires and the entire app
   * repaints as the target. Nothing about the admin is kept client-side; the
   * only thread back is the `impersonatedBy` claim inside the new session's own
   * token, which stopImpersonating() trades in below.
   *
   * Note the two consequences worth knowing before calling it:
   *   • Firebase Auth persists to localStorage, so the swap applies to EVERY
   *     open tab on this browser, not just the one that clicked.
   *   • The admin's own privileges are gone for the duration — Firestore sees
   *     the target's uid, so the admin rules stop matching.
   *
   * @param {string} targetUid
   * @returns {Promise<string|null>} the target's name, for the confirmation toast
   */
  async function impersonate(targetUid) {
    const { token, name } = await adminImpersonateUser(targetUid);
    await signInWithCustomToken(auth, token);
    return name;
  }

  /** Hand a borrowed session back to the admin who opened it. */
  async function stopImpersonating() {
    const { token } = await endImpersonation();
    await signInWithCustomToken(auth, token);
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
        // Read the claim BEFORE loading the doc — fetchUserData records the
        // account in the saved-accounts list, and a borrowed session must not
        // land there. Firebase carries developer claims from the custom token
        // through every refresh, so this survives the session's whole life.
        let borrowedFrom = null;
        try {
          const { claims } = await user.getIdTokenResult();
          borrowedFrom = claims.impersonatedBy || null;
        } catch (err) {
          console.error('Failed to read session claims:', err);
        }
        setImpersonatedBy(borrowedFrom);
        setCurrentUser(user);
        await fetchUserData(user.uid, { remember: !borrowedFrom });
      } else {
        setImpersonatedBy(null);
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
      // Gate for actually entering the expert dashboard — see the note on
      // hasCompleteExpertProfile.
      expertProfileComplete: hasCompleteExpertProfile(userData),
      // The signed-in account's OWN currency, for anywhere they're looking at
      // their own money — dashboard price fields, earnings, payouts.
      //
      // Never use this to render another expert's price: on a public profile
      // the viewer is the buyer, and the price belongs to the seller. Those
      // call sites pass the expert doc to currencyOf() directly.
      currency: currencyOf(userData),
      authLoading: loading,
      // True while an admin is viewing the site as this user. Consumers use it
      // to show the exit banner and to hide actions nobody should take on
      // someone else's behalf.
      impersonating: !!impersonatedBy,
      impersonatedBy,
      signup,
      login,
      loginWithGoogle,
      logout,
      refreshUserData,
      refreshAuthUser,
      switchMode,
      completeExpertOnboarding,
      impersonate,
      stopImpersonating,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

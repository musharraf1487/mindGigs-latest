import React, { useState } from 'react';
import { Mail, CheckCircle2 } from 'lucide-react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { auth } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { changeEmail } from '../../services/authService';

/**
 * Change-email flow, shared by the expert and client Settings screens.
 *
 * Two steps, and only the first is Firebase's: reauthenticate the person
 * sitting here (password, or a Google popup for accounts with no password),
 * then hand the actual change to the changeUserEmail Cloud Function, which
 * moves Firebase Auth and users/{uid}.email together through the Admin SDK.
 *
 * This used to call verifyBeforeUpdateEmail() instead. That mails a link to
 * the new address and changes NOTHING until someone opens it — so when the
 * link went unread (spam, or an admin fixing up an expert's placeholder
 * address on their behalf) Firebase Auth silently kept the old email. Signing
 * in with the new address then found no account, the login page offered
 * signup, and people landed in a fresh empty profile under a second uid. The
 * server-side write can't half-happen like that.
 *
 * What that costs: the new address is never proven readable, so a typo here
 * moves the login to an inbox nobody can open. The backend writes
 * emailVerified: false to record that honestly, and an admin can always change
 * it back — see the changeUserEmail comment in functions/index.js.
 *
 * Lives in common/ rather than being written twice: two copies of a
 * reauthentication path would inevitably diverge, and the half that got fixed
 * wouldn't be the half with the bug.
 */
export function ChangeEmailModal({ onClose, notify }) {
  const { currentUser, refreshAuthUser, impersonating } = useAuth();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [changed, setChanged] = useState('');
  const [loading, setLoading] = useState(false);

  // Accounts created through "Sign up with Google" have no password to
  // re-enter, so they reauthenticate through the popup instead. An account can
  // carry both providers, in which case the password path is preferred — no
  // popup blocker to fight.
  const providers = (currentUser?.providerData || []).map((p) => p.providerId);
  const hasPassword = providers.includes('password');
  const isGoogleOnly = !hasPassword && providers.includes('google.com');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = newEmail.trim().toLowerCase();
    if (!next) return notify?.('Enter your new email address', 'warn');
    if (next === (currentUser?.email || '').toLowerCase()) {
      return notify?.('That is already your email address', 'warn');
    }
    if (hasPassword && !password) {
      return notify?.('Enter your current password to confirm', 'warn');
    }
    setLoading(true);
    try {
      // Firebase requires a recent sign-in before it will touch credentials.
      if (hasPassword) {
        const cred = EmailAuthProvider.credential(currentUser.email, password);
        await reauthenticateWithCredential(currentUser, cred);
      } else if (isGoogleOnly) {
        await reauthenticateWithPopup(currentUser, new GoogleAuthProvider());
      }

      await changeEmail(next);

      // PAST THE POINT OF NO RETURN. The account has already moved. Everything
      // below is housekeeping on this tab, and none of it can be allowed to
      // surface as "failed to change email" — that would send someone back to
      // retry a change that already happened, against an address that is now
      // the old one.
      try {
        // Changing an email through the Admin SDK REVOKES the account's refresh
        // tokens, so this tab is holding a dead session the moment the request
        // returns: reload() throws auth/user-token-expired and the SDK signs
        // them out. Password accounts can be put straight back — we still have
        // the password they just typed, and the new address is now the login.
        // (Not while impersonating: signing in for real would quietly end the
        // borrowed session and strand the admin inside the expert's account.)
        if (hasPassword && !impersonating) {
          await signInWithEmailAndPassword(auth, next, password);
        } else {
          await refreshAuthUser?.();
        }
      } catch (refreshErr) {
        // Session couldn't be rescued — the change still stands, they just have
        // to sign in again with the new address. Say exactly that.
        console.error('Email changed, but re-establishing the session failed:', refreshErr);
        setChanged(next);
        notify?.(`Your email is now ${next}. Please sign in again with it.`, 'success');
        return;
      }

      setChanged(next);
      notify?.(`Your email is now ${next}. Use it to sign in from now on.`, 'success');
    } catch (err) {
      console.error(err);
      const code = err?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        notify?.('That password is incorrect.', 'error');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        notify?.('Verification was cancelled.', 'warn');
      } else if (code === 'auth/too-many-requests') {
        notify?.('Too many attempts. Please wait a moment and try again.', 'error');
      } else {
        // Errors from changeUserEmail arrive as plain Error messages already
        // written for a user to read — pass them straight through.
        notify?.(err.message?.replace('Firebase: ', '') || 'Failed to change email', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  /**
   * Leaving the modal after a successful change — a hard reload, not a state
   * update.
   *
   * The old address is cached in more places than any one refresh reaches: the
   * dashboard's `user` prop, Settings' own `email` field state, the profile
   * menu, the saved-accounts switcher. Worse, the paths out of handleSubmit
   * don't agree on what's live — the session may have been rescued by a
   * re-sign-in, or revoked and beyond recovery. Reloading is the single action
   * that is correct in all of them, and it costs one page load on something
   * done about once in an account's lifetime.
   *
   * If the session couldn't be rescued the reload lands on the login page,
   * which is exactly where that person needs to be, with their new address.
   */
  const finishAndReload = () => {
    onClose();
    window.location.reload();
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={(e) => e.target === e.currentTarget && (changed ? finishAndReload() : onClose())}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 440, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', padding: 30 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Mail size={18} color="var(--teal)" />
          </div>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--gd)' }}>Change Email</h3>
        </div>

        {changed ? (
          // Done, not pending — the login moved the moment the request
          // returned. The one thing worth spelling out is that the OLD address
          // no longer signs in, since that's what people try first.
          <>
            <div style={{ display: 'flex', gap: 10, padding: '14px 16px', borderRadius: 10, background: 'rgba(26,184,160,0.06)', border: '1px solid rgba(26,184,160,0.18)', marginBottom: 20 }}>
              <CheckCircle2 size={18} color="var(--teal)" style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: '0.85rem', color: 'var(--sl)', lineHeight: 1.55 }}>
                Your email is now <strong style={{ color: 'var(--gd)', overflowWrap: 'anywhere' }}>{changed}</strong>.
              </div>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', lineHeight: 1.6, marginBottom: 24 }}>
              Sign in with the new address from now on — your old one no longer
              works. Your password is unchanged. Closing this refreshes the page
              so everything shows the new address.
            </div>
            <button className="btn btn-gr" style={{ width: '100%' }} onClick={finishAndReload}>Done</button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <div style={{ fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 18, lineHeight: 1.55 }}>
              This changes the address you sign in with, straight away. Check it
              carefully — you'll need to be able to receive email there.
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Current Email</label>
              <input className="input" type="email" value={currentUser?.email || ''} disabled style={{ width: '100%', background: 'rgba(0,0,0,0.02)', cursor: 'not-allowed' }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>New Email</label>
              <input className="input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required style={{ width: '100%' }} placeholder="you@example.com" />
            </div>
            {hasPassword ? (
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Current Password</label>
                <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ width: '100%' }} placeholder="Verify it's you" />
              </div>
            ) : (
              <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginBottom: 24, lineHeight: 1.55 }}>
                You signed up with Google, so we'll ask you to confirm with a Google
                popup instead of a password.
              </div>
            )}
            <div style={{ display: 'flex', gap: 12 }}>
              <button type="button" onClick={onClose} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
              <button type="submit" className="btn btn-gr" style={{ flex: 1 }} disabled={loading}>{loading ? 'Sending...' : 'Send Confirmation'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

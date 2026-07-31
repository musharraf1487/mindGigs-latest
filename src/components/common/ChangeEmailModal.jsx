import React, { useState } from 'react';
import { Mail, CheckCircle2 } from 'lucide-react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import { useAuth } from '../../context/AuthContext';

/**
 * Change-email flow, shared by the expert and client Settings screens.
 *
 * Deliberately verifyBeforeUpdateEmail() and not updateEmail(): Firebase
 * rejects the latter outright on any project with Email Enumeration Protection
 * switched on (the default), and even where it works it would move the account
 * onto an address nobody has proven they can read. This sends a confirmation
 * link to the NEW address and swaps the login only once it's clicked, so a
 * typo'd address can't lock anyone out of their own account.
 *
 * Nothing is written to Firestore here — at the moment this resolves, the
 * change HASN'T happened. The user may click the link days later, on another
 * device, with this app not running. AuthContext's fetchUserData reconciles
 * users.email on the first load after it actually takes effect; that field
 * feeds payout requests, the account switcher and booking emails, so letting
 * it drift is not cosmetic.
 *
 * Lives in common/ rather than being written twice: two copies of a
 * reauthentication path would inevitably diverge, and the half that got fixed
 * wouldn't be the half with the bug.
 */
export function ChangeEmailModal({ onClose, notify }) {
  const { currentUser } = useAuth();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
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

      await verifyBeforeUpdateEmail(currentUser, next);
      setSent(true);
      notify?.(`Confirmation sent to ${next}. Your email changes once you click the link.`, 'success');
    } catch (err) {
      console.error(err);
      const code = err?.code || '';
      if (code === 'auth/email-already-in-use') {
        notify?.('That email is already used by another mindGigs account.', 'error');
      } else if (code === 'auth/invalid-email') {
        notify?.('That email address is not valid.', 'error');
      } else if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        notify?.('That password is incorrect.', 'error');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        notify?.('Verification was cancelled.', 'warn');
      } else {
        notify?.(err.message?.replace('Firebase: ', '') || 'Failed to change email', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 440, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', padding: 30 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Mail size={18} color="var(--teal)" />
          </div>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--gd)' }}>Change Email</h3>
        </div>

        {sent ? (
          // The change is PENDING in the new inbox, not applied. Saying "email
          // updated" here would be a lie, and would leave people wondering why
          // signing in with the new address fails.
          <>
            <div style={{ display: 'flex', gap: 10, padding: '14px 16px', borderRadius: 10, background: 'rgba(26,184,160,0.06)', border: '1px solid rgba(26,184,160,0.18)', marginBottom: 20 }}>
              <CheckCircle2 size={18} color="var(--teal)" style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: '0.85rem', color: 'var(--sl)', lineHeight: 1.55 }}>
                We sent a confirmation link to <strong style={{ color: 'var(--gd)', overflowWrap: 'anywhere' }}>{newEmail.trim().toLowerCase()}</strong>.
                Open it to finish the change.
              </div>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', lineHeight: 1.6, marginBottom: 24 }}>
              Until you click that link, keep signing in with your current address —
              nothing has changed yet. Afterwards you'll sign in with the new one.
              If the email doesn't arrive, check spam.
            </div>
            <button className="btn btn-gr" style={{ width: '100%' }} onClick={onClose}>Done</button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <div style={{ fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 18, lineHeight: 1.55 }}>
              We'll send a confirmation link to the new address. Your login only
              changes once you open it, so a typo can't lock you out.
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

/**
 * ImpersonationBanner.jsx
 * The persistent "you are not yourself right now" bar, plus the only way back.
 *
 * Renders nothing unless the current session was opened by an admin via "Log in
 * as" (AuthContext reads that off the session's own token, so this can't be
 * left showing by stale state). Anchored to the BOTTOM deliberately: a top bar
 * would sit on top of the site's own navigation and change the layout the admin
 * came here to look at.
 */
import React, { useState } from 'react';
import { Eye, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function ImpersonationBanner({ notify }) {
  const { impersonating, userData, currentUser, stopImpersonating, logout } = useAuth();
  const [exiting, setExiting] = useState(false);

  if (!impersonating) return null;

  const who = userData?.name || currentUser?.email || 'this user';

  const handleExit = async () => {
    setExiting(true);
    try {
      await stopImpersonating();
      notify?.('Back in your admin account.', 'success');
    } catch (e) {
      // The usual cause is the admin account being demoted or removed while the
      // borrowed session was open — there is nothing safe to return to, so end
      // the session rather than stranding them inside someone else's account.
      notify?.(e.message || 'Could not return to your admin account.', 'error');
      await logout();
    } finally {
      setExiting(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', bottom: 18, left: '50%', transform: 'translateX(-50%)',
      zIndex: 10000, display: 'flex', alignItems: 'center', gap: 14,
      padding: '10px 12px 10px 18px', borderRadius: 100,
      background: 'var(--gd, #25343f)', color: '#fff',
      boxShadow: '0 10px 34px rgba(0,0,0,0.28)',
      fontFamily: 'var(--fb)', fontSize: '0.82rem',
      maxWidth: 'calc(100vw - 32px)',
    }}>
      <Eye size={15} style={{ flexShrink: 0, opacity: 0.85 }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        Viewing as <strong style={{ fontWeight: 700 }}>{who}</strong>
      </span>
      <button
        onClick={handleExit}
        disabled={exiting}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
          padding: '6px 14px', borderRadius: 100, border: 'none',
          background: '#fff', color: 'var(--gd, #25343f)',
          fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.78rem',
          cursor: exiting ? 'wait' : 'pointer', opacity: exiting ? 0.6 : 1,
        }}>
        <LogOut size={12} /> {exiting ? 'Exiting…' : 'Exit'}
      </button>
    </div>
  );
}

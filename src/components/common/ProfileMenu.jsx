import React, { useState, useEffect, useRef } from 'react';
import {
  LogOut, UserPlus, ChevronDown, LayoutDashboard, Settings as SettingsIcon,
  Rocket, UserRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { readAccounts, removeAccountFromStorage, getInitials } from './accountStorage';

/**
 * The single navbar identity control, shared by every public page.
 *
 * Replaces the four duplicated ROLE_DASHBOARD_ROUTE maps and their bare
 * "Profile" buttons. One account both sells and buys, so there is no mode to
 * switch: what sits behind the avatar is identity (who you're signed in as,
 * which other accounts you have) and a short list of destinations. Selling is
 * not one of them — see the note on the item list below.
 *
 * Deliberately self-contained inline styles (matching AccountSwitcher) so it
 * can be dropped into both the dark landing navbars and the light directory
 * navbar without either stylesheet needing to know about it.
 */

const MODE_STYLE = {
  expert: { bg: 'rgba(26,184,160,0.12)', border: 'rgba(26,184,160,0.3)', text: 'var(--teal)', label: 'Expert' },
  client: { bg: 'rgba(255,178,122,0.12)', border: 'rgba(255,178,122,0.35)', text: 'var(--gb)', label: 'Client' },
  admin: { bg: 'rgba(232,68,68,0.1)', border: 'rgba(232,68,68,0.25)', text: '#e84444', label: 'Admin' },
};

function Avatar({ name, image, mode, size = 34, fontSize = '0.8rem' }) {
  const c = MODE_STYLE[mode] || MODE_STYLE.client;
  if (image) {
    return (
      <img
        src={image}
        alt={name || 'Profile'}
        style={{
          width: size, height: size, borderRadius: '50%', flexShrink: 0,
          objectFit: 'cover', border: `2px solid ${c.border}`,
        }}
      />
    );
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: c.bg, border: `2px solid ${c.border}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize, fontWeight: 700, color: c.text, userSelect: 'none',
    }}>
      {getInitials(name)}
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger = false }) {
  const color = danger ? '#e84444' : 'var(--gd)';
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 10px', borderRadius: 8, border: 'none', background: 'transparent',
        cursor: 'pointer', transition: 'background 0.12s', textAlign: 'left',
        fontFamily: 'inherit', fontSize: '0.84rem', fontWeight: 500, color,
      }}
      onMouseOver={e => e.currentTarget.style.background = danger ? 'rgba(232,68,68,0.06)' : 'rgba(0,0,0,0.04)'}
      onMouseOut={e => e.currentTarget.style.background = 'transparent'}
    >
      {/* Icon sits inline, muted, no bubble — the bubbles were most of what
          made the menu read as heavy. */}
      {React.cloneElement(icon, { size: 15, color: danger ? color : 'var(--mu)', style: { flexShrink: 0 } })}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  );
}

const DIVIDER = <div style={{ height: 1, background: 'rgba(0,0,0,0.05)', margin: '5px 0' }} />;


export function ProfileMenu({ nav, notify, dark = false }) {
  const { currentUser, userData, isExpert, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const dropRef = useRef(null);

  // Every saved account, whatever it signed up as — the role filter the old
  // AccountSwitcher applied only made sense when each role had its own portal.
  useEffect(() => {
    if (open) setAccounts(readAccounts());
  }, [open]);

  useEffect(() => {
    const handler = (e) => {
      if (dropRef.current && !dropRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  if (!currentUser || !userData) return null;

  const isAdmin = userData.role === 'admin';
  // There is no "mode" any more — one account, one dashboard. The badge just
  // says whether this account sells.
  const mode = isAdmin ? 'admin' : (isExpert ? 'expert' : 'client');
  const c = MODE_STYLE[mode] || MODE_STYLE.client;
  const go = (page, ctx) => { setOpen(false); nav(page, ctx); };

  const handleSwitchAccount = (account) => {
    setOpen(false);
    if (account.uid === currentUser.uid) return;
    // Still a full re-auth: Firebase Auth holds one session at a time, so the
    // saved list is a convenience (it pre-fills the email), not a session pool.
    logout();
    nav('login', { emailHint: account.email });
  };

  const handleRemoveAccount = (e, uid) => {
    e.stopPropagation();
    removeAccountFromStorage(uid);
    setAccounts(prev => prev.filter(a => a.uid !== uid));
  };

  const otherAccounts = accounts.filter(a => a.uid !== currentUser.uid);

  return (
    <div ref={dropRef} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(v => !v)}
        title={userData.name || userData.email || 'Account'}
        style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px 4px 4px',
          borderRadius: 40, cursor: 'pointer', transition: 'all 0.18s',
          border: `1.5px solid ${open ? c.border : (dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.08)')}`,
          background: open ? c.bg : (dark ? 'rgba(255,255,255,0.06)' : '#fff'),
        }}
      >
        <Avatar name={userData.name} image={userData.image} mode={mode} size={30} fontSize="0.75rem" />
        <ChevronDown
          size={14}
          color={dark && !open ? 'rgba(255,255,255,0.7)' : 'var(--mu)'}
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s', flexShrink: 0 }}
        />
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 10px)', right: 0, zIndex: 9000,
          background: '#fff', borderRadius: 12, minWidth: 264,
          fontFamily: 'var(--fb)',
          boxShadow: '0 12px 40px rgba(0,0,0,0.14), 0 2px 8px rgba(0,0,0,0.06)',
          border: '1px solid rgba(0,0,0,0.06)', overflow: 'hidden',
          animation: 'profileMenuIn 0.15s ease',
        }}>
          {/* Identity */}
          <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={userData.name} image={userData.image} mode={mode} size={34} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--gd)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {userData.name || 'Your account'}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--mu)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {userData.email || currentUser.email || '—'}
              </div>
            </div>
            <span style={{ padding: '2px 7px', borderRadius: 20, fontSize: '0.62rem', fontWeight: 600, background: c.bg, color: c.text, border: `1px solid ${c.border}`, flexShrink: 0 }}>
              {c.label}
            </span>
          </div>

          <div style={{ padding: '6px 6px' }}>
            {/* This menu is identity and navigation. There is deliberately no
                "Become an Expert" row: that invitation lives where a buyer is
                already looking at their own account (the Start Selling card in
                the dashboard rail, the one on Overview, the one on Settings),
                and a fourth copy behind the avatar on every public page was
                the clutter.

                "Your Profile" is sellers-only — a buyer has no public page, and
                an admin isn't a seller. It goes first because it's the one
                destination that belongs to the identity block above it: your
                page as visitors see it. Same nav contract as every other link
                to a profile — the canonical experts list resolves the id, and
                `expert` is the fallback for one not in that list yet. */}
            {!isAdmin && isExpert && currentUser?.uid && (
              <MenuItem
                icon={<UserRound />}
                label="Your Profile"
                onClick={() => go('public-profile', { expertId: currentUser.uid, expert: userData })}
              />
            )}

            <MenuItem
              icon={<LayoutDashboard />}
              label="Dashboard"
              onClick={() => go(isAdmin ? 'admin-dashboard' : 'dashboard')}
            />
            {!isAdmin && (
              <MenuItem
                icon={<Rocket />}
                label="Referrals & Affiliate"
                onClick={() => go('dashboard', { section: 'affiliate' })}
              />
            )}
            <MenuItem
              icon={<SettingsIcon />}
              label="Settings"
              onClick={() => go(isAdmin ? 'admin-dashboard' : 'dashboard', isAdmin ? undefined : { section: 'settings' })}
            />

            {DIVIDER}

            {otherAccounts.length > 0 && (
              <>
                <div style={{ padding: '6px 10px 2px', fontSize: '0.64rem', fontWeight: 600, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  Switch account
                </div>
                {otherAccounts.map(account => (
                  <div
                    key={account.uid}
                    onClick={() => handleSwitchAccount(account)}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', transition: 'background 0.12s' }}
                    onMouseOver={e => e.currentTarget.style.background = 'rgba(0,0,0,0.03)'}
                    onMouseOut={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <Avatar name={account.name} mode={account.role === 'expert' ? 'expert' : 'client'} size={26} fontSize="0.66rem" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--gd)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--mu)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.email}</div>
                    </div>
                    <button
                      onClick={e => handleRemoveAccount(e, account.uid)}
                      title="Remove from list"
                      style={{ width: 18, height: 18, borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '0.8rem', lineHeight: 1, color: 'var(--mu)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                    >×</button>
                  </div>
                ))}
              </>
            )}

            <MenuItem
              icon={<UserPlus />}
              label="Add another account"
              onClick={() => { setOpen(false); logout(); nav('login'); }}
            />

            {DIVIDER}

            <MenuItem
              icon={<LogOut />} danger
              label="Sign out"
              onClick={() => { setOpen(false); logout(); nav('home'); }}
            />
          </div>
        </div>
      )}

      <style>{`
        @keyframes profileMenuIn {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

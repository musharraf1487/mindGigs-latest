import React, { useState, useEffect, useRef } from 'react';
import {
  LogOut, UserPlus, ChevronDown, LayoutDashboard, Settings as SettingsIcon,
  Rocket, Briefcase, ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { readAccounts, removeAccountFromStorage, getInitials } from './accountStorage';

/**
 * The single navbar identity control, shared by every public page.
 *
 * Replaces the four duplicated ROLE_DASHBOARD_ROUTE maps and their bare
 * "Profile" buttons. One account can now sell and buy, so the thing worth
 * putting behind the avatar is the MODE switch, not a route lookup — this is
 * the Fiverr-style "switch to selling / switch to buying" toggle.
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

function MenuItem({ icon, label, sub, onClick, danger = false, accent = false }) {
  const color = danger ? '#e84444' : accent ? 'var(--teal)' : 'var(--gd)';
  const iconBg = danger ? 'rgba(232,68,68,0.07)' : accent ? 'rgba(26,184,160,0.08)' : 'rgba(0,0,0,0.04)';
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10,
        padding: '9px 8px', borderRadius: 8, border: 'none', background: 'transparent',
        cursor: 'pointer', transition: 'background 0.12s', textAlign: 'left',
      }}
      onMouseOver={e => e.currentTarget.style.background = danger ? 'rgba(232,68,68,0.06)' : 'rgba(0,0,0,0.04)'}
      onMouseOut={e => e.currentTarget.style.background = 'transparent'}
    >
      <div style={{
        width: 30, height: 30, borderRadius: '50%', background: iconBg, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {React.cloneElement(icon, { size: 15, color })}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '0.85rem', fontWeight: 600, color }}>{label}</div>
        {sub && <div style={{ fontSize: '0.71rem', color: 'var(--mu)' }}>{sub}</div>}
      </div>
    </button>
  );
}

const DIVIDER = <div style={{ height: 1, background: 'rgba(0,0,0,0.05)', margin: '5px 0' }} />;

/**
 * Hides the buying/selling switch from this menu. Turned off on 2026-08-14 at
 * the owner's request — "for right now", so the row is gated rather than
 * deleted: flip this back to `true` to restore it exactly as it was.
 *
 * Scope is this menu only. The same switch still sits at the top of the
 * dashboard sidebar (ModeSwitch in dashboards/Dashboard.jsx), so switching
 * sides remains reachable for anyone on a dashboard — hide that one too if the
 * intent is to close the feature off entirely rather than just declutter the
 * profile dropdown.
 */
const SHOW_MODE_SWITCH = false;

export function ProfileMenu({ nav, notify, dark = false }) {
  const { currentUser, userData, activeMode, isExpert, expertProfileComplete, switchMode, logout } = useAuth();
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
  const mode = isAdmin ? 'admin' : activeMode;
  const c = MODE_STYLE[mode] || MODE_STYLE.client;
  const go = (page, ctx) => { setOpen(false); nav(page, ctx); };

  // Switching sides never leaves the dashboard — you land on the same screen
  // wearing the other hat, which is the whole point of the toggle.
  const handleSwitchMode = async () => {
    const next = activeMode === 'expert' ? 'client' : 'expert';
    setOpen(false);
    if (next === 'expert' && !expertProfileComplete) {
      // Either becoming an expert for the first time, or resuming a wizard
      // that was never finished — same flow, different wording. Gating on the
      // finished profile (not just `isExpert`) is what stops an expert landing
      // on an empty dashboard with nothing to manage.
      nav('onboarding', { becomingExpert: !isExpert });
      return;
    }
    await switchMode(next);
    if (notify) notify(next === 'expert' ? 'Switched to selling.' : 'Switched to buying.');
    nav('dashboard');
  };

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
          background: '#fff', borderRadius: 14, minWidth: 292,
          boxShadow: '0 12px 40px rgba(0,0,0,0.14), 0 2px 8px rgba(0,0,0,0.06)',
          border: '1px solid rgba(0,0,0,0.06)', overflow: 'hidden',
          animation: 'profileMenuIn 0.15s ease',
        }}>
          {/* Identity */}
          <div style={{ padding: '14px 16px 12px', borderBottom: '1px solid rgba(0,0,0,0.05)', background: 'rgba(0,0,0,0.015)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={userData.name} image={userData.image} mode={mode} size={40} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--gd)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {userData.name || 'Your account'}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--mu)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {userData.email || currentUser.email || '—'}
              </div>
            </div>
            <span style={{ padding: '3px 8px', borderRadius: 20, fontSize: '0.64rem', fontWeight: 700, background: c.bg, color: c.text, border: `1px solid ${c.border}`, flexShrink: 0 }}>
              {c.label}
            </span>
          </div>

          <div style={{ padding: '6px 10px' }}>
            {/* Mode switch — the headline action, so it sits first and is the
                only accented row. Admin has no buying/selling side, and
                SHOW_MODE_SWITCH currently hides it from everyone else. */}
            {SHOW_MODE_SWITCH && !isAdmin && (
              <>
                {activeMode === 'expert' ? (
                  <MenuItem
                    icon={<ShoppingBag />} accent
                    label="Switch to Client"
                    sub="Book sessions and buy from experts"
                    onClick={handleSwitchMode}
                  />
                ) : expertProfileComplete ? (
                  <MenuItem
                    icon={<Briefcase />} accent
                    label="Switch to Expert"
                    sub="Manage your offers and bookings"
                    onClick={handleSwitchMode}
                  />
                ) : isExpert ? (
                  <MenuItem
                    icon={<Briefcase />} accent
                    label="Finish Your Expert Profile"
                    sub="A few steps left before you can sell"
                    onClick={handleSwitchMode}
                  />
                ) : (
                  <MenuItem
                    icon={<Briefcase />} accent
                    label="Become an Expert"
                    sub="Set up a profile and start selling"
                    onClick={handleSwitchMode}
                  />
                )}
                {DIVIDER}
              </>
            )}

            <MenuItem
              icon={<LayoutDashboard />}
              label="Dashboard"
              onClick={() => go(isAdmin ? 'admin-dashboard' : 'dashboard')}
            />
            {!isAdmin && (
              <MenuItem
                icon={<Rocket />}
                label="Affiliate"
                sub="Your referral code and commissions"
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
                <div style={{ padding: '4px 8px 2px', fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Switch account
                </div>
                {otherAccounts.map(account => (
                  <div
                    key={account.uid}
                    onClick={() => handleSwitchAccount(account)}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px', borderRadius: 8, cursor: 'pointer', transition: 'background 0.12s' }}
                    onMouseOver={e => e.currentTarget.style.background = 'rgba(0,0,0,0.03)'}
                    onMouseOut={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <Avatar name={account.name} mode={account.role === 'expert' ? 'expert' : 'client'} size={30} fontSize="0.72rem" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.83rem', fontWeight: 600, color: 'var(--gd)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.name}</div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--mu)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.email}</div>
                    </div>
                    <button
                      onClick={e => handleRemoveAccount(e, account.uid)}
                      title="Remove from list"
                      style={{ width: 20, height: 20, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '0.72rem', color: 'var(--mu)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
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

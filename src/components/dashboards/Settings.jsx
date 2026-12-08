import React, { useState, useEffect, useMemo } from 'react';
import {
  User as UserIcon, Briefcase, Bell, CreditCard, AlertCircle, Trash2, Clock,
  CheckCircle, Send, TrendingUp, ArrowRight, Globe,
} from 'lucide-react';
import { EmailAuthProvider, reauthenticateWithCredential, deleteUser } from 'firebase/auth';
import {
  doc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where,
} from 'firebase/firestore';

import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGES } from '../../i18n/romanUrdu';
import { db } from '../../config/firebase';
import { currencyOf, formatMoney } from '../../utils/currency';
import { ClientSettings } from './client/ClientSections';
import { Settings as ExpertProfileSettings } from './expert/sections/Settings';
import { PayoutRequestModal } from '../common/PayoutRequestModal';
import { useOpenPayoutRequest, lastPayoutDetails } from '../../services/payoutService';

/**
 * Settings — one page for the whole account, tabbed like a browser.
 *
 * Before the unified dashboard there were two settings screens: a buyer one
 * (name, phone, password) and an expert one (all of that plus the seller
 * profile, handle, calendar, and delete). Which you saw depended on which mode
 * you were switched to. There is no mode now, so there is one Settings page,
 * and the seller-profile material is a tab that only appears once the account
 * sells.
 *
 * The tabs switch content in place — no route change, no reload — because
 * settings are one place you go, not four.
 *
 * What lives where, and why:
 *   General        — every account. Reuses ClientSettings (name, phone,
 *                    location, password, change-email) and adds Delete Account,
 *                    which used to be expert-only for no good reason.
 *   Expert Profile — sellers only. The expert Settings page in `profile` mode:
 *                    verification, profile information, public URL, booking &
 *                    calendar. Its own General material is skipped there so
 *                    nothing appears twice.
 *   Notifications  — real preferences on the user doc. Deliberately small: only
 *                    the toggles that are genuinely optional. Transactional mail
 *                    (bookings, receipts) is shown as always-on rather than as a
 *                    switch that would silently do nothing.
 *   Billing        — payouts: pending balance, request, and history. The
 *                    request logic is the same one the Affiliate section runs;
 *                    the history table is new — until now a user could ask for a
 *                    payout and never see what happened to it.
 */

const TABS = [
  { key: 'general', label: 'General', icon: UserIcon },
  { key: 'expert', label: 'Expert Profile', icon: Briefcase, expertOnly: true },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'billing', label: 'Billing', icon: CreditCard },
];

/* ── Tab strip ─────────────────────────────────────────────────────────────── */

function TabStrip({ tabs, active, onChange }) {
  return (
    <div
      role="tablist"
      style={{
        display: 'flex', gap: 2, borderBottom: '1px solid var(--card-border)', marginBottom: 28,
        overflowX: 'auto',
      }}
    >
      {tabs.map(t => {
        const on = t.key === active;
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 18px',
              fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.88rem', whiteSpace: 'nowrap',
              color: on ? 'var(--gd)' : 'var(--mu)',
              background: on ? 'var(--card-bg)' : 'transparent',
              border: '1px solid transparent',
              borderBottom: on ? '2px solid var(--teal)' : '2px solid transparent',
              borderTopLeftRadius: 8, borderTopRightRadius: 8,
              // Sits ON the strip's rule so the active tab reads as attached to
              // the pane below it — the browser-tab silhouette.
              marginBottom: -1,
              cursor: 'pointer', transition: 'color 0.15s, background 0.15s',
            }}
          >
            <t.icon size={15} color={on ? 'var(--teal)' : 'currentColor'} />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/* ── General: display language ─────────────────────────────────────────────── */

function LanguageCard() {
  const { language, setLanguage } = useLanguage();
  // setLanguage reloads the page to apply the choice from a clean baseline, so
  // there's no separate "Save" — picking the option IS the save.
  return (
    <div className="card" style={{ marginBottom: 24 }}>
      <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--card-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Globe size={18} color="var(--teal)" />
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>Language</h3>
      </div>
      <div style={{ padding: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 220 }}>
          <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 4 }}>Display language</div>
          <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>
            Choose the language the site is shown in. The page reloads to apply your choice.
          </div>
        </div>
        <select
          className="input"
          aria-label="Display language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          style={{ minWidth: 180 }}
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.native}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

/* ── General: delete account (was expert-only) ─────────────────────────────── */

function DeleteAccountCard({ notify, logout, nav }) {
  const { currentUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);

  const handleDelete = async (e) => {
    e.preventDefault();
    if (confirmText !== 'DELETE') return notify('Please type DELETE to confirm', 'error');
    setLoading(true);
    try {
      // Same three steps the expert page always ran: prove it's you, drop the
      // doc, drop the auth user. Order matters — a doc left behind an auth
      // user that no longer exists would be an orphan nobody could sign in as.
      const cred = EmailAuthProvider.credential(currentUser.email, password);
      await reauthenticateWithCredential(currentUser, cred);
      await deleteDoc(doc(db, 'users', currentUser.uid));
      await deleteUser(currentUser);
      logout();
      nav('home');
      notify('Account deleted permanently.', 'success');
    } catch (err) {
      console.error(err);
      notify(err.message?.replace('Firebase: ', '') || 'Failed to delete account', 'error');
      setLoading(false);
    }
  };

  return (
    <>
      <div className="card" style={{ borderColor: 'rgba(232, 68, 68, 0.2)', backgroundColor: 'rgba(232, 68, 68, 0.015)', marginTop: 24 }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(232, 68, 68, 0.1)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertCircle size={20} color="#e84444" />
          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#e84444' }}>Danger Zone</h3>
        </div>
        <div style={{ padding: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 4 }}>Delete Account</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>Permanently erase your account, purchases, and — if you sell — your offers and bookings.</div>
          </div>
          <button className="btn btn-sm" style={{ padding: '8px 16px', background: 'rgba(232,68,68,0.08)', color: '#e84444', border: '1px solid rgba(232,68,68,0.2)', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }} onClick={() => setOpen(true)}>
            Delete Account
          </button>
        </div>
      </div>

      {open && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={e => e.target === e.currentTarget && setOpen(false)}>
          <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 420, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', padding: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(232,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Trash2 size={18} color="#e84444" />
              </div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--gd)' }}>Delete Account</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 20 }}>
              This action <strong style={{ color: '#e84444' }}>cannot be undone</strong>. Everything on this account will be permanently removed.
            </p>
            <form onSubmit={handleDelete}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Current Password</label>
                <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} required style={{ width: '100%' }} placeholder="Verify it's you" />
              </div>
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
                  Type <span style={{ color: '#e84444', background: 'rgba(232,68,68,0.1)', padding: '2px 6px', borderRadius: 4 }}>DELETE</span> to confirm
                </label>
                <input className="input" type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)} required style={{ width: '100%' }} placeholder="DELETE" />
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button type="button" onClick={() => setOpen(false)} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
                <button type="submit" className="btn" style={{ flex: 1, padding: 10, borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.08)', color: '#e84444', fontWeight: 700, cursor: 'pointer' }} disabled={loading || confirmText !== 'DELETE'}>
                  {loading ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Notifications ─────────────────────────────────────────────────────────── */

function Toggle({ on, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => !disabled && onChange(!on)}
      style={{
        width: 42, height: 24, borderRadius: 24, border: 'none', padding: 2, flexShrink: 0,
        background: on ? 'var(--teal)' : 'rgba(0,0,0,0.15)',
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.6 : 1,
        transition: 'background 0.18s',
      }}
    >
      <span style={{
        display: 'block', width: 20, height: 20, borderRadius: '50%', background: '#fff',
        transform: on ? 'translateX(18px)' : 'translateX(0)', transition: 'transform 0.18s',
        boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
      }} />
    </button>
  );
}

function PrefRow({ title, sub, children }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '16px 0', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
      <div style={{ minWidth: 200 }}>
        <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 3 }}>{title}</div>
        <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>{sub}</div>
      </div>
      {children}
    </div>
  );
}

function NotificationSettings({ user, notify }) {
  const { currentUser, refreshUserData } = useAuth();
  const prefs = user?.notificationPrefs || {};
  const [saving, setSaving] = useState(null);

  // Persisted under users/{uid}.notificationPrefs. Kept honest: the only
  // switches offered are ones that are genuinely optional (`messages` is read
  // by the notifyNewMessage function). Booking and payment
  // mail is required for the service to work and is shown as such rather than
  // as a toggle that would silently be ignored.
  const set = async (key, value) => {
    if (!currentUser?.uid) return;
    setSaving(key);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { [`notificationPrefs.${key}`]: value });
      refreshUserData?.();
    } catch (err) {
      console.error(err);
      notify?.('Could not save that preference.', 'error');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="card">
      <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Bell size={20} color="var(--teal)" />
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>Email Notifications</h3>
      </div>
      <div style={{ padding: '4px 24px 8px' }}>
        <PrefRow
          title="Bookings, purchases and payouts"
          sub="Confirmations, reminders, receipts and payout updates. These keep the service working, so they can't be turned off."
        >
          <Toggle on disabled onChange={() => {}} />
        </PrefRow>
        <PrefRow
          title="New messages"
          sub="An email when someone messages you and you haven't read it yet. One per conversation until you open it — not one per message."
        >
          <Toggle
            on={prefs.messages !== false}
            disabled={saving === 'messages'}
            onChange={(v) => set('messages', v)}
          />
        </PrefRow>
        <PrefRow
          title="Product updates and tips"
          sub="Occasional mail from mindGigs about new features and how to get more from the platform."
        >
          <Toggle
            on={prefs.productUpdates !== false}
            disabled={saving === 'productUpdates'}
            onChange={(v) => set('productUpdates', v)}
          />
        </PrefRow>
        <div style={{ padding: '16px 0 12px', fontSize: '0.82rem', color: 'var(--mu)' }}>
          Newsletters you've subscribed to from individual experts are managed from the unsubscribe link in each email.
        </div>
      </div>
    </div>
  );
}

/* ── Billing: payouts ──────────────────────────────────────────────────────── */

const MIN_PAYOUT = 50;

const STATUS_STYLE = {
  pending: { color: 'var(--gb)', icon: Clock, label: 'Pending' },
  processing: { color: 'var(--gl)', icon: Clock, label: 'Processing' },
  sent: { color: 'var(--teal)', icon: Send, label: 'Sent' },
  confirmed: { color: 'var(--gd)', icon: CheckCircle, label: 'Confirmed' },
};

function BillingSettings({ user, notify }) {
  const { currentUser } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);

  const uid = currentUser?.uid;
  const pending = (user?.pendingPayout || 0) / 100;

  // Live payout history + the open request, shared with the Earnings and
  // Affiliate screens. The request itself is created server-side on submit.
  const { requests, openRequest, loaded } = useOpenPayoutRequest(uid);
  const loading = !loaded;

  const handleRequest = () => {
    if (pending < MIN_PAYOUT) return notify?.(`Minimum payout is ${formatMoney(MIN_PAYOUT, user)}. You have ${formatMoney(pending, user)} pending.`, 'warn');
    if (openRequest || !uid) return;
    setModalOpen(true);
  };

  const canRequest = pending >= MIN_PAYOUT && !openRequest;

  return (
    <>
      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CreditCard size={20} color="var(--teal)" />
          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>Payouts</h3>
        </div>
        <div style={{ padding: 24 }}>
          <div style={{
            padding: '16px 20px', borderRadius: 12,
            background: canRequest ? 'rgba(26,184,160,0.05)' : 'rgba(0,0,0,0.02)',
            border: `1.5px solid ${canRequest ? 'rgba(26,184,160,0.18)' : 'rgba(0,0,0,0.06)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap',
          }}>
            <div>
              <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1.1rem', color: 'var(--gd)', marginBottom: 4 }}>
                {formatMoney(pending, user)} <span style={{ fontSize: '0.8rem', fontWeight: 500, color: 'var(--mu)' }}>pending</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--mu)' }}>
                {openRequest
                  ? `A payout of ${formatMoney(openRequest.amount || 0, user)} is ${STATUS_STYLE[openRequest.status]?.label.toLowerCase() || 'in progress'}.`
                  : pending >= MIN_PAYOUT
                    ? 'Ready to withdraw. Payouts process every 2 weeks on Fridays.'
                    : `${formatMoney(Math.max(0, MIN_PAYOUT - pending), user)} more needed to reach the ${formatMoney(MIN_PAYOUT, user)} minimum.`}
              </div>
            </div>
            <button
              onClick={handleRequest}
              disabled={!canRequest}
              className="btn"
              style={{
                padding: '10px 20px', borderRadius: 8, fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem', flexShrink: 0,
                background: canRequest ? 'var(--teal)' : 'rgba(0,0,0,0.05)',
                color: canRequest ? '#fff' : 'var(--mu)',
                cursor: canRequest ? 'pointer' : 'not-allowed',
              }}
            >
              {openRequest ? '✓ Requested' : 'Request Payout'}
            </button>
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 14 }}>
            Your pending balance combines selling earnings and referral commissions. Payouts are sent to the details you've agreed with mindGigs — reach out to support to change them.
          </p>
        </div>
      </div>

      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Payout History</div>
          {loading && <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>Loading…</span>}
        </div>
        {requests.length === 0 && !loading ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--mu)', fontSize: '0.85rem' }}>No payouts requested yet.</div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Requested</th><th>Amount</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                {requests.map(r => {
                  const st = STATUS_STYLE[r.status] || STATUS_STYLE.pending;
                  const Icon = st.icon;
                  const updated = r.confirmedAt || r.sentAt || r.processingAt || null;
                  return (
                    <tr key={r.id}>
                      <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>{r.requestedAt ? new Date(r.requestedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td>
                      <td style={{ fontWeight: 700 }}>{formatMoney(r.amount || 0, { currency: r.currency || currencyOf(user).code })}</td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 100, fontSize: '0.72rem', fontWeight: 600, background: 'rgba(0,0,0,0.04)', color: st.color }}>
                          <Icon size={10} /> {st.label}
                        </span>
                      </td>
                      <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>{updated ? new Date(updated).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <PayoutRequestModal
          amountLabel={formatMoney(pending, user)}
          initialDetails={lastPayoutDetails(requests)}
          onClose={() => setModalOpen(false)}
          notify={notify}
        />
      )}
    </>
  );
}

/* ── The page ──────────────────────────────────────────────────────────────── */

export function Settings({ user, notify, logout, nav, onStartSelling, tab: tabProp, onTabChange }) {
  const { isExpert } = useAuth();
  const tabs = useMemo(() => TABS.filter(t => !t.expertOnly || isExpert), [isExpert]);
  // Controlled when the dashboard drives the tab (the Account group in the
  // sidebar lists these same tabs, and the two must never disagree about which
  // one is open); uncontrolled anywhere else that renders the page bare.
  const [ownTab, setOwnTab] = useState('general');
  const tab = tabProp ?? ownTab;
  const setTab = onTabChange ?? setOwnTab;

  // If the expert tab disappears (it can't reappear without a reload — isExpert
  // only ever flips upward — but be safe), fall back rather than showing nothing.
  useEffect(() => {
    if (!tabs.some(t => t.key === tab)) setTab('general');
  }, [tabs, tab]);

  return (
    <>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>Settings</h2>
        <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Your account, profile, notifications and payouts — one place.</p>
      </div>

      <TabStrip tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'general' && (
        <>
          <LanguageCard />
          <ClientSettings notify={notify} user={user} />
          {/* The invitation lives here too, so someone who came to Settings
              looking for "how do I sell" finds it without going back to Overview. */}
          {!isExpert && onStartSelling && (
            <div style={{
              marginTop: 24, padding: '18px 22px', borderRadius: 14,
              background: 'linear-gradient(135deg, rgba(26,184,160,0.10), rgba(26,184,160,0.03))',
              border: '1px solid rgba(26,184,160,0.28)',
              display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
            }}>
              <TrendingUp size={22} color="var(--teal)" />
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)' }}>Start Selling on mindGigs</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--mu)', marginTop: 2 }}>Share your expertise and earn 70% of every sale.</div>
              </div>
              <button className="btn btn-gr btn-sm" onClick={onStartSelling} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                Become an Expert <ArrowRight size={14} />
              </button>
            </div>
          )}
          <DeleteAccountCard notify={notify} logout={logout} nav={nav} />
        </>
      )}

      {tab === 'expert' && isExpert && (
        <ExpertProfileSettings user={user} notify={notify} logout={logout} nav={nav} section="profile" />
      )}

      {tab === 'notifications' && <NotificationSettings user={user} notify={notify} />}

      {tab === 'billing' && <BillingSettings user={user} notify={notify} />}
    </>
  );
}

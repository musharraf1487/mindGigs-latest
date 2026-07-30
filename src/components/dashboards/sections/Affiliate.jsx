import React, { useState, useEffect } from 'react';
import { Users, DollarSign, Copy, Mail, Plus, Lightbulb, User, Link as LinkIcon, Clock, CheckCircle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { usePlatformConfig } from '../../../context/PlatformConfigContext';
import { db } from '../../../config/firebase';
import { collection, addDoc } from 'firebase/firestore';
import {
  getPersonACommissions,
  getPersonBCommissions,
  getOnboardedExperts,
  getExpertReferrals,
  SCENARIO_LABELS,
} from '../../../services/affiliateService';
import { buildReferralLink, buildProfileReferralLink } from '../../../services/referralService';
import { AffiliateProgramDisabled } from './AffiliateProgramGate';

/**
 * The one affiliate screen, shown identically in both client and expert mode.
 *
 * Replaces three separate views that each showed a slice of the same thing —
 * expert/sections/Affiliate.jsx, client/sections/Referrals.jsx and
 * client/sections/Earnings.jsx. A user has exactly ONE referral identity, so
 * seeing a different affiliate screen depending on which hat they were wearing
 * was the main thing the single-login merge had to kill.
 *
 * Every user has a generated `couponCode`. A user who also sells has a `handle`
 * that works as a second, memorable coupon — both are shown, both resolve
 * (see resolveCouponCode), and neither disappears when they switch modes.
 *
 * Reads affiliate-role money only: Person A (lifetime, from experts they
 * onboarded at signup) and Person B (one-time, from their code at checkout).
 * `sellingEarnings` — their 70% as the seller — is a different bucket entirely
 * and lives on the Earnings section; the two are never summed here.
 */

const MIN_PAYOUT = 50;

/* ── Small shared bits ── */

function StatCard({ label, val, sub, color, icon }) {
  return (
    <div className="stat-card" style={{ position: 'relative', overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <div className="stat-label">{label}</div>
        {icon}
      </div>
      <div className="stat-val" style={{ color }}>{val}</div>
      {sub && <div style={{ fontSize: '0.75rem', fontWeight: 600, color, marginTop: 6 }}>{sub}</div>}
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: color, opacity: 0.25 }} />
    </div>
  );
}

function CopyRow({ label, value, placeholder, hint, onCopy, mono = true, buttonLabel = 'Copy', icon }) {
  return (
    <div>
      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
        {label}
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{
          flex: 1, minWidth: 180, background: '#fff', padding: '12px 16px', borderRadius: 8,
          border: '1px solid rgba(0,0,0,0.06)', wordBreak: 'break-all',
          fontFamily: mono ? 'monospace' : 'inherit',
          fontWeight: mono ? 700 : 400,
          fontSize: value ? '0.95rem' : '0.85rem',
          letterSpacing: mono ? '0.06em' : 'normal',
          color: value ? 'var(--gd)' : 'var(--mu)',
        }}>
          {value || placeholder}
        </div>
        <button className="btn btn-gr" style={{ padding: '12px 20px', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6 }}
          onClick={onCopy} disabled={!value}>
          {icon || <Copy size={15} />} {buttonLabel}
        </button>
      </div>
      {hint && <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 10 }}>{hint}</div>}
    </div>
  );
}

function EmptyState({ icon, title, body, tint }) {
  return (
    <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--mu)' }}>
      <div style={{ width: 48, height: 48, borderRadius: '50%', background: tint, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
        {icon}
      </div>
      <div style={{ fontFamily: 'var(--fu)', fontWeight: 600, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: '0.82rem' }}>{body}</div>
    </div>
  );
}

function InviteModal({ onClose, notify, couponCode }) {
  const [email, setEmail] = useState('');

  const handleSendInvite = (e) => {
    e.preventDefault();
    if (!email) return;
    if (!couponCode) { notify?.('Your referral code has not been assigned yet.', 'warn'); return; }
    const subject = encodeURIComponent("Join mindGigs with my referral link!");
    // Leads with the link (code fills itself in) and keeps the raw code as a
    // fallback for anyone who retypes the address by hand.
    const body = encodeURIComponent(`Hi there,\n\nSign up as an expert on mindGigs using my referral link — the code fills in automatically:\n\n${buildReferralLink(couponCode)}\n\nOr enter the code ${couponCode} manually at signup. I'll earn a lifetime referral commission, at no cost to you.\n\nBest,`);
    window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
    notify?.(`Invite email draft opened for ${email}`, 'success');
    onClose();
  };

  const handleCopy = () => {
    if (!couponCode) { notify?.('Your referral code has not been assigned yet.', 'warn'); return; }
    navigator.clipboard.writeText(couponCode);
    notify?.('Referral code copied!', 'success');
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 440, padding: 30, boxShadow: '0 24px 60px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Mail size={18} color="var(--teal)" />
          </div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)' }}>Invite a New Expert</h3>
        </div>

        <p style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 20 }}>
          Share your referral code <strong style={{ fontFamily: 'monospace' }}>{couponCode}</strong> — an expert who enters it while signing up gets tied to you for life. You earn 7.5% of every sale they ever make.
        </p>

        <form onSubmit={handleSendInvite}>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Their Email Address</label>
            <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="friend@example.com" required style={{ width: '100%', padding: '10px 14px', border: '1.5px solid rgba(26,184,160,0.18)', borderRadius: '8px', fontSize: '0.875rem' }} />
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" className="btn btn-gh" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} onClick={handleCopy}>
              <Copy size={16} /> Copy Code
            </button>
            <button type="submit" className="btn btn-gr" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Mail size={16} /> Send Email
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Main ── */

export function Affiliate({ user, notify }) {
  const { currentUser, isExpert } = useAuth();
  const { features } = usePlatformConfig();

  const [lifetime, setLifetime] = useState([]);   // Person A — from onboarded experts
  const [oneTime, setOneTime] = useState([]);     // Person B — from coupon at checkout
  const [onboardedExperts, setOnboardedExperts] = useState([]);
  const [profileSignups, setProfileSignups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [payoutRequested, setPayoutRequested] = useState(false);
  const [requesting, setRequesting] = useState(false);

  const uid = currentUser?.uid;

  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    let cancelled = false;

    // getExpertReferrals is seller-only — buyers who signed up through this
    // user's PROFILE link, which only exists once they have a public profile.
    // Skipped entirely for a buyer-only account so we don't fire a query that
    // can only ever come back empty.
    Promise.all([
      getPersonACommissions(uid),
      getPersonBCommissions(uid),
      getOnboardedExperts(uid),
      isExpert ? getExpertReferrals(uid) : Promise.resolve([]),
    ])
      .then(([a, b, onboarded, signups]) => {
        if (cancelled) return;
        setLifetime(a);
        setOneTime(b);
        setOnboardedExperts(onboarded);
        setProfileSignups(signups);
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [uid, isExpert]);

  const couponCode = user?.couponCode || null;
  const handle = isExpert ? (user?.handle || null) : null;
  const referralLink = buildReferralLink(couponCode);
  const profileLink = handle ? buildProfileReferralLink(handle) : null;

  const lifetimeTotal = lifetime.reduce((s, c) => s + (c.personAAmount || 0), 0) / 100;
  const oneTimeTotal = oneTime.reduce((s, c) => s + (c.personBAmount || 0), 0) / 100;
  // Authoritative totals live on the user doc (kept in sync server-side by
  // processCommissionSplit). The commission lists above are only ever used for
  // the breakdown tables, never to derive these.
  const total = (user?.affiliateEarnings || 0) / 100;
  const pending = (user?.pendingPayout || 0) / 100;
  const withdrawn = Math.max(0, total - pending);

  // Per-expert lifetime commission earned — only Person A entries count toward
  // "what this expert has earned you".
  const earningsByExpert = lifetime.reduce((acc, c) => {
    if (!c.sellerId) return acc;
    acc[c.sellerId] = (acc[c.sellerId] || 0) + (c.personAAmount || 0);
    return acc;
  }, {});

  // Buyers who redeemed this code at checkout. Each redemption is a one-time
  // commission (the buyer isn't attached to the referrer the way an onboarded
  // expert is), so the same person shows up once per purchase — collapsed here
  // into one row each, with their redemption count and running total.
  //
  // buyerId/buyerName are denormalized onto the commission doc by
  // processCommissionSplit: a referrer can read the commission but not the
  // buyer's users/ doc, so there's nothing else to resolve a name from.
  // Commissions written before that field existed have no buyerId — they still
  // count toward the total but group under a single "Unattributed" row rather
  // than silently disappearing.
  const buyers = Object.values(
    oneTime.reduce((acc, c) => {
      const key = c.buyerId || '__unattributed__';
      if (!acc[key]) {
        acc[key] = {
          key,
          name: c.buyerId ? (c.buyerName || 'mindGigs buyer') : 'Unattributed (pre-tracking)',
          known: !!c.buyerId,
          count: 0,
          earned: 0,
          lastAt: null,
        };
      }
      acc[key].count += 1;
      acc[key].earned += c.personBAmount || 0;
      if (c.createdAt && (!acc[key].lastAt || new Date(c.createdAt) > new Date(acc[key].lastAt))) {
        acc[key].lastAt = c.createdAt;
      }
      return acc;
    }, {})
  ).sort((a, b) => b.earned - a.earned);

  const history = [
    ...lifetime.map((c) => ({ ...c, kind: 'Lifetime', amount: c.personAAmount })),
    ...oneTime.map((c) => ({ ...c, kind: 'One-time', amount: c.personBAmount })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const copy = (value, label) => {
    if (!value) { notify?.('Your referral code has not been assigned yet.', 'warn'); return; }
    navigator.clipboard.writeText(value);
    notify?.(`${label} copied!`, 'success');
  };

  const handleRequestPayout = async () => {
    if (pending < MIN_PAYOUT) return notify?.(`Minimum payout is $${MIN_PAYOUT}. You have $${pending.toFixed(2)} pending.`, 'warn');
    if (payoutRequested || !uid) return;
    setRequesting(true);
    try {
      await addDoc(collection(db, 'payoutRequests'), {
        affiliateId: uid,
        affiliateName: user?.name || '',
        affiliateEmail: user?.email || currentUser?.email || '',
        amount: pending,
        status: 'pending',
        requestedAt: new Date().toISOString(),
      });
      setPayoutRequested(true);
      notify?.('Payout requested! Processing within 2 business days.', 'success');
    } catch (e) {
      console.error(e);
      notify?.('Failed to submit payout request', 'error');
    } finally {
      setRequesting(false);
    }
  };

  if (features['Affiliate Program'] === false) return <AffiliateProgramDisabled />;
  if (loading) return <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>Loading affiliate data...</div>;

  return (
    <div>
      {showInvite && <InviteModal onClose={() => setShowInvite(false)} notify={notify} couponCode={couponCode} />}

      <div style={{ marginBottom: 28 }}>
        <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>Affiliate & Referrals</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>
          One referral identity for your whole account — it works the same whether you're buying or selling.
          Earn <strong>7.5% lifetime</strong> on every sale an expert you onboarded ever makes,
          plus <strong>7.5% one-time</strong> whenever your code is used at checkout.
        </p>
      </div>

      {/* Codes — the one thing every visit to this tab is really for */}
      <div style={{
        marginBottom: 24, padding: '20px 24px', borderRadius: 12,
        background: 'linear-gradient(135deg, rgba(26,184,160,0.06), rgba(84,119,146,0.04))',
        border: '1.5px solid rgba(26,184,160,0.14)',
      }}>
        <CopyRow
          label="Your Referral Code"
          value={couponCode}
          placeholder="Not assigned yet"
          hint="Share it with experts to onboard them (7.5% lifetime), or with buyers at checkout (7.5% one-time)."
          onCopy={() => copy(couponCode, 'Referral code')}
        />

        <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid rgba(0,0,0,0.06)' }}>
          <CopyRow
            label="Your Referral Link"
            value={referralLink}
            placeholder="Not assigned yet"
            mono={false}
            buttonLabel="Copy Link"
            icon={<LinkIcon size={15} />}
            hint="Anyone who signs up after following this link gets your code filled in for them — nothing to type or remember."
            onCopy={() => copy(referralLink, 'Referral link')}
          />
        </div>

        {/* Seller-only: the handle is a second, memorable coupon and the
            profile link doubles as a referral link. Shown only when there's a
            public profile for it to point at. */}
        {isExpert && (
          <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid rgba(0,0,0,0.06)' }}>
            <CopyRow
              label="Your Username (also works as a coupon)"
              value={handle}
              placeholder="Set a username in Settings to get a second code"
              hint="Buyers can type your username at checkout on any expert's page — it earns you the same 7.5% one-time."
              onCopy={() => copy(handle, 'Coupon code')}
            />
            <div style={{ marginTop: 14 }}>
              <CopyRow
                label="Your Profile Link"
                value={profileLink}
                placeholder="Set a username to get your profile link"
                mono={false}
                buttonLabel="Copy Link"
                icon={<LinkIcon size={15} />}
                hint="Opens your public profile and fills your code into their signup form automatically."
                onCopy={() => copy(profileLink, 'Profile link')}
              />
            </div>
          </div>
        )}
      </div>

      {/* Earnings split */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16, marginBottom: 16 }}>
        <StatCard label="Lifetime Earnings" val={`$${lifetimeTotal.toFixed(2)}`} sub="From experts you onboarded at signup" color="var(--gb)" />
        <StatCard label="One-Time Coupon Earnings" val={`$${oneTimeTotal.toFixed(2)}`} sub="From your code used at checkout" color="var(--gl)" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 24 }}>
        <StatCard label="Total Affiliate Earnings" val={`$${total.toFixed(2)}`} sub="All commissions earned" color="var(--teal)" icon={<DollarSign size={18} color="var(--teal)" />} />
        <StatCard label="Pending Payout" val={`$${pending.toFixed(2)}`} sub="Ready to withdraw" color="var(--gb)" icon={<Clock size={18} color="var(--gb)" />} />
        <StatCard label="Total Withdrawn" val={`$${withdrawn.toFixed(2)}`} sub="Already paid out" color="var(--gd)" icon={<CheckCircle size={18} color="var(--gd)" />} />
      </div>

      {isExpert && (
        <div style={{
          marginBottom: 24, padding: '14px 18px', borderRadius: 10,
          background: 'rgba(26,184,160,0.04)', border: '1.5px solid rgba(26,184,160,0.12)',
          fontSize: '0.82rem', color: 'var(--sl)',
        }}>
          <strong style={{ color: 'var(--teal)' }}>Note:</strong> these are affiliate commissions only.
          Your 70% as the seller is tracked separately and never mixed in here — see the Earnings section in expert mode.
        </div>
      )}

      {/* Payout */}
      <div style={{
        marginBottom: 24, padding: '16px 20px',
        background: pending >= MIN_PAYOUT ? 'rgba(26,184,160,0.05)' : 'rgba(0,0,0,0.02)',
        borderRadius: 12, border: `1.5px solid ${pending >= MIN_PAYOUT ? 'rgba(26,184,160,0.18)' : 'rgba(0,0,0,0.06)'}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap',
      }}>
        <div>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)', marginBottom: 4 }}>
            {pending >= MIN_PAYOUT
              ? `$${pending.toFixed(2)} ready for withdrawal`
              : `$${pending.toFixed(2)} pending — $${Math.max(0, MIN_PAYOUT - pending).toFixed(2)} more needed`}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--mu)' }}>
            {payoutRequested
              ? 'Payout request submitted. Processing within 2 business days.'
              : `Payouts process every 2 weeks on Fridays. Min. $${MIN_PAYOUT}.`}
          </div>
        </div>
        <button onClick={handleRequestPayout} disabled={requesting || payoutRequested || pending < MIN_PAYOUT}
          style={{
            padding: '10px 20px',
            background: payoutRequested ? 'rgba(0,0,0,0.05)' : pending >= MIN_PAYOUT ? 'var(--teal)' : 'rgba(0,0,0,0.05)',
            color: payoutRequested || pending < MIN_PAYOUT ? 'var(--mu)' : '#fff',
            borderRadius: 8, fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem',
            cursor: pending >= MIN_PAYOUT && !payoutRequested ? 'pointer' : 'not-allowed',
            flexShrink: 0,
          }}>
          {requesting ? 'Submitting...' : payoutRequested ? '✓ Requested' : 'Request Payout'}
        </button>
      </div>

      {/* Experts onboarded — lifetime source */}
      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
              Experts Onboarded <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}>({onboardedExperts.length})</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>
              Experts who joined with your code — 7.5% of every sale they ever make, for life
            </div>
          </div>
          <button onClick={() => setShowInvite(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', background: 'var(--teal)', color: '#fff', borderRadius: 8, fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', flexShrink: 0 }}>
            <Plus size={14} /> Invite an Expert
          </button>
        </div>
        {onboardedExperts.length > 0 ? (
          <table className="table">
            <thead>
              <tr><th>Expert</th><th>Joined</th><th>Lifetime Earnings</th></tr>
            </thead>
            <tbody>
              {onboardedExperts.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <User size={14} color="var(--teal)" />
                      </div>
                      <span style={{ fontWeight: 600, color: 'var(--ch)' }}>{r.name || r.email || 'Expert'}</span>
                    </div>
                  </td>
                  <td style={{ color: 'var(--mu)' }}>{r.createdAt ? new Date(r.createdAt).toLocaleDateString() : ''}</td>
                  <td style={{ fontWeight: 700, color: 'var(--teal)' }}>${((earningsByExpert[r.id] || 0) / 100).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            icon={<Users size={22} color="var(--teal)" />}
            tint="rgba(26,184,160,0.08)"
            title="No experts onboarded yet"
            body="Share your referral code with an expert signing up to start earning."
          />
        )}
      </div>

      {/* Buyers who redeemed the code at checkout — one-time commissions */}
      <div className="table-wrap" style={{ marginTop: 20 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
            Referred Buyers <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}>({buyers.length})</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>
            Buyers who entered your code at checkout — 7.5% one-time on each purchase
          </div>
        </div>
        {buyers.length > 0 ? (
          <table className="table">
            <thead>
              <tr><th>Buyer</th><th>Purchases</th><th>Last Purchase</th><th>You Earned</th></tr>
            </thead>
            <tbody>
              {buyers.map((b) => (
                <tr key={b.key}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: b.known ? 'rgba(255,155,81,0.1)' : 'rgba(0,0,0,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <User size={14} color={b.known ? 'var(--gl)' : 'var(--mu)'} />
                      </div>
                      <span style={{ fontWeight: 600, color: b.known ? 'var(--ch)' : 'var(--mu)', fontStyle: b.known ? 'normal' : 'italic' }}>{b.name}</span>
                    </div>
                  </td>
                  <td style={{ color: 'var(--mu)' }}>{b.count}</td>
                  <td style={{ color: 'var(--mu)' }}>{b.lastAt ? new Date(b.lastAt).toLocaleDateString() : '—'}</td>
                  <td style={{ fontWeight: 700, color: 'var(--gl)' }}>${(b.earned / 100).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            icon={<Copy size={22} color="var(--gl)" />}
            tint="rgba(255,155,81,0.08)"
            title="No coupon redemptions yet"
            body="Buyers who use your code at checkout will appear here."
          />
        )}
      </div>

      {/* Seller-only: people who signed up through the public profile link. */}
      {isExpert && profileSignups.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 20 }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
              Signed Up Via Your Profile <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}>({profileSignups.length})</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>
              Experts who joined from your profile link — attributed to you for life
            </div>
          </div>
          <table className="table">
            <thead><tr><th>User</th><th>Joined</th></tr></thead>
            <tbody>
              {profileSignups.slice(0, 20).map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600, color: 'var(--ch)' }}>{r.name || r.email || 'Referred user'}</td>
                  <td style={{ color: 'var(--mu)' }}>{r.createdAt ? new Date(r.createdAt).toLocaleDateString() : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Commission history */}
      <div className="table-wrap" style={{ marginTop: 20 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Commission History</div>
        </div>
        {history.length > 0 ? (
          <table className="table">
            <thead>
              <tr><th>Date</th><th>Scenario</th><th>Type</th><th>Amount</th><th>Status</th></tr>
            </thead>
            <tbody>
              {history.slice(0, 20).map((c, i) => (
                <tr key={`${c.id}-${c.kind}-${i}`}>
                  <td style={{ fontWeight: 500 }}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}</td>
                  <td style={{ color: 'var(--sl)' }}>{SCENARIO_LABELS[c.scenario] || `Scenario ${c.scenario}`}</td>
                  <td>
                    <span style={{ padding: '3px 10px', borderRadius: 100, fontSize: '0.72rem', fontWeight: 600, background: c.kind === 'Lifetime' ? 'rgba(84,119,146,0.1)' : 'rgba(255,155,81,0.1)', color: c.kind === 'Lifetime' ? 'var(--gb)' : 'var(--gl)' }}>
                      {c.kind}
                    </span>
                  </td>
                  <td style={{ fontWeight: 700, color: 'var(--teal)' }}>+${((c.amount || 0) / 100).toFixed(2)}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 100, fontSize: '0.72rem', fontWeight: 600, background: c.status === 'paid' ? 'rgba(26,184,160,0.1)' : 'rgba(255,155,81,0.08)', color: c.status === 'paid' ? 'var(--teal)' : 'var(--gb)' }}>
                      {c.status === 'paid' ? '✓' : '○'} {c.status || 'pending'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            icon={<DollarSign size={22} color="var(--teal)" />}
            tint="rgba(26,184,160,0.08)"
            title="No commissions yet"
            body="Share your referral code to start earning."
          />
        )}
      </div>

      {/* Tip */}
      <div style={{
        marginTop: 16, padding: '14px 18px', display: 'flex', alignItems: 'flex-start', gap: 12,
        background: 'rgba(26,184,160,0.04)', borderRadius: 10,
        border: '1.5px solid rgba(26,184,160,0.12)', fontSize: '0.82rem', color: 'var(--sl)',
      }}>
        <div style={{ marginTop: 2 }}><Lightbulb size={16} color="var(--teal)" /></div>
        <div>
          <strong style={{ color: 'var(--teal)' }}>Pro Tip:</strong> your code{' '}
          <strong style={{ fontFamily: 'monospace' }}>{couponCode || '—'}</strong> pays two different ways.
          Given to an <em>expert</em> at signup it ties them to you for life. Given to a <em>buyer</em> it pays
          once per purchase. Both work no matter which mode you're in.
        </div>
      </div>
    </div>
  );
}

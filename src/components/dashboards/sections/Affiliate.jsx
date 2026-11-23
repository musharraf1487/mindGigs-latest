import React, { useState, useEffect, useRef } from 'react';
import { Users, DollarSign, Copy, Mail, Plus, Lightbulb, User, Link as LinkIcon, Clock, CheckCircle, Download, Printer, Trash2, ChevronDown } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { usePlatformConfig } from '../../../context/PlatformConfigContext';
import { db } from '../../../config/firebase';
import { collection, addDoc, doc, updateDoc } from 'firebase/firestore';
import {
  getSellerReferrerCommissions,
  getBuyerReferrerCommissions,
  getCouponCommissions,
  getReferredUsers,
  earnedFromCommission,
  channelsForUser,
  discountPercentOf,
  expertCouponStates,
  couponState,
  normalizeDiscountCode,
  normalizeDiscountType,
  MAX_DISCOUNT_PERCENT,
  MAX_COUPONS,
} from '../../../services/affiliateService';
import { buildReferralLink, buildProfileReferralLink } from '../../../services/referralService';
import { generateBrandedQRCode, downloadQRCode } from '../../../utils/qrCode';
import { AffiliateProgramDisabled } from './AffiliateProgramGate';
import { formatMoney, formatGrouped, formatCents, currencyOf, currencySymbol, toMinorUnits, groupByCurrency } from '../../../utils/currency';
import { downloadWorkbook, todayStamp } from '../../../utils/excel';
import { PayoutRequestModal } from '../../common/PayoutRequestModal';
import { useOpenPayoutRequest, lastPayoutDetails, PAYOUT_STATUS_LABEL } from '../../../services/payoutService';

/**
 * The one affiliate screen, shown identically in both client and expert mode.
 *
 * Replaces three separate views that each showed a slice of the same thing —
 * expert/sections/Affiliate.jsx, client/sections/Referrals.jsx and
 * client/sections/Earnings.jsx. A user has exactly ONE referral identity, so
 * seeing a different affiliate screen depending on which hat they were wearing
 * was the main thing the single-login merge had to kill.
 *
 * TWO INSTRUMENTS, and the UI has to keep them visibly distinct or nobody will
 * understand what they're sharing:
 *
 *   REFERRAL LINK  — used at SIGNUP, by EVERYONE. Whoever joins through it is
 *                    tied to you for life; you earn 7.5% of everything they buy
 *                    or sell.
 *   COUPON CODE    — used at CHECKOUT, and EXPERTS ONLY. The expert sets the
 *                    percentage and it comes out of their own cut, so it works
 *                    on their own offers and nobody else's. A buyer sees no
 *                    coupon block at all.
 *
 * Reads affiliate-channel money only — the two lifetime referrer channels, now
 * paid out of the platform's 30%. The coupon-owner channel is retired (the
 * owner is always the seller); historical docs still carry values for it, which
 * is why it's still summed. `sellingEarnings`, the user's own 70% as a seller,
 * is a different bucket entirely and lives on the Earnings section; the two are
 * never summed here.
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

/**
 * A table card whose body folds away behind its header. The three history
 * tables at the bottom of this page (people referred, coupon redemptions,
 * commission history) are reference material — you look at them occasionally,
 * not every visit — and open all at once they made a long page longer still.
 * Collapsed by default, remembered per browser per section.
 *
 * `action` renders in the header without toggling the section, so "Invite
 * Someone" stays a one-click button.
 */
function Collapsible({ id, title, count, sub, action, children, defaultOpen = false }) {
  const key = `mg.affiliate.${id}.open`;
  const [open, setOpen] = useState(() => {
    try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v === '1'; } catch { return defaultOpen; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, open ? '1' : '0'); } catch { /* private mode */ }
  }, [key, open]);

  return (
    <div className="table-wrap" style={{ marginTop: 20 }}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen((v) => !v); } }}
        style={{
          padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
          flexWrap: 'wrap', cursor: 'pointer', userSelect: 'none',
          borderBottom: open ? '1px solid rgba(0,0,0,0.05)' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <ChevronDown size={16} color="var(--mu)" style={{ flexShrink: 0, transition: 'transform 0.18s', transform: open ? 'rotate(180deg)' : 'none' }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
              {title}
              {typeof count === 'number' && <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}> ({count})</span>}
            </div>
            {sub && open && <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>{sub}</div>}
          </div>
        </div>
        {action && <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{action}</div>}
      </div>
      {open && children}
    </div>
  );
}

/**
 * `view` picks which slice of the page renders. The sidebar lists these as
 * three items under one REFERRALS group:
 *   'links'    — the referral link, the coupon (sellers), the QR code, and the
 *                which-one-to-share tip
 *   'earnings' — the six commission cards, the affiliate-only note, and the
 *                payout request
 *   'history'  — people referred, coupon redemptions, commission history, and
 *                the Excel export
 * All three run off the same data load — it is one component with three
 * faces, not three components — so a number on 'earnings' can never disagree
 * with the rows on 'history'.
 */
export function Affiliate({ user, notify, view = 'links' }) {
  const { currentUser, isExpert, refreshUserData } = useAuth();
  const { features } = usePlatformConfig();

  // One list per channel. They overlap — the same sale can appear in more than
  // one when this user occupies several roles on it — so anything summed across
  // them goes through the de-duplicated `history` below, never a raw concat.
  const [fromSellers, setFromSellers] = useState([]);   // people I referred, selling
  const [fromBuyers, setFromBuyers] = useState([]);     // people I referred, buying
  const [fromCoupon, setFromCoupon] = useState([]);     // my code used at checkout
  const [referredUsers, setReferredUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [qrLoading, setQrLoading] = useState(true);

  const uid = currentUser?.uid;
  // Live payout status — replaces the old local `payoutRequested` flag.
  const { openRequest, requests } = useOpenPayoutRequest(uid);

  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    let cancelled = false;

    Promise.all([
      getSellerReferrerCommissions(uid),
      getBuyerReferrerCommissions(uid),
      getCouponCommissions(uid),
      getReferredUsers(uid),
    ])
      .then(([sellers, buyers, coupon, referred]) => {
        if (cancelled) return;
        setFromSellers(sellers);
        setFromBuyers(buyers);
        setFromCoupon(coupon);
        setReferredUsers(referred);
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [uid]);

  const couponCode = user?.couponCode || null;
  const handle = isExpert ? (user?.handle || null) : null;
  const referralLink = buildReferralLink(couponCode);
  const profileLink = handle ? buildProfileReferralLink(handle) : null;
  // What "your link" actually means for THIS account: an expert's profile URL
  // when they have a handle, the generated-code link when they don't. Only one
  // of the two is ever shown — see the Referral Link card below.
  const primaryLink = profileLink || referralLink;

  // ── The expert's discount coupons ───────────────────────────────────────────
  // A LIST now, not one rotating code: an expert running a summer promo and a
  // friends-and-family rate needs two codes with two different percentages, and
  // deleting one must not touch the other.
  //
  // Everything is edited against a local draft and written in one save. The
  // terms move money — what the buyer pays and what the expert keeps — so this
  // stays a deliberate, reviewable action rather than a field that saves as you
  // type. `redemptions` is carried through untouched: it's the server's count,
  // and re-saving must never reset someone's cap.
  const savedCoupons = expertCouponStates(user);
  // The best rate a buyer could actually get right now, across every live
  // coupon — what the "up to N% off" copy on this screen means.
  const savedDiscount = discountPercentOf(user);
  const savedSignature = JSON.stringify(
    savedCoupons.map((c) => [c.code, c.discountType, c.percent, c.amountCents, c.expiresAt, c.maxRedemptions, c.redemptions])
  );

  const [couponDraft, setCouponDraft] = useState([]);
  const [savingCoupons, setSavingCoupons] = useState(false);
  const [addingCoupon, setAddingCoupon] = useState(false);
  const [newCoupon, setNewCoupon] = useState({ code: '', discountType: 'percent', percent: '10', amount: '', expiresAt: '', maxRedemptions: '' });
  // The expert sets a flat amount in their own currency; it's then taken off
  // each item in that item's own currency (a "10 off" coupon is 10 of whatever
  // the buyer is charged in). All supported currencies share 100 minor units,
  // so the stored minor-unit count reads back as the same major amount anywhere.
  const couponCurrency = currencyOf(user);
  const couponSymbol = currencySymbol(user);

  useEffect(() => {
    setCouponDraft(savedCoupons.map((c) => ({
      code: c.code,
      discountType: normalizeDiscountType(c.discountType),
      percent: String(c.percent),
      amount: c.amountCents ? String(c.amountCents / couponCurrency.minorUnits) : '',
      expiresAt: c.expiresAt || '',
      maxRedemptions: c.maxRedemptions ? String(c.maxRedemptions) : '',
      redemptions: c.redemptions,
      createdAt: c.createdAt || null,
    })));
    // Keyed on the stored coupons themselves, so an unrelated user-doc refresh
    // (a commission landing, say) can't wipe an edit in progress.
  }, [savedSignature]);

  /** Draft row → the shape stored on the user doc. */
  const toStored = (row) => {
    const discountType = normalizeDiscountType(row.discountType);
    return {
      code: normalizeDiscountCode(row.code),
      discountType,
      percent: Math.min(Math.max(Math.round(Number(row.percent) || 0), 0), MAX_DISCOUNT_PERCENT),
      // Major units in the input → minor units on the doc, in the expert's own
      // currency (all supported currencies are ×100). A percent coupon stores 0.
      amountCents: discountType === 'amount'
        ? Math.max(0, toMinorUnits(row.amount, couponCurrency))
        : 0,
      expiresAt: row.expiresAt || null,
      maxRedemptions: Math.max(0, Math.floor(Number(row.maxRedemptions) || 0)),
      redemptions: Math.max(0, Math.floor(Number(row.redemptions) || 0)),
      createdAt: row.createdAt || new Date().toISOString(),
    };
  };

  const draftSignature = JSON.stringify(
    couponDraft.map(toStored).map((c) => [c.code, c.discountType, c.percent, c.amountCents, c.expiresAt, c.maxRedemptions, c.redemptions])
  );
  const couponsDirty = draftSignature !== savedSignature;

  const updateCouponRow = (index, key, value) =>
    setCouponDraft((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  const removeCouponRow = (index) =>
    setCouponDraft((prev) => prev.filter((_, i) => i !== index));

  const addCouponRow = () => {
    const code = normalizeDiscountCode(newCoupon.code);
    if (!code) return notify?.('Give the coupon a code — e.g. SUMMER20.', 'warn');
    if (couponDraft.some((row) => normalizeDiscountCode(row.code) === code)) {
      return notify?.(`You already have a coupon called ${code}.`, 'warn');
    }
    if (couponDraft.length >= MAX_COUPONS) {
      return notify?.(`${MAX_COUPONS} coupons is the limit — delete one to add another.`, 'warn');
    }
    const discountType = normalizeDiscountType(newCoupon.discountType);
    const percent = Math.round(Number(newCoupon.percent) || 0);
    const amount = Number(newCoupon.amount) || 0;
    if (discountType === 'amount') {
      if (amount <= 0) {
        return notify?.(`Set an amount greater than ${couponSymbol}0.`, 'warn');
      }
    } else if (percent <= 0 || percent > MAX_DISCOUNT_PERCENT) {
      return notify?.(`Set a discount between 1 and ${MAX_DISCOUNT_PERCENT}%.`, 'warn');
    }
    if (newCoupon.expiresAt && Number.isNaN(Date.parse(newCoupon.expiresAt))) {
      return notify?.('That expiry date is not valid.', 'warn');
    }
    setCouponDraft((prev) => [...prev, {
      code,
      discountType,
      percent: String(percent),
      amount: discountType === 'amount' ? String(amount) : '',
      expiresAt: newCoupon.expiresAt || '',
      maxRedemptions: newCoupon.maxRedemptions || '',
      redemptions: 0,
      createdAt: new Date().toISOString(),
    }]);
    setNewCoupon({ code: '', discountType: 'percent', percent: '10', amount: '', expiresAt: '', maxRedemptions: '' });
    setAddingCoupon(false);
  };

  const handleSaveCoupons = async () => {
    if (!uid) return;
    const rows = couponDraft.map(toStored);
    if (rows.some((r) => !r.code)) {
      return notify?.('Every coupon needs a code.', 'warn');
    }
    const codes = rows.map((r) => r.code);
    if (new Set(codes).size !== codes.length) {
      return notify?.('Two coupons share the same code — codes must be unique.', 'warn');
    }
    if (rows.some((r) => (r.discountType === 'amount' ? r.amountCents <= 0 : r.percent <= 0))) {
      return notify?.(`Every coupon needs a discount above zero — a percentage (1–${MAX_DISCOUNT_PERCENT}%) or a flat amount. Delete one instead of zeroing it.`, 'warn');
    }
    setSavingCoupons(true);
    try {
      await updateDoc(doc(db, 'users', uid), {
        discountCodes: rows,
        // Retire the single-code fields in the same write. expertCoupons()
        // reads them only when the array is absent, so leaving them behind
        // would strand a code the expert thinks they deleted.
        discountCode: null,
        discountCodeIssuedAt: null,
        discountPercent: 0,
        discountExpiresAt: null,
        discountMaxRedemptions: 0,
        discountRedemptions: 0,
      });
      // The server re-reads all of this on every checkout, so it's live
      // immediately — a code already shared picks up the new terms on next use.
      await refreshUserData?.();
      notify?.(
        rows.length
          ? `Saved — ${rows.length} coupon${rows.length === 1 ? '' : 's'} live.`
          : 'All coupons removed. Nothing is discounted right now.',
        'success',
      );
    } catch (err) {
      console.error('Failed to save coupons:', err);
      notify?.('Could not save your coupons. Please try again.', 'error');
    } finally {
      setSavingCoupons(false);
    }
  };

  // Deliberately the bare profile URL, not profileLink — no ?a= needed, since
  // landing on the profile is what sets the referral now. Keyed on the SAVED
  // handle, so renaming in Settings regenerates it on the next render.
  useEffect(() => {
    if (!handle) { setQrDataUrl(null); setQrLoading(false); return; }
    let cancelled = false;
    setQrLoading(true);
    generateBrandedQRCode(`https://mindgigs.com/${handle}`, 280)
      .then((dataUrl) => { if (!cancelled) setQrDataUrl(dataUrl); })
      .finally(() => { if (!cancelled) setQrLoading(false); });
    return () => { cancelled = true; };
  }, [handle]);

  // Opened from the Print button. Popup blockers return null from
  // window.open(), which the naive version dereferenced straight into a
  // TypeError — surface it as a warning instead.
  const printQRCode = () => {
    if (!qrDataUrl) return;
    const w = window.open('', '_blank');
    if (!w) {
      notify?.('Your browser blocked the print window — allow popups for mindgigs.com and try again.', 'warn');
      return;
    }
    w.document.write(`
      <html>
      <head><title>mindGigs QR — ${handle}</title></head>
      <body style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fff;">
        <div style="text-align:center;">
          <img src="${qrDataUrl}" style="width:300px;height:300px;" />
          <p style="font-family:sans-serif;font-size:14px;color:#64748B;margin-top:16px;">
            mindgigs.com/${handle}
          </p>
        </div>
      </body></html>
    `);
    w.document.close();
    // Wait for the image to decode — printing immediately can produce a blank
    // sheet, since the data URL hasn't painted in the new window yet.
    const img = w.document.querySelector('img');
    if (img && !img.complete) {
      img.onload = () => w.print();
      img.onerror = () => w.print();
    } else {
      w.print();
    }
  };

  // Per-channel totals, each summing only its own channel's field, so a sale
  // that paid this user twice contributes correctly to both.
  //
  // Bucketed per currency, not summed: an affiliate can refer a London expert
  // and a Riyadh expert, and their commissions are denominated in whatever the
  // SELLER charged in. Each renders as e.g. "$420.00 · SR 900.00".
  const sellerRefTotal = groupByCurrency(fromSellers, c => (c.sellerReferrerAmount || 0) / 100, c => c.currency);
  const buyerRefTotal = groupByCurrency(fromBuyers, c => (c.buyerReferrerAmount || 0) / 100, c => c.currency);
  const couponTotal = groupByCurrency(fromCoupon, c => (c.couponOwnerAmount || 0) / 100, c => c.currency);

  // Authoritative totals live on the user doc (kept in sync server-side by
  // processCommissionSplit). The commission lists above are only ever used for
  // the breakdown tables, never to derive these.
  //
  // These three are single running numbers, so unlike the per-channel buckets
  // above they can only be shown in ONE currency — this user's own. An
  // affiliate earning across currencies sees a figure that is really a mix;
  // the per-channel cards beside it are the honest breakdown.
  const total = (user?.affiliateEarnings || 0) / 100;
  const pending = (user?.pendingPayout || 0) / 100;
  const withdrawn = Math.max(0, total - pending);

  // What each person this user referred has earned them, across BOTH lifetime
  // channels — their sales and their purchases both count toward "what this
  // person is worth to you".
  // One referee sells in exactly one currency, so this stays a single amount
  // per person — the currency is carried alongside rather than bucketed.
  const earningsByReferee = {};
  const addReferee = (id, amount, currency) => {
    if (!id) return;
    const prev = earningsByReferee[id] || { amount: 0, currency };
    earningsByReferee[id] = { amount: prev.amount + amount, currency: prev.currency || currency };
  };
  for (const c of fromSellers) addReferee(c.sellerId, c.sellerReferrerAmount || 0, c.currency);
  for (const c of fromBuyers) addReferee(c.buyerId, c.buyerReferrerAmount || 0, c.currency);

  // Buyers who used this user's coupon at checkout. A coupon pays per sale (it
  // creates no attachment the way a referral link does), so the same person
  // appears once per purchase — collapsed here into one row each, with their
  // redemption count and running total.
  //
  // buyerId/buyerName are denormalized onto the commission doc by
  // processCommissionSplit: a referrer can read the commission but not the
  // buyer's users/ doc, so there's nothing else to resolve a name from.
  // Commissions written before that field existed have no buyerId — they still
  // count toward the total but group under a single "Unattributed" row rather
  // than silently disappearing.
  const couponBuyers = Object.values(
    fromCoupon.reduce((acc, c) => {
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
      acc[key].earned += c.couponOwnerAmount || 0;
      if (c.createdAt && (!acc[key].lastAt || new Date(c.createdAt) > new Date(acc[key].lastAt))) {
        acc[key].lastAt = c.createdAt;
      }
      return acc;
    }, {})
  ).sort((a, b) => b.earned - a.earned);

  // De-duplicated: one row per SALE, showing every channel that paid on it and
  // the user's combined take. Concatenating the three lists would show the same
  // sale two or three times and imply they earned it more than once.
  const history = (() => {
    const byId = new Map();
    for (const c of [...fromSellers, ...fromBuyers, ...fromCoupon]) byId.set(c.id, c);
    return [...byId.values()]
      .map((c) => ({
        ...c,
        channels: channelsForUser(c, uid),
        amount: earnedFromCommission(c, uid),
      }))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  })();

  // ── Export ──────────────────────────────────────────────────────────────────
  // One workbook, a sheet per table, because that's what the screen is: three
  // views of the same account. Amounts go out as NUMBERS in major units with
  // the currency in its own column — an affiliate earning across currencies
  // can then sum per currency in Excel, which a "$1,234.00" string can't do
  // and a single summed column would get wrong.
  const exportRows = referredUsers.length + couponBuyers.length + history.length;

  const major = (cents, currency) => (Number(cents) || 0) / currencyOf(currency).minorUnits;
  // ISO rather than the locale format the tables show — it sorts correctly in a
  // spreadsheet, which a date read as text otherwise won't.
  const isoDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  };

  const handleExportExcel = () => {
    if (exportRows === 0) {
      notify?.('Nothing to export yet.', 'warn');
      return;
    }
    try {
      const own = currencyOf(user).code;

      const summary = {
        name: 'Summary',
        columns: [{ header: 'Figure', width: 32 }, { header: 'Value', width: 22 }, { header: 'Currency', width: 12 }],
        rows: [
          ['Account', user?.name || user?.email || uid || '', ''],
          ['Referral code', couponCode || '', ''],
          ['Referral link', primaryLink || '', ''],
          ['Exported on', isoDate(new Date()), ''],
          [],
          // The three running totals live on the user doc in one currency —
          // their own. Labelled as such so nobody reads them as a cross-currency
          // sum of the per-channel rows below.
          ['Total affiliate earnings', total, own],
          ['Pending payout', pending, own],
          ['Total withdrawn', withdrawn, own],
          [],
          ['People referred', referredUsers.length, ''],
          ['Coupon redemptions', couponBuyers.length, ''],
          ['Commissions', history.length, ''],
          [],
          // Per channel these ARE bucketed per currency, so one row each.
          ...sellerRefTotal.map((b) => ['From their sales', b.total, b.currency]),
          ...buyerRefTotal.map((b) => ['From their purchases', b.total, b.currency]),
          ...couponTotal.map((b) => ['From your coupon', b.total, b.currency]),
        ],
      };

      const referred = {
        name: 'People Referred',
        columns: [
          { header: 'Person', width: 26 },
          { header: 'Email', width: 28 },
          { header: 'Joined As', width: 12 },
          { header: 'Joined', width: 14 },
          { header: 'Earned You', width: 14 },
          { header: 'Currency', width: 10 },
        ],
        rows: referredUsers.map((r) => {
          const earned = earningsByReferee[r.id];
          return [
            r.name || '',
            r.email || '',
            r.isExpert ? 'Expert' : 'Client',
            isoDate(r.createdAt),
            major(earned?.amount || 0, earned?.currency),
            currencyOf(earned?.currency).code,
          ];
        }),
      };

      const redemptions = {
        name: 'Coupon Redemptions',
        columns: [
          { header: 'Buyer', width: 28 },
          { header: 'Purchases', width: 12 },
          { header: 'Last Purchase', width: 14 },
          { header: 'You Earned', width: 14 },
          { header: 'Currency', width: 10 },
        ],
        rows: couponBuyers.map((b) => [
          b.name,
          b.count,
          isoDate(b.lastAt),
          major(b.earned, b.currency),
          currencyOf(b.currency).code,
        ]),
      };

      // Every commission, not the 20 the table renders — the export is the
      // record, and truncating it silently is how someone reconciles against a
      // number that was never wrong.
      const commissions = {
        name: 'Commission History',
        columns: [
          { header: 'Date', width: 14 },
          { header: 'Sale Type', width: 16 },
          { header: 'Sale Amount', width: 14 },
          { header: 'Why You Earned', width: 34 },
          { header: 'You Earned', width: 14 },
          { header: 'Currency', width: 10 },
          { header: 'Status', width: 12 },
        ],
        rows: history.map((c) => [
          isoDate(c.createdAt),
          c.saleType || 'sale',
          c.listAmount ? major(c.listAmount, c.currency) : '',
          (c.channels || []).map((ch) => ch.label).join(', '),
          major(c.amount || 0, c.currency),
          currencyOf(c.currency).code,
          c.status || 'pending',
        ]),
      };

      downloadWorkbook(
        [summary, referred, redemptions, commissions],
        `affiliate-records_${todayStamp()}.xlsx`,
      );
      notify?.('Affiliate records downloaded.', 'success');
    } catch (err) {
      console.error('Affiliate export failed:', err);
      notify?.('Could not build the export. Please try again.', 'error');
    }
  };

  const copy = (value, label) => {
    if (!value) { notify?.('Your referral code has not been assigned yet.', 'warn'); return; }
    navigator.clipboard.writeText(value);
    notify?.(`${label} copied!`, 'success');
  };

  const handleRequestPayout = () => {
    if (pending < MIN_PAYOUT) return notify?.(`Minimum payout is ${formatMoney(MIN_PAYOUT, user)}. You have ${formatMoney(pending, user)} pending.`, 'warn');
    if (openRequest || !uid) return;
    // Opens the bank-details form; the request is created server-side on submit.
    setPayoutModalOpen(true);
  };

  if (features['Affiliate Program'] === false) return <AffiliateProgramDisabled />;
  if (loading) return <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>Loading affiliate data...</div>;

  // History is now folded into the Earnings view (its own tab was removed), so
  // the earnings tab shows the summary AND the full referral/commission tables.
  const showEarnings = view === 'earnings';
  const showHistory = view === 'history' || view === 'earnings';

  return (
    <div>
      {showInvite && <InviteModal onClose={() => setShowInvite(false)} notify={notify} couponCode={couponCode} />}

      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>
            {showEarnings ? 'Affiliate Earnings & History' : view === 'history' ? 'Referral History' : 'Referral Links'}
          </h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>
            {showEarnings
              ? 'What your referrals and coupon have earned you and what is ready to withdraw — plus everyone you referred, every coupon redemption, and every commission.'
              : view === 'history'
                ? 'Everyone you referred, every coupon redemption, every commission.'
                : 'One referral identity for your whole account — it works the same whether you\'re buying or selling.'}
          </p>
        </div>
        {/* Every table, as one .xlsx with a sheet each — lives with the tables. */}
        {showHistory && (
        <button
          className="btn btn-gh btn-sm"
          onClick={handleExportExcel}
          disabled={exportRows === 0}
          title={exportRows === 0 ? 'Nothing to export yet' : 'Download your referrals, redemptions and commissions as an Excel workbook'}
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
        >
          <Download size={14} /> Export Excel
        </button>
        )}
      </div>

      {view === 'links' && (
        <>
        {/* The two instruments, stacked full-width: the referral link sits right
            under the heading, the coupon codes fill the width below it. Keeping
            them visually separate is the point: people conflate "my link" and
            "my code" constantly, and they do completely different things. */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 16, marginBottom: 24 }}>
          {/* ── Referral link — identity, used at signup ── */}
          <div style={{
            padding: '20px 22px', borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(26,184,160,0.07), rgba(84,119,146,0.04))',
            border: '1.5px solid rgba(26,184,160,0.18)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <LinkIcon size={16} color="var(--teal)" />
              <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Referral Link</span>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--mu)', marginBottom: 16 }}>
              Share it to bring people in. Anyone who <strong>signs up</strong> through it is yours for life —
              you earn <strong>7.5% of everything they buy or sell</strong>, forever.
            </p>
            {/* ONE link, not two. An expert used to see their generated-code
                link AND their profile link side by side, doing the identical
                job — the code link opened a bare landing page, the profile link
                opened them. Two links that behave the same is a choice nobody
                can make correctly, and the one with the random code in it was
                the worse of the pair to hand out. The profile link wins
                outright for an expert: it says who they are, and their handle
                IS their coupon code, so it carries the same attribution.

                A client/affiliate has no profile to point at, so the generated
                code link is genuinely all they have — they still get it. */}
            <CopyRow
              label="Your Link"
              value={primaryLink}
              placeholder="Not assigned yet"
              mono={false}
              buttonLabel="Copy"
              icon={<LinkIcon size={15} />}
              hint={profileLink
                ? 'Opens your public profile, and their signup form fills in automatically — nothing to type or remember.'
                : 'Their signup form fills in automatically — nothing to type or remember.'}
              onCopy={() => copy(primaryLink, 'Referral link')}
            />
          </div>

          {/* ── Coupon code — EXPERTS ONLY.
              A buyer has no goods to discount, so there is nothing for them to
              own here. Their generated code still exists as the token in the
              referral link above; it just isn't a coupon. ── */}
          {isExpert && (
            <div style={{
              padding: '20px 22px', borderRadius: 12,
              background: 'linear-gradient(135deg, rgba(255,155,81,0.07), rgba(255,178,122,0.04))',
              border: '1.5px solid rgba(255,155,81,0.2)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Copy size={16} color="var(--gl)" />
                <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Coupon Codes</span>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--mu)', marginBottom: 16 }}>
                Share these for people to use <strong>at checkout</strong> on <strong>your</strong> sessions,
                products and subscriptions. You choose each discount, and it comes off your own price
                before your 70% is worked out — so a bigger discount means a smaller cut.
              </p>

              {couponDraft.length === 0 && !addingCoupon && (
                <div style={{ padding: '18px 16px', borderRadius: 10, background: 'rgba(255,255,255,0.6)', border: '1px dashed rgba(255,155,81,0.35)', fontSize: '0.8rem', color: 'var(--mu)', marginBottom: 14 }}>
                  No coupons yet. Add one and share the code — nothing is discounted until you do.
                </div>
              )}

              {couponDraft.map((row, i) => {
                // State is computed off the SAVED numbers via the draft's own
                // values, so a row shows "fully redeemed" the moment the cap is
                // typed below the count, not only after saving.
                const state = couponState(toStored(row));
                return (
                  <div
                    key={`${row.code}-${i}`}
                    style={{
                      padding: '14px 16px', borderRadius: 10, marginBottom: 10,
                      background: 'rgba(255,255,255,0.72)', border: '1px solid rgba(255,155,81,0.22)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.98rem', letterSpacing: '0.06em', color: 'var(--gd)' }}>
                        {row.code}
                      </span>
                      <span style={{
                        fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                        padding: '3px 9px', borderRadius: 20,
                        background: state.active ? 'rgba(25,181,166,0.12)' : 'rgba(0,0,0,0.06)',
                        color: state.active ? 'var(--teal)' : 'var(--mu)',
                      }}>
                        {state.active ? 'Live'
                          : state.reason === 'expired' ? 'Ended'
                          : state.reason === 'capped' ? 'Fully redeemed'
                          : 'Inactive'}
                      </span>
                      <span style={{ fontSize: '0.74rem', color: 'var(--mu)' }}>
                        {state.maxRedemptions > 0
                          ? `${state.redemptions} of ${state.maxRedemptions} uses`
                          : `${state.redemptions} use${state.redemptions === 1 ? '' : 's'}`}
                      </span>
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-gh btn-sm"
                          style={{ padding: '6px 12px', fontSize: '0.74rem' }}
                          onClick={() => copy(row.code, 'Coupon code')}
                        >
                          <Copy size={13} /> Copy
                        </button>
                        <button
                          className="btn btn-gh btn-sm"
                          style={{ padding: '6px 12px', fontSize: '0.74rem', color: '#e84444' }}
                          onClick={() => removeCouponRow(i)}
                          title="Remove this coupon"
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(142px, 1fr))', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                          Discount
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <select
                            className="input"
                            value={row.discountType || 'percent'}
                            onChange={(e) => updateCouponRow(i, 'discountType', e.target.value)}
                            style={{ flex: '0 0 auto', width: 'auto', fontWeight: 700 }}
                            title="Percentage off, or a flat amount off"
                          >
                            <option value="percent">%</option>
                            <option value="amount">{couponSymbol}</option>
                          </select>
                          <div style={{ position: 'relative', flex: 1 }}>
                            {row.discountType === 'amount' ? (
                              <>
                                <input
                                  className="input"
                                  type="number" min="0" step="0.01"
                                  value={row.amount}
                                  onChange={(e) => updateCouponRow(i, 'amount', e.target.value)}
                                  style={{ width: '100%', paddingRight: 44 }}
                                />
                                <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', fontWeight: 700, pointerEvents: 'none' }}>{couponSymbol}</span>
                              </>
                            ) : (
                              <>
                                <input
                                  className="input"
                                  type="number" min="1" max={MAX_DISCOUNT_PERCENT} step="1"
                                  value={row.percent}
                                  onChange={(e) => updateCouponRow(i, 'percent', e.target.value)}
                                  style={{ width: '100%', paddingRight: 34 }}
                                />
                                <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', fontWeight: 700, pointerEvents: 'none' }}>%</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                          Expires on
                        </div>
                        <input
                          className="input"
                          type="date"
                          value={row.expiresAt}
                          onChange={(e) => updateCouponRow(i, 'expiresAt', e.target.value)}
                          style={{ width: '100%' }}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                          Max uses
                        </div>
                        <input
                          className="input"
                          type="number" min="0" step="1"
                          value={row.maxRedemptions}
                          onChange={(e) => updateCouponRow(i, 'maxRedemptions', e.target.value)}
                          placeholder="Unlimited"
                          style={{ width: '100%' }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Add another */}
              {addingCoupon ? (
                <div style={{ padding: '14px 16px', borderRadius: 10, marginBottom: 12, background: 'rgba(255,255,255,0.72)', border: '1.5px dashed rgba(255,155,81,0.4)' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 10 }}>New coupon</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(142px, 1fr))', gap: 10, marginBottom: 12 }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                        Code
                      </div>
                      <input
                        className="input"
                        placeholder="SUMMER20"
                        value={newCoupon.code}
                        onChange={(e) => setNewCoupon((p) => ({ ...p, code: normalizeDiscountCode(e.target.value) }))}
                        style={{ width: '100%', fontFamily: 'monospace', letterSpacing: '0.06em' }}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                        Discount
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          className="input"
                          value={newCoupon.discountType}
                          onChange={(e) => setNewCoupon((p) => ({ ...p, discountType: e.target.value }))}
                          style={{ flex: '0 0 auto', width: 'auto', fontWeight: 700 }}
                          title="Percentage off, or a flat amount off"
                        >
                          <option value="percent">%</option>
                          <option value="amount">{couponSymbol}</option>
                        </select>
                        <div style={{ position: 'relative', flex: 1 }}>
                          {newCoupon.discountType === 'amount' ? (
                            <>
                              <input
                                className="input"
                                type="number" min="0" step="0.01"
                                value={newCoupon.amount}
                                onChange={(e) => setNewCoupon((p) => ({ ...p, amount: e.target.value }))}
                                placeholder="10"
                                style={{ width: '100%', paddingRight: 44 }}
                              />
                              <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', fontWeight: 700, pointerEvents: 'none' }}>{couponSymbol}</span>
                            </>
                          ) : (
                            <>
                              <input
                                className="input"
                                type="number" min="1" max={MAX_DISCOUNT_PERCENT} step="1"
                                value={newCoupon.percent}
                                onChange={(e) => setNewCoupon((p) => ({ ...p, percent: e.target.value }))}
                                style={{ width: '100%', paddingRight: 34 }}
                              />
                              <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', fontWeight: 700, pointerEvents: 'none' }}>%</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                        Expires on
                      </div>
                      <input
                        className="input"
                        type="date"
                        value={newCoupon.expiresAt}
                        onChange={(e) => setNewCoupon((p) => ({ ...p, expiresAt: e.target.value }))}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                        Max uses
                      </div>
                      <input
                        className="input"
                        type="number" min="0" step="1"
                        value={newCoupon.maxRedemptions}
                        onChange={(e) => setNewCoupon((p) => ({ ...p, maxRedemptions: e.target.value }))}
                        placeholder="Unlimited"
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-gr btn-sm" style={{ padding: '8px 16px' }} onClick={addCouponRow}>
                      Add coupon
                    </button>
                    <button
                      className="btn btn-gh btn-sm"
                      style={{ padding: '8px 16px' }}
                      onClick={() => { setAddingCoupon(false); setNewCoupon({ code: '', discountType: 'percent', percent: '10', amount: '', expiresAt: '', maxRedemptions: '' }); }}
                    >
                      Cancel
                    </button>
                    <span style={{ fontSize: '0.72rem', color: 'var(--mu)' }}>
                      {newCoupon.discountType === 'amount'
                        ? `A flat ${couponSymbol} amount comes off in each item’s own currency, never below free. Leave date and max blank for no end date and unlimited uses.`
                        : 'Leave the date and max blank for no end date and unlimited uses.'}
                    </span>
                  </div>
                </div>
              ) : (
                <button
                  className="btn btn-gh btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', marginBottom: 12 }}
                  onClick={() => setAddingCoupon(true)}
                  disabled={couponDraft.length >= MAX_COUPONS}
                >
                  <Plus size={14} /> {couponDraft.length ? 'Add more coupons' : 'Add a coupon'}
                </button>
              )}

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
                <button
                  className="btn btn-gr"
                  style={{ padding: '12px 20px' }}
                  disabled={savingCoupons || !couponsDirty}
                  onClick={handleSaveCoupons}
                >
                  {savingCoupons ? 'Saving…' : 'Save coupons'}
                </button>
                <span style={{ fontSize: '0.75rem', color: couponsDirty ? '#c26a1f' : 'var(--mu)' }}>
                  {couponsDirty
                    ? 'Unsaved changes — nothing is live until you save.'
                    : 'A code works only on your own offers, and never grants referral attribution.'}
                </span>
              </div>

              {savedDiscount > 0 && (
                <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 12 }}>
                  At your best live rate ({savedDiscount}%), a {formatMoney(100, user)} sale means your
                  buyer pays <strong>{formatMoney(100 - savedDiscount, user)}</strong> and you keep{' '}
                  <strong>{formatMoney((100 - savedDiscount) * 0.7, user)}</strong>.
                </div>
              )}
            </div>
          )}
        </div>

        {/* QR code — experts only: it encodes a public profile URL, and only
            experts have one. A client's referral link has no page behind it. */}
        {handle && (
          <div className="card" style={{
            marginBottom: 28, padding: 24,
            display: 'flex', gap: 24,
            alignItems: 'center', flexWrap: 'wrap',
          }}>
            {/* QR code image */}
            <div style={{
              width: 160, height: 160, flexShrink: 0,
              borderRadius: 12, overflow: 'hidden',
              background: '#fff',
              border: '1px solid rgba(0,0,0,0.06)',
              display: 'flex', alignItems: 'center',
              justifyContent: 'center',
            }}>
              {qrLoading ? (
                <span style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>
                  Generating...
                </span>
              ) : qrDataUrl ? (
                <img src={qrDataUrl} alt="Profile QR Code"
                  style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 8 }} />
              ) : (
                <span style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>
                  QR unavailable
                </span>
              )}
            </div>

            {/* Info + buttons */}
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{
                fontSize: '0.8rem', fontWeight: 700,
                color: 'var(--mu)', textTransform: 'uppercase',
                letterSpacing: '0.06em', marginBottom: 8,
              }}>
                Your QR Code
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--sl)', lineHeight: 1.5, marginBottom: 16 }}>
                Print it on your business card, add it to presentations, or display it at
                events. Anyone who scans it lands on your profile and is automatically
                tracked as your referral.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="btn btn-gr btn-sm"
                  disabled={!qrDataUrl}
                  onClick={() => downloadQRCode(qrDataUrl, `mindgigs-${handle}.png`)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Download size={14} /> Download PNG
                </button>
                <button className="btn btn-gh btn-sm"
                  disabled={!qrDataUrl}
                  onClick={printQRCode}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Printer size={14} /> Print
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tip */}
        <div style={{
          marginTop: 16, padding: '14px 18px', display: 'flex', alignItems: 'flex-start', gap: 12,
          background: 'rgba(26,184,160,0.04)', borderRadius: 10,
          border: '1.5px solid rgba(26,184,160,0.12)', fontSize: '0.82rem', color: 'var(--sl)',
        }}>
          <div style={{ marginTop: 2 }}><Lightbulb size={16} color="var(--teal)" /></div>
          <div>
            <strong style={{ color: 'var(--teal)' }}>Which one to share?</strong> Send the <em>link</em> to
            someone who hasn't joined yet — it ties them to you permanently, and pays you 7.5% of
            everything they buy or sell from then on.
            {isExpert && savedDiscount > 0 && (
              <> Send the <em>code</em> to someone about to buy from <em>you</em> — it takes {savedDiscount}%
              off your own price, so it wins the sale rather than paying you extra.</>
            )}
            {isExpert && savedDiscount === 0 && (
              <> You have no live coupon right now — add one above to start using it.</>
            )}
          </div>
        </div>
        </>
      )}

      {showEarnings && (
        <>
        {/* Earnings by channel */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 16 }}>
          <StatCard label="From Their Sales" val={formatGrouped(sellerRefTotal)} sub="People you referred, selling" color="var(--gb)" />
          <StatCard label="From Their Purchases" val={formatGrouped(buyerRefTotal)} sub="People you referred, buying" color="var(--teal)" />
          <StatCard label="From Your Coupon" val={formatGrouped(couponTotal)} sub="Your code used at checkout" color="var(--gl)" />
        </div>

        <div className="grid-3" style={{ gap: 16, marginBottom: 24 }}>
          <StatCard label="Total Affiliate Earnings" val={formatMoney(total, user)} sub="All commissions earned" color="var(--teal)" icon={<DollarSign size={18} color="var(--teal)" />} />
          <StatCard label="Pending Payout" val={formatMoney(pending, user)} sub="Ready to withdraw" color="var(--gb)" icon={<Clock size={18} color="var(--gb)" />} />
          <StatCard label="Total Withdrawn" val={formatMoney(withdrawn, user)} sub="Already paid out" color="var(--gd)" icon={<CheckCircle size={18} color="var(--gd)" />} />
        </div>

        {isExpert && (
          <div style={{
            marginBottom: 24, padding: '14px 18px', borderRadius: 10,
            background: 'rgba(26,184,160,0.04)', border: '1.5px solid rgba(26,184,160,0.12)',
            fontSize: '0.82rem', color: 'var(--sl)',
          }}>
            <strong style={{ color: 'var(--teal)' }}>Note:</strong> these are affiliate commissions only.
            Your 70% as the seller is tracked separately and never mixed in here — see Earnings under Selling.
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
                ? `${formatMoney(pending, user)} ready for withdrawal`
                : `${formatMoney(pending, user)} pending — ${formatMoney(Math.max(0, MIN_PAYOUT - pending), user)} more needed`}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--mu)' }}>
              {openRequest
                ? `A payout of ${formatMoney(openRequest.amount || 0, user)} is ${(PAYOUT_STATUS_LABEL[openRequest.status] || 'in progress').toLowerCase()}.`
                : `Payouts process every 2 weeks on Fridays. Min. ${formatMoney(MIN_PAYOUT, user)}.`}
            </div>
          </div>
          <button onClick={handleRequestPayout} disabled={!!openRequest || pending < MIN_PAYOUT}
            style={{
              padding: '10px 20px',
              background: openRequest ? 'rgba(0,0,0,0.05)' : pending >= MIN_PAYOUT ? 'var(--teal)' : 'rgba(0,0,0,0.05)',
              color: openRequest || pending < MIN_PAYOUT ? 'var(--mu)' : '#fff',
              borderRadius: 8, fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem',
              cursor: pending >= MIN_PAYOUT && !openRequest ? 'pointer' : 'not-allowed',
              flexShrink: 0,
            }}>
            {openRequest ? '✓ Requested' : 'Request Payout'}
          </button>
        </div>

        {payoutModalOpen && (
          <PayoutRequestModal
            amountLabel={formatMoney(pending, user)}
            initialDetails={lastPayoutDetails(requests)}
            onClose={() => setPayoutModalOpen(false)}
            notify={notify}
          />
        )}

        </>
      )}

      {showHistory && (
        <>
        {/* People referred — the lifetime source, both directions */}
        <Collapsible
          id="referred" defaultOpen
          title="People You Referred"
          count={referredUsers.length}
          sub="Joined through your link — you earn 7.5% of everything they buy or sell, for life"
          action={(
            <button onClick={() => setShowInvite(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', background: 'var(--teal)', color: '#fff', borderRadius: 8, fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', flexShrink: 0 }}>
              <Plus size={14} /> Invite Someone
            </button>
          )}
        >
          {referredUsers.length > 0 ? (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>Person</th><th>Joined As</th><th>Joined</th><th>Earned You</th></tr>
                </thead>
                <tbody>
                  {referredUsers.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <User size={14} color="var(--teal)" />
                          </div>
                          <span style={{ fontWeight: 600, color: 'var(--ch)' }}>{r.name || r.email || 'Referred user'}</span>
                        </div>
                      </td>
                      <td>
                        <span style={{
                          padding: '3px 10px', borderRadius: 100, fontSize: '0.72rem', fontWeight: 600,
                          background: r.isExpert ? 'rgba(255,155,81,0.1)' : 'rgba(26,184,160,0.1)',
                          color: r.isExpert ? 'var(--gl)' : 'var(--teal)',
                        }}>
                          {r.isExpert ? 'Expert' : 'Client'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--mu)' }}>{r.createdAt ? new Date(r.createdAt).toLocaleDateString() : ''}</td>
                      <td style={{ fontWeight: 700, color: 'var(--teal)' }}>{formatCents(earningsByReferee[r.id]?.amount || 0, earningsByReferee[r.id]?.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<Users size={22} color="var(--teal)" />}
              tint="rgba(26,184,160,0.08)"
              title="Nobody referred yet"
              body="Share your referral link — whoever signs up through it earns you 7.5% for life."
            />
          )}
        </Collapsible>

        {/* Buyers who used the coupon at checkout — per-sale commissions */}
        <Collapsible
          id="redemptions" defaultOpen
          title="Coupon Redemptions"
          count={couponBuyers.length}
          sub="Buyers who entered your code at checkout. Historical only — a coupon no longer pays a separate commission, since the code is yours and the sale is already yours."
        >
          {couponBuyers.length > 0 ? (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>Buyer</th><th>Purchases</th><th>Last Purchase</th><th>You Earned</th></tr>
                </thead>
                <tbody>
                  {couponBuyers.map((b) => (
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
                      <td style={{ fontWeight: 700, color: 'var(--gl)' }}>{formatCents(b.earned, b.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<Copy size={22} color="var(--gl)" />}
              tint="rgba(255,155,81,0.08)"
              title="No coupon redemptions yet"
              body="Buyers who use your code at checkout will appear here."
            />
          )}
        </Collapsible>

        {/* Commission history */}
        <Collapsible id="history" defaultOpen title="Commission History" count={history.length}>
          {history.length > 0 ? (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>Date</th><th>Sale</th><th>Why You Earned</th><th>Amount</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {/* One row per SALE, not per channel — a sale that paid this user
                      through two channels shows both badges and one combined
                      amount, rather than appearing twice. */}
                  {history.slice(0, 20).map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 500 }}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}</td>
                      <td style={{ color: 'var(--sl)', textTransform: 'capitalize' }}>
                        {c.saleType || 'sale'}
                        {c.listAmount ? <span style={{ color: 'var(--mu)' }}> · {formatCents(c.listAmount, c.currency)}</span> : null}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {(c.channels || []).map((ch) => (
                            <span key={ch.key} title={ch.blurb} style={{
                              padding: '3px 10px', borderRadius: 100, fontSize: '0.7rem', fontWeight: 600,
                              background: ch.key === 'couponOwner' ? 'rgba(255,155,81,0.1)' : 'rgba(84,119,146,0.1)',
                              color: ch.key === 'couponOwner' ? 'var(--gl)' : 'var(--gb)',
                            }}>
                              {ch.label}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--teal)' }}>+{formatCents(c.amount || 0, c.currency)}</td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 100, fontSize: '0.72rem', fontWeight: 600, background: c.status === 'paid' ? 'rgba(26,184,160,0.1)' : 'rgba(255,155,81,0.08)', color: c.status === 'paid' ? 'var(--teal)' : 'var(--gb)' }}>
                          {c.status === 'paid' ? '✓' : '○'} {c.status || 'pending'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<DollarSign size={22} color="var(--teal)" />}
              tint="rgba(26,184,160,0.08)"
              title="No commissions yet"
              body="Share your referral code to start earning."
            />
          )}
        </Collapsible>

        </>
      )}

    </div>
  );
}

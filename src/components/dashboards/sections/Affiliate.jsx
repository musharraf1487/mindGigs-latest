import React, { useState, useEffect, useRef } from 'react';
import { Users, DollarSign, Copy, Mail, Plus, Lightbulb, User, Link as LinkIcon, Clock, CheckCircle, Download, Printer } from 'lucide-react';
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
  discountCodeState,
  generateDiscountCode,
  MAX_DISCOUNT_PERCENT,
  DISCOUNT_CODE_LIFETIME_DAYS,
} from '../../../services/affiliateService';
import { buildReferralLink, buildProfileReferralLink } from '../../../services/referralService';
import { generateQRCodeSVG, downloadQRCode } from '../../../utils/qrCode';
import { AffiliateProgramDisabled } from './AffiliateProgramGate';
import { formatMoney, formatGrouped, formatCents, currencyOf, groupByCurrency } from '../../../utils/currency';
import { downloadWorkbook, todayStamp } from '../../../utils/excel';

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

export function Affiliate({ user, notify }) {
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
  const [payoutRequested, setPayoutRequested] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [qrLoading, setQrLoading] = useState(true);

  const uid = currentUser?.uid;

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

  // ── The expert's own discount rate ──────────────────────────────────────────
  // Held as a string so the input can be emptied mid-edit without snapping to 0,
  // and saved separately from everything else on this screen: it changes what
  // buyers pay and what the expert keeps, so it shouldn't ride along with an
  // unrelated save.
  const savedDiscount = discountPercentOf(user);
  const codeState = discountCodeState(user);
  const [discountInput, setDiscountInput] = useState(String(savedDiscount));
  const [expiryInput, setExpiryInput] = useState(user?.discountExpiresAt || '');
  const [maxInput, setMaxInput] = useState(
    user?.discountMaxRedemptions ? String(user.discountMaxRedemptions) : ''
  );
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [reissuing, setReissuing] = useState(false);

  useEffect(() => {
    setDiscountInput(String(discountPercentOf(user)));
    setExpiryInput(user?.discountExpiresAt || '');
    setMaxInput(user?.discountMaxRedemptions ? String(user.discountMaxRedemptions) : '');
  }, [user?.discountPercent, user?.discountExpiresAt, user?.discountMaxRedemptions]);

  const parsedDiscount = Math.min(Math.max(Math.round(Number(discountInput) || 0), 0), MAX_DISCOUNT_PERCENT);
  const parsedMax = Math.max(0, Math.floor(Number(maxInput) || 0));
  const discountDirty =
    String(parsedDiscount) !== String(savedDiscount) ||
    (expiryInput || '') !== (user?.discountExpiresAt || '') ||
    parsedMax !== (Number(user?.discountMaxRedemptions) || 0);

  /**
   * Issue a fresh code. Also the reset point for the redemption counter — that
   * is what makes the cap per-code rather than lifetime.
   *
   * `silent` is the lazy-rotation path: a code past its 15 days is dead
   * server-side already, so the dashboard quietly mints the replacement on view
   * rather than showing the expert a code that would be rejected at checkout.
   */
  const issueDiscountCode = async ({ silent = false } = {}) => {
    if (!uid) return;
    if (!silent) setReissuing(true);
    try {
      await updateDoc(doc(db, 'users', uid), {
        discountCode: generateDiscountCode(),
        discountCodeIssuedAt: new Date().toISOString(),
        discountRedemptions: 0,
      });
      await refreshUserData?.();
      if (!silent) notify?.('New code issued. The previous one no longer works.', 'success');
    } catch (err) {
      console.error('Failed to issue discount code:', err);
      if (!silent) notify?.('Could not issue a new code. Please try again.', 'error');
    } finally {
      if (!silent) setReissuing(false);
    }
  };

  // Lazy rotation. The 15-day life is enforced at checkout regardless of
  // whether this ever runs — this only spares the expert from staring at a code
  // that is already dead. Guarded by a ref so a re-render mid-write can't fire
  // a second issue and burn through codes.
  const autoIssuedRef = useRef(false);
  useEffect(() => {
    if (!isExpert || !uid || autoIssuedRef.current) return;
    // Only when there is a discount to give — no point minting codes for an
    // expert who has never switched the feature on.
    if (savedDiscount <= 0) return;
    if (codeState.code && !codeState.stale) return;
    autoIssuedRef.current = true;
    issueDiscountCode({ silent: true });
  }, [isExpert, uid, savedDiscount, codeState.code, codeState.stale]);

  const handleSaveDiscount = async () => {
    if (!uid) return;
    if (discountInput.trim() !== '' && !Number.isFinite(Number(discountInput))) {
      notify?.('Enter a whole number between 0 and ' + MAX_DISCOUNT_PERCENT + '.', 'warn');
      return;
    }
    if (expiryInput && Number.isNaN(Date.parse(expiryInput))) {
      notify?.('That expiry date is not valid.', 'warn');
      return;
    }
    setSavingDiscount(true);
    try {
      const updates = {
        discountPercent: parsedDiscount,
        // '' clears it — an empty date field means "no end date", not today.
        discountExpiresAt: expiryInput || null,
        // 0 means unlimited, which is also what an empty field means.
        discountMaxRedemptions: parsedMax,
      };
      // Switching the discount on for the first time needs a code to switch on.
      if (parsedDiscount > 0 && (!codeState.code || codeState.stale)) {
        updates.discountCode = generateDiscountCode();
        updates.discountCodeIssuedAt = new Date().toISOString();
        updates.discountRedemptions = 0;
      }
      await updateDoc(doc(db, 'users', uid), updates);
      // The server re-reads all of this on every checkout, so it's live
      // immediately — a code already shared picks up the new terms on next use.
      await refreshUserData?.();
      notify?.(
        parsedDiscount > 0
          ? `Your coupon now gives ${parsedDiscount}% off.`
          : 'Your coupon is now inactive — it gives no discount.',
        'success',
      );
    } catch (err) {
      console.error('Failed to save discount:', err);
      notify?.('Could not save your discount. Please try again.', 'error');
    } finally {
      setSavingDiscount(false);
    }
  };

  // Deliberately the bare profile URL, not profileLink — no ?ref= needed, since
  // landing on the profile is what sets the referral now. Keyed on the SAVED
  // handle, so renaming in Settings regenerates it on the next render.
  useEffect(() => {
    if (!handle) { setQrDataUrl(null); setQrLoading(false); return; }
    let cancelled = false;
    setQrLoading(true);
    generateQRCodeSVG(`https://mindgigs.com/${handle}`, 280)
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
          ['Referral link', referralLink || '', ''],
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

  const handleRequestPayout = async () => {
    if (pending < MIN_PAYOUT) return notify?.(`Minimum payout is ${formatMoney(MIN_PAYOUT, user)}. You have ${formatMoney(pending, user)} pending.`, 'warn');
    if (payoutRequested || !uid) return;
    setRequesting(true);
    try {
      await addDoc(collection(db, 'payoutRequests'), {
        affiliateId: uid,
        affiliateName: user?.name || '',
        affiliateEmail: user?.email || currentUser?.email || '',
        amount: pending,
        // See the matching note in expert/sections/Earnings.jsx.
        currency: currencyOf(user).code,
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

      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>Affiliate & Referrals</h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>
            One referral identity for your whole account — it works the same whether you're buying or selling.
          </p>
        </div>
        {/* Every table on this screen, as one .xlsx with a sheet each. */}
        <button
          className="btn btn-gh btn-sm"
          onClick={handleExportExcel}
          disabled={exportRows === 0}
          title={exportRows === 0 ? 'Nothing to export yet' : 'Download your referrals, redemptions and commissions as an Excel workbook'}
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
        >
          <Download size={14} /> Export Excel
        </button>
      </div>

      {/* The two instruments, side by side. Keeping them visually separate is
          the point: people conflate "my link" and "my code" constantly, and
          they do completely different things. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16, marginBottom: 24 }}>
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
          <CopyRow
            label="Your Link"
            value={referralLink}
            placeholder="Not assigned yet"
            mono={false}
            buttonLabel="Copy"
            icon={<LinkIcon size={15} />}
            hint="Their signup form fills in automatically — nothing to type or remember."
            onCopy={() => copy(referralLink, 'Referral link')}
          />
          {isExpert && profileLink && (
            <div style={{ marginTop: 14 }}>
              <CopyRow
                label="Your Profile Link (does the same thing)"
                value={profileLink}
                mono={false}
                buttonLabel="Copy"
                icon={<LinkIcon size={15} />}
                hint="Opens your public profile and still attributes anyone who signs up from it."
                onCopy={() => copy(profileLink, 'Profile link')}
              />
            </div>
          )}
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
              <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Coupon Code</span>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--mu)', marginBottom: 16 }}>
              Share it for people to use <strong>at checkout</strong> on <strong>your</strong> sessions,
              products and subscriptions. You choose the discount, and it comes off your own price
              before your 70% is worked out — so a bigger discount means a smaller cut.
            </p>

            {/* Terms. Saved together and separately from the profile form, so
                changing them is one deliberate action — they move money. */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                    Discount
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      className="input"
                      type="number" min="0" max={MAX_DISCOUNT_PERCENT} step="1"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      style={{ width: '100%', paddingRight: 34 }}
                    />
                    <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', fontWeight: 700, pointerEvents: 'none' }}>%</span>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                    Expires on
                  </div>
                  <input
                    className="input"
                    type="date"
                    value={expiryInput}
                    onChange={(e) => setExpiryInput(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                    Max uses
                  </div>
                  <input
                    className="input"
                    type="number" min="0" step="1"
                    value={maxInput}
                    onChange={(e) => setMaxInput(e.target.value)}
                    placeholder="Unlimited"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                <button
                  className="btn btn-gr"
                  style={{ padding: '12px 20px' }}
                  disabled={savingDiscount || !discountDirty}
                  onClick={handleSaveDiscount}
                >
                  {savingDiscount ? 'Saving…' : 'Save'}
                </button>
                <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>
                  Leave the date and max blank for no end date and unlimited uses.
                </span>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 12 }}>
                {savedDiscount > 0 ? (
                  <>
                    On a {formatMoney(100, user)} sale your buyer pays{' '}
                    <strong>{formatMoney(100 - savedDiscount, user)}</strong> and you keep{' '}
                    <strong>{formatMoney((100 - savedDiscount) * 0.7, user)}</strong>.
                  </>
                ) : (
                  <>Set to 0 — your code is inactive and gives no discount. Max {MAX_DISCOUNT_PERCENT}%.</>
                )}
              </div>
            </div>

            {/* The rotating code. NOT the referral code above — that one is
                permanent and carries attribution; this one only discounts, and
                is replaced every DISCOUNT_CODE_LIFETIME_DAYS days. */}
            <CopyRow
              label={`Your Discount Code${codeState.active ? ` — ${codeState.daysLeft} day${codeState.daysLeft === 1 ? '' : 's'} left` : ''}`}
              value={codeState.active ? codeState.code : ''}
              placeholder={
                savedDiscount <= 0 ? 'Set a discount above to activate' :
                codeState.reason === 'capped' ? 'All uses redeemed — issue a new code' :
                codeState.reason === 'expired' ? 'Past your end date — clear or extend it above' :
                'Issuing…'
              }
              hint={`Works only on your own offers, and only for ${DISCOUNT_CODE_LIFETIME_DAYS} days — a new one replaces it automatically, and the old one stops working the moment it does.`}
              onCopy={() => copy(codeState.code, 'Discount code')}
            />

            <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
              <button
                className="btn btn-gh btn-sm"
                onClick={() => issueDiscountCode()}
                disabled={reissuing || savedDiscount <= 0}
                title="Retire the current code and issue a replacement now"
              >
                {reissuing ? 'Issuing…' : 'Issue a new code now'}
              </button>
              <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>
                {codeState.maxRedemptions > 0
                  ? `${codeState.redemptions} of ${codeState.maxRedemptions} uses on this code`
                  : `${codeState.redemptions} use${codeState.redemptions === 1 ? '' : 's'} on this code`}
                {codeState.maxRedemptions > 0 && codeState.remaining === 0 && ' — limit reached'}
              </span>
            </div>

            {!codeState.active && savedDiscount > 0 && codeState.reason === 'expired' && (
              <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 8, background: 'rgba(232,68,68,0.07)', border: '1px solid rgba(232,68,68,0.18)', fontSize: '0.75rem', color: 'var(--gd)' }}>
                Your end date has passed, so the code is inactive. Change or clear the date above to
                bring it back.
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
              ? `${formatMoney(pending, user)} ready for withdrawal`
              : `${formatMoney(pending, user)} pending — ${formatMoney(Math.max(0, MIN_PAYOUT - pending), user)} more needed`}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--mu)' }}>
            {payoutRequested
              ? 'Payout request submitted. Processing within 2 business days.'
              : `Payouts process every 2 weeks on Fridays. Min. ${formatMoney(MIN_PAYOUT, user)}.`}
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

      {/* People referred — the lifetime source, both directions */}
      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
              People You Referred <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}>({referredUsers.length})</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>
              Joined through your link — you earn 7.5% of everything they buy or sell, for life
            </div>
          </div>
          <button onClick={() => setShowInvite(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', background: 'var(--teal)', color: '#fff', borderRadius: 8, fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', flexShrink: 0 }}>
            <Plus size={14} /> Invite Someone
          </button>
        </div>
        {referredUsers.length > 0 ? (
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
        ) : (
          <EmptyState
            icon={<Users size={22} color="var(--teal)" />}
            tint="rgba(26,184,160,0.08)"
            title="Nobody referred yet"
            body="Share your referral link — whoever signs up through it earns you 7.5% for life."
          />
        )}
      </div>

      {/* Buyers who used the coupon at checkout — per-sale commissions */}
      <div className="table-wrap" style={{ marginTop: 20 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
            Coupon Redemptions <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: '0.82rem' }}>({couponBuyers.length})</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>
            Buyers who entered your code at checkout. Historical only — a coupon no longer pays a
            separate commission, since the code is yours and the sale is already yours.
          </div>
        </div>
        {couponBuyers.length > 0 ? (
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
        ) : (
          <EmptyState
            icon={<Copy size={22} color="var(--gl)" />}
            tint="rgba(255,155,81,0.08)"
            title="No coupon redemptions yet"
            body="Buyers who use your code at checkout will appear here."
          />
        )}
      </div>

      {/* Commission history */}
      <div className="table-wrap" style={{ marginTop: 20 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Commission History</div>
        </div>
        {history.length > 0 ? (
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
          <strong style={{ color: 'var(--teal)' }}>Which one to share?</strong> Send the <em>link</em> to
          someone who hasn't joined yet — it ties them to you permanently, and pays you 7.5% of
          everything they buy or sell from then on.
          {isExpert && savedDiscount > 0 && (
            <> Send the <em>code</em> to someone about to buy from <em>you</em> — it takes {savedDiscount}%
            off your own price, so it wins the sale rather than paying you extra.</>
          )}
          {isExpert && savedDiscount === 0 && (
            <> Your coupon is currently inactive — set a discount above to start using it.</>
          )}
        </div>
      </div>
    </div>
  );
}

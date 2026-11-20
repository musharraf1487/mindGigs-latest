/**
 * affiliateService.js
 * Read/write helpers for the referral + commission model.
 *
 * TWO INSTRUMENTS, different jobs — the distinction this whole file rests on:
 *
 *   REFERRAL LINK  — identity, used at SIGNUP. Writes users.referredById once,
 *                    for life. That referrer earns 7.5% of everything the
 *                    referred account ever buys OR sells. EVERY account has one.
 *   COUPON CODE    — a discount, used at CHECKOUT, and EXPERTS ONLY. The expert
 *                    sets the percentage themselves and funds it out of their
 *                    own cut, so it only applies to their OWN items.
 *
 * A buyer's generated code still exists and still works as the token in their
 * referral link — it just never discounts anything at checkout.
 *
 * An expert's coupon code can be either of two things, and both resolve:
 *   • their generated 6-char code in `affiliateCodes`
 *   • their `handle` — a vanity URL that doubles as a coupon
 *
 * Two earnings buckets on every user doc, never mixed:
 *   sellingEarnings   — this user's cut as the SELLER.
 *   affiliateEarnings — everything earned for bringing in a sale (either
 *                       lifetime channel, or their coupon), never touched by
 *                       their own direct sales.
 *
 * The actual split math lives server-side in functions/index.js
 * (processCommissionSplit / resolveCouponCode) — including the margin warning
 * about fully-stacked sales. This file only mints/looks up codes and reads back
 * the resulting commissions for the dashboards.
 */

import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { isHandleAvailable } from './handleService';

/**
 * Ceiling on an expert's self-set discount. Mirrors MAX_DISCOUNT_PERCENT in
 * functions/index.js — KEEP IN SYNC. 100% is allowed: it's a deliberate free
 * giveaway, fulfilled server-side via a $0 Stripe session (see createCheckoutSession).
 */
export const MAX_DISCOUNT_PERCENT = 100;

/** How many coupons one expert may hold. A guard rail, not a product limit. */
export const MAX_COUPONS = 20;

/**
 * The 15-day life the single pre-list `discountCode` was issued under. Applied
 * ONLY to that legacy shape — see expertCoupons(). Coupons in `discountCodes`
 * have no automatic expiry at all.
 */
const LEGACY_CODE_LIFETIME_MS = 15 * 24 * 60 * 60 * 1000;

/**
 * ── The two kinds of code, and why they are two ──────────────────────────────
 *
 *   users.couponCode     PERMANENT, one per account. The referral identity —
 *                        the ?a= token in every link they share, and what
 *                        sets referredById at signup. It must never change:
 *                        attribution is for life, and rotating it would kill
 *                        every link already shared.
 *
 *   users.discountCodes  A LIST, experts only. Checkout discounts and nothing
 *                        else: they expire, they can be deleted, and they grant
 *                        no attribution.
 *
 * Conflating them is what the split fixed. An expert's `handle` still resolves
 * as a REFERRAL code (their profile link uses it) but is deliberately NOT a
 * discount code.
 *
 * Each entry:
 *   { code, discountType, percent, amountCents, expiresAt|null,
 *     maxRedemptions, redemptions, createdAt }
 *
 * `discountType` is 'percent' (the default, and the only kind that existed
 * before) or 'amount'. A percent coupon reads `percent`; an amount coupon reads
 * `amountCents` — a flat sum in the ITEM's own currency, taken off whatever the
 * buyer is charged in with no conversion. An entry missing `discountType` is a
 * percent coupon, so every coupon written before this field existed keeps working.
 *
 * The expert names the code themselves ("SUMMER20"), which is the whole point
 * of holding more than one — a per-campaign code you can read in a caption and
 * retire on its own. Codes need no global registry and no cross-account
 * uniqueness: one is only ever checked against the seller of the item being
 * bought, so two experts holding "SUMMER20" is harmless. Uniqueness is enforced
 * WITHIN one expert's list, where a duplicate would be genuinely ambiguous.
 */

/** Uppercased, whitespace-free, punctuation-free. The stored form of a code. */
export function normalizeDiscountCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

/** Clamps a percent to a whole number inside [0, MAX_DISCOUNT_PERCENT]. */
function clampPercent(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n), MAX_DISCOUNT_PERCENT);
}

/**
 * Clamps a fixed-amount discount to whole minor units (cents), never negative.
 *
 * There is NO upper cap here the way there is for a percent: a flat amount only
 * ever discounts a given item down to zero (couponDiscountCents floors it at the
 * list price), so an amount larger than the item simply makes that item free.
 * The amount is denominated in the ITEM's own currency — the same flat number is
 * taken off whatever currency the buyer is charged in, never converted.
 */
function clampAmountCents(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

/** Normalises the stored discount kind. Anything but 'amount' means percent. */
export function normalizeDiscountType(raw) {
  return raw === 'amount' ? 'amount' : 'percent';
}

/**
 * An expert's coupons, normalized, from either storage shape.
 *
 * Falls back to the pre-list fields (`discountCode` + the `discount*` scalars)
 * when there's no array yet, so an expert who hasn't touched the new screen
 * keeps the exact code they've already shared. The first save from the coupons
 * UI writes the array and clears the legacy fields, and this stops looking at
 * them from then on.
 */
export function expertCoupons(user) {
  const list = Array.isArray(user?.discountCodes) ? user.discountCodes : null;
  if (list) {
    return list
      .filter((c) => c && c.code)
      .map((c) => ({
        code: normalizeDiscountCode(c.code),
        discountType: normalizeDiscountType(c.discountType),
        percent: clampPercent(c.percent),
        amountCents: clampAmountCents(c.amountCents),
        expiresAt: c.expiresAt || null,
        maxRedemptions: Math.max(0, Math.floor(Number(c.maxRedemptions) || 0)),
        redemptions: Math.max(0, Math.floor(Number(c.redemptions) || 0)),
        createdAt: c.createdAt || null,
      }));
  }
  if (!user?.discountCode) return [];
  // A pre-list code keeps the rules it was issued under. Rotation is gone for
  // coupons the expert names and manages, but applying that retroactively would
  // RESURRECT an old generated code that has been dead for weeks — one its
  // owner has every reason to believe is no longer working.
  const issuedAtMs = user.discountCodeIssuedAt ? Date.parse(user.discountCodeIssuedAt) : NaN;
  if (!Number.isFinite(issuedAtMs) || Date.now() >= issuedAtMs + LEGACY_CODE_LIFETIME_MS) return [];
  return [{
    code: normalizeDiscountCode(user.discountCode),
    // The pre-list code only ever carried a percent — there was no amount kind.
    discountType: 'percent',
    percent: clampPercent(user.discountPercent),
    amountCents: 0,
    expiresAt: user.discountExpiresAt || null,
    maxRedemptions: Math.max(0, Math.floor(Number(user.discountMaxRedemptions) || 0)),
    redemptions: Math.max(0, Math.floor(Number(user.discountRedemptions) || 0)),
    createdAt: user.discountCodeIssuedAt || null,
  }];
}

/**
 * Whether one coupon is usable right now, and why not if it isn't. The single
 * source of truth for that question on the client, mirrored server-side in
 * functions/index.js — that copy decides the actual charge, this one decides
 * what the buyer is told. Keep the two in step.
 *
 * Both switches are computed from the clock and the counter rather than a
 * stored flag, so a doc nobody has touched can never report a dead code as
 * live. There is deliberately no automatic rotation any more: a code the expert
 * named and put in a caption shouldn't stop working on a timer they never set.
 *
 * @param {object} coupon  one entry from expertCoupons()
 * @param {number} now     ms epoch, injectable for tests
 */
export function couponState(coupon, now = Date.now()) {
  const discountType = normalizeDiscountType(coupon?.discountType);
  const percent = clampPercent(coupon?.percent);
  const amountCents = clampAmountCents(coupon?.amountCents);
  const maxRedemptions = Math.max(0, Math.floor(Number(coupon?.maxRedemptions) || 0));
  const redemptions = Math.max(0, Math.floor(Number(coupon?.redemptions) || 0));

  // A plain YYYY-MM-DD read as end-of-day, so "expires 5 Aug" includes all of
  // the 5th.
  const endsAtMs = coupon?.expiresAt ? Date.parse(`${coupon.expiresAt}T23:59:59`) : NaN;
  const dateExpired = Number.isFinite(endsAtMs) && now > endsAtMs;
  const capped = maxRedemptions > 0 && redemptions >= maxRedemptions;

  // "Offers nothing" is measured against whichever knob this coupon actually
  // uses: a 0% percent coupon and a $0 amount coupon are both dead.
  const noDiscount = discountType === 'amount' ? amountCents <= 0 : percent <= 0;

  let reason = 'ok';
  if (noDiscount) reason = 'no-discount';
  else if (dateExpired) reason = 'expired';
  else if (capped) reason = 'capped';

  return {
    ...coupon,
    discountType,
    percent,
    amountCents,
    redemptions,
    maxRedemptions,
    active: reason === 'ok',
    reason,
    dateExpired,
    capped,
    remaining: maxRedemptions > 0 ? Math.max(0, maxRedemptions - redemptions) : null,
  };
}

/** Every coupon with its state attached, in the order the expert added them. */
export function expertCouponStates(user, now = Date.now()) {
  return expertCoupons(user).map((c) => couponState(c, now));
}

/**
 * The best discount this expert is currently advertising, as a whole percent.
 *
 * With several coupons live at once, "their discount" is the biggest one a
 * buyer could actually get — that's what the "up to N% off" hints on the
 * profile and booking flow mean. 0 when nothing is live.
 */
export function discountPercentOf(expert, now = Date.now()) {
  const active = expertCouponStates(expert, now).filter((c) => c.active);
  return active.reduce((best, c) => Math.max(best, c.percent), 0);
}

/** The expert's coupon matching a typed string, or null. Case-insensitive. */
export function findDiscountCoupon(expert, typed) {
  const wanted = normalizeDiscountCode(typed);
  if (!wanted) return null;
  return expertCoupons(expert).find((c) => c.code === wanted) || null;
}

/** Does this typed string match ANY of the expert's discount codes? */
export function matchesDiscountCode(expert, typed) {
  return Boolean(findDiscountCoupon(expert, typed));
}

/**
 * What to tell the buyer about a rejected code. One map so BookingFlow and the
 * PublicProfile order modal can't drift, and so a new rejection reason can't be
 * added server-side without an obvious place to describe it.
 *
 * Returns null for states that need no message ('empty', 'valid', 'checking').
 */
export function couponRejectionMessage(status) {
  switch (status) {
    case 'invalid':     return 'We don’t recognise that code.';
    case 'self':        return 'That’s your own code — you can’t use it on your own purchases.';
    case 'not-seller':  return 'That code belongs to a different expert — it only works on their own offers.';
    case 'no-discount': return 'That code isn’t offering a discount right now.';
    // 'stale' is retired with the old 15-day rotation, but a checkout in flight
    // against the previous build can still come back with it.
    case 'stale':       return 'That code has expired. Ask them for their current one.';
    case 'expired':     return 'That offer has ended.';
    case 'capped':      return 'That code has been fully redeemed.';
    default:            return null;
  }
}

/**
 * What a coupon takes off a list price, in cents.
 *
 * `discount` is either a coupon-shaped descriptor ({ discountType, percent,
 * amountCents }) or — for older callers — a bare percent number. A fixed amount
 * is floored at the list price, so it can zero an item but never drive the
 * charge negative, and it is applied as-is in the item's own currency.
 */
export function couponDiscountCents(listCents, discount) {
  const list = Math.max(0, Number(listCents) || 0);
  if (discount && typeof discount === 'object') {
    if (normalizeDiscountType(discount.discountType) === 'amount') {
      return Math.min(clampAmountCents(discount.amountCents), list);
    }
    const pct = Math.min(Math.max(Number(discount.percent) || 0, 0), MAX_DISCOUNT_PERCENT);
    return Math.round(list * (pct / 100));
  }
  const pct = Math.min(Math.max(Number(discount) || 0, 0), MAX_DISCOUNT_PERCENT);
  return Math.round(list * (pct / 100));
}

/**
 * Can this buyer use this coupon code against THIS seller's item?
 *
 * Mirrors validateCheckoutCoupon() in functions/index.js — that's the
 * authoritative copy (it decides both the charge and the commission), this one
 * exists to give an accurate message before the buyer reaches Stripe.
 *
 * `sellerId` is required now. The discount comes out of the seller's own cut,
 * so a code only works on goods belonging to whoever owns it; anyone else's
 * code would be spending money its owner never offered.
 *
 * @returns {Promise<{status, ownerId, discountType, discountPercent, discountAmountCents}>}
 *   status: 'empty' | 'valid' | 'invalid' | 'self' | 'not-seller' | 'no-discount'
 */
export async function validateCoupon(code, buyerUid, sellerId) {
  const trimmed = (code || '').trim();
  const fail = (status) => ({ status, ownerId: null, discountType: 'percent', discountPercent: 0, discountAmountCents: 0 });

  if (!trimmed) return fail('empty');
  // No seller means nothing to discount — a code is always against someone's
  // goods now, so there is no such thing as validating one in the abstract.
  if (!sellerId) return fail('not-seller');
  if (buyerUid && sellerId === buyerUid) return fail('self');

  // One read, no registry lookup: a discount code is only ever valid against
  // its own owner's items, and we already know who that is.
  const sellerSnap = await getDoc(doc(db, 'users', sellerId));
  if (!sellerSnap.exists()) return fail('invalid');
  const seller = sellerSnap.data();

  const coupon = findDiscountCoupon(seller, trimmed);
  if (!coupon) {
    // Distinguish "that's a real code, just not for this expert" from a typo,
    // so the buyer isn't sent hunting for a mistake they didn't make.
    const referral = await resolveCouponCode(trimmed).catch(() => null);
    return fail(referral ? 'not-seller' : 'invalid');
  }

  const state = couponState(coupon);
  if (!state.active) return fail(state.reason);

  return {
    status: 'valid',
    ownerId: sellerId,
    discountType: state.discountType,
    discountPercent: state.percent,
    discountAmountCents: state.amountCents,
  };
}

/**
 * The channels that can pay out on one sale.
 *
 * `couponOwner` is RETIRED — coupons are expert-only and only valid on their
 * owner's own items, so the owner is always the seller and is already paid as
 * one. It stays in this map because historical commission docs carry real
 * couponOwnerAmount values that the dashboards must still render; new docs
 * always write 0. Don't remove it until those docs are gone.
 */
export const COMMISSION_CHANNELS = {
  sellerReferrer: {
    key: 'sellerReferrer',
    idField: 'sellerReferrerId',
    amountField: 'sellerReferrerAmount',
    label: 'Lifetime — seller',
    blurb: 'You referred the seller, so you earn on every sale they make.',
  },
  buyerReferrer: {
    key: 'buyerReferrer',
    idField: 'buyerReferrerId',
    amountField: 'buyerReferrerAmount',
    label: 'Lifetime — buyer',
    blurb: 'You referred the buyer, so you earn on everything they purchase.',
  },
  couponOwner: {
    key: 'couponOwner',
    idField: 'couponOwnerId',
    amountField: 'couponOwnerAmount',
    label: 'Coupon used',
    blurb: 'Someone used your coupon code at checkout.',
  },
};

/**
 * Which channel earned `uid` money on a given commission doc, and how much.
 * A single person can occupy more than one channel on the same sale (they
 * referred both parties, say), so this returns every match.
 */
export function channelsForUser(commission, uid) {
  if (!commission || !uid) return [];
  return Object.values(COMMISSION_CHANNELS)
    .filter((ch) => commission[ch.idField] === uid && (commission[ch.amountField] || 0) > 0)
    .map((ch) => ({ ...ch, amount: commission[ch.amountField] || 0 }));
}

/** Total this user earned from one commission doc, across all channels. */
export function earnedFromCommission(commission, uid) {
  return channelsForUser(commission, uid).reduce((sum, ch) => sum + ch.amount, 0);
}

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateRandomCode() {
  let out = '';
  for (let i = 0; i < 6; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

/**
 * Mints a unique 6-char coupon code for a new affiliate and writes it to the
 * affiliateCodes collection (doc ID == the code). Also checked against the
 * `handles/` registry so a generated code can never collide with an existing
 * expert's handle (which is itself a valid coupon) — an ambiguous checkout
 * lookup would always resolve the affiliateCodes match first, silently
 * shadowing that expert's coupon.
 *
 * A same-code collision on affiliateCodes itself is rejected by Firestore
 * rules as an unauthorized "update" to an existing doc (no update rule
 * exists there), so that half of the race is retried safely by construction.
 */
export async function createAffiliateCoupon(uid, attempts = 10) {
  for (let i = 0; i < attempts; i++) {
    const code = generateRandomCode();
    const handleAvailable = await isHandleAvailable(code.toLowerCase(), null);
    if (!handleAvailable) continue; // collides with an existing expert handle — retry
    try {
      await setDoc(doc(db, 'affiliateCodes', code), {
        code,
        ownerId: uid,
        ownerRole: 'affiliate',
        createdAt: new Date().toISOString(),
      });
      return code;
    } catch (err) {
      if (i === attempts - 1) throw err;
    }
  }
  throw new Error('Could not generate a unique coupon code. Please try again.');
}

/**
 * Resolves a checkout/signup-time coupon code to its owner. Checks
 * affiliateCodes (uppercase match) first, then falls back to an expert's
 * handle (lowercase match). Mirrors the Admin SDK version in functions/index.js.
 * Returns { ownerId, ownerRole: 'affiliate' | 'expert' } or null.
 */
export async function resolveCouponCode(code) {
  if (!code) return null;
  const normalized = String(code).trim();
  if (!normalized) return null;

  const affSnap = await getDoc(doc(db, 'affiliateCodes', normalized.toUpperCase()));
  if (affSnap.exists()) {
    const d = affSnap.data();
    return { ownerId: d.ownerId, ownerRole: 'affiliate' };
  }

  // isExpert must be filtered here, not just checked after the fact —
  // Firestore Security Rules validate a *query* is provably safe from its own
  // where() clauses alone (it won't run the query and then discard results the
  // rules would deny). The public-read rule for users/{uid} allows
  // isExpert == true, so without this exact filter Firestore rejects the whole
  // query with permission-denied, even for documents that would otherwise match.
  //
  // `isExpert`, not `role`, since the single-login merge — a buyer who later
  // set up a seller profile keeps role:'client' forever, and their handle is a
  // perfectly valid coupon.
  //
  // The old `onboardingComplete == true` filter is deliberately gone. It was
  // meant to keep a coupon from resolving to a not-yet-public profile, but that
  // flag is only ever set by the wizard's final submit — an expert who skipped
  // the wizard and built their profile from the dashboard is live in the
  // directory (see the experts snapshot in src/App.jsx) yet had
  // `onboardingComplete: false` forever, so their handle silently failed to
  // resolve as a coupon. isExpert is the single source of truth for "is a live
  // seller" now, and it agrees with the directory by construction.
  const q = query(
    collection(db, 'users'),
    where('handle', '==', normalized.toLowerCase()),
    where('isExpert', '==', true),
    limit(1)
  );
  const snap = await getDocs(q);
  if (!snap.empty) {
    return { ownerId: snap.docs[0].id, ownerRole: 'expert' };
  }
  return null;
}

// ─── Referrals ──────────────────────────────────────────────────────────────

/**
 * Everyone who signed up through this user's referral link or code — the
 * lifetime commission source, paying on everything they buy AND sell.
 *
 * One query where there used to be two (getExpertReferrals /
 * getOnboardedExperts), because there is now one attribution field instead of
 * a seller-side and a buyer-side one.
 */
export async function getReferredUsers(uid) {
  const q = query(
    collection(db, 'users'),
    where('referredById', '==', uid),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Commissions where this user was the seller (sellerAmount / sellingEarnings). */
export async function getSellerCommissions(sellerId) {
  const q = query(
    collection(db, 'commissions'),
    where('sellerId', '==', sellerId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ─── Affiliate earnings, by channel ─────────────────────────────────────────

function commissionsWhere(field, uid) {
  return getDocs(query(
    collection(db, 'commissions'),
    where(field, '==', uid),
    orderBy('createdAt', 'desc')
  )).then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

/** Sales made by a seller this user referred (lifetime). */
export function getSellerReferrerCommissions(uid) {
  return commissionsWhere('sellerReferrerId', uid);
}

/** Purchases made by a buyer this user referred (lifetime). */
export function getBuyerReferrerCommissions(uid) {
  return commissionsWhere('buyerReferrerId', uid);
}

/** Sales where this user's coupon code was used at checkout (per sale). */
export function getCouponCommissions(uid) {
  return commissionsWhere('couponOwnerId', uid);
}

/**
 * Every commission this user earned from, across all three channels, newest
 * first and de-duplicated.
 *
 * The dedupe matters: one person can occupy several channels on the same sale
 * (they referred both parties, or referred the seller and their coupon was
 * used), which returns the same doc from more than one query. Summing the raw
 * concatenation would double-count their earnings — use earnedFromCommission()
 * on each doc to get what they actually made from it.
 */
export async function getAffiliateRoleCommissions(uid) {
  const [asSellerRef, asBuyerRef, asCoupon] = await Promise.all([
    getSellerReferrerCommissions(uid),
    getBuyerReferrerCommissions(uid),
    getCouponCommissions(uid),
  ]);
  const byId = new Map();
  for (const c of [...asSellerRef, ...asBuyerRef, ...asCoupon]) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// ─── Admin ──────────────────────────────────────────────────────────────────

export async function getAllCommissions() {
  const q = query(collection(db, 'commissions'), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

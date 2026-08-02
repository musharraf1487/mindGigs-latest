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

/** Ceiling on an expert's self-set discount. Mirrors MAX_DISCOUNT_PERCENT. */
export const MAX_DISCOUNT_PERCENT = 50;

/** How long a discount code lives before it must be reissued. */
export const DISCOUNT_CODE_LIFETIME_DAYS = 15;
const DISCOUNT_CODE_LIFETIME_MS = DISCOUNT_CODE_LIFETIME_DAYS * 24 * 60 * 60 * 1000;

/**
 * ── The two codes, and why they are two ──────────────────────────────────────
 *
 *   users.couponCode    PERMANENT. The referral identity — the ?ref= token in
 *                       every link they share, and what sets referredById at
 *                       signup. It must never change: attribution is for life,
 *                       and rotating it would kill every link already shared.
 *
 *   users.discountCode  ROTATING, 15 days. The checkout discount, and nothing
 *                       else. Expires, gets reissued, and grants no attribution.
 *
 * Conflating them is what the split fixed. An expert's `handle` still resolves
 * as a REFERRAL code (their profile link uses it) but is deliberately NOT a
 * discount code — a permanent alias would walk straight around the 15-day life.
 *
 * A discount code needs no global registry and no uniqueness: it is only ever
 * checked against the seller of the item being bought, so validation reads that
 * one user doc and compares. Two experts holding the same string is harmless.
 */
const DISCOUNT_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1

/** e.g. "SAVE-7QK2". Prefixed so it reads as a discount, not a referral code. */
export function generateDiscountCode() {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += DISCOUNT_CODE_CHARS[Math.floor(Math.random() * DISCOUNT_CODE_CHARS.length)];
  }
  return `SAVE-${out}`;
}

/** An expert's own discount rate as a whole percent, clamped and safe on any doc. */
export function discountPercentOf(expert) {
  const raw = Number(expert?.discountPercent);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(Math.round(raw), MAX_DISCOUNT_PERCENT);
}

/**
 * Everything about an expert's current discount code, from their user doc.
 *
 * The single source of truth for "is this coupon usable right now", shared by
 * the dashboard, the checkout pre-check and (mirrored) the server. Three
 * independent things can switch it off, and the reason matters because each
 * needs a different message:
 *
 *   rotation  — issued more than 15 days ago; reissue to fix
 *   expiry    — the expert set an end date and it has passed
 *   redeemed  — the per-code redemption cap is used up
 *
 * Everything is computed rather than stored, so a stale doc can never report a
 * code as live: the clock decides, not a flag someone forgot to flip.
 *
 * @param {object} expert  a user doc
 * @param {number} now     ms epoch, injectable for tests
 */
export function discountCodeState(expert, now = Date.now()) {
  const percent = discountPercentOf(expert);
  const code = expert?.discountCode || null;
  const issuedAtMs = expert?.discountCodeIssuedAt ? Date.parse(expert.discountCodeIssuedAt) : NaN;
  const hasIssue = Boolean(code) && Number.isFinite(issuedAtMs);

  const rotatesAtMs = hasIssue ? issuedAtMs + DISCOUNT_CODE_LIFETIME_MS : null;
  // Whole days remaining, rounded up — "expires in 1 day" should hold right up
  // to the moment it actually goes, not flip to 0 half a day early.
  const daysLeft = rotatesAtMs ? Math.max(0, Math.ceil((rotatesAtMs - now) / 86400000)) : 0;
  const stale = hasIssue ? now >= rotatesAtMs : true;

  // Optional hard end date the expert sets. Stored as a plain YYYY-MM-DD, read
  // as end-of-day so "expires 5 Aug" includes all of the 5th.
  const endsAtMs = expert?.discountExpiresAt
    ? Date.parse(`${expert.discountExpiresAt}T23:59:59`)
    : NaN;
  const dateExpired = Number.isFinite(endsAtMs) && now > endsAtMs;

  const maxRedemptions = Math.max(0, Math.floor(Number(expert?.discountMaxRedemptions) || 0));
  const redemptions = Math.max(0, Math.floor(Number(expert?.discountRedemptions) || 0));
  // Per-code, so rotation resets it — the counter is zeroed alongside a reissue.
  const capped = maxRedemptions > 0 && redemptions >= maxRedemptions;

  let reason = 'ok';
  if (percent <= 0) reason = 'no-discount';
  else if (!hasIssue) reason = 'not-issued';
  else if (stale) reason = 'stale';
  else if (dateExpired) reason = 'expired';
  else if (capped) reason = 'capped';

  return {
    code,
    percent,
    active: reason === 'ok',
    reason,
    daysLeft,
    rotatesAt: rotatesAtMs ? new Date(rotatesAtMs).toISOString() : null,
    stale,
    dateExpired,
    capped,
    redemptions,
    maxRedemptions,
    remaining: maxRedemptions > 0 ? Math.max(0, maxRedemptions - redemptions) : null,
  };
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
    case 'stale':       return 'That code has expired. Ask them for their current one — codes are reissued every ' + DISCOUNT_CODE_LIFETIME_DAYS + ' days.';
    case 'expired':     return 'That offer has ended.';
    case 'capped':      return 'That code has been fully redeemed.';
    default:            return null;
  }
}

/** Does this typed string match the expert's live discount code? Case-insensitive. */
export function matchesDiscountCode(expert, typed) {
  const a = String(expert?.discountCode || '').trim().toUpperCase();
  const b = String(typed || '').trim().toUpperCase();
  return Boolean(a) && a === b;
}

/** What a coupon takes off a list price, in cents, at the expert's own rate. */
export function couponDiscountCents(listCents, discountPercent) {
  const pct = Math.min(Math.max(Number(discountPercent) || 0, 0), MAX_DISCOUNT_PERCENT);
  return Math.round((listCents || 0) * (pct / 100));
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
 * @returns {Promise<{status, ownerId, discountPercent}>}
 *   status: 'empty' | 'valid' | 'invalid' | 'self' | 'not-seller' | 'no-discount'
 */
export async function validateCoupon(code, buyerUid, sellerId) {
  const trimmed = (code || '').trim();
  const fail = (status) => ({ status, ownerId: null, discountPercent: 0 });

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

  if (!matchesDiscountCode(seller, trimmed)) {
    // Distinguish "that's a real code, just not for this expert" from a typo,
    // so the buyer isn't sent hunting for a mistake they didn't make.
    const referral = await resolveCouponCode(trimmed).catch(() => null);
    return fail(referral ? 'not-seller' : 'invalid');
  }

  const state = discountCodeState(seller);
  if (!state.active) return fail(state.reason === 'not-issued' ? 'invalid' : state.reason);

  return { status: 'valid', ownerId: sellerId, discountPercent: state.percent };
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

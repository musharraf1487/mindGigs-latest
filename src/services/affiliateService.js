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

/** An expert's own discount rate as a whole percent, clamped and safe on any doc. */
export function discountPercentOf(expert) {
  const raw = Number(expert?.discountPercent);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(Math.round(raw), MAX_DISCOUNT_PERCENT);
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

  const resolved = await resolveCouponCode(trimmed);
  if (!resolved) return fail('invalid');
  if (buyerUid && resolved.ownerId === buyerUid) return fail('self');
  if (!sellerId || resolved.ownerId !== sellerId) return fail('not-seller');

  // Read the owner's live rate — an expert who hasn't set one, or has set it to
  // zero, has a code that resolves but discounts nothing.
  const ownerSnap = await getDoc(doc(db, 'users', resolved.ownerId));
  const discountPercent = discountPercentOf(ownerSnap.exists() ? ownerSnap.data() : null);
  if (discountPercent <= 0) return fail('no-discount');

  return { status: 'valid', ownerId: resolved.ownerId, discountPercent };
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

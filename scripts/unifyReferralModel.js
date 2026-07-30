/**
 * MindGigs – Unify the referral model
 * ===================================
 * Migration for the "one referral identity, three commission channels" rewrite.
 *
 * WHAT CHANGED
 * ------------
 * The referral LINK and the coupon CODE are now separate instruments:
 *
 *   LINK  — used at SIGNUP, writes users.referredById once, for life. That
 *           referrer earns 7.5% of everything the account buys OR sells.
 *   CODE  — used at CHECKOUT, gives the buyer 5% off (funded by the platform)
 *           and pays its owner 7.5% of the full pre-discount price.
 *
 * Attribution used to live in TWO expert-only fields, and the distinction they
 * drew stopped meaning anything once one account could both buy and sell:
 *
 *   onboardedByAffiliateId  →  referredById   (was: seller-side lifetime)
 *   referredByExpertId      →  referredById   (was: buyer-side, coupon-less)
 *
 * Commission docs likewise moved from a scenario number + two generic
 * "person" slots to three explicitly-named channels:
 *
 *   personAId / personAAmount  →  sellerReferrerId / sellerReferrerAmount
 *   personBId / personBAmount  →  buyerReferrerId  / buyerReferrerAmount
 *                    (new)     →  couponOwnerId    / couponOwnerAmount
 *
 * WHAT THIS SCRIPT DOES
 * ---------------------
 *   1. users        — set referredById from whichever old field was populated
 *   2. commissions  — rename the person slots, add listAmount/chargedAmount/
 *                     discountAmount/platformNegative, drop `scenario`
 *
 * The old fields are LEFT IN PLACE, not deleted. firestore.rules still reads
 * them as a fallback, and they're the only record of what the attribution used
 * to be if any of this needs unpicking. Delete them in a later pass once the
 * new model has been live for a while.
 *
 * ⚠️  NOT RECOVERABLE: scripts/clearBuyerLifetimeAttribution.js previously
 * NULLED referredByExpertId for every non-expert as a deliberate policy change
 * ("lifetime is for onboarding sellers only"). Those buyers' original referrers
 * are gone — the field was overwritten, not archived. Accounts carrying
 * `lifetimeAttributionClearedAt` are reported below so you can see who is
 * affected; they come out of this migration unattributed.
 *
 * Idempotent: re-running only touches docs still missing the new fields.
 *
 * MUST run with the Admin SDK, and MUST run BEFORE deploying the new rules and
 * functions — the new commission engine reads users.referredById, and the
 * dashboards query the new commission fields.
 *
 * Usage:
 *   node scripts/unifyReferralModel.js --dry-run   # report only, no writes
 *   node scripts/unifyReferralModel.js             # apply
 *
 * Prerequisites:
 *   - scripts/serviceAccountKey.json (Firebase Console → Service Accounts)
 */

import { createRequire } from 'module';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const DRY_RUN = process.argv.includes('--dry-run');

async function migrateUsers() {
  console.log(`\n── 1. users → referredById ${'─'.repeat(36)}\n`);

  const snap = await db.collection('users').get();
  const stats = { set: 0, fromOnboarded: 0, fromExpertRef: 0, alreadyDone: 0, none: 0, cleared: 0, selfSkipped: 0 };

  for (const d of snap.docs) {
    const u = d.data();

    // Flag accounts whose original attribution was wiped by the earlier policy
    // script — they can't be restored, only reported.
    if (u.lifetimeAttributionClearedAt) stats.cleared++;

    if (typeof u.referredById === 'string' || u.referredById === null) {
      stats.alreadyDone++;
      continue;
    }

    // Only one of these was ever populated at a time (signup wrote to exactly
    // one branch), so there's no precedence question to get wrong — but prefer
    // the seller-side field if a hand-edited doc somehow carries both.
    const fromOnboarded = u.onboardedByAffiliateId || null;
    const fromExpertRef = u.referredByExpertId || null;
    let referredById = fromOnboarded || fromExpertRef || null;

    // Never attribute someone to themselves — that would pay them 7.5% of
    // their own sales forever.
    if (referredById === d.id) {
      console.log(`  [skip]  ${u.email || d.id}  self-referral in old data, dropping`);
      referredById = null;
      stats.selfSkipped++;
    }

    if (referredById) {
      console.log(`  [set]   ${u.email || d.id}  referredById=${referredById}  (from ${fromOnboarded ? 'onboardedByAffiliateId' : 'referredByExpertId'})`);
      if (fromOnboarded) stats.fromOnboarded++; else stats.fromExpertRef++;
      stats.set++;
    } else {
      stats.none++;
    }

    // Written even when null, so the field always exists and the "already
    // migrated" check above is meaningful on a re-run.
    if (!DRY_RUN) await d.ref.update({ referredById });
  }

  return stats;
}

async function migrateCommissions() {
  console.log(`\n── 2. commissions → named channels ${'─'.repeat(28)}\n`);

  const snap = await db.collection('commissions').get();
  const stats = { migrated: 0, alreadyDone: 0 };

  for (const d of snap.docs) {
    const c = d.data();

    if (c.sellerReferrerId !== undefined || c.buyerReferrerId !== undefined) {
      stats.alreadyDone++;
      continue;
    }

    // personB used to mean "coupon owner OR the buyer's lifetime referrer",
    // resolved from whichever applied. Which one it actually was is only
    // recoverable from the old scenario number:
    //   4, 5, 6 → a coupon was used at checkout
    //   2, 3    → no coupon; it came from the buyer's lifetime referral
    //   8       → dual; personB was a coupon when one was present
    // Anything unrecognised (incl. the pre-scenario docs) is treated as a
    // lifetime referral, which is what the coupon-less fallback always was.
    const couponScenarios = [4, 5, 6];
    const personBWasCoupon = couponScenarios.includes(c.scenario);

    // Before the discount existed, the buyer paid exactly the list price.
    const listAmount = c.listAmount ?? c.saleAmount ?? 0;

    const updates = {
      listAmount,
      chargedAmount: c.chargedAmount ?? listAmount,
      discountAmount: c.discountAmount ?? 0,
      couponCode: c.couponCode ?? null,

      sellerReferrerId: c.personAId ?? null,
      sellerReferrerAmount: c.personAAmount ?? 0,

      buyerReferrerId: personBWasCoupon ? null : (c.personBId ?? null),
      buyerReferrerAmount: personBWasCoupon ? 0 : (c.personBAmount ?? 0),

      couponOwnerId: personBWasCoupon ? (c.personBId ?? null) : null,
      couponOwnerAmount: personBWasCoupon ? (c.personBAmount ?? 0) : 0,

      platformNegative: (c.platformAmount ?? 0) < 0,

      // `scenario` no longer means anything — three independent channels don't
      // enumerate. Removed rather than left to rot as a misleading field.
      scenario: FieldValue.delete(),
      migratedToChannelsAt: new Date().toISOString(),
    };

    const channel = personBWasCoupon ? 'coupon' : (c.personBId ? 'buyerRef' : '—');
    console.log(`  [conv]  ${d.id}  scenario=${c.scenario ?? '(none)'}  personB→${channel}  list=${listAmount}`);
    if (!DRY_RUN) await d.ref.update(updates);
    stats.migrated++;
  }

  return stats;
}

async function main() {
  console.log(`\n${'='.repeat(64)}`);
  console.log(`  Unify referral model${DRY_RUN ? '  [DRY RUN — no writes]' : '  [LIVE]'}`);
  console.log(`${'='.repeat(64)}`);

  const users = await migrateUsers();
  const commissions = await migrateCommissions();

  console.log(`\n${'-'.repeat(64)}`);
  console.log('  Summary');
  console.log(`${'-'.repeat(64)}`);
  console.log(`  users given referredById        : ${users.set}`);
  console.log(`    ← onboardedByAffiliateId      : ${users.fromOnboarded}`);
  console.log(`    ← referredByExpertId          : ${users.fromExpertRef}`);
  console.log(`  users with no attribution       : ${users.none}`);
  console.log(`  users already migrated          : ${users.alreadyDone}`);
  console.log(`  self-referrals dropped          : ${users.selfSkipped}`);
  console.log(`  commissions converted           : ${commissions.migrated}`);
  console.log(`  commissions already migrated    : ${commissions.alreadyDone}`);
  console.log(`${'-'.repeat(64)}`);

  if (users.cleared > 0) {
    console.log(`\n  ⚠️  ${users.cleared} account(s) carry lifetimeAttributionClearedAt — their`);
    console.log(`      original referrer was erased by clearBuyerLifetimeAttribution.js`);
    console.log(`      and cannot be restored. They migrate as unattributed.`);
  }

  console.log('');
  if (DRY_RUN) {
    console.log('DRY RUN — nothing was written. Re-run without --dry-run to apply.\n');
  } else {
    console.log('Done. Deploy the new firestore.rules + functions only after this has run.\n');
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('❌  Failed:', err.message);
  process.exit(1);
});

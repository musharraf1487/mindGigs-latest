/**
 * MindGigs – Mark experts as onboarding-complete
 * ==============================================
 * Backfill for the "Setting up" / broken-vanity-link bug.
 *
 * `onboardingComplete: true` was only ever written by the onboarding wizard's
 * final "Launch My Profile" submit (OnboardingPage.jsx). An expert who skipped
 * or abandoned that wizard and instead built their profile from the expert
 * dashboard (Settings, Sessions, Subscriptions, Custom Offerings) kept
 * `onboardingComplete: false` forever, which meant:
 *
 *   - mindgigs.com/{their-handle} resolved against the published-experts list
 *     only, found nothing, and silently fell back to the landing page;
 *   - their card in the experts directory carried a "Setting up" badge;
 *   - their handle-as-coupon-code never resolved at checkout (both
 *     affiliateService.resolveCouponCode and its Cloud Functions twin filter on
 *     onboardingComplete == true).
 *
 * App.jsx no longer filters listings or vanity-URL resolution on the flag, and
 * the dashboard's profile save now sets it — this script fixes the accounts
 * that were already stuck. Public visibility is unchanged either way: that is
 * controlled solely by the admin's `profileActive` toggle.
 *
 * Usage:
 *   node scripts/markExpertsOnboardingComplete.js --dry-run
 *   node scripts/markExpertsOnboardingComplete.js
 *
 * Prerequisites:
 *   - scripts/serviceAccountKey.json (Firebase Console → Service Accounts)
 */

import { createRequire } from 'module';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  console.log(`\n${'='.repeat(72)}`);
  console.log(`  Mark experts onboarding-complete${DRY_RUN ? '  [DRY RUN — no writes]' : '  [LIVE]'}`);
  console.log(`${'='.repeat(72)}\n`);

  const snap = await db.collection('users').where('role', '==', 'expert').get();

  let updated = 0;
  let alreadyDone = 0;

  for (const d of snap.docs) {
    const u = d.data();
    if (u.onboardingComplete === true) {
      alreadyDone++;
      continue;
    }

    // Handy context in the log: an expert with no handle has never picked a
    // vanity URL, so there was no link to break in the first place.
    const hasProfile = Boolean(u.bio || u.headline || (u.tags || []).length);
    console.log(
      `  [fix]  ${(u.email || d.id).padEnd(34)} handle=${(u.handle || '—').padEnd(24)}` +
      ` profileActive=${u.profileActive === false ? 'false' : 'true'}` +
      ` content=${hasProfile ? 'yes' : 'empty'}`
    );

    if (!DRY_RUN) {
      await d.ref.update({
        onboardingComplete: true,
        // Audit trail — distinguishes a backfilled flag from one the expert
        // actually earned by finishing the wizard.
        onboardingCompleteBackfilledAt: new Date().toISOString(),
      });
    }
    updated++;
  }

  console.log(`\n${'-'.repeat(72)}`);
  console.log(`  experts updated        : ${updated}`);
  console.log(`  already complete       : ${alreadyDone}`);
  console.log(`  total expert accounts  : ${snap.size}`);
  console.log(`${'-'.repeat(72)}\n`);

  if (DRY_RUN) console.log('DRY RUN — nothing was written. Re-run without --dry-run to apply.\n');
  else console.log('Done. Every expert now resolves as a complete profile.\n');

  process.exit(0);
}

main().catch((err) => {
  console.error('❌  Failed:', err.message);
  process.exit(1);
});

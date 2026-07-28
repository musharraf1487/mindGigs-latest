/**
 * MindGigs – Recategorize experts
 * ===============================
 * Re-runs category detection over every expert doc using the current taxonomy
 * in src/data/categories.js (imported directly — there is one keyword list on
 * the platform, and this script is not allowed to drift from it).
 *
 * Why the old values were wrong: detection used to match keywords as plain
 * substrings, so "ai" hit inside "explain"/"domain"/"certified" and "it" hit
 * inside almost everything. That funnelled a pathologist, a highway engineer, a
 * music producer, a sales trainer and a trade-finance advisor all into "Tech".
 * Matching is now whole-word and weighted by where the phrase appears.
 *
 * Rules:
 *   - An expert with too little written to judge keeps whatever they have; a
 *     detected null never wipes an existing value.
 *   - Legacy values ("Tech", "Creative", …) are mapped onto the new taxonomy
 *     before comparing, so an unchanged category is left alone entirely.
 *   - --keep-manual skips docs whose category was set by hand in the dashboard
 *     (categorySetManually), for re-runs after experts have curated themselves.
 *
 * Usage:
 *   node scripts/recategorizeExperts.js --dry-run
 *   node scripts/recategorizeExperts.js
 *   node scripts/recategorizeExperts.js --keep-manual
 *
 * Prerequisites:
 *   - scripts/serviceAccountKey.json (Firebase Console → Service Accounts)
 */

import { createRequire } from 'module';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { detectCategory, normalizeCategory, offerTitlesFromProfile } from '../src/data/categories.js';

const require = createRequire(import.meta.url);
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const DRY_RUN = process.argv.includes('--dry-run');
const KEEP_MANUAL = process.argv.includes('--keep-manual');

async function main() {
  console.log(`\n${'='.repeat(78)}`);
  console.log(`  Recategorize experts${DRY_RUN ? '  [DRY RUN — no writes]' : '  [LIVE]'}`);
  console.log(`${'='.repeat(78)}\n`);

  const snap = await db.collection('users').where('role', '==', 'expert').get();

  let changed = 0;
  let unchanged = 0;
  let skippedEmpty = 0;
  let skippedManual = 0;
  const tally = {};

  for (const d of snap.docs) {
    const u = d.data();
    const current = normalizeCategory(u.category);

    if (KEEP_MANUAL && u.categorySetManually) {
      skippedManual++;
      continue;
    }

    const detected = detectCategory({
      headline: u.headline,
      tags: u.tags,
      bio: u.bio,
      offers: offerTitlesFromProfile(u),
    });

    if (!detected) {
      // Nothing written yet — an empty profile gets no category rather than a
      // confident guess it would then have to live with in the directory.
      skippedEmpty++;
      console.log(`  [skip]  ${(u.name || d.id).padEnd(32)} nothing to read (keeping ${current || 'none'})`);
      continue;
    }

    tally[detected] = (tally[detected] || 0) + 1;

    if (detected === current) {
      unchanged++;
      continue;
    }

    console.log(`  [set]   ${(u.name || d.id).padEnd(32)} ${(current || 'none').padEnd(24)} → ${detected}`);
    if (!DRY_RUN) {
      await d.ref.update({ category: detected });
    }
    changed++;
  }

  console.log(`\n${'-'.repeat(78)}`);
  console.log(`  changed            : ${changed}`);
  console.log(`  already correct    : ${unchanged}`);
  console.log(`  skipped (empty)    : ${skippedEmpty}`);
  if (KEEP_MANUAL) console.log(`  skipped (manual)   : ${skippedManual}`);
  console.log(`\n  Spread across the roster:`);
  for (const [cat, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(n).padStart(3)}  ${cat}`);
  }
  console.log(`${'-'.repeat(78)}\n`);

  if (DRY_RUN) console.log('DRY RUN — nothing was written. Re-run without --dry-run to apply.\n');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌  Failed:', err.message);
  process.exit(1);
});

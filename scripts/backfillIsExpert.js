/**
 * MindGigs – Backfill isExpert / activeMode
 * =========================================
 * One-off migration for the single-login merge. There is no longer an "expert
 * portal" and a "client portal": one account can sell AND buy, switching modes
 * from the profile menu the way Fiverr does.
 *
 * `role` stops being the seller gate and becomes a frozen record of what the
 * user picked at signup. The gate is now `isExpert`:
 *
 *   isExpert === true   →  has a seller profile; publicly listed; handle
 *                          resolves as a coupon code
 *   isExpert === false  →  buyer only (they can still switch to expert mode,
 *                          which walks them through onboarding and flips this)
 *
 * `role: 'admin'` is untouched and is still the one place `role` gates
 * anything — firestore.rules reads it directly.
 *
 * What it does:
 *   1. every user            →  isExpert: (role === 'expert')
 *   2. every user            →  activeMode: 'expert' if isExpert else 'client'
 *   3. any user missing `couponCode`      → mint one into affiliateCodes/{CODE}
 *   4. any user missing `affiliateEarnings` / `pendingPayout` → 0
 *
 * On (1): deliberately keyed off `role` ALONE, not `role && onboardingComplete`.
 * An expert who skipped the wizard and built their profile from the dashboard
 * instead still has `onboardingComplete: false` forever (see the long comment
 * on the experts snapshot in src/App.jsx) — gating on it here would silently
 * delist every one of them. Only NEW switch-to-expert users go through the
 * forced wizard; existing experts keep exactly the visibility they have today.
 *
 * On (3): every account gets a referral code now, not just clients. An expert's
 * handle is still a valid coupon too, so a user who is both ends up with two
 * working codes — resolveCouponCode() accepts either, and links shared before
 * they became an expert keep working.
 *
 * On affiliateCodes: the doc keeps `ownerRole: 'affiliate'`. That field is a
 * CODE TYPE ("non-expert coupon"), not the owner's user role — the scenario
 * matrix in functions/index.js and the create rule in firestore.rules both key
 * off that literal. Do not "fix" it.
 *
 * Idempotent: re-running only touches docs still missing a field.
 *
 * MUST run with the Admin SDK, and MUST run BEFORE deploying the new rules —
 * firestore.rules gates public expert reads on `isExpert` after this change, so
 * any doc without the field goes invisible until it lands.
 *
 * Usage:
 *   node scripts/backfillIsExpert.js --dry-run   # report only, no writes
 *   node scripts/backfillIsExpert.js             # apply
 *
 * Prerequisites:
 *   - scripts/serviceAccountKey.json downloaded from Firebase Console
 *     (Project Settings → Service Accounts → Generate new private key)
 */

// Modular entrypoints, not the `admin` default export — the default export is
// undefined under ESM in firebase-admin v14 (which is why scripts/createAdmin.js
// no longer runs and scripts/createAdmin.cjs exists alongside it).
import { createRequire } from 'module';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();

const DRY_RUN = process.argv.includes('--dry-run');

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateRandomCode() {
  let out = '';
  for (let i = 0; i < 6; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

/**
 * Mints a unique 6-char coupon code. Mirrors createAffiliateCoupon() in
 * src/services/affiliateService.js: a generated code must collide with neither
 * an existing affiliateCodes doc nor an expert's handle (handles are themselves
 * valid coupons, and an ambiguous lookup resolves affiliateCodes first, which
 * would silently shadow that expert's coupon).
 */
async function mintCouponCode(uid, attempts = 10) {
  for (let i = 0; i < attempts; i++) {
    const code = generateRandomCode();

    const handleSnap = await db.collection('handles').doc(code.toLowerCase()).get();
    if (handleSnap.exists) continue; // collides with an expert handle — retry

    const codeSnap = await db.collection('affiliateCodes').doc(code).get();
    if (codeSnap.exists) continue; // collides with an existing code — retry

    if (!DRY_RUN) {
      await db.collection('affiliateCodes').doc(code).set({
        code,
        ownerId: uid,
        ownerRole: 'affiliate', // code type, not user role — see header
        createdAt: new Date().toISOString(),
      });
    }
    return code;
  }
  throw new Error(`Could not generate a unique coupon code for ${uid} after ${attempts} attempts.`);
}

async function main() {
  console.log(`\n${'='.repeat(64)}`);
  console.log(`  Backfill isExpert / activeMode${DRY_RUN ? '  [DRY RUN — no writes]' : '  [LIVE]'}`);
  console.log(`${'='.repeat(64)}\n`);

  const stats = {
    expertsFlagged: 0,
    buyersFlagged: 0,
    modesSet: 0,
    codesMinted: 0,
    earningsInit: 0,
    payoutInit: 0,
    admins: 0,
    untouched: 0,
    failed: 0,
  };

  const snap = await db.collection('users').get();
  console.log(`Scanning ${snap.size} user doc(s)\n`);

  for (const d of snap.docs) {
    const u = d.data();
    const uid = d.id;

    // Admin is provisioned out-of-band and has no buying/selling side. Giving
    // it a mode or a referral code would put it in the profile-menu switcher
    // for no reason.
    if (u.role === 'admin') {
      stats.admins++;
      continue;
    }

    const updates = {};
    const changed = [];

    // A legacy `affiliate` doc missed by mergeAffiliatesIntoClients.js is a
    // buyer, not a seller — same normalization AuthContext applies at read time.
    const isExpert = u.role === 'expert';

    if (typeof u.isExpert !== 'boolean') {
      updates.isExpert = isExpert;
      changed.push(`isExpert=${isExpert}`);
      if (isExpert) stats.expertsFlagged++; else stats.buyersFlagged++;
    }

    if (u.activeMode !== 'expert' && u.activeMode !== 'client') {
      updates.activeMode = isExpert ? 'expert' : 'client';
      changed.push(`activeMode=${updates.activeMode}`);
      stats.modesSet++;
    }

    // Every account carries referral capability now, experts included — their
    // handle is a coupon too, but a generated code survives a handle change and
    // exists before they ever claim one.
    if (!u.couponCode) {
      try {
        const code = await mintCouponCode(uid);
        updates.couponCode = code;
        changed.push(`couponCode=${code}`);
        stats.codesMinted++;
      } catch (err) {
        console.error(`  [FAIL]  ${uid}  ${err.message}`);
        stats.failed++;
        continue;
      }
    }

    if (typeof u.affiliateEarnings !== 'number') {
      updates.affiliateEarnings = 0;
      changed.push('affiliateEarnings=0');
      stats.earningsInit++;
    }

    if (typeof u.pendingPayout !== 'number') {
      updates.pendingPayout = 0;
      changed.push('pendingPayout=0');
      stats.payoutInit++;
    }

    if (changed.length === 0) {
      stats.untouched++;
      continue;
    }

    console.log(`  [fill]  ${uid}  ${u.email || '(no email)'}  ${changed.join('  ')}`);
    if (!DRY_RUN) await d.ref.update(updates);
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log(`\n${'-'.repeat(64)}`);
  console.log('  Summary');
  console.log(`${'-'.repeat(64)}`);
  console.log(`  isExpert=true  (existing sellers) : ${stats.expertsFlagged}`);
  console.log(`  isExpert=false (buyers)           : ${stats.buyersFlagged}`);
  console.log(`  activeMode initialised            : ${stats.modesSet}`);
  console.log(`  coupon codes minted               : ${stats.codesMinted}`);
  console.log(`  affiliateEarnings initialised     : ${stats.earningsInit}`);
  console.log(`  pendingPayout initialised         : ${stats.payoutInit}`);
  console.log(`  admins skipped                    : ${stats.admins}`);
  console.log(`  already complete (skipped)        : ${stats.untouched}`);
  console.log(`  failed                            : ${stats.failed}`);
  console.log(`${'-'.repeat(64)}\n`);

  if (DRY_RUN) {
    console.log('DRY RUN — nothing was written. Re-run without --dry-run to apply.\n');
  } else {
    console.log('Done. Deploy the new firestore.rules only after this has run.\n');
  }

  process.exit(stats.failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('❌  Failed:', err.message);
  process.exit(1);
});

/**
 * MindGigs – Audit bookings marked paid without a payment
 * =======================================================
 * Cleanup for the expert-dashboard "Confirm" button that used to write
 * status:'confirmed' + paymentStatus:'paid' straight to a booking. A client who
 * abandoned Stripe checkout left a pending booking; the expert pressed Confirm;
 * the booking then read as PAID to both of them, and fed the expert's earnings
 * total and the buyer's "Total Spent" with money that never arrived.
 *
 * The button and the rule that allowed it are gone (see firestore.rules and
 * scripts/bookingRules.test.mjs). This finds the docs it already falsified.
 *
 * How they're identified: stripeWebhook always stamps `stripeSessionId` on a
 * booking when it marks it paid, and confirmFreeBooking writes
 * paymentStatus:'free' rather than 'paid'. So a booking with
 * paymentStatus:'paid' and NO stripeSessionId was never paid through Stripe.
 *
 * Read the report before applying anything. If this platform took real payments
 * before `stripeSessionId` was recorded, genuinely-paid old bookings would look
 * the same — check the oldest entries against the Stripe dashboard first. The
 * report prints createdAt so you can spot that.
 *
 * Applying sets the pair back to what they were before the button was pressed:
 *   status: 'pending', paymentStatus: 'unpaid'
 * The client can then settle it from their dashboard's "Pay now", which runs
 * the real checkout — re-validating the booking and re-taking the slot.
 *
 * Usage:
 *   node scripts/auditFalselyPaidBookings.js            # report only (default)
 *   node scripts/auditFalselyPaidBookings.js --apply    # revert them to unpaid
 *
 * Prerequisites:
 *   - scripts/serviceAccountKey.json downloaded from Firebase Console
 *     (Project Settings → Service Accounts → Generate new private key)
 */

// Modular entrypoints, not the `admin` default export — see backfillIsExpert.js.
import { createRequire } from 'module';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const apply = process.argv.includes('--apply');

const money = (cents, currency) =>
  `${((cents ?? 0) / 100).toFixed(2)} ${(currency || 'usd').toUpperCase()}`;

async function main() {
  const snap = await db.collection('bookings').where('paymentStatus', '==', 'paid').get();

  const suspect = snap.docs.filter((d) => !d.data().stripeSessionId);

  console.log(`\nBookings marked paid: ${snap.size}`);
  console.log(`Marked paid with no Stripe session: ${suspect.length}\n`);

  if (suspect.length === 0) {
    console.log('Nothing to clean up.');
    return;
  }

  for (const d of suspect) {
    const b = d.data();
    console.log(
      [
        `  ${d.id}`,
        `    ${b.clientName || b.clientEmail || b.clientId || 'unknown client'} → ${b.expertName || b.expertId || 'unknown expert'}`,
        `    ${b.sessionTitle || 'session'} · ${b.date || '?'} ${b.time || ''}`,
        `    listed ${money(b.price, b.currency)} · status "${b.status}" · created ${b.createdAt || '?'}`,
      ].join('\n')
    );
  }

  if (!apply) {
    console.log('\nReport only. Re-run with --apply to set these back to pending/unpaid.');
    return;
  }

  console.log('\nApplying…');
  let done = 0;
  // Sequential rather than batched: this list is short by nature, and a
  // per-doc failure should stop with a clear id rather than roll back silently.
  for (const d of suspect) {
    await d.ref.update({
      status: 'pending',
      paymentStatus: 'unpaid',
      revertedAt: new Date().toISOString(),
      revertedReason: 'marked paid by the expert dashboard Confirm button; no Stripe payment exists',
    });
    done += 1;
  }
  console.log(`Reverted ${done} booking(s) to pending/unpaid.`);
  console.log('Their slot holds are NOT re-taken — the client re-takes the slot when they pay.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

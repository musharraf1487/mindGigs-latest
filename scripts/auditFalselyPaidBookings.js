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
 * Applying clears the payment claim, which is the part that is false. What
 * happens to `status` depends on where the booking actually stands:
 *
 *   price 0            → paymentStatus 'free', status untouched. A free session
 *                        needs no payment; calling it 'unpaid' would offer the
 *                        buyer a "Pay now" button for nothing.
 *   status 'cancelled' → stays cancelled, paymentStatus 'unpaid'. Reverting it
 *                        to 'pending' would resurrect a session somebody
 *                        deliberately cancelled, complete with a Pay button.
 *   otherwise          → status 'pending', paymentStatus 'unpaid', i.e. back to
 *                        what it was before the button was pressed. The buyer
 *                        can settle it from their dashboard's "Pay now", which
 *                        runs the real checkout — re-validating the booking and
 *                        re-taking the slot.
 *
 * Usage:
 *   node scripts/auditFalselyPaidBookings.js                 # report only (default)
 *   node scripts/auditFalselyPaidBookings.js --apply         # fix all of them
 *   node scripts/auditFalselyPaidBookings.js --booking <id>  # limit to one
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
// Lets a single booking be fixed without touching anyone else's dashboard —
// the whole list spans several buyers and sellers.
const onlyId = (() => {
  const i = process.argv.indexOf('--booking');
  return i === -1 ? null : process.argv[i + 1];
})();

const money = (cents, currency) =>
  `${((cents ?? 0) / 100).toFixed(2)} ${(currency || 'usd').toUpperCase()}`;

/** What this booking should say once the false payment claim is removed. */
function correction(b) {
  if (!b.price) return { paymentStatus: 'free' };
  if (b.status === 'cancelled') return { paymentStatus: 'unpaid' };
  return { status: 'pending', paymentStatus: 'unpaid' };
}

async function main() {
  const snap = await db.collection('bookings').where('paymentStatus', '==', 'paid').get();

  let suspect = snap.docs.filter((d) => !d.data().stripeSessionId);
  if (onlyId) suspect = suspect.filter((d) => d.id === onlyId);

  console.log(`\nBookings marked paid: ${snap.size}`);
  console.log(`Marked paid with no Stripe session: ${suspect.length}\n`);

  if (suspect.length === 0) {
    console.log('Nothing to clean up.');
    return;
  }

  for (const d of suspect) {
    const b = d.data();
    const fix = correction(b);
    console.log(
      [
        `  ${d.id}`,
        `    ${b.clientName || b.clientEmail || b.clientId || 'unknown client'} → ${b.expertName || b.expertId || 'unknown expert'}`,
        `    ${b.sessionTitle || 'session'} · ${b.date || '?'} ${b.time || ''}`,
        `    listed ${money(b.price, b.currency)} · status "${b.status}" · created ${b.createdAt || '?'}`,
        `    → ${Object.entries(fix).map(([k, v]) => `${k}: "${v}"`).join(', ')}`,
      ].join('\n')
    );
  }

  if (!apply) {
    console.log('\nReport only. Re-run with --apply to make the changes shown above.');
    return;
  }

  console.log('\nApplying…');
  let done = 0;
  // Sequential rather than batched: this list is short by nature, and a
  // per-doc failure should stop with a clear id rather than roll back silently.
  for (const d of suspect) {
    await d.ref.update({
      ...correction(d.data()),
      revertedAt: new Date().toISOString(),
      revertedReason: 'marked paid by the expert dashboard Confirm button; no Stripe payment exists',
    });
    done += 1;
  }
  console.log(`Corrected ${done} booking(s).`);
  console.log('Slot holds are NOT re-taken — the buyer re-takes the slot if and when they pay.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

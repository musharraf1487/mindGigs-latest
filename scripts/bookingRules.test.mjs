/**
 * Security-rules tests for the `bookings` collection.
 *
 *   npm run test:rules
 *
 * Needs the Firestore emulator, which firebase-tools runs on Java 21+. On an
 * older JDK, `npx firebase-tools@13 emulators:exec --only firestore --project
 * mindgigs-rules-test "node scripts/bookingRules.test.mjs"` works instead.
 *
 * These exist because of a real incident: the expert dashboard shipped a
 * "Confirm" button that wrote status:'confirmed' + paymentStatus:'paid' by
 * hand, so a client who abandoned Stripe checkout could be shown as having paid
 * — in both dashboards, and in the earnings and "Total Spent" totals. Deleting
 * the button was not the fix; the same write was one devtools line away for
 * either party. The fix is here, so it needs a test here.
 *
 * The rule these protect: whether money changed hands is written ONLY by
 * stripeWebhook / confirmFreeBooking through the Admin SDK. The one update a
 * signed-in participant may make is cancelling.
 */
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const CLIENT = 'client-uid';
const EXPERT = 'expert-uid';
const STRANGER = 'stranger-uid';
const BOOKING = 'booking-1';

const baseBooking = {
  clientId: CLIENT,
  expertId: EXPERT,
  date: '2026-09-01',
  time: '14:30',
  price: 25000,
  status: 'pending',
  paymentStatus: 'unpaid',
};

const testEnv = await initializeTestEnvironment({
  projectId: 'mindgigs-rules-test',
  firestore: {
    rules: readFileSync('firestore.rules', 'utf8'),
    host: '127.0.0.1',
    port: Number(process.env.FIRESTORE_EMULATOR_PORT || 8080),
  },
});

let pass = 0;
let fail = 0;
const check = async (name, promise) => {
  try {
    await promise;
    pass++;
  } catch (err) {
    fail++;
    console.log(`FAIL ${name}\n  ${err.message.split('\n')[0]}`);
  }
};

/** Reset to one pending, unpaid booking before each case. */
async function seed(overrides = {}) {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'bookings', BOOKING), { ...baseBooking, ...overrides });
  });
}

const asClient = () => testEnv.authenticatedContext(CLIENT).firestore();
const asExpert = () => testEnv.authenticatedContext(EXPERT).firestore();
const asStranger = () => testEnv.authenticatedContext(STRANGER).firestore();
const asAnon = () => testEnv.unauthenticatedContext().firestore();

/* ── the hole this closed ────────────────────────────────────────────────── */

await seed();
await check('expert CANNOT mark a booking paid', assertFails(
  updateDoc(doc(asExpert(), 'bookings', BOOKING), { status: 'confirmed', paymentStatus: 'paid' })));

await seed();
await check('client CANNOT mark their own booking paid', assertFails(
  updateDoc(doc(asClient(), 'bookings', BOOKING), { status: 'confirmed', paymentStatus: 'paid' })));

await seed();
await check('expert CANNOT set paymentStatus alone', assertFails(
  updateDoc(doc(asExpert(), 'bookings', BOOKING), { paymentStatus: 'paid' })));

await seed();
await check('expert CANNOT confirm without touching payment', assertFails(
  updateDoc(doc(asExpert(), 'bookings', BOOKING), { status: 'confirmed' })));

await seed();
await check('client CANNOT smuggle paymentStatus alongside a cancel', assertFails(
  updateDoc(doc(asClient(), 'bookings', BOOKING), { status: 'cancelled', paymentStatus: 'paid' })));

await seed();
await check('nobody can rewrite the price', assertFails(
  updateDoc(doc(asClient(), 'bookings', BOOKING), { price: 1 })));

/* ── what must still work ────────────────────────────────────────────────── */

await seed();
await check('client CAN cancel', assertSucceeds(
  updateDoc(doc(asClient(), 'bookings', BOOKING), { status: 'cancelled' })));

await seed();
await check('expert CAN cancel', assertSucceeds(
  updateDoc(doc(asExpert(), 'bookings', BOOKING), { status: 'cancelled' })));

await seed({ status: 'confirmed', paymentStatus: 'paid' });
await check('a paid booking can still be cancelled', assertSucceeds(
  updateDoc(doc(asExpert(), 'bookings', BOOKING), { status: 'cancelled' })));

await seed();
await check('client CAN read their booking', assertSucceeds(
  getDoc(doc(asClient(), 'bookings', BOOKING))));

await seed();
await check('expert CAN read the booking', assertSucceeds(
  getDoc(doc(asExpert(), 'bookings', BOOKING))));

/* ── creation: a booking cannot be born paid ─────────────────────────────── */

await testEnv.clearFirestore();
await check('client CAN create a pending/unpaid booking', assertSucceeds(
  setDoc(doc(asClient(), 'bookings', 'new-1'), baseBooking)));

await testEnv.clearFirestore();
await check('CANNOT create a booking already marked paid', assertFails(
  setDoc(doc(asClient(), 'bookings', 'new-2'), { ...baseBooking, paymentStatus: 'paid' })));

await testEnv.clearFirestore();
await check('CANNOT create a booking already confirmed', assertFails(
  setDoc(doc(asClient(), 'bookings', 'new-3'), { ...baseBooking, status: 'confirmed' })));

await testEnv.clearFirestore();
await check('CANNOT create a booking in someone else\'s name', assertFails(
  setDoc(doc(asStranger(), 'bookings', 'new-4'), baseBooking)));

/* ── outsiders ───────────────────────────────────────────────────────────── */

await seed();
await check('stranger CANNOT read the booking', assertFails(
  getDoc(doc(asStranger(), 'bookings', BOOKING))));

await seed();
await check('stranger CANNOT cancel the booking', assertFails(
  updateDoc(doc(asStranger(), 'bookings', BOOKING), { status: 'cancelled' })));

await seed();
await check('signed-out CANNOT read the booking', assertFails(
  getDoc(doc(asAnon(), 'bookings', BOOKING))));

await seed();
await check('signed-out CANNOT create a booking', assertFails(
  setDoc(doc(asAnon(), 'bookings', 'new-5'), baseBooking)));

await seed();
await check('client CANNOT delete a booking', assertFails(
  deleteDoc(doc(asClient(), 'bookings', BOOKING))));

await testEnv.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

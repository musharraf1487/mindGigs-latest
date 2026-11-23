/**
 * bookingService.js
 * Firestore CRUD for the `bookings` collection.
 *
 * Booking schema:
 * {
 *   id            : string  (Firestore doc ID)
 *   expertId      : string
 *   clientId      : string
 *   expertName    : string
 *   expertEmail   : string  (denormalized — the webhook adds them as a Google
 *                   Calendar attendee without a second users/ read)
 *   clientName    : string
 *   date          : string  ("2026-08-20" — ISO calendar date)
 *   time          : string  ("14:30" — 24h, wall-clock in the EXPERT's timezone)
 *   timezone      : string  (IANA, e.g. "Asia/Karachi" — the zone `date`/`time`
 *                   are in, i.e. the EXPERT's. Stored per-booking rather than
 *                   read back off the expert: an expert who later moves
 *                   timezone must not silently shift every session already on
 *                   the books.)
 *   expertTimezone: string  (same value as `timezone`, under the clearer name
 *                   now that clientTimezone sits beside it. Both are written;
 *                   `timezone` stays because existing bookings, the calendar
 *                   invite and both emails already read it.)
 *   clientTimezone: string | null  (the buyer's own zone, captured from their
 *                   browser at booking time. `date`/`time` are NEVER stored in
 *                   it — it exists so a booking can be displayed to whoever is
 *                   looking, and so the confirmation email can name both.)
 *   sessionTitle  : string
 *   sessionDuration : number  (minutes)
 *   price         : number  (in cents, e.g. 25000 = $250)
 *   clientEmail   : string
 *   clientPhone   : string | null
 *   slotHoldId    : string | null  (the users/{expertId}/bookedSlots doc held
 *                   for 10 min during checkout; the webhook promotes it)
 *   status        : "pending" | "confirmed" | "cancelled"
 *   paymentStatus : "unpaid" | "pending_bank_transfer" | "paid" | "failed"
 *                   (pending_bank_transfer/failed are set by stripeWebhook
 *                   when the buyer pays via US bank transfer, which settles
 *                   1-2 business days after checkout instead of instantly)
 *   couponCode    : string | null  (entered at checkout — expert handle or
 *                   affiliate code, resolved server-side by the webhook)
 *   createdAt     : ISO string
 *
 *   -- written server-side after payment --
 *   meetingUrl      : string | null  (Google Meet link)
 *   meetingPlatform : "google-meet"
 *   calendarEventId : string | null
 *   calendarLink    : string | null
 * }
 *
 * clientId is the source of truth the stripeWebhook uses to look up the buyer's
 * referredById for commission splitting, and to reject a buyer's own coupon
 * code at checkout — do not remove it.
 */

import {
  collection,
  addDoc,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { db } from '../config/firebase';

const BOOKINGS = 'bookings';
const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

/** How long a slot is held while the client is inside Stripe checkout. */
export const HOLD_MINUTES = 10;

// ─── CREATE ──────────────────────────────────────────────────────────────────

/**
 * Creates a new booking document with status "pending" / "unpaid".
 * Returns the newly created document ID.
 */
export async function createBooking({
  expertId,
  clientId,
  expertName,
  expertEmail,
  clientName,
  date,            // "2026-08-20"
  time,            // "14:30" (expert's timezone)
  timezone,        // IANA zone the above is expressed in (the EXPERT's)
  clientTimezone,  // the buyer's own zone, for two-sided display
  sessionTitle,
  sessionDuration, // minutes
  price,           // number in cents
  clientEmail,
  clientPhone,
  couponCode,
  slotHoldId,
  consultation = false, // paid custom-offering consultation, scheduled post-payment
  prepaid = false,      // the money was taken in the product checkout, not here
}) {
  const docRef = await addDoc(collection(db, BOOKINGS), {
    expertId,
    clientId,
    expertName,
    // Every field is explicitly defaulted rather than left undefined —
    // Firestore rejects an undefined value outright, so one missing optional
    // would throw before the booking is ever written.
    expertEmail: expertEmail || null,
    clientName,
    date,
    time,
    // `timezone` is the original field name and every existing booking, the
    // calendar invite and both emails read it — kept as-is. `expertTimezone`
    // is the same value under the clearer name now that a second zone sits
    // beside it; new readers should prefer it.
    timezone: timezone || null,
    expertTimezone: timezone || null,
    // Captured at booking time from the buyer's browser rather than derived
    // later: it is what they were looking at when they agreed to the slot, and
    // it is what the confirmation email quotes back to them.
    clientTimezone: clientTimezone || null,
    sessionTitle,
    sessionDuration: Number(sessionDuration) || 60,
    price,
    clientEmail,
    clientPhone: clientPhone || null,
    couponCode: couponCode || null,
    slotHoldId: slotHoldId || null,
    consultation: Boolean(consultation),
    prepaid: Boolean(prepaid),
    status: 'pending',
    paymentStatus: 'unpaid',
    createdAt: new Date().toISOString(),
  });

  return docRef.id;
}

// ─── READ ─────────────────────────────────────────────────────────────────────

/**
 * Fetches a single booking by ID.
 * Returns null if not found.
 */
export async function getBooking(bookingId) {
  const snap = await getDoc(doc(db, BOOKINGS, bookingId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Fetches all bookings for a client (ordered newest first).
 */
export async function getClientBookings(clientId) {
  const q = query(
    collection(db, BOOKINGS),
    where('clientId', '==', clientId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Fetches all bookings for an expert (ordered newest first).
 */
export async function getExpertBookings(expertId) {
  const q = query(
    collection(db, BOOKINGS),
    where('expertId', '==', expertId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ─── UPDATE ───────────────────────────────────────────────────────────────────

/**
 * There is deliberately no client-side "mark this booking paid" function.
 *
 * `status` and `paymentStatus` are written exclusively by stripeWebhook and
 * confirmFreeBooking with the Admin SDK, after Stripe confirms the money
 * arrived — and firestore.rules now refuses the write from anyone else. The
 * expert dashboard used to carry a Confirm button calling a function here that
 * set status:'confirmed' + paymentStatus:'paid' by hand, which showed a client
 * who had abandoned checkout as paid in both dashboards and fed the earnings
 * and "Total Spent" totals with money that never arrived.
 *
 * To let a buyer settle an abandoned booking, send them back through checkout
 * (stripeService.initiatePayment) — createCheckoutSession re-validates the
 * booking and re-takes the slot.
 */

/**
 * Cancels a booking. The only booking field a client or expert may write.
 */
export async function cancelBooking(bookingId) {
  await updateDoc(doc(db, BOOKINGS, bookingId), {
    status: 'cancelled',
  });
}

// ─── SLOT HOLDS ───────────────────────────────────────────────────────────────

/**
 * Reserves a slot for 10 minutes while the client completes Stripe checkout, so
 * two people can't pay for the same time. Lives under the expert
 * (users/{expertId}/bookedSlots) because that's what getAvailableSlots reads.
 *
 * Holds are never swept: an abandoned checkout just lapses, and getAvailableSlots
 * ignores any hold whose expiresAt has passed. Only a paid booking is promoted to
 * status 'confirmed' (by stripeWebhook, server-side — firestore.rules forbids a
 * client writing that status themselves).
 *
 * @returns {string} the hold's doc ID, stored on the booking as slotHoldId
 */
export async function createSlotHold({ expertId, date, time, heldBy }) {
  const now = Date.now();
  const holdRef = await addDoc(collection(db, 'users', expertId, 'bookedSlots'), {
    date,
    time,
    status: 'held',
    heldBy,
    heldAt: now,
    expiresAt: now + HOLD_MINUTES * 60 * 1000,
  });
  return holdRef.id;
}

/** Releases a hold when checkout never happened (payment init threw, or cancelled). */
export async function releaseSlotHold(expertId, slotHoldId) {
  if (!expertId || !slotHoldId) return;
  try {
    await deleteDoc(doc(db, 'users', expertId, 'bookedSlots', slotHoldId));
  } catch (err) {
    // Best-effort: the hold expires on its own within HOLD_MINUTES anyway, so a
    // failure here costs at most one temporarily-unbookable slot — never worth
    // surfacing over the actual payment error that got us here.
    console.error('Failed to release slot hold:', err);
  }
}

/**
 * Confirms a free "Book a Call" booking — no Stripe checkout involved.
 * Calls the backend to create the Google Meet session and send the confirmation
 * email server-side (both require secrets the client can't hold).
 */
export async function confirmFreeBooking(bookingId) {
  if (!FUNCTIONS_URL) {
    throw new Error('Booking system is not configured. Please contact support.');
  }

  const response = await fetch(`${FUNCTIONS_URL}/confirmFreeBooking`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookingId }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Booking confirmation failed (${response.status})`);
  }

  return response.json();
}

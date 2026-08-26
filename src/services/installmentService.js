/**
 * installmentService.js
 * Firestore reads for `installmentPlans` — a custom offering being paid off
 * over several months.
 *
 * Docs are written exclusively by the Cloud Functions (createCheckoutSession
 * opens nothing; stripeWebhook opens the plan on the first payment and updates
 * it as each later one clears), and firestore.rules grants NO client write at
 * all. Every number on a plan is a fact about money that has already moved, so
 * there is nothing here but reads.
 *
 * Plan schema:
 * {
 *   id              : string
 *   buyerId, buyerName, buyerEmail
 *   expertId, expertName, expertEmail
 *   offeringTitle   : string   — matched by title, like everything else sold here
 *   offeringType    : string | null
 *   currency        : string   — the SELLER's, and what every amount below is in
 *   totalCents, depositCents, perPaymentCents, count
 *   payments        : [{ number, amountCents, dueAt, status, paidAt, invoiceId }]
 *                     status: 'paid' | 'due' | 'failed'
 *   paidCount, paidCents
 *   status          : 'active' | 'completed' | 'late' | 'defaulted'
 *   stripeSubscriptionId, stripeSessionId, stripeCustomerId
 *   agreement       : { version, acceptedAt, text }  — frozen at acceptance
 *   createdAt, updatedAt
 * }
 */

import { collection, getDocs, query, where, orderBy } from 'firebase/firestore';
import { db } from '../config/firebase';

const PLANS = 'installmentPlans';

/** Plans this buyer is paying, newest first. */
export async function getBuyerInstallmentPlans(buyerId) {
  if (!buyerId) return [];
  const snap = await getDocs(query(
    collection(db, PLANS),
    where('buyerId', '==', buyerId),
    orderBy('createdAt', 'desc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Plans this expert is being paid through, newest first. */
export async function getExpertInstallmentPlans(expertId) {
  if (!expertId) return [];
  const snap = await getDocs(query(
    collection(db, PLANS),
    where('expertId', '==', expertId),
    orderBy('createdAt', 'desc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * The next payment still to be collected, or null on a finished plan.
 * Position-based rather than date-based: a retried payment moves the calendar
 * but not the queue.
 */
export function nextInstallment(plan) {
  return (plan?.payments || []).find((p) => p.status !== 'paid') || null;
}

/** How a plan should read in a status chip. */
export const PLAN_STATUS_LABEL = {
  active: 'On track',
  completed: 'Paid in full',
  late: 'Payment failed',
  defaulted: 'In default',
};

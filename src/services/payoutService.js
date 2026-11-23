/**
 * payoutService.js
 * The expert/affiliate side of the manual payout pipeline.
 *
 * A payout request now goes through a Cloud Function (`requestPayout`) rather
 * than a direct Firestore write, for three reasons:
 *   • the bank details are written by the Admin SDK, never exposed through loose
 *     client rules (firestore.rules now blocks client creates on payoutRequests);
 *   • a single-open-request rule is enforced server-side — the old client-only
 *     `payoutRequested` flags were racy and let one balance spawn several
 *     'pending' docs (the root of the "stuck pending" admin bug);
 *   • the admin + the requester are emailed server-side (Resend key).
 *
 * Payouts are still 100% manual/off-platform: the admin pays by hand to the
 * details collected here and advances the status in the Admin Dashboard.
 */
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, auth } from '../config/firebase';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

/** Minimum withdrawable balance, in major units. Mirror in functions/index.js. */
export const MIN_PAYOUT = 50;

export const PAYOUT_STATUS_LABEL = {
  pending: 'Pending',
  processing: 'Processing',
  sent: 'Sent',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

/**
 * The bank fields the payout form collects (the "International" set). Payouts
 * are paid by hand off-platform, so these are only for the admin to pay to.
 */
export const PAYOUT_FIELDS = [
  { key: 'accountHolder', label: 'Account holder name', required: true, placeholder: 'As it appears on the account' },
  { key: 'country', label: 'Country', required: true, placeholder: 'e.g. United Kingdom' },
  { key: 'bankName', label: 'Bank name', required: true, placeholder: 'e.g. Barclays' },
  { key: 'accountNumber', label: 'Account number / IBAN', required: true, placeholder: 'Account number or IBAN' },
  { key: 'routingOrSwift', label: 'Routing / SWIFT-BIC', required: true, placeholder: 'Sort code, routing, or SWIFT / BIC' },
  { key: 'note', label: 'Note (optional)', required: false, placeholder: 'Anything the payouts team should know' },
];

export function emptyPayoutDetails() {
  return PAYOUT_FIELDS.reduce((acc, f) => { acc[f.key] = ''; return acc; }, {});
}

/** Returns an error string for the first missing required field, or null. */
export function validatePayoutDetails(details) {
  for (const f of PAYOUT_FIELDS) {
    if (f.required && !String(details?.[f.key] || '').trim()) {
      return `Please fill in “${f.label}”.`;
    }
  }
  return null;
}

/**
 * Submits a payout request via the Cloud Function with the collected bank
 * details. Resolves with { success, alreadyOpen? } — `alreadyOpen` means a
 * request was already in progress (treated as success, not an error).
 */
export async function requestPayout(payoutDetails) {
  if (!FUNCTIONS_URL) throw new Error('Payouts are not configured. Please contact support.');
  if (!auth.currentUser) throw new Error('You must be logged in to request a payout.');

  const idToken = await auth.currentUser.getIdToken();
  const res = await fetch(`${FUNCTIONS_URL}/requestPayout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ payoutDetails }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/**
 * Live subscription to this user's payout requests (newest first) plus the
 * single currently-open one (pending/processing). Equality-only query — no
 * composite index needed; sorted client-side.
 */
export function useOpenPayoutRequest(uid) {
  const [requests, setRequests] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!uid) { setRequests([]); setLoaded(true); return; }
    const q = query(collection(db, 'payoutRequests'), where('affiliateId', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        rows.sort((a, b) => String(b.requestedAt || '').localeCompare(String(a.requestedAt || '')));
        setRequests(rows);
        setLoaded(true);
      },
      (err) => { console.error('[payout] requests listener:', err); setRequests([]); setLoaded(true); },
    );
    return () => unsub();
  }, [uid]);

  const openRequest = requests.find((r) => r.status === 'pending' || r.status === 'processing') || null;
  return { requests, openRequest, loaded };
}

/** The most recent bank details this user submitted, to prefill the form. */
export function lastPayoutDetails(requests) {
  const withDetails = (requests || []).find(
    (r) => r.payoutDetails && Object.keys(r.payoutDetails).length,
  );
  return withDetails ? withDetails.payoutDetails : null;
}

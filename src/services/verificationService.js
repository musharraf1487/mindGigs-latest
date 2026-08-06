/**
 * verificationService.js
 * The expert-side half of the blue-tick flow.
 *
 * The application itself goes through a Cloud Function rather than a direct
 * Firestore write, for two reasons:
 *   • the admin notification email has to be sent server-side (Resend key), and
 *   • `verified` is admin-only in firestore.rules, so the request and the grant
 *     stay firmly separated — an expert can ask, only an admin can award.
 *
 * Granting/revoking is NOT here: an admin writes the flag straight onto the
 * user doc from the Admin Dashboard (the catch-all admin rule allows it), so
 * there's no privileged endpoint to maintain for it.
 */
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { db, auth } from '../config/firebase';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

/** How many experts get the badge for free, before it becomes a paid add-on. */
export const FREE_VERIFICATION_LIMIT = 100;

/** What verification costs once the free spots are gone. Display only — there
 *  is no checkout in this flow; the admin arranges payment off-platform. */
export const VERIFICATION_FEE_LABEL = '$250 / year';

/**
 * Where this user stands: 'verified' | 'pending' | 'rejected' | 'none'.
 * `verified` wins over any stale status string — the flag is the source of
 * truth for the badge, the status only describes the application.
 */
export function verificationState(user) {
  if (!user) return 'none';
  if (user.verified) return 'verified';
  const status = user.verificationStatus;
  if (status === 'pending' || status === 'rejected') return status;
  return 'none';
}

/**
 * Applies for the blue tick. Writes the pending status server-side and emails
 * the admin(s). Safe to call twice — a second call on an already-pending
 * account resolves with { alreadyPending: true } rather than throwing.
 * @param {string} [message] optional note from the expert (max 500 chars)
 */
export async function requestVerification(message = '') {
  if (!FUNCTIONS_URL) {
    throw new Error('Verification requests are not configured. Please contact support.');
  }
  if (!auth.currentUser) {
    throw new Error('You must be logged in to apply for verification.');
  }

  const idToken = await auth.currentUser.getIdToken();
  const response = await fetch(`${FUNCTIONS_URL}/requestVerification`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ message: (message || '').slice(0, 500) }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/**
 * How many experts already carry the badge — drives the "X of 100 free spots
 * left" line. Counted live rather than kept as a counter on config/platform so
 * it can't drift from reality when an admin verifies or revokes by hand.
 *
 * A count query still has to satisfy the read rule for every doc it matches;
 * verified accounts are experts, which are publicly readable. Returns null on
 * failure so callers can simply omit the line rather than blocking the apply
 * button on it.
 */
export async function getVerifiedExpertCount() {
  try {
    const snap = await getCountFromServer(
      query(collection(db, 'users'), where('verified', '==', true)),
    );
    return snap.data().count;
  } catch (err) {
    console.error('[verification] Failed to count verified experts:', err);
    return null;
  }
}

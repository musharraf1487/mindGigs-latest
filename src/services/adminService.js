/**
 * adminService.js
 * Calls the Firebase Cloud Functions that perform privileged admin actions
 * (Admin SDK operations Firestore security rules can't grant on their own,
 * like deleting another user's Firebase Auth account, or minting a token to
 * sign in as them).
 *
 * Transport only — these return raw tokens rather than touching Firebase Auth.
 * Swapping the live session is AuthContext's job, so there's exactly one place
 * that knows how to do it.
 */
import { auth } from '../config/firebase';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

/**
 * POSTs to an admin Cloud Function with the current session's ID token.
 * @param {string} name  function name, e.g. 'adminDeleteUser'
 * @param {object} body  JSON payload
 */
async function callAdminFunction(name, body = {}) {
  if (!FUNCTIONS_URL) {
    throw new Error('Admin tools are not configured. Please contact support.');
  }
  if (!auth.currentUser) {
    throw new Error('You must be logged in to do this.');
  }

  const idToken = await auth.currentUser.getIdToken();

  const response = await fetch(`${FUNCTIONS_URL}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/**
 * Permanently deletes a user's profile (Firestore doc, claimed handle, and
 * Firebase Auth account). Caller must be signed in as an admin.
 * @param {string} targetUid  uid of the profile to remove
 */
export function adminDeleteUser(targetUid) {
  return callAdminFunction('adminDeleteUser', { targetUid });
}

/**
 * Marks a payout request paid, or cancels it — server-side so the expert is
 * emailed and (for 'paid') their pending balance is settled atomically.
 * @param {string} payoutId  the payoutRequests doc id
 * @param {'paid'|'cancel'} action
 * @returns {Promise<{success: boolean, status: string, deductedCents: number}>}
 */
export function adminResolvePayout(payoutId, action) {
  return callAdminFunction('adminResolvePayout', { payoutId, action });
}

/**
 * Mints a custom token that signs the admin in AS another user.
 * Caller must be signed in as an admin.
 * @param {string} targetUid  uid of the profile to borrow
 * @returns {Promise<{token: string, name: string|null, email: string|null}>}
 */
export function adminImpersonateUser(targetUid) {
  return callAdminFunction('adminImpersonateUser', { targetUid });
}

/**
 * Mints a custom token that returns a borrowed session to the admin who
 * started it. Sends the BORROWED session's token — the admin's identity comes
 * from the `impersonatedBy` claim on it, never from anything we pass here.
 * @returns {Promise<{token: string}>}
 */
export function endImpersonation() {
  return callAdminFunction('endImpersonation');
}

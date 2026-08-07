/**
 * authService.js
 * Login-flow helpers that need a server round trip.
 */

import { auth } from '../config/firebase';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

// Relative on purpose — it must resolve to whatever host the app is being
// served from, which is the entire point of it. See public/api/mg.php.
const SAME_ORIGIN_RELAY = '/api/mg.php';

/**
 * Does an account exist for this email?
 *
 * Firebase Auth's email enumeration protection returns the same
 * `auth/invalid-credential` error whether the account doesn't exist or the
 * password was simply wrong. That ambiguity meant a registered user who
 * mistyped their password got told to sign up. This asks the backend, which
 * can tell the difference via the Admin SDK.
 *
 * Only called AFTER a sign-in has already failed — never on a successful
 * login, so the happy path pays nothing for it.
 *
 * @param {string} email
 * @returns {Promise<boolean|null>} true / false, or null when the answer isn't
 *   knowable (endpoint unconfigured, network down, server error). Callers must
 *   treat null as "unknown" and fall back to ambiguous wording rather than
 *   guessing — claiming "no account found" to someone who has one is the exact
 *   bug this function exists to fix.
 */
export async function checkAccountExists(email) {
  const trimmed = (email || '').trim();
  if (!trimmed || !FUNCTIONS_URL) return null;

  try {
    const response = await fetch(`${FUNCTIONS_URL}/checkAccountExists`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: trimmed }),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data.exists === 'boolean' ? data.exists : null;
  } catch (err) {
    console.error('[auth] Account lookup failed:', err);
    return null;
  }
}

/**
 * Moves the signed-in account (or, for an admin, `targetUid`'s account) onto a
 * new email address.
 *
 * The change lands in Firebase Auth AND users/{uid}.email server-side, and it
 * is done the moment this resolves — unlike verifyBeforeUpdateEmail(), which
 * only mails a link and leaves Auth on the old address until somebody clicks
 * it. See the changeUserEmail comment in functions/index.js for why that flow
 * was abandoned and what this costs.
 *
 * `getIdToken(true)` forces a refresh rather than reusing the cached token: the
 * caller has just reauthenticated, and the backend reads auth_time off the
 * token to confirm it. A stale token still carries the OLD auth_time and would
 * be rejected as "please confirm your password again".
 *
 * Tries the Cloud Function directly, then retries through the site's own origin
 * if the browser refused to send the request at all — ad blockers and VPNs
 * block *.cloudfunctions.net by domain. See public/api/mg.php.
 *
 * @param {string} newEmail
 * @param {{targetUid?: string}} [opts]  admin only — whose account to move
 * @returns {Promise<{success: boolean, uid: string, email: string}>}
 * @throws {Error} with the server's user-facing message
 */
export async function changeEmail(newEmail, { targetUid } = {}) {
  if (!FUNCTIONS_URL) {
    throw new Error('Email changes are not configured. Please contact support.');
  }
  if (!auth.currentUser) {
    throw new Error('You must be logged in to do this.');
  }

  const idToken = await auth.currentUser.getIdToken(true);

  const payload = JSON.stringify({ newEmail, ...(targetUid ? { targetUid } : {}) });
  const post = (url) =>
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: payload,
    });

  let response;
  try {
    response = await post(`${FUNCTIONS_URL}/changeUserEmail`);
  } catch (directErr) {
    // fetch() rejects, rather than returning a response, only when the request
    // never completed at the transport layer: offline, DNS, an origin outside
    // the function's CORS allowlist — or the browser refusing to send it at
    // all, which is what an ad blocker, VPN or antivirus web-shield does to
    // *.cloudfunctions.net. Those block by domain, so the API is unreachable
    // from that browser no matter how healthy the server is.
    //
    // Second attempt through the site's own origin, which such filters have no
    // reason to touch — see public/api/mg.php. Deliberately a FALLBACK and not
    // the default: the direct call is one hop instead of two, and the relay is
    // only present on the real deployment (in local dev there's no PHP, and
    // this second attempt simply fails too).
    console.warn('[auth] Direct API call blocked, retrying via same-origin relay:', directErr);
    try {
      response = await post(`${SAME_ORIGIN_RELAY}?fn=changeUserEmail`);
    } catch (relayErr) {
      const wrapped = new Error(
        "Couldn't reach the server. If you're using an ad blocker or VPN, turn it off for this site and try again."
      );
      wrapped.code = 'net/unreachable';
      wrapped.cause = relayErr;
      throw wrapped;
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failed = new Error(data.error || `Request failed (${response.status})`);
    failed.status = response.status;
    failed.code = data.code || null;
    throw failed;
  }
  // A 200 alone isn't proof the change happened: anything that answers the
  // relay path with a page instead of the function — a dev server's SPA
  // fallback, a host that doesn't run PHP — also answers 200. Reporting that
  // as success would tell someone their login had moved when it hadn't.
  if (data.success !== true) {
    throw new Error('The server gave an unexpected response. Your email was not changed.');
  }
  return data;
}

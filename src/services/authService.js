/**
 * authService.js
 * Login-flow helpers that need a server round trip.
 */

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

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

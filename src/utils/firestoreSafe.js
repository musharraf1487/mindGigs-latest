/**
 * firestoreSafe.js
 * Guards for the dashboard's "save the whole list back to the user doc" writes.
 *
 * Every expert-dashboard section (Sessions, Subscriptions, Products, Books,
 * Custom Offerings, Highlights, Offers) edits an array of plain objects in
 * local state and then hands the entire array to updateDoc(). That shape has
 * one sharp edge: the Web SDK rejects the ENTIRE write, client-side and before
 * any network call, if a single value anywhere inside it is `undefined`. One
 * stray key — an id that was never assigned, a field the onboarding wizard
 * didn't write — and a price edit fails with nothing but a generic toast.
 *
 * So list payloads go through sanitizeForFirestore on the way out, and failures
 * are reported with firestoreErrorMessage rather than one catch-all sentence.
 */

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Deep-strips `undefined` from a value bound for Firestore.
 *
 * Object keys holding undefined are DROPPED (Firestore's own semantics for an
 * absent field), and undefined array entries become null, since dropping them
 * would silently shorten the array and shift everything after it.
 *
 * Only plain objects and arrays are walked. Anything else — Timestamp,
 * GeoPoint, Date, FieldValue sentinel — is passed through untouched, because
 * rebuilding one of those as a plain object is what would actually corrupt it.
 */
export function sanitizeForFirestore(value) {
  if (Array.isArray(value)) {
    return value.map(v => (v === undefined ? null : sanitizeForFirestore(v)));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out;
  }
  return value;
}

/**
 * Turns a Firestore write failure into something an expert can act on.
 *
 * The three that actually happen here are worth telling apart: a rules denial
 * usually means a stale/expired session, an offline failure resolves itself,
 * and anything else is a bug we want reported with its code rather than hidden
 * behind "Failed to save changes to database."
 */
export function firestoreErrorMessage(err) {
  switch (err?.code) {
    case 'permission-denied':
      return 'Your session doesn’t have permission to save this. Please sign out and back in, then try again.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'Couldn’t reach the database — check your connection and try again.';
    case 'not-found':
      return 'Your profile record couldn’t be found. Please refresh the page and try again.';
    case 'unauthenticated':
      return 'You’ve been signed out. Please sign in again to save your changes.';
    default:
      return err?.code
        ? `Failed to save changes to database (${err.code}).`
        : 'Failed to save changes to database.';
  }
}

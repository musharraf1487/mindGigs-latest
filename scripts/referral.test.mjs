/**
 * Tests for referral attribution — who gets credited when someone signs up.
 *
 *   npm run test:referral
 *
 * This is money. A visitor who lands on an expert's page and signs up owes that
 * expert a lifetime cut, and the failure mode is silent: nobody notices an
 * attribution that didn't happen, and it cannot be reconstructed afterwards.
 *
 * The bug that prompted these: `getVisitedExpertHandle` was only consulted when
 * an `expertId` had been threaded through the nav call, and the profile's own
 * "Create Your Profile" button didn't thread one. AuthContext still credited the
 * expert (it reads the stored visit directly), so the field sat empty while the
 * banner beside it promised credit — the form contradicting the record.
 *
 * The precedence below is the contract, and it is asserted here rather than
 * left to the three call sites to agree on:
 *   typed / linked code  >  the expert whose page you came from  >  nothing
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/* A localStorage stand-in. The service is written to survive storage being
   unavailable, so the throwing variant below is part of the contract too. */
function installStorage({ throws = false } = {}) {
  const map = new Map();
  globalThis.window = { location: { origin: 'https://www.mindgigs.com' } };
  globalThis.localStorage = {
    getItem: (k) => (throws ? (() => { throw new Error('denied'); })() : (map.has(k) ? map.get(k) : null)),
    setItem: (k, v) => { if (throws) throw new Error('denied'); map.set(k, String(v)); },
    removeItem: (k) => { if (throws) throw new Error('denied'); map.delete(k); },
  };
  return map;
}

let store = installStorage();
const svc = await import('../src/services/referralService.js');
const {
  trackExpertVisit, getVisitedExpertHandle, getStoredReferralCode,
  captureReferralFromUrl, clearStoredReferralCode, buildProfileReferralLink,
  buildPromoLink,
} = svc;

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`ok   ${name}`); return; }
  fail += 1;
  console.log(`FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
};

const UID = 'uid-abc';
const HANDLE = 'janedoe';

/* ── the visit is what actually credits ───────────────────────────────────── */

store = installStorage();
trackExpertVisit(UID, HANDLE);
ok('visit stores the uid AuthContext credits', store.get('mg_referrer') === UID);
ok('visit stores the handle the form shows', store.get('mg_referrer_handle') === HANDLE);
ok('visit window is 30 days',
  Math.round((Number(store.get('mg_referrer_expiry')) - Date.now()) / 86400000) === 30);

/* A showcase expert is seed content with no account to pay. */
store = installStorage();
trackExpertVisit('showcase-7', 'demo');
ok('showcase expert is not tracked', store.get('mg_referrer') === undefined);

store = installStorage();
trackExpertVisit('', 'nobody');
ok('missing uid is not tracked', store.get('mg_referrer') === undefined);

/* ── reading it back ──────────────────────────────────────────────────────── */

store = installStorage();
trackExpertVisit(UID, HANDLE);
ok('unqualified read returns the visited handle', getVisitedExpertHandle() === HANDLE);
ok('read qualified with the matching uid returns it', getVisitedExpertHandle(UID) === HANDLE);
// The guard that stops a profile-hopper crediting the wrong expert.
ok('read qualified with a DIFFERENT uid returns null', getVisitedExpertHandle('uid-other') === null,
  String(getVisitedExpertHandle('uid-other')));

store = installStorage();
store.set('mg_referrer', UID);
store.set('mg_referrer_handle', HANDLE);
store.set('mg_referrer_expiry', String(Date.now() - 1000));
ok('an expired visit does not credit', getVisitedExpertHandle() === null);

store = installStorage();
ok('no visit returns null', getVisitedExpertHandle() === null);

/* ── precedence: this is the contract SignupPage.linkedCode() implements ──── */

const linkedCode = (expertId) => getStoredReferralCode() || getVisitedExpertHandle(expertId || undefined);

store = installStorage();
trackExpertVisit(UID, HANDLE);
ok('visit alone pre-fills, with no expertId threaded through', linkedCode(null) === HANDLE,
  'this is the regression: it used to return null and render an empty field');

store = installStorage();
trackExpertVisit(UID, HANDLE);
globalThis.window.location.search = '?a=SOMECODE';
captureReferralFromUrl();
ok('an explicit ?a= code outranks the visit', linkedCode(null) === 'SOMECODE',
  String(linkedCode(null)));

// First link wins — a later affiliate must not steal an earlier one's click.
globalThis.window.location.search = '?a=LATERCODE';
captureReferralFromUrl();
ok('a later ?a= does not overwrite the first', getStoredReferralCode() === 'SOMECODE');

clearStoredReferralCode();
ok('clearing the code falls back to the visit', linkedCode(null) === HANDLE);

// `?ref=` is the spelling every link shared before Aug 2026 carries — business
// cards and old emails outlive the rename, so it must keep resolving forever.
store = installStorage();
globalThis.window.location.search = '?ref=OLDLINK';
captureReferralFromUrl();
ok('the legacy ?ref= spelling still captures', getStoredReferralCode() === 'OLDLINK',
  String(getStoredReferralCode()));

/* ── degradation ──────────────────────────────────────────────────────────── */

installStorage({ throws: true });
let threw = false;
try { trackExpertVisit(UID, HANDLE); } catch { threw = true; }
ok('storage denied: tracking does not throw', !threw);
let readThrew = false;
let readValue;
try { readValue = getVisitedExpertHandle(); } catch { readThrew = true; }
ok('storage denied: reading does not throw', !readThrew);
ok('storage denied: reading returns null', readValue === null);

/* ── the shareable link still round-trips ─────────────────────────────────── */

installStorage();
ok('profile referral link carries the handle as the code',
  buildProfileReferralLink(HANDLE) === `https://www.mindgigs.com/${HANDLE}?a=${HANDLE}`,
  String(buildProfileReferralLink(HANDLE)));

/* ── promoting SOMEONE ELSE ────────────────────────────────────────────────
   `mindgigs.com/manzoorahmed?a=amiranzur` — Amir's link to Manzoor's profile.
   The visitor lands on Manzoor's page, so Manzoor's visit tracker fires; Amir
   must still be the one credited. This is the whole contract behind
   PromoLinkBuilder and PublicProfile's Share button, and getting it backwards
   pays the wrong person silently. */

const AMIR = 'amiranzur';
const MANZOOR = { uid: 'uid-manzoor', handle: 'manzoorahmed' };

ok('a promo link points at the target and carries the sharer',
  buildPromoLink(MANZOOR.handle, AMIR) === `https://www.mindgigs.com/${MANZOOR.handle}?a=${AMIR}`,
  String(buildPromoLink(MANZOOR.handle, AMIR)));

ok('a promo link needs both halves',
  buildPromoLink(MANZOOR.handle, null) === null && buildPromoLink(null, AMIR) === null);

// Replay the real page load, in order: App.jsx captures ?a= on first paint,
// then PublicProfile's snapshot lands and tracks the visit.
store = installStorage();
globalThis.window.location.search = `?a=${AMIR}`;
captureReferralFromUrl();
trackExpertVisit(MANZOOR.uid, MANZOOR.handle);

ok('the visit still records the profile that was opened',
  store.get('mg_referrer') === MANZOOR.uid);
ok('the sharer survives the target overwriting mg_referrer_handle',
  getStoredReferralCode() === AMIR, String(getStoredReferralCode()));
ok('the signup field shows the SHARER, not the profile it opened',
  linkedCode(MANZOOR.uid) === AMIR, String(linkedCode(MANZOOR.uid)));

// AuthContext ranks a resolved code above the stored visit, so the field above
// is also what gets written. Clearing it is the only way Manzoor takes over.
clearStoredReferralCode();
ok('clearing the sharer falls back to the profile that was opened',
  linkedCode(MANZOOR.uid) === MANZOOR.handle, String(linkedCode(MANZOOR.uid)));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

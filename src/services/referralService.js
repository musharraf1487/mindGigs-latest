/**
 * referralService.js
 * Referral-link capture: `https://mindgigs.com/?ref=CODE`
 *
 * An affiliate (expert or client) shares a link carrying their coupon code.
 * A visitor who arrives on it gets that code stored locally and pre-filled into
 * the signup form's referral field, so they never have to type it — the same
 * attribution that used to depend on the visitor remembering a 6-char code.
 *
 * The stored code is consumed by SignupPage and resolved server-side by the
 * normal signup path (resolveCouponCode), so a link and a hand-typed code end
 * up in exactly the same place. Nothing here decides commissions.
 *
 * `?ref=` is a query param rather than a path segment on purpose: it composes
 * with the vanity URLs App.jsx already routes on, so an expert can share
 * `mindgigs.com/their-handle?ref=their-handle` and both the profile page and
 * the referral attribution work.
 *
 * Persistence: localStorage with a 30-day window — the classic affiliate-cookie
 * behaviour. Someone can click a link today and sign up next week and the
 * referrer still gets credit. sessionStorage would drop it the moment the tab
 * closes, which loses most real-world referrals.
 */

const STORAGE_KEY = 'mindgigs_referral';
const WINDOW_DAYS = 30;
const WINDOW_MS = WINDOW_DAYS * 24 * 60 * 60 * 1000;

export const REFERRAL_WINDOW_DAYS = WINDOW_DAYS;

/**
 * The short alias for `?ref=`. Exported so App.jsx strips exactly the same
 * params this module reads — a captured code left in the address bar is one a
 * visitor can copy and hand to someone else.
 */
export const REFERRAL_PARAM_ALIAS = 'a';

function siteOrigin() {
  return typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://mindgigs.com';
}

/** Builds the shareable link for a coupon code (expert handle or 6-char code). */
export function buildReferralLink(code) {
  if (!code) return null;
  return `${siteOrigin()}/?ref=${encodeURIComponent(code)}`;
}

/**
 * An expert's vanity URL with their own handle attached as the referral code —
 * one link that both shows their profile and pre-fills their code at signup.
 * An expert's handle IS their coupon, so the two are always the same value.
 */
export function buildProfileReferralLink(handle) {
  if (!handle) return null;
  return `${siteOrigin()}/${handle}?ref=${encodeURIComponent(handle)}`;
}

/**
 * Reads `?ref=` off the current URL and stores it, then returns the code.
 * Returns null when the URL carries no referral.
 *
 * The caller is responsible for stripping the param from the address bar —
 * App.jsx does that alongside its existing ?payment= cleanup, so a shared or
 * bookmarked URL doesn't keep re-applying a referral the visitor already used.
 *
 * First link wins: if a code is already stored and still inside its window, a
 * later link does NOT overwrite it. Otherwise the last affiliate to get a click
 * would silently steal an earlier one's attribution.
 */
export function captureReferralFromUrl() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  // `?a=` is an accepted alias for `?ref=`. It is the form the Make Money guide
  // (/makemoney) hands affiliates — "just add ?a=yourusername to any page" — and
  // links printed on business cards and slides outlive any wording we change
  // here, so both spellings have to keep working. `ref` wins if a link somehow
  // carries both.
  const raw = params.get('ref') || params.get(REFERRAL_PARAM_ALIAS);
  const code = raw ? raw.trim() : '';
  if (!code) return null;

  const existing = getStoredReferralCode();
  if (existing) return existing;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, capturedAt: Date.now() }));
  } catch (_) {
    // Private mode / storage disabled — the code is still returned so the
    // current page load can use it; it just won't survive a reload.
  }
  return code;
}

/** The stored referral code, or null if absent, malformed, or past its window. */
export function getStoredReferralCode() {
  if (typeof window === 'undefined') return null;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!stored?.code || !stored?.capturedAt) return null;
    if (Date.now() - stored.capturedAt > WINDOW_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return stored.code;
  } catch (_) {
    return null;
  }
}

/**
 * Records that this visitor landed on an expert's public page.
 *
 * Attribution from a page view, on the same 30-day window as `?ref=`. Written
 * to `mg_referrer_*`, which AuthContext reads directly at signup — so this call
 * is what actually credits the expert, not merely what pre-fills a form.
 *
 * Lives here rather than inline in each page because there is now more than one
 * public page an expert can be found on: the profile, and the blog. A visitor
 * who arrives from Google on a post and signs up is exactly the case the blog
 * exists to create, and it credited nobody while this logic sat only in
 * PublicProfile.
 *
 * Showcase experts are skipped — they are seed content with no account to pay.
 */
export function trackExpertVisit(expertId, handle) {
  if (typeof window === 'undefined') return;
  const id = String(expertId || '');
  if (!id || id.startsWith('showcase-')) return;
  try {
    localStorage.setItem('mg_referrer', id);
    if (handle) localStorage.setItem('mg_referrer_handle', String(handle));
    localStorage.setItem('mg_referrer_expiry', String(Date.now() + WINDOW_MS));
  } catch (_) {
    // Private mode — the visit just won't be remembered.
  }
}

/**
 * The handle of the expert whose profile was last visited, or null.
 *
 * Written by PublicProfile's visit tracker (and mirrored here by App.jsx's
 * ?ref= capture) into the `mg_referrer_*` keys, on the same 30-day window.
 * That visit ALREADY creates attribution at signup — AuthContext falls back to
 * it — but it lives in a different pair of keys than `?ref=`, so the signup
 * form used to show an empty referral field while promising in the banner
 * above that the expert would be credited. SignupPage reads this to pre-fill
 * the field so what's on screen matches what actually gets recorded.
 *
 * An expert's handle IS their coupon code, so it resolves through the ordinary
 * resolveCouponCode path exactly like a typed code.
 */
export function getVisitedExpertHandle(expectedUid) {
  if (typeof window === 'undefined') return null;
  try {
    const handle = localStorage.getItem('mg_referrer_handle');
    const expiry = Number(localStorage.getItem('mg_referrer_expiry') || 0);
    if (!handle || !expiry || expiry < Date.now()) return null;
    // The stored handle must belong to the expert the caller is asking about.
    // Both keys are rewritten together on every profile view, but a visitor who
    // hops from one profile to another and hits "sign up" before the second
    // profile's snapshot lands would otherwise pre-fill the PREVIOUS expert's
    // code — and a code outranks the link in signup, so that would silently
    // credit the wrong person. Blank is fine here; the link still attributes.
    if (expectedUid && localStorage.getItem('mg_referrer') !== String(expectedUid)) return null;
    return handle;
  } catch (_) {
    return null;
  }
}

/** Clears the stored referral — called once it has been used at signup. */
export function clearStoredReferralCode() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (_) {}
}

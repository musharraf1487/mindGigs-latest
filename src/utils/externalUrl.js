/**
 * Normalizes an expert-entered outbound URL into something safe to hand to
 * window.open() or an href.
 *
 * These strings are typed into the dashboard by one user and then clicked by
 * the public, so the scheme can't be trusted: `javascript:...` in a link field
 * executes in the opened context, and `data:`/`vbscript:` are the same class of
 * problem. Only http and https get through; everything else returns null and
 * the caller hides the affordance entirely.
 *
 * Also fixes the common "substack.com/me" (no scheme) input, which the browser
 * would otherwise resolve as a relative path against mindgigs.com.
 */
export function safeExternalUrl(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  // A bare domain has no scheme to validate — assume https rather than letting
  // it fall through as a relative path.
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** True when the value is either empty or a usable http(s) URL. */
export function isBlankOrSafeUrl(raw) {
  return !String(raw ?? '').trim() || !!safeExternalUrl(raw);
}

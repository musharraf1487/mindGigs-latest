/**
 * newsletterMarkdown.js
 * The mini formatting syntax experts write newsletters in, turned into email-safe HTML.
 *
 * Deliberately NOT utils/richText.js: that one renders React elements for the
 * app's own UI, and an email body has to be a string of HTML with inline styles
 * (email clients have no stylesheet). Same spirit though — the input is escaped
 * first, so nothing an expert types can inject markup into the mail they send.
 *
 * ── KEEP IN SYNC with newsletterBodyToHtml() in functions/index.js ───────────
 * The dashboard preview renders with this copy and the actual email is built
 * with that one; if they drift, experts preview something they didn't send.
 * functions/ has its own package.json and can't import from the Vite app, which
 * is the same reason SUPPORTED_STRIPE_CURRENCIES is duplicated over there.
 */

const TEAL = '#1AB8A0';

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Only http(s) links survive. A `javascript:` or `data:` href in an email is
 * either stripped by the client or a phishing vector, and the expert typed the
 * link themselves, so silently rendering it as plain text is the safe read.
 */
function safeHref(url) {
  // The URL arrives already escaped (see escapeHtml above), so an `&` in a query
  // string is sitting there as `&amp;` — decode it back before validating and
  // re-encode only what an attribute value actually needs.
  const decoded = String(url).replace(/&amp;/g, '&').trim();
  if (!/^https?:\/\//i.test(decoded)) return null;
  return decoded.replace(/&/g, '&amp;').replace(/"/g, '%22');
}

/**
 * `**bold**`, `*italic*`, `[text](url)` and newlines → HTML.
 * Everything else is literal text.
 */
export function newsletterBodyToHtml(body) {
  return escapeHtml(body)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, url) => {
      const href = safeHref(url);
      // A rejected link stays as the literal text the expert typed, so they can
      // see in the preview which one didn't take.
      return href
        ? `<a href="${href}" style="color:${TEAL};font-weight:600;">${label}</a>`
        : match;
    })
    .replace(/\n/g, '<br>');
}

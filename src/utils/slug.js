// Turns a title into a URL-safe slug, e.g. "The Founder's Playbook" -> "the-founders-playbook".
// This is the LEGACY, dash-inserting transform. It is deliberately kept intact:
// books and posts saved before custom slugs existed carry no stored `slug`, and
// their public URL is derived from the title this way — so this stays the
// fallback spelling and the backward-compatible match for old shared links.
export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// The slug transform used for NEW/edited items and for the author's own custom
// URL input. Unlike slugify it does NOT auto-insert dashes: spaces and
// punctuation are stripped so a title runs together ("Poverty to Prosperity" ->
// "povertytoprosperity"), while dashes the author types on purpose are kept
// ("poverty-to-prosperity", "my-guide"). That is the whole difference and the
// whole point — the default is dash-free, dashes are opt-in.
export function normalizeSlug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '') // strip everything except a-z, 0-9 and '-' (spaces vanish)
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// A typing-friendly version of normalizeSlug for an <input> onChange. Same
// character rules, but it keeps a single trailing dash so the author can
// actually type one in the middle of a slug — normalizeSlug trims trailing
// dashes on every keystroke, which would make "poverty-" collapse to "poverty"
// before the next word could attach. The full normalizeSlug runs again on save
// (makeSlug / resolveBookSlug) to drop any leftover trailing dash.
export function normalizeSlugInput(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+/, '');
}

// The canonical slug for a book. A stored custom slug wins; otherwise the book
// keeps its legacy title-derived address so existing URLs don't move until the
// author re-saves the book (which is when a `slug` first gets written).
//
// Books are an array on the expert's user doc with no persistent id, so the
// slug is also the book's stable handle for checkout/download — see
// buildBookRef in ./book.js.
export function bookSlugOf(book) {
  return normalizeSlug(book?.slug) || slugify(book?.title);
}

// Shareable per-offer slug for an expert's public profile, e.g.
// mindgigs.com/{handle}/{offerSlug}. Deliberately stricter than the book
// transforms above: it keeps ONLY letters, digits and the colon, dropping
// spaces, dashes and every other character so a title runs together as plain
// text ("60-min Strategy Call" -> "60minstrategycall"). The colon is kept on
// purpose so a "1:1 Session" title reads as "1:1session" rather than losing
// the shape of the name. These links point at an offer CARD on the profile
// (they scroll to and highlight it), so the slug only has to be stable and
// unique enough to find that card — it is derived from the title live on both
// sides, never stored.
export function offerSlug(title) {
  return String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9:]+/g, '');
}

// Find the offer on an expert doc addressed by an incoming URL slug, scanning
// the four offer lists the public profile renders (books are excluded — they
// have their own /{handle}/{book-slug} address). Order is fixed so a slug that
// two offers happen to share always resolves to the same one. Returns the
// matched offer object, or null. Used by the router to tell an offer link
// apart from a book link at the same /{handle}/{segment} position.
export function findOfferBySlug(expert, incoming) {
  const want = offerSlug(incoming);
  if (!want || !expert) return null;
  const lists = [
    expert.sessionsList,
    expert.subscriptionsList,
    expert.subscriptions,
    expert.productsList,
    expert.customOfferingsList,
  ];
  for (const list of lists) {
    const match = (list || []).find((o) => offerSlug(o?.title) === want);
    if (match) return match;
  }
  return null;
}

// Whether an incoming URL slug addresses this book. Tolerant on purpose so a
// link shared or indexed before the author set a custom slug still resolves:
// matches the canonical slug, the legacy title slug, and any superseded slug
// kept in `slugAliases`. The canonical address is then restored in the bar.
export function bookSlugMatches(book, incoming) {
  const want = String(incoming || '').toLowerCase();
  if (!want) return false;
  if (bookSlugOf(book) === want) return true;
  if (slugify(book?.title) === want) return true;
  return (book?.slugAliases || []).some((a) => String(a).toLowerCase() === want);
}

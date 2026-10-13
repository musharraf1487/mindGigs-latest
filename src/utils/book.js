import { bookSlugOf } from './slug';

// Buy Now, Buy on Amazon and the expert's own custom button are independently
// optional purchase options for a book. Existing books saved before this became
// separate toggles only have the old single `cta` field ('Buy Now' | 'Buy on
// Amazon') — this infers sensible defaults from it so pre-existing listings keep
// working until the expert re-saves them from the editor (which writes the
// explicit fields).
export function getBookPurchaseFlags(book) {
  if (!book) return { buyNow: false, amazon: false, custom: false };
  const buyNow = book.buyNowEnabled ?? (book.cta !== 'Buy on Amazon');
  const amazon = book.amazonEnabled ?? (book.cta === 'Buy on Amazon' && !!book.link);
  const custom = !!book.customEnabled && !!book.customLink;
  return { buyNow, amazon, custom };
}

// The custom button is only as useful as its label, but a book saved with the
// toggle on and the label blank shouldn't render an unlabelled button.
export function getBookCustomLabel(book) {
  return String(book?.customLabel || '').trim() || 'Buy Book';
}

// ─── The hosted PDF ──────────────────────────────────────────────────────────

/**
 * The book's PDF, as stored on the record. `filePath` is a Cloud Storage path,
 * NOT a download URL, and that distinction is the whole security model: books
 * live in the expert's publicly readable user doc, and a Firebase download URL
 * is a bearer token, so a URL on the record would give the paid PDF away to
 * anyone who reads the profile. Reads go through the getBookDownload Cloud
 * Function, which verifies the purchase first (see storage.rules).
 */
export function getBookFile(book) {
  const path = String(book?.filePath || '').trim();
  if (!path) return null;
  return {
    path,
    name: String(book?.fileName || '').trim() || 'book.pdf',
    size: Number(book?.fileSize) || 0,
  };
}

/**
 * Whether a buyer gets anything at all from "Buy Now" — a hosted PDF, or the
 * external delivery link books used before PDFs were hosted here. The legacy
 * branch stays readable (old listings still deliver) even though the editor no
 * longer offers a link field.
 */
export function bookHasDownload(book) {
  return !!getBookFile(book) || !!String(book?.deliveryLink || '').trim();
}

/**
 * How a book is addressed everywhere outside the expert's own dashboard —
 * public URL, QR code, checkout metadata, download gate.
 *
 * Books are an array on the expert's user doc and carry no persistent id of
 * their own: the dashboard re-derives `book-${index}` on every load and strips
 * it again before writing. The expert plus the book's slug is therefore the
 * only stable handle, and it's already what /{handle}/{book-slug} uses.
 *
 * Uses the canonical slug (bookSlugOf): the stored custom slug if the author
 * set one, else the legacy title slug. Old purchases keep resolving even when a
 * book's slug changes, because buyerOwnsBook (functions/index.js) also matches
 * a purchase by item title, not only by this ref.
 */
export function buildBookRef(expertId, book) {
  const slug = bookSlugOf(book);
  return expertId && slug ? `${expertId}__${slug}` : null;
}

/** Inverse of buildBookRef. Returns null for anything malformed. */
export function parseBookRef(ref) {
  const raw = String(ref || '');
  const sep = raw.indexOf('__');
  if (sep < 1) return null;
  const expertId = raw.slice(0, sep);
  const bookSlug = raw.slice(sep + 2);
  return expertId && bookSlug ? { expertId, bookSlug } : null;
}

/** Human-readable file size for the upload box and the download modal. */
export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

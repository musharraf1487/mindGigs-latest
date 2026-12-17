/**
 * bookReviewService.js — reader reviews on a book's own page
 * (mindgigs.com/{handle}/{book-slug}).
 *
 * LOCAL PROTOTYPE (branch local-profile-redesign). Only readers who bought or
 * downloaded the book can review it: "downloaded" is a free book, which
 * confirmFreeSale also records in `purchases`, so one check covers both.
 *
 * Live design (not deployed):
 *   bookReviews/{purchaseId}
 *     expertId, bookSlug, bookRef, bookTitle,
 *     buyerId, buyerName, verified: 'purchase' | 'download',
 *     rating (1-5), headline, text, createdAt, updatedAt
 *   The document id IS the purchase id, so one purchase gives one review, and
 *   firestore.rules can check that purchase belongs to the reviewer with a
 *   single get() (see the bookReviews block there).
 *
 * In `vite` dev mode the local preview reads the LIVE Firebase project, so
 * nothing here writes to Firestore in dev: reviews are kept in this browser's
 * localStorage, with a few sample reviews so the layout can be judged. Set
 * VITE_BOOK_REVIEWS_LIVE=1 to use Firestore from dev (only once the rules are
 * deployed).
 */
import { collection, query, where, getDocs, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { bookSlugOf } from '../utils/slug';
import { parsePriceCents } from '../utils/price';

const COLL = 'bookReviews';
export const REVIEWS_LOCAL = !!import.meta.env.DEV && import.meta.env.VITE_BOOK_REVIEWS_LIVE !== '1';
const LS_KEY = 'mg.bookReviews.local.v1';

const lower = (s) => String(s || '').trim().toLowerCase();

// ── local (dev) store ───────────────────────────────────────────────────────
function readLocal() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; }
}
function writeLocal(list) {
  localStorage.setItem(LS_KEY, JSON.stringify(list));
}

/** Three clearly-marked sample reviews per book, dev only. */
function sampleReviews(expertId, book) {
  const slug = bookSlugOf(book);
  const t = book.title;
  const day = 24 * 3600 * 1000;
  const base = Date.now();
  return [
    { rating: 5, buyerName: 'Sana K.', verified: 'download', ago: 3,
      headline: 'Clear, practical and honest',
      text: `I read ${t} over a weekend. The ideas are simple to follow and the examples feel real, not motivational fluff. I have already started applying two of the chapters.` },
    { rating: 4, buyerName: 'Omar R.', verified: 'purchase', ago: 11,
      headline: 'Worth it for the frameworks alone',
      text: 'Some parts could be shorter, but the frameworks are useful and I keep coming back to them. Good value.' },
    { rating: 5, buyerName: 'Hina M.', verified: 'download', ago: 26,
      headline: 'Recommended it to my whole team',
      text: 'Easy language, short chapters, and it respects your time. The author clearly writes from experience.' },
  ].map((r, i) => ({
    id: `sample-${slug}-${i}`,
    sample: true,
    expertId, bookSlug: slug, bookTitle: t, buyerId: `sample-${i}`,
    rating: r.rating, headline: r.headline, text: r.text, buyerName: r.buyerName, verified: r.verified,
    createdAt: new Date(base - r.ago * day).toISOString(),
  }));
}

function matchesBook(r, expertId, book) {
  if (String(r.expertId) !== String(expertId)) return false;
  return r.bookSlug === bookSlugOf(book) || lower(r.bookTitle) === lower(book.title);
}

const newestFirst = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

// ── reads ───────────────────────────────────────────────────────────────────
/** Every review of every book by one expert (for ratings on the profile). */
export async function listExpertBookReviews(expertId, books = []) {
  if (!expertId) return [];
  if (REVIEWS_LOCAL) {
    const mine = readLocal().filter((r) => String(r.expertId) === String(expertId));
    const samples = books.flatMap((b) => sampleReviews(expertId, b));
    return [...mine, ...samples].sort(newestFirst);
  }
  const snap = await getDocs(query(collection(db, COLL), where('expertId', '==', expertId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(newestFirst);
}

/** Reviews of one book, newest first. */
export async function listBookReviews(expertId, book) {
  if (!expertId || !book) return [];
  const all = await listExpertBookReviews(expertId, REVIEWS_LOCAL ? [book] : []);
  return all.filter((r) => matchesBook(r, expertId, book));
}

/** { average, count, histogram: {5: n, ..., 1: n} } */
export function summarize(reviews) {
  const histogram = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  reviews.forEach((r) => {
    const n = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
    histogram[n] += 1;
    sum += n;
  });
  const count = reviews.length;
  return { average: count ? sum / count : 0, count, histogram };
}

/**
 * The signed-in reader's purchase or download of this book, or null.
 * Mirrors buyerOwnsBook in functions/index.js: a purchase matches on the
 * book's ref, or on the seller plus the title for older purchases. Reading
 * one's own purchases is allowed by firestore.rules (read-only).
 */
export async function findReviewablePurchase(uid, expertId, book) {
  if (!uid || !expertId || !book) return null;
  const snap = await getDocs(query(collection(db, 'purchases'), where('buyerId', '==', uid)));
  const ref = `${expertId}__${bookSlugOf(book)}`;
  const hit = snap.docs.find((d) => {
    const p = d.data();
    if (p.bookRef && p.bookRef === ref) return true;
    return String(p.expertId) === String(expertId) && lower(p.itemTitle) === lower(book.title);
  });
  if (!hit) return null;
  const paid = Number(hit.data().price) > 0;
  return { id: hit.id, verified: paid ? 'purchase' : 'download' };
}

/** A pretend purchase for trying the review form in the local preview. */
export function localPreviewPurchase(book) {
  return { id: `local-preview-${bookSlugOf(book)}`, verified: parsePriceCents(book.price) > 0 ? 'purchase' : 'download', preview: true };
}

// ── writes ──────────────────────────────────────────────────────────────────
export async function saveBookReview({ purchase, expertId, book, user, buyerName, rating, headline, text, existing }) {
  const now = new Date().toISOString();
  const review = {
    expertId,
    bookSlug: bookSlugOf(book),
    bookRef: `${expertId}__${bookSlugOf(book)}`,
    bookTitle: book.title,
    buyerId: user?.uid || 'local-preview',
    buyerName: String(buyerName || '').trim() || 'mindGigs reader',
    verified: purchase.verified,
    rating: Math.min(5, Math.max(1, Math.round(rating))),
    headline: String(headline || '').trim().slice(0, 140),
    text: String(text || '').trim().slice(0, 4000),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  if (REVIEWS_LOCAL) {
    const list = readLocal().filter((r) => r.id !== purchase.id);
    list.push({ id: purchase.id, local: true, ...review });
    writeLocal(list);
    return { id: purchase.id, local: true, ...review };
  }
  await setDoc(doc(db, COLL, purchase.id), review);
  return { id: purchase.id, ...review };
}

export async function deleteBookReview(id) {
  if (REVIEWS_LOCAL) {
    writeLocal(readLocal().filter((r) => r.id !== id));
    return;
  }
  await deleteDoc(doc(db, COLL, id));
}

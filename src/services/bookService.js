/**
 * bookService.js
 * The buyer's side of a hosted book PDF.
 *
 * The PDF itself is unreadable by every client (storage.rules denies reads on
 * bookfiles/**), and the book record carries only its Storage path — never a
 * URL. This is the one way to get at the file: the Cloud Function verifies the
 * caller bought the book (or that it's priced at zero) and hands back a signed
 * URL that expires within the hour.
 */

import { auth } from '../config/firebase';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

async function callGetBookDownload(expertId, bookSlug, stream) {
  if (!FUNCTIONS_URL) {
    throw new Error('Downloads are not configured. Please contact support.');
  }
  if (!expertId || !bookSlug) {
    throw new Error('This book is missing its download details.');
  }
  if (!auth.currentUser) {
    throw new Error('Please log in to download this book.');
  }

  const idToken = await auth.currentUser.getIdToken();
  return fetch(`${FUNCTIONS_URL}/getBookDownload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ expertId, bookSlug, stream: !!stream }),
  });
}

/**
 * Requests a download for one book, and returns something the UI can put
 * straight on an <a href>.
 *
 * Normally that's a Cloud Storage signed URL good for an hour. When the
 * deployment can't mint one (the runtime service account needs signBlob, which
 * isn't granted by default) the function streams the PDF instead — so the
 * bytes are pulled here and wrapped in an object URL, and the modal above
 * neither knows nor cares which of the two it got.
 *
 * @param {string} expertId  Expert's Firestore uid
 * @param {string} bookSlug  slugify(book.title) — see buildBookRef in utils/book
 * @returns {Promise<{url: string, fileName: string, fileSize: number, title: string}>}
 */
export async function requestBookDownload(expertId, bookSlug) {
  const response = await callGetBookDownload(expertId, bookSlug, false);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Download request failed (${response.status})`);
  }

  if (data.mode === 'stream') {
    const streamed = await callGetBookDownload(expertId, bookSlug, true);
    if (!streamed.ok) {
      const err = await streamed.json().catch(() => ({}));
      throw new Error(err.error || `Download failed (${streamed.status})`);
    }
    const blob = await streamed.blob();
    return { ...data, url: URL.createObjectURL(blob) };
  }

  if (!data.url) throw new Error('No download link was returned. Please try again.');
  return data;
}

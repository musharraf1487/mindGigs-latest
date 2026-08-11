/**
 * newsletterService.js
 * Firestore reads/writes for the expert newsletter, plus the two Cloud Function
 * calls that can't be done from the client.
 *
 * Two NEW collections, neither of them touched by anything else:
 *
 * subscribers/{autoId}:
 *   expertId     : string
 *   email        : string   (lowercased, trimmed — the dedupe key with expertId)
 *   name         : string | null
 *   status       : 'active' | 'unsubscribed' | 'bounced'
 *   subscribedAt : ISO string
 *   source       : 'profile' | 'booking' | 'manual'
 *
 * newsletters/{autoId}:
 *   expertId, expertName, expertEmail, expertHandle,
 *   expertImage, expertHeadline   — denormalized so the sender can build the
 *                                   email without a second users/ read
 *   subject, previewText
 *   blocks          : the section array the composer edits (see
 *                     utils/newsletterBlocks.js) — absent on anything written
 *                     before the block editor
 *   email           : email-level settings (colours, width, which parts show)
 *   body, imageUrl  : the pre-block format, still read as a fallback so an old
 *                     newsletter renders exactly as it was sent
 *   status          : 'draft' | 'sending' | 'sent' | 'failed'
 *   sentAt          : ISO string | null
 *   totalRecipients, delivered, bounced, failed : number
 *   createdAt       : ISO string
 *
 * ── Why subscribing goes through a Cloud Function ────────────────────────────
 * Anyone can subscribe, signed in or not, so a Firestore create rule that
 * allowed it would have to be open to unauthenticated writes — i.e. an open
 * door for anyone with the project ID to fill the collection. subscribeToExpert
 * below POSTs to subscribeToNewsletter instead, which validates the address,
 * checks the expert exists and writes with the Admin SDK. firestore.rules
 * therefore grants NO client create on subscribers/ at all.
 */

import {
  collection, doc, addDoc, getDoc, getDocs, updateDoc, deleteDoc,
  query, where, orderBy,
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { sanitizeForFirestore } from '../utils/firestoreSafe';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

// ─── SUBSCRIBERS ──────────────────────────────────────────────────────────────

/**
 * Counts by status for the dashboard's stat row.
 * Counted client-side off one query rather than four count() calls — an expert's
 * list is small enough that a single read is cheaper than four aggregations.
 */
export async function getSubscriberStats(expertId) {
  const snap = await getDocs(query(
    collection(db, 'subscribers'),
    where('expertId', '==', expertId),
  ));
  let active = 0, unsubscribed = 0, bounced = 0;
  snap.docs.forEach((d) => {
    const status = d.data().status;
    if (status === 'active') active++;
    else if (status === 'unsubscribed') unsubscribed++;
    else if (status === 'bounced') bounced++;
  });
  return { total: snap.size, active, unsubscribed, bounced };
}

/** The expert's subscriber list, newest first. */
export async function getSubscribers(expertId) {
  const snap = await getDocs(query(
    collection(db, 'subscribers'),
    where('expertId', '==', expertId),
    orderBy('subscribedAt', 'desc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Subscribes an email to an expert's newsletter.
 *
 * Server-side (see the note at the top of this file) — the response tells the
 * caller which of the three things happened rather than throwing on the two
 * that aren't errors.
 *
 * @returns {Promise<'subscribed'|'resubscribed'|'already_subscribed'>}
 */
export async function subscribeToExpert(expertId, email, name, source = 'profile') {
  if (!FUNCTIONS_URL) {
    throw new Error('Newsletter signup is not configured. Please contact support.');
  }
  const response = await fetch(`${FUNCTIONS_URL}/subscribeToNewsletter`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expertId, email, name: name || null, source }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data.error || `Subscription failed (${response.status})`);
  }
  return data.result;
}

/**
 * Removes someone from the list by hand.
 *
 * Marks them 'unsubscribed' rather than deleting the doc: the row is what stops
 * the same address being silently re-added by a later signup, and it's the only
 * record that they were ever on the list.
 */
export async function removeSubscriber(subscriberId) {
  await updateDoc(doc(db, 'subscribers', subscriberId), { status: 'unsubscribed' });
}

// ─── NEWSLETTERS ──────────────────────────────────────────────────────────────

/**
 * Creates or updates a draft. Returns the doc ID either way, so the compose
 * screen can keep saving into the same draft instead of littering the history.
 *
 * An update deliberately writes only the three editable fields — the counters
 * and `sentAt` belong to the send, and re-writing them from the client would
 * let a stale editor zero out a report.
 */
export async function saveDraft(data) {
  // The document the composer edits. `body` is kept as a plain-text mirror of
  // the blocks: it is what the history list and any future text/plain part read,
  // and a newsletter written before the block editor still has ONLY this field —
  // newsletterRenderer falls back to it when `blocks` is empty, which is what
  // lets an already-sent mail render exactly as it went out.
  const content = sanitizeForFirestore({
    subject: data.subject,
    previewText: data.previewText || '',
    blocks: data.blocks || [],
    email: data.email || {},
    body: data.body || '',
    imageUrl: data.imageUrl || null,
    status: 'draft',
  });

  if (data.id) {
    await updateDoc(doc(db, 'newsletters', data.id), content);
    return data.id;
  }
  const ref = await addDoc(collection(db, 'newsletters'), {
    expertId: data.expertId,
    expertName: data.expertName || '',
    expertEmail: data.expertEmail || '',
    expertHandle: data.expertHandle || '',
    expertImage: data.expertImage || null,
    expertHeadline: data.expertHeadline || null,
    ...content,
    sentAt: null,
    totalRecipients: 0,
    delivered: 0,
    bounced: 0,
    failed: 0,
    createdAt: new Date().toISOString(),
  });
  return ref.id;
}

/** Every newsletter this expert has written — drafts and sends alike, newest first. */
export async function getNewsletters(expertId) {
  const snap = await getDocs(query(
    collection(db, 'newsletters'),
    where('expertId', '==', expertId),
    orderBy('createdAt', 'desc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getNewsletter(id) {
  const snap = await getDoc(doc(db, 'newsletters', id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function deleteDraft(id) {
  await deleteDoc(doc(db, 'newsletters', id));
}

/**
 * Sends a saved newsletter to every active subscriber, via Gmail.
 *
 * Carries the caller's ID token: the function re-reads the newsletter and
 * refuses to send one whose expertId isn't the caller's, so knowing a doc ID is
 * not enough to mail someone else's list under their name.
 *
 * @returns {Promise<{delivered: number, bounced: number, failed: number, total: number}>}
 */
export async function sendNewsletter(newsletterId) {
  if (!FUNCTIONS_URL) {
    throw new Error('Newsletter sending is not configured. Please contact support.');
  }
  if (!auth.currentUser) throw new Error('You must be logged in to send a newsletter.');

  const idToken = await auth.currentUser.getIdToken();
  const response = await fetch(`${FUNCTIONS_URL}/sendNewsletter`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ newsletterId }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data.error || `Send failed (${response.status})`);
  }
  return data;
}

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
 *   status          : 'draft' | 'scheduled' | 'queued' | 'sending' | 'sent' | 'failed'
 *   scheduledFor    : ISO string | null   — when a 'scheduled' one goes out
 *   scheduledTimezone : IANA zone the expert picked that time in (display only)
 *   sentAt          : ISO string | null
 *   totalRecipients, delivered, bounced, failed, processed : number
 *   sendCursor      : last subscriber doc ID mailed — the resumable send's
 *                     bookmark, written by the Cloud Function only
 *   createdAt, updatedAt : ISO strings
 *
 * ── Who moves `status` ───────────────────────────────────────────────────────
 * The browser only ever writes 'draft' and 'scheduled' (firestore.rules
 * enforces this). 'queued' → 'sending' → 'sent'/'failed' belong to the Cloud
 * Functions: sendNewsletter queues a send-now, and dispatchNewsletters (a
 * scheduled function) promotes due 'scheduled' docs and works through anything
 * queued or mid-send in chunks. The dashboard watches the doc for progress
 * rather than holding an HTTP request open for the whole run.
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
  query, where, orderBy, onSnapshot,
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { sanitizeForFirestore } from '../utils/firestoreSafe';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

// ─── SUBSCRIBERS ──────────────────────────────────────────────────────────────

/** Counts by status, derived from a list already in hand. */
export function subscriberStats(subscribers) {
  let active = 0, unsubscribed = 0, bounced = 0;
  for (const sub of subscribers || []) {
    if (sub.status === 'active') active++;
    else if (sub.status === 'unsubscribed') unsubscribed++;
    else if (sub.status === 'bounced') bounced++;
  }
  return { total: (subscribers || []).length, active, unsubscribed, bounced };
}

/**
 * The expert's subscriber list, newest first.
 *
 * One read for both the list and the stat row — the dashboard used to run this
 * query twice, once to count and once to list, which doubled the reads on the
 * largest collection an expert owns for no reason. Count off the result with
 * subscriberStats().
 */
export async function getSubscribers(expertId) {
  const snap = await getDocs(query(
    collection(db, 'subscribers'),
    where('expertId', '==', expertId),
    orderBy('subscribedAt', 'desc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Kept for callers that only want the numbers. */
export async function getSubscriberStats(expertId) {
  return subscriberStats(await getSubscribers(expertId));
}

/**
 * Adds addresses to the expert's own list by hand — pasted from a signup sheet,
 * an old provider's export, a client list.
 *
 * Goes through the same public signup endpoint the profile box uses, one call
 * per address, with `source: 'manual'`: it validates, dedupes against the list
 * and revives an unsubscribed row, and a bounced address stays bounced. No new
 * rule or endpoint is needed for it, and the list can't hold anything the
 * public form couldn't have put there. Capped per call so a paste of ten
 * thousand lines doesn't fan out into ten thousand requests.
 *
 * @returns {Promise<{added: number, resubscribed: number, existing: number, invalid: string[]}>}
 */
export async function addSubscribers(expertId, rawList) {
  const seen = new Set();
  const emails = String(rawList || '')
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && !seen.has(e) && seen.add(e));
  if (emails.length > 200) throw new Error('Add up to 200 addresses at a time.');

  const result = { added: 0, resubscribed: 0, existing: 0, invalid: [] };
  for (const email of emails) {
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) { result.invalid.push(email); continue; }
    try {
      const outcome = await subscribeToExpert(expertId, email, null, 'manual');
      if (outcome === 'subscribed') result.added++;
      else if (outcome === 'resubscribed') result.resubscribed++;
      else result.existing++;
    } catch (err) {
      result.invalid.push(email);
    }
  }
  return result;
}

/** The list as a CSV string, for the Export button. */
export function subscribersToCsv(subscribers) {
  const cell = (v) => {
    const str = String(v ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = [['email', 'name', 'status', 'subscribed_at', 'source']];
  for (const s of subscribers || []) {
    rows.push([s.email, s.name || '', s.status, s.subscribedAt || '', s.source || '']);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\n');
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
    updatedAt: new Date().toISOString(),
  });

  if (data.id) {
    // Saving the content of a scheduled newsletter keeps it scheduled — the
    // expert edited the words, not the plan. Anything else being edited is a
    // draft again: in particular a 'failed' one, which the rules allow to be
    // reopened but only as 'draft' or 'scheduled' (see firestore.rules).
    await updateDoc(doc(db, 'newsletters', data.id), {
      ...content,
      status: data.keepScheduled ? 'scheduled' : 'draft',
    });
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
    status: 'draft',
    scheduledFor: null,
    sentAt: null,
    totalRecipients: 0,
    delivered: 0,
    bounced: 0,
    failed: 0,
    createdAt: new Date().toISOString(),
  });
  return ref.id;
}

/**
 * Puts a saved newsletter on the calendar.
 *
 * Writes 'scheduled' and the UTC instant; dispatchNewsletters (Cloud Scheduler,
 * every minute) picks it up once that instant has passed. The timezone is
 * stored only so the list can show "9:00 AM Lisbon" back the way it was
 * chosen — the instant is what the server compares against.
 */
export async function scheduleNewsletter(id, when, timeZone) {
  const at = when instanceof Date ? when : new Date(when);
  if (!Number.isFinite(at.getTime())) throw new Error('Pick a valid date and time.');
  if (at.getTime() < Date.now() + 60 * 1000) throw new Error('Pick a time at least a minute from now.');
  await updateDoc(doc(db, 'newsletters', id), {
    status: 'scheduled',
    scheduledFor: at.toISOString(),
    scheduledTimezone: timeZone || null,
    updatedAt: new Date().toISOString(),
  });
}

/** Back to a draft. A no-op server-side if the dispatcher already picked it up. */
export async function unscheduleNewsletter(id) {
  await updateDoc(doc(db, 'newsletters', id), {
    status: 'draft',
    scheduledFor: null,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Live view of everything this expert has written, newest first.
 *
 * A listener rather than a fetch: a send now runs server-side in chunks, and
 * the list is where its progress shows (`processed` of `totalRecipients`), so
 * it has to move on its own. It also means a save never has to reload the
 * page's data — the write comes straight back through the snapshot.
 *
 * @returns {() => void} unsubscribe
 */
export function watchNewsletters(expertId, onChange, onError) {
  const q = query(
    collection(db, 'newsletters'),
    where('expertId', '==', expertId),
    orderBy('createdAt', 'desc'),
  );
  return onSnapshot(q, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, (err) => {
    console.error('Newsletter listener failed:', err);
    onError?.(err);
  });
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

async function callNewsletterFunction(name, body) {
  if (!FUNCTIONS_URL) {
    throw new Error('Newsletter sending is not configured. Please contact support.');
  }
  if (!auth.currentUser) throw new Error('You must be logged in to do that.');

  const idToken = await auth.currentUser.getIdToken();
  const response = await fetch(`${FUNCTIONS_URL}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/**
 * Sends a saved newsletter to every active subscriber, via Gmail — starting now.
 *
 * Carries the caller's ID token: the function re-reads the newsletter and
 * refuses to send one whose expertId isn't the caller's, so knowing a doc ID is
 * not enough to mail someone else's list under their name.
 *
 * The function queues the send and works through the first stretch of the
 * list before answering, so a small list is finished by the time this
 * resolves; a large one carries on server-side and the newsletters listener
 * shows it advancing. `done` says which of the two happened.
 *
 * @returns {Promise<{done: boolean, delivered: number, bounced: number, failed: number, processed: number, total: number}>}
 */
export function sendNewsletter(newsletterId) {
  return callNewsletterFunction('sendNewsletter', { newsletterId });
}

/**
 * Mails the saved draft to the expert's own inbox, subject prefixed "[Test]".
 * Same renderer, same headers, same sending mailbox as the real thing — the
 * point is to see it in Gmail before the list does.
 */
export function sendTestNewsletter(newsletterId) {
  return callNewsletterFunction('sendNewsletterTest', { newsletterId });
}

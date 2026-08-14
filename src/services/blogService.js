/**
 * blogService.js
 * Firestore reads/writes for expert blogs.
 *
 * ONE new collection:
 *
 * blogPosts/{autoId}:
 *   expertId    : string   — owner uid, pinned on create, frozen after
 *   handle      : string   — the author's CURRENT handle, denormalised so the
 *                            public page can query by URL without first
 *                            resolving handle → uid. Rewritten by
 *                            renamePostHandles() when a handle changes; the
 *                            rules require every write to match the live one.
 *   title       : string
 *   slug        : string   — slugified title, unique per handle (see makeSlug)
 *   excerpt     : string   — first ~200 chars of plain text, for cards, meta
 *                            descriptions and the Article schema
 *   blocks      : the same section array the newsletter composer edits (see
 *                 utils/newsletterBlocks.js), rendered for the web by
 *                 utils/blogRenderer.js
 *   style       : post-level colour/font settings (see normalizePostStyle)
 *   status      : 'draft' | 'published'
 *   publishedAt : ISO string | null — set on FIRST publish and never moved by
 *                 an edit, because it is the article's dateline
 *   updatedAt   : ISO string
 *   createdAt   : ISO string
 *
 * ── Why a collection and not an array on the user doc ────────────────────────
 * Books, offers and highlights are arrays on users/{uid}, and posts
 * deliberately are not. An article body is unbounded where an offer is a
 * paragraph, so a prolific expert would walk the user doc toward the 1MB
 * ceiling and take their whole profile down with it. Worse, users/{uid} is
 * read by every visitor to every profile and by the experts directory — nobody
 * browsing the directory should be downloading the full text of posts they are
 * not reading.
 *
 * ── Why the public read is safe ──────────────────────────────────────────────
 * firestore.rules exposes a post to signed-out readers only when
 * `status == 'published'`. A draft is unreachable by direct id, so "save now,
 * publish later" genuinely means unpublished rather than merely unlinked.
 */

import {
  collection, doc, addDoc, getDoc, getDocs, updateDoc, deleteDoc,
  query, where, orderBy, limit as fbLimit, writeBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { slugify } from '../utils/slug';
import { blocksToPlainText } from '../utils/newsletterRenderer';

const COL = 'blogPosts';

/** Plain-text lead-in, used for cards, meta descriptions and Article schema. */
export function buildExcerpt(blocks, max = 200) {
  const text = String(blocksToPlainText(blocks) || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  // Cut on a word boundary — a description truncated mid-word looks broken in
  // a search result, which is exactly where this string ends up.
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * A URL-safe slug for a title, unique within this expert's blog.
 *
 * Uniqueness is per handle, not global: two experts may both write "Getting
 * Started" and each deserves /their-handle/blog/getting-started. Collisions
 * within one blog get -2, -3, … rather than being rejected, since a writer
 * republishing on a similar theme shouldn't have to invent a different title.
 */
export function makeSlug(title, taken = []) {
  const base = slugify(title) || 'post';
  const used = new Set(taken.filter(Boolean));
  if (!used.has(base)) return base;
  for (let n = 2; n < 200; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
  // 200 posts with the same title is not a real case; fall back to something
  // unique rather than looping forever or overwriting a sibling.
  return `${base}-${Date.now().toString(36)}`;
}

/** Every post by this expert, newest edit first. Includes drafts — dashboard only. */
export async function getMyPosts(expertId) {
  if (!expertId) return [];
  const snap = await getDocs(query(
    collection(db, COL),
    where('expertId', '==', expertId),
    orderBy('updatedAt', 'desc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Published posts for a public blog page, newest first. */
export async function getPublishedPosts(handle, max = 50) {
  const clean = String(handle || '').toLowerCase();
  if (!clean) return [];
  const snap = await getDocs(query(
    collection(db, COL),
    where('handle', '==', clean),
    where('status', '==', 'published'),
    orderBy('publishedAt', 'desc'),
    fbLimit(max),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * One published post by its URL. Returns null for a draft or a bad slug, which
 * is what lets the page render a clean "not found" instead of an error.
 */
export async function getPublishedPost(handle, slug) {
  const clean = String(handle || '').toLowerCase();
  const cleanSlug = String(slug || '').toLowerCase();
  if (!clean || !cleanSlug) return null;
  const snap = await getDocs(query(
    collection(db, COL),
    where('handle', '==', clean),
    where('slug', '==', cleanSlug),
    where('status', '==', 'published'),
    fbLimit(1),
  ));
  const found = snap.docs[0];
  return found ? { id: found.id, ...found.data() } : null;
}

export async function getPost(id) {
  if (!id) return null;
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function createPost({ expertId, handle, title, blocks, style, status = 'draft', takenSlugs = [] }) {
  const now = new Date().toISOString();
  const cleanTitle = String(title || '').trim() || 'Untitled post';
  const payload = {
    expertId,
    handle: String(handle || '').toLowerCase(),
    title: cleanTitle,
    slug: makeSlug(cleanTitle, takenSlugs),
    excerpt: buildExcerpt(blocks),
    blocks: blocks || [],
    style: style || {},
    status,
    publishedAt: status === 'published' ? now : null,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, COL), payload);
  return { id: ref.id, ...payload };
}

/**
 * Saves an edit.
 *
 * `publishedAt` is set the first time a post goes live and never touched
 * again: it is the dateline readers and Google see, and moving it on every
 * typo fix would reorder the blog and re-date the article. A post pulled back
 * to draft keeps its original date for when it returns.
 */
export async function updatePost(id, patch, existing = {}) {
  const now = new Date().toISOString();
  const next = { ...patch, updatedAt: now };

  if (patch.blocks) next.excerpt = buildExcerpt(patch.blocks);
  if (patch.title) next.title = String(patch.title).trim() || 'Untitled post';
  if (patch.status === 'published' && !existing.publishedAt) next.publishedAt = now;

  await updateDoc(doc(db, COL, id), next);
  return next;
}

export async function deletePost(id) {
  await deleteDoc(doc(db, COL, id));
}

/**
 * Rewrites the denormalised handle on every post after the author changes it.
 *
 * Without this the posts keep the old handle and vanish from the new blog URL
 * while still being queryable under a handle its author no longer owns. The
 * rules require each write to carry the CURRENT handle, so this has to run as
 * the author, and it batches because a blog is one logical thing to move.
 */
export async function renamePostHandles(expertId, nextHandle) {
  const clean = String(nextHandle || '').toLowerCase();
  if (!expertId || !clean) return 0;
  const snap = await getDocs(query(collection(db, COL), where('expertId', '==', expertId)));
  const stale = snap.docs.filter((d) => d.data().handle !== clean);
  if (!stale.length) return 0;

  // 500 writes is the batch ceiling; chunked so a blog bigger than that still
  // moves rather than throwing halfway.
  for (let i = 0; i < stale.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of stale.slice(i, i + 400)) batch.update(d.ref, { handle: clean });
    await batch.commit();
  }
  return stale.length;
}

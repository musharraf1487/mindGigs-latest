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
 *   slug        : string   — the post's URL segment, unique per handle. Defaults
 *                            to the title (dash-free, see makeSlug) but the
 *                            author can set a custom one in the editor.
 *   slugAliases : string[]? — previous slugs this post used to live at, kept so
 *                            a link shared before a slug change still resolves
 *                            (see getPublishedPost). Absent until the slug is
 *                            first changed.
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
import { normalizeSlug } from '../utils/slug';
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
 * A URL-safe slug, unique within this expert's blog.
 *
 * Pass the author's custom URL if they typed one, else the title — either way
 * it is normalised (dash-free by default; author-typed dashes are kept, see
 * normalizeSlug). Uniqueness is per handle, not global: two experts may both
 * write "Getting Started" and each deserves /their-handle/blog/gettingstarted.
 * Collisions within one blog get -2, -3, … rather than being rejected, since a
 * writer republishing on a similar theme shouldn't have to invent a new title.
 */
export function makeSlug(title, taken = []) {
  const base = normalizeSlug(title) || 'post';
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
  const base = [collection(db, COL), where('handle', '==', clean), where('status', '==', 'published')];
  const exact = await getDocs(query(...base, where('slug', '==', cleanSlug), fbLimit(1)));
  if (exact.docs[0]) return { id: exact.docs[0].id, ...exact.docs[0].data() };
  // Fall back to a superseded slug: a link shared before the author changed the
  // post's URL still resolves. The page then rewrites to the canonical slug.
  // Guarded so a still-building composite index degrades to a clean "not found"
  // rather than throwing at the reader.
  try {
    const aliased = await getDocs(query(...base, where('slugAliases', 'array-contains', cleanSlug), fbLimit(1)));
    const found = aliased.docs[0];
    return found ? { id: found.id, ...found.data() } : null;
  } catch (err) {
    console.error('Alias lookup failed (slugAliases index may still be building):', err);
    return null;
  }
}

export async function getPost(id) {
  if (!id) return null;
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function createPost({ expertId, handle, title, slug, blocks, style, status = 'draft', takenSlugs = [] }) {
  const now = new Date().toISOString();
  const cleanTitle = String(title || '').trim() || 'Untitled post';
  const payload = {
    expertId,
    handle: String(handle || '').toLowerCase(),
    title: cleanTitle,
    // A custom slug the author typed wins; otherwise derive it from the title.
    slug: makeSlug(slug || cleanTitle, takenSlugs),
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
 *
 * A `slug` in the patch is the author's requested URL. It is normalised and
 * de-duped against `takenSlugs`; if it genuinely differs from the current slug
 * the old one is kept in `slugAliases` so prior links still resolve, and if it
 * resolves to the unchanged slug the field is dropped so the address holds.
 */
export async function updatePost(id, patch, existing = {}, takenSlugs = []) {
  const now = new Date().toISOString();
  const next = { ...patch, updatedAt: now };

  if (patch.blocks) next.excerpt = buildExcerpt(patch.blocks);
  if (patch.title) next.title = String(patch.title).trim() || 'Untitled post';
  if (patch.status === 'published' && !existing.publishedAt) next.publishedAt = now;

  if (patch.slug !== undefined) {
    const taken = (takenSlugs || []).filter((s) => s && s !== existing.slug);
    const desired = makeSlug(patch.slug || next.title || existing.title || 'post', taken);
    if (desired !== existing.slug) {
      next.slug = desired;
      const aliases = new Set(existing.slugAliases || []);
      if (existing.slug) aliases.add(existing.slug);
      aliases.delete(desired);
      next.slugAliases = [...aliases].filter(Boolean).slice(-10);
    } else {
      delete next.slug; // unchanged — leave the stored address alone
    }
  }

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

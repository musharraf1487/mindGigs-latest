import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  PenSquare, Eye, Trash2, ArrowLeft, Globe, FileText, ExternalLink, Loader2,
} from 'lucide-react';

import { useAuth } from '../../../../context/AuthContext';
import { storage } from '../../../../config/storage';
import { EMAIL_DEFAULTS } from '../../../../utils/newsletterRenderer';
import { createBlock, hasContent, wordCount } from '../../../../utils/newsletterBlocks';
import { renderPostBlocks } from '../../../../utils/blogRenderer';
import {
  getMyPosts, createPost, updatePost, deletePost,
} from '../../../../services/blogService';
import { normalizeSlug, normalizeSlugInput } from '../../../../utils/slug';
import { BroadcastComposer } from './newsletter/BroadcastComposer';

/**
 * Blog — the expert's own posts.
 *
 * Deliberately built on the SAME block composer as the newsletter rather than a
 * second editor. An expert who has written one has already learned the other,
 * and a post and a broadcast are the same shape of thing: a stack of text,
 * images and buttons. Only the rendering differs (utils/blogRenderer.js emits
 * semantic web HTML where the mailer emits tables), so nothing here has to know
 * about the difference.
 *
 * Two screens, not two routes: a list, and an editor that replaces it. Keeping
 * it inside one dashboard section means an unsaved draft can't be lost to a
 * mis-click on the sidebar.
 */

/**
 * The composer edits one object, `{ email, blocks }`, and owns every field on
 * it — including the document-level colours and font in its settings panel.
 *
 * So the editor holds that whole object as state and hands it back unchanged.
 * An earlier version rebuilt it from `blocks` alone on every render and kept
 * only `next.blocks` from onChange, which had two consequences: the document
 * identity changed on every keystroke, and anything the composer wrote outside
 * `blocks` was silently discarded the moment it was typed.
 *
 * A post's stored `style` is derived from these settings on save — the two
 * models overlap on exactly the four values blogRenderer honours.
 */
const docFromPost = (post) => ({
  email: {
    ...EMAIL_DEFAULTS,
    ...(post?.style?.textColor ? { textColor: post.style.textColor } : {}),
    ...(post?.style?.linkColor ? { linkColor: post.style.linkColor } : {}),
    ...(post?.style?.accentColor ? { accentColor: post.style.accentColor } : {}),
    ...(post?.style?.fontFamily ? { fontFamily: post.style.fontFamily } : {}),
  },
  blocks: post?.blocks || [],
});

const styleFromDoc = (doc) => ({
  textColor: doc.email.textColor,
  // The heading colour is not separately editable in this composer, so it
  // tracks the body colour rather than being left to blogRenderer's default —
  // which would leave headings black on a post whose text the expert lightened.
  headingColor: doc.email.textColor,
  linkColor: doc.email.linkColor,
  accentColor: doc.email.accentColor,
  fontFamily: doc.email.fontFamily,
});

/* A new post opens with a heading and a paragraph rather than an empty canvas.
   Deliberately NOT newsletterBlocks' starterBlocks(): that seeds a
   "{{first_name}}" merge tag and a "More from …" button, and a merge tag on a
   blog post would publish those literal braces to every reader. */
const starterPostBlocks = () => [
  createBlock('heading', { text: '' }),
  createBlock('text'),
];

function StatusPill({ status }) {
  const published = status === 'published';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px',
      borderRadius: 100, fontSize: '0.7rem', fontWeight: 700, fontFamily: 'var(--fu)',
      background: published ? 'rgba(26,184,160,0.1)' : 'rgba(148,163,184,0.14)',
      color: published ? 'var(--teal)' : 'var(--mu)',
    }}>
      {published ? <Globe size={10} /> : <FileText size={10} />}
      {published ? 'Published' : 'Draft'}
    </span>
  );
}

export function Blog({ user, notify }) {
  const { currentUser } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);

  // null = the list. Anything else = the editor, holding the post being edited.
  const [editing, setEditing] = useState(null);
  const [previewing, setPreviewing] = useState(false);

  const handle = user?.handle || '';

  const load = useCallback(async () => {
    if (!currentUser?.uid) return;
    setLoading(true);
    try {
      setPosts(await getMyPosts(currentUser.uid));
    } catch (err) {
      console.error('Failed to load blog posts:', err);
      notify?.('Could not load your posts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.uid, notify]);

  useEffect(() => { load(); }, [load]);

  const uploadImage = useCallback(async (file) => {
    const storageRef = ref(storage, `blog/${currentUser.uid}/${Date.now()}-${file.name}`);
    await uploadBytes(storageRef, file);
    return getDownloadURL(storageRef);
  }, [currentUser?.uid]);

  const startNew = () => setEditing({
    id: null,
    title: '',
    status: 'draft',
    doc: { email: { ...EMAIL_DEFAULTS }, blocks: starterPostBlocks() },
  });

  /** Opens an existing post in the editor, in the shape the composer wants. */
  const startEdit = (post) => setEditing({ ...post, doc: docFromPost(post) });

  /**
   * Saves the open post.
   *
   * `nextStatus` is passed explicitly rather than read off the draft so the
   * three buttons (Save draft / Publish / Unpublish) each state their own
   * intent — an editor that infers publish-vs-save from current state is how
   * people accidentally publish.
   */
  const save = async (nextStatus) => {
    if (!editing || !currentUser?.uid) return;
    const title = String(editing.title || '').trim();
    if (!title) return notify?.('Give your post a title first.', 'warn');
    if (nextStatus === 'published' && !hasContent(editing.doc.blocks)) {
      return notify?.('Write something before publishing.', 'warn');
    }
    if (!handle) {
      return notify?.('Set your public profile URL in Settings before posting.', 'warn');
    }

    setSaving(true);
    try {
      const blocks = editing.doc.blocks;
      const style = styleFromDoc(editing.doc);

      if (editing.id) {
        const patch = await updatePost(
          editing.id,
          { title, slug: editing.slug ?? '', blocks, style, status: nextStatus },
          editing,
          posts.map((p) => p.slug),
        );
        setEditing((prev) => ({ ...prev, ...patch }));
      } else {
        // Slug uniqueness is checked against this expert's existing posts only
        // — see makeSlug. Reading them from state is enough because the list
        // was loaded for this session and only this author can add to it.
        const created = await createPost({
          expertId: currentUser.uid,
          handle,
          title,
          slug: editing.slug,
          blocks,
          style,
          status: nextStatus,
          takenSlugs: posts.map((p) => p.slug),
        });
        // Keep the composer's live doc rather than rebuilding it from what was
        // just written — rebuilding would remount every editor and drop the caret.
        setEditing((prev) => ({ ...created, doc: prev.doc }));
      }
      await load();
      notify?.(nextStatus === 'published' ? 'Post published.' : 'Draft saved.');
    } catch (err) {
      console.error('Failed to save post:', err);
      notify?.(err.message || 'Could not save your post.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (post) => {
    setDeleting(post.id);
    try {
      await deletePost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      notify?.('Post deleted.');
    } catch (err) {
      notify?.(err.message || 'Could not delete that post.', 'error');
    } finally {
      setDeleting(null);
    }
  };

  const blogUrl = handle ? `https://www.mindgigs.com/${handle}/blog` : null;

  /* ── editor ─────────────────────────────────────────────────────────────── */

  if (editing) {
    const words = wordCount(editing.doc.blocks);
    const isPublished = editing.status === 'published';
    const slugPreview = normalizeSlug(editing.slug) || normalizeSlug(editing.title) || 'your-post-url';

    return (
      <div>
        <button
          className="btn btn-gh btn-sm"
          onClick={() => { setEditing(null); setPreviewing(false); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 20 }}
        >
          <ArrowLeft size={15} /> All posts
        </button>

        <div className="card" style={{ padding: 20, marginBottom: 20 }}>
          <input
            className="input"
            value={editing.title}
            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            placeholder="Post title"
            style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--fu)' }}
          />
          {handle && (
            <div style={{ marginTop: 10 }}>
              {/* Editable custom URL. Dashes the author types are kept; spaces
                  are dropped (no auto-dashes). Blank derives it from the title.
                  Changing it on an existing post keeps the old address working
                  (see updatePost / slugAliases). */}
              <label style={{ fontSize: '0.72rem', color: 'var(--mu)', display: 'block', marginBottom: 4 }}>
                Custom URL <span style={{ opacity: 0.7 }}>(optional — leave blank to use the title)</span>
              </label>
              <input
                className="input"
                value={editing.slug ?? ''}
                onChange={(e) => setEditing({ ...editing, slug: normalizeSlugInput(e.target.value) })}
                placeholder={normalizeSlug(editing.title) || 'your-post-url'}
                style={{ fontSize: '0.85rem' }}
              />
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 6 }}>
                mindgigs.com/{handle}/blog/<strong>{slugPreview}</strong>
                <span style={{ marginLeft: 8, opacity: 0.75 }}>· you can type dashes if you want them</span>
              </div>
            </div>
          )}
        </div>

        {previewing ? (
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--card-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontFamily: 'var(--fu)', fontSize: '0.9rem' }}>Preview</strong>
              <button className="btn btn-gh btn-sm" onClick={() => setPreviewing(false)}>Back to editing</button>
            </div>
            {/* Rendered by the same function the published page and the crawler
                HTML use, so this is genuinely what readers will get. */}
            <div style={{ padding: '28px 24px', background: '#fff' }}>
              <article
                className="mg-post"
                dangerouslySetInnerHTML={{ __html: renderPostBlocks(editing.doc.blocks, styleFromDoc(editing.doc)) }}
              />
            </div>
          </div>
        ) : (
          <BroadcastComposer
            // The composer's whole document goes back in unchanged. Keeping only
            // `next.blocks` here is what made the settings panel and (before
            // `variant`) the subject field silently swallow every keystroke.
            value={editing.doc}
            onChange={(next) => setEditing((prev) => ({ ...prev, doc: next }))}
            onPreview={() => setPreviewing(true)}
            onUploadImage={uploadImage}
            notify={notify}
            // Drops the newsletter-only chrome: subject line, preview text and
            // merge tags are inbox concepts a blog post has no use for.
            variant="post"
          />
        )}

        <div className="card" style={{ padding: 20, marginTop: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn btn-gr" disabled={saving} onClick={() => save('published')}>
            {saving ? <Loader2 size={15} className="spin" /> : <Globe size={15} />}
            {isPublished ? ' Update post' : ' Publish'}
          </button>
          <button className="btn btn-gh" disabled={saving} onClick={() => save('draft')}>
            {isPublished ? 'Unpublish (back to draft)' : 'Save draft'}
          </button>
          <button className="btn btn-gh" onClick={() => setPreviewing((v) => !v)}>
            <Eye size={15} /> {previewing ? 'Edit' : 'Preview'}
          </button>
          <div style={{ marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--mu)' }}>
            {words} word{words === 1 ? '' : 's'} · <StatusPill status={editing.status} />
          </div>
        </div>
      </div>
    );
  }

  /* ── list ───────────────────────────────────────────────────────────────── */

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14, marginBottom: 24 }}>
        <div>
          <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>Blog</h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>
            {blogUrl
              ? <>Your blog lives at <a href={blogUrl} target="_blank" rel="noopener noreferrer" className="affiliate-link">{blogUrl.replace('https://', '')}</a></>
              : 'Set your public profile URL in Settings to give your blog an address.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {blogUrl && (
            <a className="btn btn-gh" href={blogUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} /> View blog
            </a>
          )}
          <button className="btn btn-gr" onClick={startNew}>
            <PenSquare size={15} /> Write a post
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>Loading your posts…</div>
      ) : posts.length === 0 ? (
        <div className="card" style={{ padding: '60px 24px', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <PenSquare size={44} color="rgba(0,0,0,0.12)" />
          </div>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 6 }}>No posts yet</div>
          <div style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 20 }}>
            Write about what you do. Posts show on your public profile and can be found on Google.
          </div>
          <button className="btn btn-gr" onClick={startNew}><PenSquare size={15} /> Write your first post</button>
        </div>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr><th>Title</th><th>Status</th><th>Updated</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {posts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--ch)' }}>{p.title}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>/{p.handle}/blog/{p.slug}</div>
                    </td>
                    <td><StatusPill status={p.status} /></td>
                    <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>
                      {p.updatedAt ? new Date(p.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-gh btn-sm" onClick={() => startEdit(p)}>Edit</button>
                        {p.status === 'published' && (
                          <a className="btn btn-gh btn-sm" href={`https://www.mindgigs.com/${p.handle}/blog/${p.slug}`} target="_blank" rel="noopener noreferrer">View</a>
                        )}
                        <button
                          className="btn btn-gh btn-sm"
                          disabled={deleting === p.id}
                          onClick={() => remove(p)}
                          style={{ color: '#e84444' }}
                        >
                          {deleting === p.id ? '…' : <><Trash2 size={11} /> Delete</>}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

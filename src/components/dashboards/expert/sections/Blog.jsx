import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  PenSquare, Eye, Trash2, ArrowLeft, Globe, FileText, ExternalLink, Loader2,
} from 'lucide-react';

import { useAuth } from '../../../../context/AuthContext';
import { storage } from '../../../../config/storage';
import { EMAIL_DEFAULTS } from '../../../../utils/newsletterRenderer';
import { hasContent, wordCount } from '../../../../utils/newsletterBlocks';
import { renderPostBlocks } from '../../../../utils/blogRenderer';
import {
  getMyPosts, createPost, updatePost, deletePost, makeSlug,
} from '../../../../services/blogService';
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

const EMPTY_STYLE = {};

/* The composer edits `{ email, blocks }`. A post has no email-level settings,
   but the composer's own defaults panel reads `email`, so it gets a plain copy
   — the values it exposes (width, colours) are harmless here and the post
   renderer ignores everything except colours. */
const composerValue = (blocks) => ({ email: { ...EMAIL_DEFAULTS }, blocks });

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
    blocks: [],
    style: EMPTY_STYLE,
    status: 'draft',
  });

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
    if (nextStatus === 'published' && !hasContent(editing.blocks)) {
      return notify?.('Write something before publishing.', 'warn');
    }
    if (!handle) {
      return notify?.('Set your public profile URL in Settings before posting.', 'warn');
    }

    setSaving(true);
    try {
      if (editing.id) {
        const patch = await updatePost(
          editing.id,
          { title, blocks: editing.blocks, style: editing.style, status: nextStatus },
          editing,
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
          blocks: editing.blocks,
          style: editing.style,
          status: nextStatus,
          takenSlugs: posts.map((p) => p.slug),
        });
        setEditing(created);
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
    const words = wordCount(editing.blocks);
    const isPublished = editing.status === 'published';
    const slugPreview = editing.slug || makeSlug(editing.title || 'Untitled post', posts.map((p) => p.slug));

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
            <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 8 }}>
              {/* The URL is shown while typing so the writer sees the address
                  the title is producing before it is fixed at first save. */}
              mindgigs.com/{handle}/blog/<strong>{slugPreview}</strong>
              {editing.slug && (
                <span style={{ marginLeft: 8, opacity: 0.75 }}>
                  · the address is set at first save and won't change if you edit the title
                </span>
              )}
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
                dangerouslySetInnerHTML={{ __html: renderPostBlocks(editing.blocks, editing.style) }}
              />
            </div>
          </div>
        ) : (
          <BroadcastComposer
            value={composerValue(editing.blocks)}
            onChange={(next) => setEditing({ ...editing, blocks: next.blocks })}
            onPreview={() => setPreviewing(true)}
            onUploadImage={uploadImage}
            notify={notify}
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
                        <button className="btn btn-gh btn-sm" onClick={() => setEditing(p)}>Edit</button>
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

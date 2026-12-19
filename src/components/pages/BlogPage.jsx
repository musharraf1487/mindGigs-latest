import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Share2, Calendar, Clock, PenSquare } from 'lucide-react';

import { useAuth } from '../../context/AuthContext';
import { ProfileMenu } from '../common/ProfileMenu';
import { VerifiedBadge } from '../common/VerifiedBadge';
import { renderPostBlocks } from '../../utils/blogRenderer';
import { wordCount } from '../../utils/newsletterBlocks';
import { getPublishedPosts, getPublishedPost } from '../../services/blogService';
import { trackExpertVisit } from '../../services/referralService';
import { spaClick, profilePath } from '../../utils/spaLink';
import { displayFirstName } from '../../utils/names';

/**
 * The public blog — an index at /{handle}/blog and one post at
 * /{handle}/blog/{slug}.
 *
 * Laid out to the conventions a reader already expects from a blog rather than
 * to match the rest of the dashboard: a single narrow column, a real <article>,
 * a dateline, and an author card at the end. That is not decoration — the
 * reading measure below is capped at ~68 characters because line length is the
 * single biggest lever on whether long text actually gets read, and the
 * semantic elements are what let Google understand the page as an article (see
 * blogRenderer.js, and ogProxy for the crawler-side HTML).
 *
 * Both views take `expert` from the same resolved doc the profile page uses, so
 * a blog can't render a different name or avatar than the profile it hangs off.
 */

/* Words per minute for the "N min read" line. 225 is the middle of the range
   most publishers use; the number is a courtesy, not a measurement, so it is
   rounded up and never shown as zero. */
const WPM = 225;

export function readingTime(blocks) {
  return Math.max(1, Math.ceil(wordCount(blocks) / WPM));
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/**
 * A blog page is a public entry point to an expert, so it attributes like one.
 *
 * This matters more here than anywhere else on the site: the blog exists to be
 * found on Google, which means most of its readers arrive having never seen the
 * profile. Without this the entire audience the SEO work brings in would sign up
 * crediting nobody, while the same visitor arriving via the profile credits the
 * expert for 30 days. Same helper as PublicProfile, so the window and the keys
 * cannot drift apart.
 */
function useExpertVisit(expert) {
  const expertId = expert?.id || expert?.uid;
  const handle = expert?.handle;
  useEffect(() => {
    if (expertId) trackExpertVisit(expertId, handle);
  }, [expertId, handle]);
}

/* ── shared chrome ─────────────────────────────────────────────────────────── */

function BlogTopBar({ expert, nav, notify, shareUrl, shareLabel }) {
  const { currentUser } = useAuth();
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '14px clamp(14px, 4vw, 28px)', borderBottom: '1px solid rgba(0,0,0,0.06)',
      background: '#fff', position: 'sticky', top: 0, zIndex: 30,
    }}>
      <a
        href={profilePath(expert)}
        onClick={spaClick(() => nav('public-profile', { expertId: expert?.id || expert?.uid, expert }))}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', minWidth: 0, textDecoration: 'none' }}
      >
        <ArrowLeft size={17} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {expert?.name ? `${expert.name}'s Profile` : 'Profile'}
        </span>
      </a>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: 0 }}>
        <button
          className="btn btn-gh btn-sm"
          onClick={() => {
            navigator.clipboard.writeText(shareUrl);
            notify?.(`${shareLabel} link copied!`);
          }}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <Share2 size={14} /> Share
        </button>
        {currentUser
          ? <ProfileMenu nav={nav} notify={notify} />
          : (
            <button
              className="btn btn-gr btn-sm"
              onClick={() => nav('signup', { expertId: expert?.id || expert?.uid })}
            >
              Create Your Profile
            </button>
          )}
      </div>
    </div>
  );
}

function AuthorCard({ expert, nav }) {
  return (
    <div style={{
      marginTop: 48, padding: 22, borderRadius: 14, border: '1px solid rgba(0,0,0,0.07)',
      background: 'rgba(0,0,0,0.015)', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap',
    }}>
      {expert?.image ? (
        <img src={expert.imageThumb || expert.image} alt={expert.name || ''} loading="lazy" decoding="async" style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
      ) : (
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(26,184,160,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <PenSquare size={22} color="var(--teal)" />
        </div>
      )}
      <div style={{ flex: 1, minWidth: 180 }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', display: 'flex', alignItems: 'center', gap: 6 }}>
          {expert?.name || 'This expert'}
          {expert?.verified && <VerifiedBadge size={14} />}
        </div>
        {expert?.headline && (
          <div style={{ fontSize: '0.85rem', color: 'var(--mu)', marginTop: 2 }}>{expert.headline}</div>
        )}
      </div>
      <button
        className="btn btn-gr btn-sm"
        onClick={() => nav('public-profile', { expertId: expert?.id || expert?.uid, expert })}
        style={{ flexShrink: 0 }}
      >
        Work with {displayFirstName(expert?.name, 'them')}
      </button>
    </div>
  );
}

/* Typography for rendered post bodies. Scoped to .mg-post so it can never leak
   into the dashboard, and kept here rather than in a global stylesheet because
   it belongs to exactly one component. */
const POST_CSS = `
.mg-post { color: var(--gd); }
.mg-post .mg-post-block + .mg-post-block { margin-top: 20px; }
.mg-post img { max-width: 100%; height: auto; }
.mg-post a { color: var(--teal); }
.mg-post h1, .mg-post h2, .mg-post h3 { scroll-margin-top: 80px; }
.mg-post blockquote { margin-left: 0; }
.mg-post ul, .mg-post ol { padding-left: 22px; }
.mg-post .mg-post-rule { max-width: 100%; }
`;

/* ── index: /{handle}/blog ─────────────────────────────────────────────────── */

export function BlogPage({ nav, notify, expert }) {
  useExpertVisit(expert);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const handle = expert?.handle || '';

  useEffect(() => {
    let cancelled = false;
    if (!handle) { setLoading(false); return undefined; }
    setLoading(true);
    getPublishedPosts(handle)
      .then((rows) => { if (!cancelled) setPosts(rows); })
      .catch((err) => { console.error('Failed to load blog posts:', err); if (!cancelled) setPosts([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [handle]);

  const shareUrl = `https://www.mindgigs.com/${handle}/blog`;

  return (
    <div style={{ minHeight: '100vh', background: '#fff' }}>
      <BlogTopBar expert={expert} nav={nav} notify={notify} shareUrl={shareUrl} shareLabel="Blog" />

      <div style={{ maxWidth: 760, margin: '0 auto', padding: 'clamp(36px, 7vw, 64px) clamp(16px, 5vw, 24px) 72px' }}>
        <header style={{ marginBottom: 40 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <h1 style={{ fontFamily: 'var(--fu)', fontSize: 'clamp(1.8rem, 5vw, 2.4rem)', fontWeight: 800, color: 'var(--gd)', margin: 0, letterSpacing: '-0.02em' }}>
              {expert?.name ? `${expert.name}'s Blog` : 'Blog'}
            </h1>
            {expert?.verified && <VerifiedBadge size={18} />}
          </div>
          {expert?.headline && (
            <p style={{ fontSize: '1rem', color: 'var(--mu)', margin: 0 }}>{expert.headline}</p>
          )}
        </header>

        {loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>Loading posts…</div>
        ) : posts.length === 0 ? (
          <div style={{ padding: '64px 20px', textAlign: 'center', border: '1px dashed rgba(0,0,0,0.12)', borderRadius: 14 }}>
            <PenSquare size={38} color="rgba(0,0,0,0.12)" />
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginTop: 12 }}>No posts yet</div>
            <div style={{ fontSize: '0.88rem', color: 'var(--mu)', marginTop: 4 }}>
              {expert?.name ? `${expert.name} hasn't published anything here yet.` : 'Nothing published here yet.'}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {posts.map((p) => (
              <article
                key={p.id}
                onClick={() => nav('blog-post', { expertId: expert?.id || expert?.uid, expert, post: p })}
                style={{
                  padding: '24px 0', borderBottom: '1px solid rgba(0,0,0,0.07)', cursor: 'pointer',
                }}
              >
                <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.28rem', fontWeight: 700, color: 'var(--gd)', margin: '0 0 8px', lineHeight: 1.3 }}>
                  {/* A real link so each post is reachable by crawling; the
                      article's own onClick still handles clicks elsewhere. */}
                  <a
                    href={profilePath(expert) && /^[a-z0-9-]+$/.test(p.slug || '') ? `${profilePath(expert)}/blog/${p.slug}` : undefined}
                    onClick={spaClick(() => nav('blog-post', { expertId: expert?.id || expert?.uid, expert, post: p }))}
                    style={{ color: 'inherit', textDecoration: 'none' }}
                  >
                    {p.title}
                  </a>
                </h2>
                {p.excerpt && (
                  <p style={{ fontSize: '0.95rem', color: 'var(--sl)', margin: '0 0 10px', lineHeight: 1.6 }}>{p.excerpt}</p>
                )}
                <div style={{ display: 'flex', gap: 14, fontSize: '0.78rem', color: 'var(--mu)', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Calendar size={12} /> <time dateTime={p.publishedAt || undefined}>{formatDate(p.publishedAt)}</time>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={12} /> {readingTime(p.blocks)} min read
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}

        <AuthorCard expert={expert} nav={nav} />
      </div>
    </div>
  );
}

/* ── one post: /{handle}/blog/{slug} ───────────────────────────────────────── */

export function BlogPostPage({ nav, notify, expert, post: postProp, slug }) {
  useExpertVisit(expert);
  // The post usually arrives as nav context (clicked from the index). On a
  // cold load of a shared link there is only a slug in the URL, so it is
  // fetched here — same shape either way, so nothing below has to care.
  const [post, setPost] = useState(postProp || null);
  const [loading, setLoading] = useState(!postProp);
  const handle = expert?.handle || '';
  const wantedSlug = postProp?.slug || slug || '';

  useEffect(() => {
    let cancelled = false;
    if (postProp && postProp.slug === wantedSlug) { setPost(postProp); setLoading(false); return undefined; }
    if (!handle || !wantedSlug) { setLoading(false); return undefined; }
    setLoading(true);
    getPublishedPost(handle, wantedSlug)
      .then((row) => { if (!cancelled) setPost(row); })
      .catch((err) => { console.error('Failed to load post:', err); if (!cancelled) setPost(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [handle, wantedSlug, postProp]);

  const bodyHtml = useMemo(
    () => (post ? renderPostBlocks(post.blocks, post.style) : ''),
    [post],
  );

  const shareUrl = `https://www.mindgigs.com/${handle}/blog/${wantedSlug}`;

  /**
   * Article JSON-LD, also emitted here and not only by ogProxy.
   *
   * ogProxy is what Googlebot sees, but plenty of things that read structured
   * data run JavaScript and never match its crawler User-Agent list — and the
   * two must not disagree, so both are built from the same post fields.
   */
  const jsonLd = useMemo(() => {
    if (!post) return null;
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.excerpt || undefined,
      datePublished: post.publishedAt || undefined,
      dateModified: post.updatedAt || post.publishedAt || undefined,
      author: {
        '@type': 'Person',
        name: expert?.name || undefined,
        url: handle ? `https://www.mindgigs.com/${handle}` : undefined,
      },
      publisher: { '@type': 'Organization', name: 'mindGigs', url: 'https://www.mindgigs.com' },
      mainEntityOfPage: { '@type': 'WebPage', '@id': shareUrl },
    });
  }, [post, expert?.name, handle, shareUrl]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#fff' }}>
        <BlogTopBar expert={expert} nav={nav} notify={notify} shareUrl={shareUrl} shareLabel="Post" />
        <div style={{ padding: 80, textAlign: 'center', color: 'var(--mu)' }}>Loading…</div>
      </div>
    );
  }

  if (!post) {
    return (
      <div style={{ minHeight: '100vh', background: '#fff' }}>
        <BlogTopBar expert={expert} nav={nav} notify={notify} shareUrl={shareUrl} shareLabel="Post" />
        <div style={{ maxWidth: 640, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
          <h1 style={{ fontFamily: 'var(--fu)', fontSize: '1.5rem', color: 'var(--gd)' }}>Post not found</h1>
          <p style={{ color: 'var(--mu)', marginTop: 8 }}>
            This post may have been unpublished or its address changed.
          </p>
          <button
            className="btn btn-gr"
            style={{ marginTop: 20 }}
            onClick={() => nav('blog', { expertId: expert?.id || expert?.uid, expert })}
          >
            See all posts
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#fff' }}>
      <style>{POST_CSS}</style>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <BlogTopBar expert={expert} nav={nav} notify={notify} shareUrl={shareUrl} shareLabel="Post" />

      {/* ~68 characters of measure. Wider reads as a wall of text; narrower
          makes long posts feel endless. */}
      <div style={{ maxWidth: 720, margin: '0 auto', padding: 'clamp(32px, 6vw, 56px) clamp(16px, 5vw, 24px) 72px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: '0.78rem', color: 'var(--mu)', marginBottom: 18 }}>
          <a
            href={`/${handle}/blog`}
            onClick={(e) => { e.preventDefault(); nav('blog', { expertId: expert?.id || expert?.uid, expert }); }}
            className="affiliate-link"
          >
            {expert?.name ? `${expert.name}'s Blog` : 'Blog'}
          </a>
        </nav>

        <h1 style={{ fontFamily: 'var(--fu)', fontSize: 'clamp(1.9rem, 5.5vw, 2.6rem)', fontWeight: 800, color: 'var(--gd)', margin: '0 0 14px', lineHeight: 1.18, letterSpacing: '-0.02em' }}>
          {post.title}
        </h1>

        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 32, paddingBottom: 24, borderBottom: '1px solid rgba(0,0,0,0.07)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--gd)', fontWeight: 600 }}>
            {expert?.name}
            {expert?.verified && <VerifiedBadge size={13} />}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Calendar size={12} /> <time dateTime={post.publishedAt || undefined}>{formatDate(post.publishedAt)}</time>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={12} /> {readingTime(post.blocks)} min read
          </span>
        </div>

        {/* The body is authored HTML from the expert's own blocks, built by
            blogRenderer — every string inside it went through escapeHtml and
            every href through safeHref, which is what makes this safe to
            inject. Nothing here is reader-supplied. */}
        <article className="mg-post" dangerouslySetInnerHTML={{ __html: bodyHtml }} />

        <AuthorCard expert={expert} nav={nav} />
      </div>
    </div>
  );
}

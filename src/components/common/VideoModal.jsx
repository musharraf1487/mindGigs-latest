import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * An on-site video player popup. The point is that a YouTube (or Vimeo / Loom)
 * highlight plays *here*, in a modal over the profile, instead of throwing the
 * visitor out to youtube.com and losing them.
 *
 * Give it either an `embedUrl` (an iframe player — what `parseVideoUrl` returns
 * for YouTube/Vimeo/Loom) or a `src` (a direct video file, played in a native
 * `<video>`). `watchUrl` is an optional "open on <site>" fallback link under the
 * player. `onClose` is called on the close button, a backdrop click, or Escape.
 *
 * Deliberately self-contained (inline styles, no new stylesheet) so it can be
 * dropped into any page. Body scroll is locked while it is open.
 */
export function VideoModal({ embedUrl, src, title, watchUrl, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  if (!embedUrl && !src) return null;

  // Autoplay the moment it opens — the visitor already clicked a play button.
  const autoEmbed = embedUrl
    ? embedUrl + (embedUrl.includes('?') ? '&' : '?') + 'autoplay=1'
    : '';

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Video'}
      style={{
        position: 'fixed', inset: 0, zIndex: 4000,
        background: 'rgba(5, 10, 20, 0.88)',
        display: 'grid', placeItems: 'center', padding: '20px',
        backdropFilter: 'blur(2px)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(1000px, 94vw)', maxHeight: '90vh', position: 'relative' }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close video"
          style={{
            position: 'absolute', top: -46, right: 0,
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: 'none', border: 'none', color: '#fff',
            fontFamily: 'var(--fu)', fontSize: '0.9rem', fontWeight: 600,
            cursor: 'pointer', padding: 6,
          }}
        >
          <X size={20} /> Close
        </button>

        <div style={{
          position: 'relative', width: '100%', aspectRatio: '16 / 9',
          background: '#000', borderRadius: 14, overflow: 'hidden',
          boxShadow: '0 30px 80px rgba(0,0,0,0.5)',
        }}>
          {embedUrl ? (
            <iframe
              src={autoEmbed}
              title={title || 'Video'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
            />
          ) : (
            <video
              src={src}
              controls
              autoPlay
              playsInline
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#000' }}
            />
          )}
        </div>

        {(title || watchUrl) && (
          <div style={{
            marginTop: 12, display: 'flex', alignItems: 'center',
            justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
          }}>
            {title && <div style={{ color: '#fff', fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '1rem' }}>{title}</div>}
            {watchUrl && (
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'rgba(255,255,255,0.72)', fontSize: '0.82rem', textDecoration: 'underline', textUnderlineOffset: 2, whiteSpace: 'nowrap' }}
              >
                Open on source site
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

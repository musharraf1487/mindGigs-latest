/**
 * BookDownloadModal
 * The one place a buyer actually gets a hosted book PDF.
 *
 * Opened from four places, all of which arrive with nothing but a book ref:
 *   • the book's detail page and the public profile, right after a free claim
 *   • App.jsx, when Stripe sends a paid buyer back with ?book=<ref>
 *   • the client dashboard's purchases list, any time afterwards
 *
 * It holds no URL of its own — it asks getBookDownload for one on open, which
 * verifies the purchase server-side and returns a link that expires within the
 * hour. That's also why the link is never rendered as text: it's a bearer
 * capability for the duration, so it stays on the button.
 */

import React, { useState, useEffect } from 'react';
import { Download, BookOpen, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { requestBookDownload } from '../../services/bookService';
import { parseBookRef, formatFileSize } from '../../utils/book';

export function BookDownloadModal({ bookRef, title, onClose, nav }) {
  const { currentUser, authLoading } = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });

  const parsed = parseBookRef(bookRef);

  useEffect(() => {
    if (!parsed) {
      setState({ status: 'error', data: null, error: 'This download link is incomplete.' });
      return;
    }
    // Stripe's redirect back is a cold page load, so the session may still be
    // restoring when this mounts — asking for a token now would fail on a user
    // who is in fact signed in and did in fact pay.
    if (authLoading) return;
    if (!currentUser) {
      setState({ status: 'signedout', data: null, error: '' });
      return;
    }

    let cancelled = false;
    setState({ status: 'loading', data: null, error: '' });
    requestBookDownload(parsed.expertId, parsed.bookSlug)
      .then((data) => { if (!cancelled) setState({ status: 'ready', data, error: '' }); })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', data: null, error: err.message || 'Could not prepare your download.' });
      });
    return () => { cancelled = true; };
  }, [bookRef, currentUser, authLoading]);

  // A streamed download arrives as an object URL holding the whole PDF in
  // memory — released when the modal goes away, or a few opens of a 40 MB book
  // add up to real memory the tab never gets back.
  useEffect(() => {
    const url = state.data?.url;
    if (!url || !url.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(url);
  }, [state.data?.url]);

  const heading = state.data?.title || title || 'Your book';

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(10px, 3vw, 20px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 420, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden' }}>
        <div style={{ padding: 'clamp(16px, 4vw, 22px) clamp(18px, 5vw, 26px)', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)' }}>Your download is ready</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: 2 }}>{heading}</div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sl)', fontWeight: 700, flexShrink: 0 }}>×</button>
        </div>

        <div style={{ padding: 'clamp(20px, 5vw, 28px)', textAlign: 'center' }}>
          <div style={{
            width: 64, height: 64, borderRadius: 16, margin: '0 auto 16px',
            background: state.status === 'error' ? 'rgba(232,68,68,0.08)' : 'linear-gradient(135deg, var(--gd), var(--teal))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {state.status === 'error'
              ? <AlertCircle size={28} color="#e84444" />
              : <BookOpen size={28} color="#fff" opacity={0.92} />}
          </div>

          {state.status === 'loading' && (
            <div style={{ fontSize: '0.88rem', color: 'var(--mu)', padding: '8px 0 4px' }}>Preparing your download…</div>
          )}

          {state.status === 'signedout' && (
            <>
              <div style={{ fontSize: '0.88rem', color: 'var(--sl)', lineHeight: 1.6, marginBottom: 18 }}>
                Log in with the account you bought this book on and your download will be here.
              </div>
              <button className="btn btn-gr" style={{ width: '100%' }} onClick={() => { onClose(); nav && nav('login'); }}>
                Log In
              </button>
            </>
          )}

          {state.status === 'error' && (
            <div style={{ fontSize: '0.88rem', color: 'var(--sl)', lineHeight: 1.6, padding: '4px 0' }}>{state.error}</div>
          )}

          {state.status === 'ready' && (
            <>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', wordBreak: 'break-word' }}>
                {state.data.fileName}
              </div>
              {formatFileSize(state.data.fileSize) && (
                <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>PDF · {formatFileSize(state.data.fileSize)}</div>
              )}
              {/* `download` is what names the file on the streamed-blob path;
                  on a cross-origin signed URL the browser ignores it and the
                  Content-Disposition the function signed in does the naming. */}
              <a
                href={state.data.url}
                download={state.data.fileName || 'book.pdf'}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: 'none', display: 'block', marginTop: 18 }}
              >
                <button className="btn btn-gr" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Download size={16} /> Download PDF
                </button>
              </a>
              <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 14, lineHeight: 1.5 }}>
                This link expires in an hour. You can download it again any time from
                {' '}<strong style={{ color: 'var(--sl)' }}>My Purchases</strong> in your dashboard.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

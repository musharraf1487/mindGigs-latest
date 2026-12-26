import React, { useEffect, useRef, useState } from 'react';
import '../../styles/promo-modal.css';

/**
 * PromoModal — the homepage lead-magnet popup.
 *
 * Behaviour (agreed 2026-12-26):
 *   • Homepage only — rendered from inside HomeNew, so it never mounts elsewhere.
 *   • Appears right after the page paints (a short delay lets the entrance
 *     animation play and keeps it from fighting the first-paint splash).
 *   • Shown once, then never again: the moment it's opened we remember it in
 *     localStorage, so a dismiss, a conversion or even a reload all count as
 *     "seen". Clearing the key (or a new campaign version) brings it back.
 *   • "Get the free guide" routes to the Make Money page.
 *
 * It renders nothing at all once the visitor has seen it, so there's no overlay
 * in the DOM for returning visitors.
 */

const SEEN_KEY = 'mg_promo_makemoney_v1';   // bump the suffix to re-run as a new campaign
const OPEN_DELAY_MS = 700;

function hasSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (_) { return false; }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch (_) { /* private mode: it just shows again next time */ }
}

export function PromoModal({ nav }) {
  // Decided once, on mount: a visitor who has already seen it never renders the
  // modal at all. `null` until we've checked, so nothing flashes before then.
  const [eligible, setEligible] = useState(false);
  const [open, setOpen] = useState(false);
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (hasSeen()) return;                 // returning visitor — render nothing
    setEligible(true);
    const t = setTimeout(() => {
      markSeen();                          // opening IS the one show; never again
      setOpen(true);
    }, OPEN_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  // Lock background scroll while the overlay is up, move focus to the close
  // button, and wire Esc to dismiss.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!eligible) return null;

  const dismiss = () => setOpen(false);
  const getGuide = () => { setOpen(false); nav?.('makemoney'); };

  return (
    <div
      className={`pm-overlay${open ? ' pm-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pm-title"
      onClick={(e) => { if (e.target === e.currentTarget) dismiss(); }}
    >
      <div className="pm-modal">
        <button className="pm-close" ref={closeBtnRef} onClick={dismiss} aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>

        <div className="pm-panel" aria-hidden="true">
          <div className="pm-stack">
            <div className="pm-sheet pm-b1" />
            <div className="pm-sheet pm-b2" />
            <div className="pm-doc">
              <div className="pm-doc-ey">Free Quick-Start Guide</div>
              <div className="pm-doc-h">3 ways to make money</div>
              <div className="pm-doc-item"><span className="pm-doc-num">1</span><span className="pm-doc-tx"><b>Sell your knowledge</b>List sessions, products &amp; books. Listing is free.</span></div>
              <div className="pm-doc-item"><span className="pm-doc-num">2</span><span className="pm-doc-tx"><b>Invite &amp; earn</b>Get 7.5% of what they sell or buy, forever.</span></div>
              <div className="pm-doc-item"><span className="pm-doc-num">3</span><span className="pm-doc-tx"><b>Share Wealthology</b>Promote the book with your own link.</span></div>
              <div className="pm-doc-foot">mindGigs · page 1 of 3</div>
            </div>
          </div>
        </div>

        <div className="pm-content">
          <p className="pm-eyebrow">Free Quick Start Guide</p>
          <h2 className="pm-title" id="pm-title">3 ways to make money with <em>mindGigs</em></h2>
          <p className="pm-sub">Get paid for what you know and who you know. This 3-page guide shows you how to start today.</p>
          <ul className="pm-bullets">
            <li><span className="pm-tick"><Check /></span><span><b>Sell your knowledge.</b> Listing is free.</span></li>
            <li><span className="pm-tick"><Check /></span><span><b>Invite people</b> and earn 7.5% of what they sell or buy, forever.</span></li>
            <li><span className="pm-tick"><Check /></span><span><b>Share the Wealthology book</b> with your own link.</span></li>
          </ul>
          <button className="pm-cta" onClick={getGuide}>
            Get the free guide
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
          <p className="pm-fineprint"><strong>Takes 3 minutes to read.</strong> No cost to join.</p>
          <button className="pm-dismiss" onClick={dismiss}>No thanks, maybe later</button>
        </div>
      </div>
    </div>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 6" /></svg>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import '../../styles/auth.css';

/**
 * Shared shell for the Login / Signup pages: a near-full-bleed white card split
 * into a left form panel (the page's own content, passed as children) and a
 * right navy brand panel that cycles through marketing slides. All layout lives
 * in auth.css, scoped under `.auth2`. See docs-vault/AuthLayout.md.
 */
export function AuthShell({ children, nav }) {
  return (
    <div className="auth2">
      <div className="auth2-card">
        {/* LEFT — the form */}
        <div className="auth2-form">
          <div className="auth2-form-inner">
            <div
              className="auth2-brand"
              onClick={() => nav('landingboard')}
              role="button"
              tabIndex={0}
              aria-label="mindGigs home"
            >
              <span className="auth2-wordmark">mind<span>G</span>igs</span>
            </div>
            {children}
          </div>
        </div>

        {/* RIGHT — brand panel (hidden on mobile) */}
        <AuthAside nav={nav} />
      </div>
    </div>
  );
}

/**
 * Google "G" mark, inline and self-contained — the auth buttons used to point at
 * an external SVG host (svgrepo.com) that could (and did) fail to load, leaving a
 * broken image on a core button. Inline keeps it reliable and makes no outside call.
 */
export function GoogleIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

// The slides shown on the right brand panel. Brand palette only (navy + teal +
// gold). Slide 1 is the affiliate program (the reference the user supplied).
const SLIDES = [
  {
    eyebrow: 'Affiliate Program',
    titleLead: 'We grow through ',
    titleAccent: 'people, not ads.',
    sub: 'Get your own coupon code, share it anywhere, and earn on every sale it drives. Onboard an expert and keep earning for as long as they sell.',
    cta: { label: 'Become a Partner', page: 'makemoney' },
    stats: [
      { big: '7.5%', label: 'On every sale your code drives, at signup or checkout' },
      { big: '70+7.5%', label: 'Experts keep up to this much on their own referrals' },
      { big: '$0', label: 'To join the program and get your code' },
      { big: '∞', label: 'Lifetime earnings from experts you onboard' },
    ],
  },
  {
    eyebrow: 'For Learners',
    titleLead: 'Learn from people who ',
    titleAccent: 'have done it.',
    sub: 'Book 1:1 sessions, courses and digital products from vetted experts — and pay in your own currency, wherever you are.',
    cta: { label: 'Browse experts', page: 'experts' },
    stats: [
      { big: '1:1', label: 'Live sessions with real, vetted experts' },
      { big: '100+', label: 'Experts across business, tech and creative fields' },
      { big: 'Local', label: 'Prices shown in your own currency' },
      { big: '★★★', label: 'Verified reviews from real clients' },
    ],
  },
  {
    eyebrow: 'For Experts',
    titleLead: 'Turn your expertise into ',
    titleAccent: 'income.',
    sub: 'Create offerings, sell sessions, books and products, and get paid — switch selling on any time from your dashboard.',
    cta: { label: 'Start selling', page: 'signup' },
    stats: [
      { big: '70%+', label: 'Keep up to 70% +7.5% of everything you sell' },
      { big: 'Fast', label: 'Payouts sent straight to your bank' },
      { big: 'Free', label: 'No fee to start selling your knowledge' },
      { big: 'Yours', label: 'Own your audience and your newsletter' },
    ],
  },
];

const SLIDE_MS = 5000;

// Right brand panel: a carousel that auto-advances every 5s with a slide
// animation. Hidden on mobile via CSS. Pauses while the pointer is over it.
function AuthAside({ nav }) {
  const [i, setI] = useState(0);
  const paused = useRef(false);

  useEffect(() => {
    const t = setInterval(() => {
      if (!paused.current) setI((p) => (p + 1) % SLIDES.length);
    }, SLIDE_MS);
    return () => clearInterval(t);
  }, []);

  return (
    <aside
      className="auth2-aside"
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; }}
    >
      <div className="auth2-track" style={{ transform: `translateX(-${i * 100}%)` }}>
        {SLIDES.map((s, idx) => (
          <div className="auth2-slide" key={idx} aria-hidden={idx !== i}>
            <div className="auth2-pill">{s.eyebrow}</div>
            <h3 className="auth2-slide-h">
              {s.titleLead}<span>{s.titleAccent}</span>
            </h3>
            <p className="auth2-slide-sub">{s.sub}</p>
            <div className="auth2-stats">
              {s.stats.map((st) => (
                <div className="auth2-stat" key={st.big}>
                  <div className="auth2-stat-big">{st.big}</div>
                  <div className="auth2-stat-lbl">{st.label}</div>
                </div>
              ))}
            </div>
            {s.cta && (
              <button
                type="button"
                className="auth2-partner-btn"
                tabIndex={idx === i ? 0 : -1}
                onClick={() => nav(s.cta.page)}
              >
                {s.cta.label}
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="auth2-dots">
        {SLIDES.map((_, idx) => (
          <button
            key={idx}
            type="button"
            className={idx === i ? 'is-on' : ''}
            aria-label={`Slide ${idx + 1}`}
            onClick={() => setI(idx)}
          />
        ))}
      </div>
    </aside>
  );
}

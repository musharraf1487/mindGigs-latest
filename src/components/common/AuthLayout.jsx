import React from 'react';
import '../../styles/auth.css';

/**
 * Shared shell for the Login / Signup pages: a near-full-bleed white card split
 * into a left form panel (the page's own content, passed as children) and a
 * right navy brand panel. Replaces the old single centred card. All layout lives
 * in auth.css, scoped under `.auth2`. See docs-vault/LoginPage? (auth pages).
 */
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
              <div className="auth2-logo-tile">m<span>G</span></div>
            </div>
            {children}
          </div>
        </div>

        {/* RIGHT — brand panel (decorative; hidden on mobile) */}
        <AuthAside />
      </div>
    </div>
  );
}

// Decorative brand panel: mock widgets + marketing copy, brand colours only.
// No real data — it's a visual, echoing the reference mockup.
function AuthAside() {
  return (
    <aside className="auth2-aside" aria-hidden="true">
      <div className="auth2-widgets">
        {/* mini "time / earnings" widget with an area chart */}
        <div className="auth2-w auth2-w-a">
          <div className="auth2-w-head">
            <span><span className="auth2-w-dot" />Hours booked</span>
            <span>⋯</span>
          </div>
          <div className="auth2-w-big">1,240h<span className="auth2-w-up">+12%</span></div>
          <svg className="auth2-chart" viewBox="0 0 200 48" preserveAspectRatio="none">
            <defs>
              <linearGradient id="auth2g" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(25,181,166,0.35)" />
                <stop offset="100%" stopColor="rgba(25,181,166,0)" />
              </linearGradient>
            </defs>
            <path d="M0 36 C 20 30, 30 20, 50 24 S 85 38, 105 28 S 140 10, 160 18 S 190 30, 200 22 L 200 48 L 0 48 Z" fill="url(#auth2g)" />
            <path d="M0 36 C 20 30, 30 20, 50 24 S 85 38, 105 28 S 140 10, 160 18 S 190 30, 200 22" fill="none" stroke="#19b5a6" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <div className="auth2-chart-x"><span>Mon</span><span>Wed</span><span>Fri</span></div>
        </div>

        {/* "sessions by status" donut */}
        <div className="auth2-w auth2-w-b">
          <div className="auth2-w-head">
            <span><span className="auth2-w-dot" />Sessions by status</span>
          </div>
          <div className="auth2-donut-wrap">
            <div className="auth2-donut-c">
              <div className="auth2-donut" />
              <div className="auth2-donut-label">78%<br />booked</div>
            </div>
          </div>
          <div className="auth2-legend">
            <span><i style={{ background: 'var(--purp)' }} />Upcoming</span>
            <span><i style={{ background: 'var(--teal)' }} />Done</span>
            <span><i style={{ background: 'var(--gold)' }} />Pending</span>
          </div>
        </div>
      </div>

      <div className="auth2-aside-copy">
        <div className="auth2-aside-h">Smart tools to grow your expertise</div>
        <div className="auth2-aside-sub">
          Book sessions, sell your knowledge, and earn a lifetime commission on everyone you refer —
          all from one dashboard built for experts and learners.
        </div>
        <div className="auth2-dots">
          <i className="is-on" /><i /><i />
        </div>
      </div>
    </aside>
  );
}

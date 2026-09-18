import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { ProfileMenu } from '../common/ProfileMenu';
import { Snowfall } from '../common/Snowfall';
import '../../styles/info.css';

/**
 * InfoPage — /info, the Help & Guides index.
 *
 * Set as an editorial index rather than a card grid: numbered entries on
 * hairline rules, titles in the brand's display serif, no icons and no
 * containers. The reasoning — and what the first card-grid pass got wrong — is
 * in the header of info.css.
 *
 * Guides are PDFs in public/guides/, opened in a new tab. An entry with
 * `href: null` renders as a plain <div> reading "Coming soon" instead of a
 * link, because a row that looks clickable and does nothing is worse than one
 * that says it isn't ready. Publishing is a one-line change: drop the PDF in
 * public/guides/ and set `href`, and the row becomes a real <a>.
 */

const SECTIONS = [
  {
    label: 'Start here',
    note: 'Whichever side of the platform you are on.',
    articles: [
      {
        num: '01',
        category: 'For experts',
        title: 'How to create your profile & sell your knowledge and services',
        desc: 'Five steps from signup to your first paid session — profile, verification, pricing, catalog, and going live.',
        readTime: '6 min read',
        href: '/guides/how-to-create-your-profile-and-sell-your-knowledge.pdf',
      },
      {
        num: '02',
        category: 'For clients',
        title: 'How to buy as a client',
        desc: 'Find a verified expert, book a slot, and meet face to face — the whole flow in four steps.',
        readTime: '4 min read',
        href: '/guides/how-to-buy-as-a-client.pdf',
      },
      {
        num: '03',
        category: 'For affiliates',
        title: 'How to earn as an affiliate',
        desc: 'Get your personal code, share it anywhere, and earn 7.5% on every sale it drives — plus lifetime earnings on experts you onboard.',
        readTime: '5 min read',
        href: '/guides/how-to-earn-as-an-affiliate.pdf',
      },
    ],
  },
  {
    label: 'Feature guides',
    note: 'The parts of mindGigs worth knowing in detail.',
    articles: [
      {
        num: '04',
        category: 'Sessions',
        title: 'One-on-one video calls, explained',
        desc: 'How private HD sessions work — booking, invites, the room itself, and follow-ups.',
        readTime: '3 min read',
        href: null,
      },
      {
        num: '05',
        category: 'Books',
        title: 'Selling and bundling your book',
        desc: 'Sell your book straight from your profile, or bundle it with a session so readers can ask you directly.',
        readTime: '4 min read',
        href: '/guides/selling-and-bundling-your-book.pdf',
      },
      {
        num: '06',
        category: 'The Brief',
        title: 'Getting the most from the Brief',
        desc: 'What the weekly mindGigs newsletter covers and why 12,400 readers open it.',
        readTime: '2 min read',
        href: '/guides/getting-the-most-from-the-brief.pdf',
      },
    ],
  },
];

const TOTAL = SECTIONS.reduce((n, s) => n + s.articles.length, 0);

const NAV_LINK_BTN = {
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  fontSize: '0.875rem',
  fontWeight: 500,
};

/**
 * One index entry. An <a> over the whole row when the article exists, so it is
 * a single keyboard stop with a single accessible name — not a row of separate
 * links to the same place.
 */
function IndexRow({ article }) {
  const { num, category, title, desc, readTime, href } = article;

  const inner = (
    <>
      <div className="info-num" aria-hidden="true">{num}</div>
      <div>
        <div className="info-row-top">
          <span className="info-cat">{category}</span>
          <span className="info-time">{readTime}</span>
        </div>
        <h3 className="info-title">{title}</h3>
        <p className="info-desc">{desc}</p>
        {href
          ? <span className="info-cta">Open guide (PDF) <span className="info-cta-arrow">&#8599;</span></span>
          : <span className="info-soon">Coming soon</span>}
      </div>
    </>
  );

  if (!href) return <div className="info-row">{inner}</div>;

  return (
    // Title + category + length, because "Open guide" six times over tells a
    // screen-reader user running a link list nothing at all.
    // New tab: a PDF replacing the page loses the reader's place in the index.
    <a
      className="info-row info-row-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${title} — ${category}, ${readTime}, PDF, opens in a new tab`}
    >
      {inner}
    </a>
  );
}

export function InfoPage({ nav, onLogin }) {
  const { currentUser, userData } = useAuth();
  const isLoggedIn = !!currentUser && !!userData?.role;

  return (
    <div className="info-root">
      {/* Decoration only — fixed behind everything, aria-hidden, and it never
          takes a click (see Snowfall.jsx). Fixed rather than absolute so the
          field covers the viewport as the reader scrolls rather than scrolling
          away with the hero. */}
      <div className="info-snow"><Snowfall /></div>

      {/* The shared floating navbar, as on the directory and profile pages —
          this is a public page and gets the same way back into the site. */}
      <nav className="lb-nav">
        <div className="lb-nav-inner" style={{ maxWidth: 1280, padding: '0 32px' }}>
          <button
            className="lb-brand"
            style={{ color: '#fff', fontWeight: 800 }}
            onClick={() => nav('landingboard')}
          >
            mind<span style={{ color: 'var(--teal)' }}>G</span>igs
          </button>

          <div className="lb-nav-links">
            <button onClick={() => nav('landingboard')} className="lb-nav-link" style={NAV_LINK_BTN}>Home</button>
            <button onClick={() => nav('experts')} className="lb-nav-link" style={NAV_LINK_BTN}>Experts</button>
            <button onClick={() => nav('makemoney')} className="lb-nav-link" style={NAV_LINK_BTN}>Make Money</button>
            {/* Current page — a label, not a control, so nobody tabs to a link
                that goes where they already are. */}
            <span className="lb-nav-link" style={{ opacity: 1, color: 'var(--teal)', fontWeight: 700 }} aria-current="page">Help</span>
            {/* A section of the home page, not a page — a real href so it works
                middle-clicked and copied. LandingBoard scrolls to the hash on
                mount, which is what makes the anchor survive the navigation. */}
            <a href="/#lb-faqs" className="lb-nav-link">FAQs</a>
          </div>

          <div className="lb-nav-actions">
            {isLoggedIn ? (
              <ProfileMenu nav={nav} dark />
            ) : (
              <>
                <button className="lb-btn-login" onClick={onLogin}>Log In</button>
                <button className="lb-btn-join lb-hidden-sm" onClick={() => nav('signup')}>
                  Join as Expert
                </button>
              </>
            )}
          </div>
        </div>
      </nav>

      <header className="info-hero">
        <div className="info-wrap">
          <div className="info-eyebrow">Help &amp; Guides</div>
          <h1 className="info-h1">
            Learn how to
            <span className="info-h1-accent">mindGig.</span>
          </h1>
          <p className="info-sub">
            Step-by-step articles on selling your knowledge, buying expertise, and
            earning with mindGigs.
          </p>
          <div className="info-meta">{TOTAL} guides · Updated {new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })}</div>
        </div>
      </header>

      <main className="info-body">
        <div className="info-wrap">
          {SECTIONS.map((section) => (
            <section key={section.label} aria-labelledby={`sec-${section.label.replace(/\s+/g, '-')}`}>
              <div className="info-section-head">
                <h2 className="info-section-label" id={`sec-${section.label.replace(/\s+/g, '-')}`}>
                  {section.label}
                </h2>
                <span className="info-section-note">{section.note}</span>
              </div>
              <div className="info-list">
                {section.articles.map((a) => <IndexRow key={a.num} article={a} />)}
              </div>
            </section>
          ))}
        </div>
      </main>

      <footer className="info-footer">
        <div className="info-wrap info-footer-inner">
          <div>© {new Date().getFullYear()} mindGigs. Humans as a Service.</div>
          <div className="info-footer-links">
            <button className="info-footer-link" onClick={() => nav('experts')}>Experts</button>
            <button className="info-footer-link" onClick={() => nav('makemoney')}>Make Money</button>
            <a className="info-footer-link" href="/#lb-faqs">FAQs</a>
            <button className="info-footer-link" onClick={() => nav('privacy')}>Privacy</button>
          </div>
        </div>
      </footer>
    </div>
  );
}

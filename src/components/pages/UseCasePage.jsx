import React from 'react';
import {
  ArrowRight, Link2, Wallet, Percent, User, Quote,
  BookOpen, Clock, Lightbulb, ChevronRight, UserPlus,
  Tag, CalendarClock, Share2, CheckCircle2,
} from 'lucide-react';
import { SiteNavbar } from '../common/SiteNavbar';
import { SiteFooter } from '../common/SiteFooter';
import { useCaseBySlug, SHARED_TESTIMONIAL } from '../../data/useCases';

// Every CTA on these pages points at the live site.
const CTA_URL = 'https://www.mindgigs.com';

// The getting-started flow is the same for every audience — it's the platform,
// not the persona — so it lives here rather than being repeated in the data.
const SETUP_STEPS = [
  { Icon: UserPlus, title: 'Create your page', text: 'Sign up free and claim your personal mindGigs link in a couple of minutes.' },
  { Icon: Tag, title: 'Add what you offer', text: 'List your sessions, packages, and products, and set your own prices.' },
  { Icon: CalendarClock, title: 'Set your availability', text: 'Open only the hours you want to work — bookings can only land in those slots.' },
  { Icon: Share2, title: 'Share your link', text: 'Drop it in your bio, your emails, and anywhere your audience already is.' },
  { Icon: CheckCircle2, title: 'Get booked and paid', text: 'Clients pay upfront, the video call link is created for you, and you keep 70%.' },
];

// The three "how you get paid" supporting points are identical on every page.
const EARN_POINTS = [
  { Icon: Link2, title: 'One simple page', text: 'Everything you sell lives on a single link you can share anywhere.' },
  { Icon: Wallet, title: 'Paid upfront', text: 'Clients book and pay before the session. No invoicing, no chasing.' },
  { Icon: Percent, title: 'Keep 70%', text: 'You keep the majority of everything you earn, on every sale.' },
];

// Table-of-contents entries, in render order. Rendered as anchor links and as
// the section headings themselves, so the two can't drift.
const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'offer', label: 'What you can offer' },
  { id: 'setup', label: 'How to get started' },
  { id: 'paid', label: 'How you get paid' },
  { id: 'tips', label: 'Tips to earn more' },
  { id: 'faq', label: 'FAQ' },
];

function CtaButton({ children, className = 'uc-btn-primary' }) {
  return (
    <a href={CTA_URL} className={className}>
      {children}
      <ArrowRight style={{ width: 18, height: 18 }} />
    </a>
  );
}

function NotFound({ nav }) {
  return (
    <main className="uc-notfound">
      <h1 className="uc-notfound-title">Guide not found</h1>
      <p className="uc-notfound-text">
        We couldn&rsquo;t find that guide. Explore how experts earn on mindGigs instead.
      </p>
      <button className="uc-btn-primary" onClick={() => nav('landingboard')}>
        Back to home <ArrowRight style={{ width: 18, height: 18 }} />
      </button>
    </main>
  );
}

/**
 * UseCasePage — one reusable GUIDE template shared by all nine Use Cases pages.
 *
 * The layout is editorial, not a sales landing page: a quiet hero with a
 * breadcrumb and read-time, a sticky table of contents, and teaching sections
 * (overview, what you can offer, how to get started, how you get paid, tips,
 * FAQ). Only the words change per use case, pulled from useCases.js by slug.
 * An unknown slug renders a simple not-found fallback rather than crashing.
 */
export function UseCasePage({ nav, onLogin, slug }) {
  const entry = useCaseBySlug(slug);
  const testimonial = entry?.testimonial || SHARED_TESTIMONIAL;
  const persona = entry ? entry.menuLabel.toLowerCase() : '';

  return (
    <div className="uc-root">
      <SiteNavbar nav={nav} onLogin={onLogin} />

      {!entry ? (
        <NotFound nav={nav} />
      ) : (
        <main className="uc-guide">
          {/* ── HERO ── */}
          <header className="uc-hero">
            <div className="lb-container uc-hero-inner">
              <nav className="uc-crumbs" aria-label="Breadcrumb">
                <button className="uc-crumb" onClick={() => nav('landingboard')}>Home</button>
                <ChevronRight className="uc-crumb-sep" style={{ width: 14, height: 14 }} aria-hidden="true" />
                <span className="uc-crumb">Guides</span>
                <ChevronRight className="uc-crumb-sep" style={{ width: 14, height: 14 }} aria-hidden="true" />
                <span className="uc-crumb uc-crumb-current" aria-current="page">{entry.menuLabel}</span>
              </nav>
              <p className="uc-eyebrow">Guide</p>
              <h1 className="uc-hero-title">{entry.title}</h1>
              <p className="uc-hero-subtitle">{entry.subtitle}</p>
              <div className="uc-hero-meta">
                <span className="uc-meta-item"><BookOpen style={{ width: 16, height: 16 }} /> For {persona}</span>
                <span className="uc-meta-dot" aria-hidden="true" />
                <span className="uc-meta-item"><Clock style={{ width: 16, height: 16 }} /> {entry.readTime}</span>
              </div>
            </div>
          </header>

          {/* ── BODY: sticky TOC + article ── */}
          <div className="lb-container uc-body">
            {/* Table of contents — sticky on desktop, chip row on mobile */}
            <aside className="uc-toc" aria-label="On this page">
              <p className="uc-toc-title">On this page</p>
              <ol className="uc-toc-list">
                {TOC.map(({ id, label }) => (
                  <li key={id}>
                    <a className="uc-toc-link" href={`#${id}`}>{label}</a>
                  </li>
                ))}
              </ol>
              <CtaButton className="uc-toc-cta">Get started free</CtaButton>
            </aside>

            <article className="uc-article">
              {/* ── OVERVIEW ── */}
              <section id="overview" className="uc-section">
                <h2 className="uc-h2">What mindGigs is for {persona}</h2>
                <p className="uc-lead">{entry.intro}</p>
              </section>

              {/* ── WHAT YOU CAN OFFER ── */}
              <section id="offer" className="uc-section">
                <h2 className="uc-h2">What you can offer</h2>
                <p className="uc-section-intro">
                  A few ways {persona} earn on mindGigs. You can offer one, or all of them, from the same page.
                </p>
                <div className="uc-offer-grid">
                  {entry.offerings.map(({ title, text }, i) => (
                    <div key={title} className="uc-offer-card">
                      <span className="uc-offer-num">{String(i + 1).padStart(2, '0')}</span>
                      <h3 className="uc-offer-title">{title}</h3>
                      <p className="uc-offer-text">{text}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* ── HOW TO GET STARTED ── */}
              <section id="setup" className="uc-section">
                <h2 className="uc-h2">How to get started</h2>
                <p className="uc-section-intro">Setting up takes a few minutes. Here is the whole flow.</p>
                <ol className="uc-steps">
                  {SETUP_STEPS.map(({ Icon, title, text }, i) => (
                    <li key={title} className="uc-step">
                      <div className="uc-step-marker">
                        <span className="uc-step-num">{i + 1}</span>
                        <Icon className="uc-step-icon" style={{ width: 20, height: 20 }} aria-hidden="true" />
                      </div>
                      <div className="uc-step-body">
                        <h3 className="uc-step-title">{title}</h3>
                        <p className="uc-step-text">{text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {/* ── HOW YOU GET PAID ── */}
              <section id="paid" className="uc-section">
                <h2 className="uc-h2">How you get paid</h2>
                <p className="uc-lead">{entry.earn}</p>
                <div className="uc-earn-grid">
                  {EARN_POINTS.map(({ Icon, title, text }) => (
                    <div key={title} className="uc-earn-card">
                      <div className="uc-earn-icon"><Icon style={{ width: 22, height: 22 }} /></div>
                      <h3 className="uc-earn-card-title">{title}</h3>
                      <p className="uc-earn-card-text">{text}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* ── PULL-QUOTE TESTIMONIAL ── */}
              <figure className="uc-quote-card">
                <Quote className="uc-quote-mark" style={{ width: 30, height: 30 }} aria-hidden="true" />
                <blockquote className="uc-quote-text">{testimonial.quote}</blockquote>
                <figcaption className="uc-quote-author">
                  <div className="uc-quote-avatar">
                    {testimonial.avatar
                      ? <img src={testimonial.avatar} alt={testimonial.name} />
                      : <User style={{ width: 20, height: 20 }} />}
                  </div>
                  <div>
                    <div className="uc-quote-name">{testimonial.name}</div>
                    <div className="uc-quote-role">{testimonial.role}</div>
                  </div>
                </figcaption>
              </figure>

              {/* ── TIPS ── */}
              <section id="tips" className="uc-section">
                <h2 className="uc-h2">Tips to earn more</h2>
                <ul className="uc-tips">
                  {entry.tips.map((tip, i) => (
                    <li key={i} className="uc-tip">
                      <Lightbulb className="uc-tip-icon" style={{ width: 20, height: 20 }} aria-hidden="true" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* ── FAQ ── */}
              <section id="faq" className="uc-section">
                <h2 className="uc-h2">Frequently asked questions</h2>
                <div className="uc-faqs">
                  {entry.faqs.map(({ q, a }, i) => (
                    <details key={i} className="uc-faq" {...(i === 0 ? { open: true } : {})}>
                      <summary className="uc-faq-q">
                        {q}
                        <ChevronRight className="uc-faq-chevron" style={{ width: 18, height: 18 }} aria-hidden="true" />
                      </summary>
                      <p className="uc-faq-a">{a}</p>
                    </details>
                  ))}
                </div>
              </section>

              {/* ── CLOSING CTA ── */}
              <section className="uc-closing">
                <h2 className="uc-closing-title">Ready to start?</h2>
                <p className="uc-closing-text">Free to set up. You only pay when you get paid.</p>
                <CtaButton>Get started free</CtaButton>
              </section>
            </article>
          </div>
        </main>
      )}

      <SiteFooter nav={nav} />
    </div>
  );
}

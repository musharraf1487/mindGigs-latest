import React from 'react';
import { ArrowRight, Link2, Wallet, Percent, User, Quote } from 'lucide-react';
import { SiteNavbar } from '../common/SiteNavbar';
import { SiteFooter } from '../common/SiteFooter';
import { useCaseBySlug, SHARED_TESTIMONIAL } from '../../data/useCases';

// Every CTA on these pages points at the live site.
const CTA_URL = 'https://www.mindgigs.com';

// The three "how you earn" supporting points are identical on every page, by
// design — only the headline earn paragraph changes per use case.
const EARN_POINTS = [
  { Icon: Link2, title: 'One simple page', text: 'Everything you sell lives on a single link you can share anywhere.' },
  { Icon: Wallet, title: 'Paid upfront', text: 'Clients book and pay before the session. No invoicing, no chasing.' },
  { Icon: Percent, title: 'Keep 70%', text: 'You keep the majority of everything you earn, on every sale.' },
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
      <h1 className="uc-notfound-title">Use case not found</h1>
      <p className="uc-notfound-text">
        We couldn&rsquo;t find that page. Explore how experts earn on mindGigs instead.
      </p>
      <button className="uc-btn-primary" onClick={() => nav('landingboard')}>
        Back to home <ArrowRight style={{ width: 18, height: 18 }} />
      </button>
    </main>
  );
}

/**
 * UseCasePage — one reusable template shared by all nine Use Cases pages.
 *
 * Layout is identical on every page (hero, intro, "How you earn", testimonial,
 * closing CTA); only the words change, pulled from useCases.js by slug. An
 * unknown slug renders a simple not-found fallback rather than crashing.
 */
export function UseCasePage({ nav, onLogin, slug }) {
  const entry = useCaseBySlug(slug);
  const testimonial = entry?.testimonial || SHARED_TESTIMONIAL;

  return (
    <div className="uc-root">
      <SiteNavbar nav={nav} onLogin={onLogin} />

      {!entry ? (
        <NotFound nav={nav} />
      ) : (
        <main>
          {/* ── HERO ── */}
          <section className="uc-hero">
            <div className="uc-hero-inner lb-container">
              <div className="uc-hero-copy">
                <p className="uc-eyebrow">mindGigs for {entry.menuLabel}</p>
                <h1 className="uc-hero-title">{entry.title}</h1>
                <p className="uc-hero-subtitle">{entry.subtitle}</p>
                <CtaButton>Get started free</CtaButton>
              </div>
              {/* Calm brand-tinted visual, no clutter. */}
              <div className="uc-hero-visual" aria-hidden="true">
                <div className="uc-hero-orb" />
                <div className="uc-hero-card">
                  <div className="uc-hero-card-avatar"><User style={{ width: 22, height: 22 }} /></div>
                  <div className="uc-hero-card-lines">
                    <span className="uc-hero-card-line" style={{ width: '70%' }} />
                    <span className="uc-hero-card-line" style={{ width: '45%' }} />
                  </div>
                  <div className="uc-hero-card-cta">Book a session</div>
                </div>
              </div>
            </div>
          </section>

          {/* ── INTRO ── */}
          <section className="uc-intro">
            <div className="lb-container">
              <p className="uc-intro-text">{entry.intro}</p>
            </div>
          </section>

          {/* ── HOW YOU EARN ── */}
          <section className="uc-earn">
            <div className="lb-container">
              <h2 className="uc-section-title">How you earn on mindGigs</h2>
              <p className="uc-earn-lead">{entry.earn}</p>
              <div className="uc-earn-grid">
                {EARN_POINTS.map(({ Icon, title, text }) => (
                  <div key={title} className="uc-earn-card">
                    <div className="uc-earn-icon"><Icon style={{ width: 24, height: 24 }} /></div>
                    <h3 className="uc-earn-card-title">{title}</h3>
                    <p className="uc-earn-card-text">{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ── TESTIMONIAL ── */}
          <section className="uc-testimonial">
            <div className="lb-container">
              <figure className="uc-quote-card">
                <Quote className="uc-quote-mark" style={{ width: 34, height: 34 }} />
                <blockquote className="uc-quote-text">{testimonial.quote}</blockquote>
                <figcaption className="uc-quote-author">
                  <div className="uc-quote-avatar">
                    {testimonial.avatar
                      ? <img src={testimonial.avatar} alt={testimonial.name} />
                      : <User style={{ width: 22, height: 22 }} />}
                  </div>
                  <div>
                    <div className="uc-quote-name">{testimonial.name}</div>
                    <div className="uc-quote-role">{testimonial.role}</div>
                  </div>
                </figcaption>
              </figure>
            </div>
          </section>

          {/* ── CLOSING CTA ── */}
          <section className="uc-cta-band">
            <div className="lb-container uc-cta-inner">
              <h2 className="uc-cta-title">Start earning on mindGigs today</h2>
              <p className="uc-cta-text">Free to set up. You only pay when you get paid.</p>
              <CtaButton className="uc-btn-primary uc-btn-on-dark">Get started free</CtaButton>
            </div>
          </section>
        </main>
      )}

      <SiteFooter nav={nav} />
    </div>
  );
}

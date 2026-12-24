import React from 'react';
import {
  ArrowRight, BadgeCheck, Clock, Lightbulb, Plus,
  Video, FileText, BookOpen, Mail, Layers, Package, MessageSquare,
  Megaphone, Users, Link2, DollarSign, Store, GraduationCap, Target,
  Wallet, Percent,
} from 'lucide-react';
import { HomeNewNav } from './HomeNew';
import { SiteFooter } from '../common/SiteFooter';
import { useCaseBySlug, SHARED_TESTIMONIAL } from '../../data/useCases';

// Every CTA on these pages points at the live site.
const CTA_URL = 'https://www.mindgigs.com';

// Offering icons, referenced by the `icon` key in useCases.js.
const ICONS = {
  video: Video, file: FileText, book: BookOpen, mail: Mail, layers: Layers,
  package: Package, chat: MessageSquare, megaphone: Megaphone, users: Users,
  link: Link2, dollar: DollarSign, store: Store, grad: GraduationCap,
  target: Target, clock: Clock,
};

// The getting-started flow is the same for every audience — it's the platform,
// not the persona — so it lives here rather than being repeated in the data.
const SETUP_STEPS = [
  { title: 'Create your page', text: 'Sign up free and claim your personal mindGigs link in a couple of minutes.' },
  { title: 'Add what you offer', text: 'List your sessions, packages, and products, and set your own prices.' },
  { title: 'Set your availability', text: 'Open only the hours you want to work - bookings can only land in those slots.' },
  { title: 'Share your link', text: 'Drop it in your bio, your emails, and anywhere your audience already is.' },
  { title: 'Get booked and paid', text: 'Clients pay upfront, the video call link is created for you, and you keep 70%.' },
];

// The three "how you get paid" supporting points are identical on every page.
const EARN_POINTS = [
  { Icon: Link2, title: 'One simple page', text: 'Everything you sell lives on a single link you can share anywhere.' },
  { Icon: Wallet, title: 'Paid upfront', text: 'Clients book and pay before the session. No invoicing, no chasing.' },
  { Icon: Percent, title: 'Keep 70%', text: 'You keep the majority of everything you earn, on every sale.' },
];

// Split a headline so the `accent` phrase renders teal, matching the homepage
// hero (lb-hero-accent / mg "em" highlight). Falls back to a plain title.
function AccentTitle({ title, accent }) {
  if (!accent || !title.includes(accent)) return <>{title}</>;
  const [before, after] = title.split(accent);
  return (<>{before}<span className="ucg-accent">{accent}</span>{after}</>);
}

function NotFound({ nav }) {
  return (
    <main className="ucg-notfound">
      <h1 className="ucg-notfound-title">Page not found</h1>
      <p className="ucg-notfound-text">
        We couldn&rsquo;t find that page. Explore how experts earn on mindGigs instead.
      </p>
      <button className="mg-btn mg-btn-teal" onClick={() => nav('landingboard')}>
        Back to home <ArrowRight style={{ width: 18, height: 18 }} />
      </button>
    </main>
  );
}

/**
 * UseCasePage — one reusable template shared by all nine Use Cases pages.
 *
 * Built in the mindGigs homepage design language (the mg- system): a bold hero,
 * "what you can offer", how it works, how you get paid, a testimonial, tips and
 * an FAQ — one audience at a time. Only the words change per use case, pulled
 * from useCases.js by slug. An unknown slug renders a not-found fallback.
 */
export function UseCasePage({ nav, onLogin, slug }) {
  const entry = useCaseBySlug(slug);
  const testimonial = entry?.testimonial || SHARED_TESTIMONIAL;
  const persona = entry ? entry.menuLabel.toLowerCase() : '';
  const firstOffer = entry?.offerings?.[0];

  // Reveal-on-scroll, matching the homepage mg- sections.
  React.useEffect(() => {
    const els = document.querySelectorAll('.mg-reveal');
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('mg-in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [slug]);

  return (
    <div className="ucg-root">
      <HomeNewNav
        nav={nav}
        onLogin={onLogin}
        onSection={(id) => nav('homenew', { hash: id })}
        onBrand={() => nav('homenew')}
      />

      {!entry ? (
        <NotFound nav={nav} />
      ) : (
        <main>
          {/* ── HERO ── */}
          <section className="ucg-hero">
            <div className="ucg-hero-bg" aria-hidden="true" />
            <div className="ucg-hero-inner">
              <div className="ucg-hero-copy">
                <nav className="ucg-crumbs" aria-label="Breadcrumb">
                  <button onClick={() => nav('landingboard')}>Home</button>
                  <span aria-hidden="true">/</span>
                  <span>Use Cases</span>
                  <span aria-hidden="true">/</span>
                  <span className="ucg-crumb-current" aria-current="page">{entry.menuLabel}</span>
                </nav>
                <span className="mg-pill ucg-pill">mindGigs for {entry.menuLabel}</span>
                <h1 className="ucg-hero-title">
                  <AccentTitle title={entry.title} accent={entry.accent} />
                </h1>
                <p className="ucg-hero-sub">{entry.subtitle}</p>
                <div className="ucg-hero-cta">
                  <a href={CTA_URL} className="mg-btn mg-btn-teal">
                    Get started free <ArrowRight style={{ width: 18, height: 18 }} />
                  </a>
                  <a href="#ucg-how" className="mg-btn mg-btn-navy">See how it works</a>
                </div>
                <p className="ucg-hero-trust">
                  <Clock style={{ width: 15, height: 15 }} /> {entry.readTime}
                  <span className="ucg-dot" aria-hidden="true" />
                  Free to set up · Keep 70%
                </p>
              </div>

              {/* On-brand floating booking card */}
              <div className="ucg-hero-visual" aria-hidden="true">
                <div className="ucg-hero-orb" />
                <div className="ucg-card">
                  <div className="ucg-card-head">
                    <div className="ucg-card-avatar">{entry.menuLabel.charAt(0)}</div>
                    <div className="ucg-card-id">
                      <div className="ucg-card-name">Your name <BadgeCheck className="ucg-tick" style={{ width: 16, height: 16 }} /></div>
                      <div className="ucg-card-role">Verified {persona.replace(/s$/, '')} · mindGigs</div>
                    </div>
                  </div>
                  <div className="ucg-card-offer">
                    <div className="ucg-card-offer-label">{firstOffer?.title || 'One-on-one session'}</div>
                    <div className="ucg-card-offer-row">
                      <span>30 min video call</span>
                      <span className="ucg-card-price">$45</span>
                    </div>
                  </div>
                  <div className="ucg-card-cta">Book a session</div>
                </div>
                <div className="ucg-chip ucg-chip-1"><Wallet style={{ width: 14, height: 14 }} /> Paid upfront</div>
                <div className="ucg-chip ucg-chip-2"><Percent style={{ width: 14, height: 14 }} /> Keep 70%</div>
              </div>
            </div>
          </section>

          {/* ── WHAT YOU CAN OFFER ── */}
          <section className="mg-section ucg-offer-section">
            <div className="mg-wrap">
              <div className="mg-head mg-reveal">
                <span className="mg-pill">What you can offer</span>
                <h2>Everything {persona} sell, <em>in one place</em></h2>
                <p>Offer one, or all of them, from the same link - no website, no extra tools.</p>
              </div>
              <div className="ucg-offer-grid">
                {entry.offerings.map(({ icon, title, text }) => {
                  const Icon = ICONS[icon] || Video;
                  return (
                    <div key={title} className="ucg-offer-card mg-reveal">
                      <div className="ucg-offer-icon"><Icon style={{ width: 24, height: 24 }} /></div>
                      <h3>{title}</h3>
                      <p>{text}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ── HOW IT WORKS (dark) ── */}
          <section className="mg-section mg-dark ucg-how" id="ucg-how">
            <div className="mg-wrap">
              <div className="mg-head mg-reveal">
                <span className="mg-pill">How it works</span>
                <h2>Up and running in <em>minutes</em></h2>
                <p>Setting up takes a few minutes. Here is the whole flow, start to finish.</p>
              </div>
              <ol className="ucg-steps">
                {SETUP_STEPS.map(({ title, text }, i) => (
                  <li key={title} className="ucg-step mg-reveal">
                    <div className="ucg-step-num">{String(i + 1).padStart(2, '0')}</div>
                    <div className="ucg-step-body">
                      <h3>{title}</h3>
                      <p>{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* ── HOW YOU GET PAID ── */}
          <section className="mg-section ucg-paid-section">
            <div className="mg-wrap">
              <div className="mg-head mg-reveal">
                <span className="mg-pill">How you get paid</span>
                <h2>Set your price. <em>Keep the majority.</em></h2>
                <p>{entry.earn}</p>
              </div>
              <div className="ucg-paid-grid">
                {EARN_POINTS.map(({ Icon, title, text }) => (
                  <div key={title} className="ucg-paid-card mg-reveal">
                    <div className="ucg-paid-icon"><Icon style={{ width: 24, height: 24 }} /></div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                    <div className="ucg-rule" />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ── TESTIMONIAL ── */}
          <section className="ucg-quote-section">
            <div className="mg-wrap">
              <figure className="ucg-quote mg-reveal">
                <div className="ucg-quote-mark">&ldquo;</div>
                <blockquote>{testimonial.quote}</blockquote>
                <figcaption>
                  <div className="ucg-quote-avatar">
                    {testimonial.avatar
                      ? <img src={testimonial.avatar} alt={testimonial.name} loading="lazy" decoding="async" />
                      : testimonial.name.charAt(0)}
                  </div>
                  <div>
                    <div className="ucg-quote-name">{testimonial.name}</div>
                    <div className="ucg-quote-role">{testimonial.role}</div>
                  </div>
                </figcaption>
              </figure>
            </div>
          </section>

          {/* ── TIPS ── */}
          <section className="mg-section ucg-tips-section">
            <div className="mg-wrap">
              <div className="mg-head mg-reveal">
                <span className="mg-pill">Make it work harder</span>
                <h2>Tips to <em>earn more</em></h2>
                <p>Small moves that fill your calendar faster once your page is live.</p>
              </div>
              <div className="ucg-tips-grid">
                {entry.tips.map((tip, i) => (
                  <div key={i} className="ucg-tip mg-reveal">
                    <div className="ucg-tip-icon"><Lightbulb style={{ width: 20, height: 20 }} /></div>
                    <p>{tip}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ── FAQ ── */}
          <section className="mg-section ucg-faq-section">
            <div className="mg-wrap ucg-faq-wrap">
              <div className="mg-head mg-reveal">
                <span className="mg-pill">Good to know</span>
                <h2>Frequently asked <em>questions</em></h2>
              </div>
              <div className="ucg-faqs mg-reveal">
                {entry.faqs.map(({ q, a }, i) => (
                  <details key={i} className="ucg-faq" {...(i === 0 ? { open: true } : {})}>
                    <summary>
                      <span>{q}</span>
                      <Plus className="ucg-faq-icon" style={{ width: 20, height: 20 }} aria-hidden="true" />
                    </summary>
                    <p>{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>

          {/* ── FINAL CTA ── */}
          <section className="mg-final">
            <h2>Start earning on <span>mindGigs</span> today</h2>
            <p>Free to set up. You only pay when you get paid - and you keep 70% of everything.</p>
            <div className="mg-final-ctas">
              <a href={CTA_URL} className="mg-btn mg-btn-teal">
                Get started free <ArrowRight style={{ width: 18, height: 18 }} />
              </a>
              <button className="mg-btn mg-btn-outline" onClick={() => nav('experts')}>Browse experts</button>
            </div>
          </section>
        </main>
      )}

      <SiteFooter nav={nav} />
    </div>
  );
}

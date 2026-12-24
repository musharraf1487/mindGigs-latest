// ─────────────────────────────────────────────────────────────────────────────
// About — the standalone "About mindGigs" page, served at /about.
//
// Shares the exact navbar and footer with HomeNew (imported from there) so the
// chrome is identical across the two marketing pages. The body is the company
// story, laid out editorially in OUR theme (navy + teal + Inter) with the local
// `ab-` classes in styles/about.css. All copy is the client's own text.
//
// Additive and self-contained, like HomeNew: revert by deleting this file +
// about.css and undoing the /about route lines in App.jsx + handles.js.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import { Lightbulb, Users, Mail } from 'lucide-react';
import { savePendingIntent } from '../../services/pendingIntentService';
import { useAuth } from '../../context/AuthContext';
import { HomeNewNav, HomeNewFooter } from './HomeNew';
import '../../styles/homenew.css';
import '../../styles/about.css';

// The journey, as dated milestones — a quiet timeline that carries the "how it
// started / the long road" narrative without a wall of prose.
const TIMELINE = [
  {
    year: '2009',
    title: 'A book that barely sold - and changed everything',
    body: 'Our lead investor had spent a decade working out how to make money from the internet. People kept asking him the same questions, so he wrote a book to help them. The book earned less than $1,000 in royalties. The consulting and work that came from it brought in more than $400,000.',
  },
  {
    year: '2014',
    title: 'The long road of building',
    body: 'He began building the platform. Over the years he spent more than $500,000, and it still did not work. Development, sales and marketing teams came and went. He gave up more than once.',
  },
  {
    year: '2026',
    title: 'AI changed what was possible',
    body: 'When AI changed how software and marketing get done, he hired an intern, and one developer built a strong prototype in six weeks. We knew we were on to something, and brought in co-founders: a CEO, a COO, a CMO and a CTO - the core of mindGigs today.',
  },
];

const EARN = [
  {
    icon: Lightbulb,
    title: 'Sell what you know',
    body: 'Offer your ebooks, audiobooks, coaching, mentoring or services. Put every way to work with you on one page.',
  },
  {
    icon: Users,
    title: 'Invite others',
    body: 'For every person you bring to the platform, you earn on whatever they buy or sell, for as long as they are here.',
  },
];

const THANKS = [
  'Our many interns, paid and unpaid',
  'The Start Up Loans Company, backed by the UK Government',
  'The National Incubation Center in Peshawar, funded by the Ministry of IT and Telecom',
  'The Government of Pakistan',
  'LMKT and LMKR, who funded the incubation center',
];

export function About({ nav, onLogin }) {
  const { currentUser } = useAuth();

  // Reveal-on-scroll, same mechanism HomeNew uses (.mg-reveal → .mg-in).
  useEffect(() => {
    const els = document.querySelectorAll('.ab .mg-reveal');
    if (!els.length) return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('mg-in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const startSelling = () => {
    if (currentUser) { nav('dashboard', { section: 'become-expert' }); return; }
    savePendingIntent({ type: 'sell' });
    nav('signup');
  };

  return (
    <div className="hn ab">
      <HomeNewNav
        nav={nav}
        onLogin={onLogin}
        onSection={(id) => nav('homenew', { hash: id })}
        onBrand={() => nav('homenew')}
      />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="ab-hero">
        <div className="hn-wrap ab-hero-inner">
          <span className="hn-eyebrow">About mindGigs</span>
          <h1>We believe knowledge <em>should be paid for.</em></h1>
          <p className="ab-lede">
            mindGigs helps people turn what they know, and who they know, into income.
          </p>
          <p className="ab-hero-prose">
            Very few people buy books, so most authors never make money from the book
            itself. The money comes from the trust a book builds and the doors it opens.
            That one lesson became the idea behind everything we do.
          </p>
        </div>
      </section>

      {/* ── The lesson that started it (stat contrast) ───────────────────── */}
      <section className="mg-section ab-tight">
        <div className="hn-wrap">
          <div className="ab-stats mg-reveal">
            <div className="ab-stat">
              <div className="ab-stat-num">&lt;$1,000</div>
              <p>earned in book royalties</p>
            </div>
            <div className="ab-stat-arrow" aria-hidden="true">→</div>
            <div className="ab-stat is-big">
              <div className="ab-stat-num">$400,000+</div>
              <p>from the consulting and work the book opened up</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── The journey (timeline) ───────────────────────────────────────── */}
      <section className="mg-section hn-tint">
        <div className="hn-wrap">
          <div className="hn-head is-left mg-reveal">
            <span className="hn-eyebrow">How we got here</span>
            <h2>A long road to something simple</h2>
            <p>The product, the business model, the brand and the name all took years to get right. Good ideas take time to make simple.</p>
          </div>
          <div className="ab-timeline">
            {TIMELINE.map((t) => (
              <div className="ab-tl-item mg-reveal" key={t.year}>
                <div className="ab-tl-year">{t.year}</div>
                <div className="ab-tl-body">
                  <h3>{t.title}</h3>
                  <p>{t.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── The problem we solve (pull quote) ────────────────────────────── */}
      <section className="mg-section">
        <div className="hn-wrap">
          <div className="hn-head is-left mg-reveal">
            <span className="hn-eyebrow">The problem we solve</span>
            <h2>The more known you become, the more people ask for <em>free advice</em></h2>
            <p>
              This is even harder in developing markets, where people are not yet used to
              paying for knowledge. You may think you are not an expert - but everyone knows
              something, or knows someone, that is worth paying for.
            </p>
          </div>
          <blockquote className="ab-quote mg-reveal">
            To a third grader, a fourth grader is a genius.
          </blockquote>
        </div>
      </section>

      {/* ── How you can earn ─────────────────────────────────────────────── */}
      <section className="mg-section hn-tint">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">How you can earn</span>
            <h2>Two ways to earn on mindGigs</h2>
            <p>We have not seen a model quite like this. Even without a job today, you can start - invite authors and influencers who bring their own buyers, or bring buyers to the experts already here.</p>
          </div>
          <div className="ab-earn">
            {EARN.map(({ icon: Icon, title, body }) => (
              <div className="ab-earn-card mg-reveal" key={title}>
                <div className="ab-earn-ico"><Icon size={24} /></div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
          <p className="ab-earn-note mg-reveal">
            This is not passive income. It takes real work, and it may be months or years before
            it runs on its own. But the path to an income is there for anyone willing to put in the effort.
          </p>
        </div>
      </section>

      {/* ── Our goal (navy band) ─────────────────────────────────────────── */}
      <section className="mg-section ab-goal-band">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">Our goal</span>
            <h2>What we are trying to do</h2>
          </div>
          <div className="ab-goals">
            <div className="ab-goal mg-reveal">
              <div className="ab-goal-num">1,000,000</div>
              <p>people helped to earn an extra <strong>$1,000</strong></p>
            </div>
            <div className="ab-goal mg-reveal">
              <div className="ab-goal-num">1,000</div>
              <p>people helped to earn <strong>$1 million</strong></p>
            </div>
          </div>
          <p className="ab-goal-foot mg-reveal">Could you be one of them? We believe you can.</p>
        </div>
      </section>

      {/* ── Thank you ────────────────────────────────────────────────────── */}
      <section className="mg-section">
        <div className="hn-wrap ab-thanks-grid">
          <div className="hn-head is-left mg-reveal" style={{ marginBottom: 0 }}>
            <span className="hn-eyebrow">Thank you</span>
            <h2>We have had a lot of help along the way</h2>
            <p>mindGigs would not exist without the people and institutions that backed it early.</p>
          </div>
          <ul className="ab-thanks mg-reveal">
            {THANKS.map((t) => (
              <li key={t}><span className="ab-thanks-dot" />{t}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Feedback / closing CTA ───────────────────────────────────────── */}
      <section className="mg-section ab-close">
        <div className="hn-wrap ab-close-inner mg-reveal">
          <h2>Help us get better</h2>
          <p>
            mindGigs is not perfect yet, and we know we can improve. This will not be an easy
            journey - we will keep going, whether it takes another month, another year or another
            decade. But we need your help to spread the word.
          </p>
          <a className="ab-mail" href="mailto:imagine@mindgigs.com">
            <Mail size={18} /> imagine@mindgigs.com
          </a>
          <div className="ab-close-cta">
            <button className="mg-btn mg-btn-teal" onClick={startSelling}>Start earning on mindGigs</button>
          </div>
          <p className="ab-sign">- The mindGigs team</p>
        </div>
      </section>

      <HomeNewFooter nav={nav} onSection={(id) => nav('homenew', { hash: id })} />
    </div>
  );
}

export default About;

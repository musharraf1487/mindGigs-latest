import React, { useEffect } from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react';

import { useAuth } from '../../context/AuthContext';
import '../../styles/makemoney.css';

/**
 * /makemoney — the founder's guide to earning on the platform.
 *
 * A static marketing page: fixed address, no Firestore read, nothing resolved
 * before it can render. Routed through STATIC_ROUTES in App.jsx alongside
 * /privacy, and reserved in RESERVED_HANDLES so no expert can claim the word
 * as a vanity URL and shadow it.
 *
 * The copy is Amir's, from the Make Money guide, kept word-for-word wherever it
 * carries a number or a promise — the split, the 7.5%, the payout terms. What
 * this file adds is structure: the guide reads as one long document, and the
 * things a reader actually comes for (what do I keep, when do I get paid, what
 * link do I share) are buried mid-paragraph. They're pulled into a split
 * visual, a table, link recipes and an FAQ so each is findable on its own.
 *
 * Copy lives in the data structures below rather than as a wall of JSX for the
 * same reason PrivacyPolicy's does: this is a document that gets revised as a
 * document, and a rate change should be a one-line edit that can't break the
 * markup around it.
 *
 * ── If you change a number here, change it in the product too ────────────────
 * The 70/30 split, the 7.5% affiliate rate and the $100 payout minimum are
 * stated as fact on this page. They are enforced in functions/index.js
 * (processCommissionSplit) and surfaced in the Affiliate section. This page is
 * a promise to the public; those are the code that keeps it.
 */

const SELLER_SHARE = '70%';
const PLATFORM_SHARE = '30%';
const AFFILIATE_RATE = '7.5%';

/** Where a $1,000 sale actually goes. Straight from the guide. */
const SPLIT_ROWS = [
  { who: 'The expert who sold the service', amount: '$700', highlight: true },
  { who: 'The affiliate who referred the expert', amount: '$75', highlight: true },
  { who: 'The affiliate who referred the buyer', amount: '$75', highlight: true },
  { who: 'Card payments and hosting', amount: '$50' },
  { who: 'mindGigs staff and profit', amount: '$100' },
];

const PROMOTIONS = [
  {
    title: 'Warm outreach',
    body: 'Message people who already know you. University friends, old colleagues, your WhatsApp contacts.',
    cost: 'Free — costs only your time',
    paid: false,
  },
  {
    title: 'Cold outreach',
    body: 'DM influencers and experts on LinkedIn or Instagram. Tools like Apollo.io can help you find the right people.',
    cost: 'Free',
    paid: false,
  },
  {
    title: 'Content marketing',
    body: 'Create useful content for your followers, then invite them to join. It builds your own brand at the same time.',
    cost: 'Free',
    paid: false,
  },
  {
    title: 'Paid advertising',
    body: 'Run Facebook, Instagram, or YouTube ads. Only do this one if you know what you are doing.',
    cost: 'Costs money',
    paid: true,
  },
];

const FAQS = [
  {
    q: 'How much do I get paid?',
    a: `${AFFILIATE_RATE} of whatever the person you referred sells, and ${AFFILIATE_RATE} of whatever they buy. You recruit them once. You get paid for as long as they are active.`,
  },
  {
    q: 'When do I get paid?',
    a: 'About 30 working days after we receive the money. This protects everyone from chargebacks, which is when a buyer asks their bank for a refund.',
  },
  {
    q: 'How do I get paid?',
    a: 'Straight to your bank account through IBAN, or to your PayPal. The minimum withdrawal is $100 — so if you are owed $25, it stays in your account until it grows past $100.',
  },
  {
    q: 'What does it cost to join?',
    a: 'Nothing. Creating an account is free, listing your services is free, and getting your affiliate code is free.',
  },
];

export function MakeMoneyPage({ nav }) {
  const { currentUser, isExpert } = useAuth();

  // Every section has an id, so /makemoney#mm-refer is a shareable link — the
  // affiliate half of the guide is the part people forward to each other. The
  // browser can't do that jump itself here: the page is a lazy chunk, so on a
  // cold load the section doesn't exist yet when the hash is processed. Hence
  // one deferred scrollIntoView, which respects the CSS scroll-margin-top.
  //
  // A timeout rather than requestAnimationFrame — App's scroll-to-top and the
  // browser's own scroll restoration both land after the first frame, and a
  // rAF-timed jump is silently undone by them.
  //
  // With no hash there is nothing to do: App.jsx already scrolls to the top on
  // every page change.
  useEffect(() => {
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    const timer = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView();
    }, 200);
    return () => clearTimeout(timer);
  }, []);

  /**
   * Every "start earning" button on the page lands here.
   *
   * A signed-out visitor goes to signup. Someone already signed in doesn't need
   * an account — they need the thing the button promised, which is the selling
   * side of their dashboard: the activation wizard if they haven't turned it
   * on, their own dashboard if they have. Same rule the landing page's "Join as
   * an Expert" follows, so the two can't send the same person to two places.
   */
  const startEarning = () => {
    if (!currentUser) return nav('signup');
    if (!isExpert) return nav('dashboard', { section: 'become-expert' });
    return nav('dashboard');
  };

  /** The affiliate half: signed in, it's the referral screen they want. */
  const goToAffiliate = () => {
    if (!currentUser) return nav('signup');
    return nav('dashboard', { section: 'affiliate' });
  };

  return (
    <div className="mm-root">
      <header className="mm-topbar">
        <button className="mm-brand" onClick={() => nav('landingboard')}>
          mind<span style={{ color: 'var(--teal)' }}>G</span>igs
        </button>
        <div className="mm-topbar-actions">
          <button className="mm-topbar-link" onClick={() => nav('landingboard')}>
            <ArrowLeft size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            Home
          </button>
          <button className="mm-topbar-link" onClick={() => nav('experts')}>Find an Expert</button>
          <button className="mm-btn mm-btn-primary" style={{ padding: '9px 18px', fontSize: '0.86rem' }} onClick={startEarning}>
            {currentUser ? 'Go to Dashboard' : 'Sign Up Free'}
          </button>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="mm-hero">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Make money on mindGigs</span>
          {/* Three lines on desktop, reflowed prose on a phone. Spans rather
              than <br>: hiding a <br> in a media query leaves the lines welded
              together ("know,and"), because the break was the only whitespace
              between them. Each span carries its own trailing space. */}
          <h1 className="mm-hero-title">
            <span>Turn what you know, </span>
            <span>and <em>who</em> you know, </span>
            <span>into income.</span>
          </h1>
          <p className="mm-hero-sub">
            There are two ways to earn here. You can sell your own knowledge. Or you can earn a share
            every time someone you referred buys or sells. Most of our top earners do both.
          </p>
          <div className="mm-hero-actions">
            <button className="mm-btn mm-btn-primary" onClick={startEarning}>
              Create Your Free Account <ArrowRight size={16} />
            </button>
            {/* A bare anchor with no click handler: the browser's own jump.
                The site's other in-page links preventDefault and call
                window.scrollTo, which is one more thing to go wrong for no
                gain — the header offset is handled in CSS by scroll-margin-top
                on the sections. */}
            <a href="#mm-ways" className="mm-btn mm-btn-ghost">
              See how it works
            </a>
          </div>

          <div className="mm-author">
            <div className="mm-author-avatar">AA</div>
            <div className="mm-author-text">
              “Hi! I am Amir Anzur and I am a cofounder of mindGigs. In this short guide I will teach
              you how to make money through the mindgigs.com platform.”
              <span className="mm-author-name">
                Amir Anzur <span className="mm-author-role">· Cofounder, mindGigs</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── The two ways ── */}
      <section className="mm-section" id="mm-ways">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Two ways to earn</span>
          <h2 className="mm-h2">Sell what you know. Or bring in the people who do.</h2>
          <div className="mm-ways">
            <div className="mm-way-card">
              <div className="mm-way-num">1</div>
              <h3 className="mm-way-title">Sell what you know</h3>
              <p className="mm-way-body">
                Coaching, consulting, courses, done-for-you services. You decide what to offer and
                what to charge, and you keep {SELLER_SHARE} of every sale.
              </p>
            </div>
            <div className="mm-way-card">
              <div className="mm-way-num">2</div>
              <h3 className="mm-way-title">Help others sell</h3>
              <p className="mm-way-body">
                Refer someone once and earn {AFFILIATE_RATE} of everything they sell and{' '}
                {AFFILIATE_RATE} of everything they buy — for as long as they are active.
              </p>
            </div>
          </div>
          <p className="mm-p">Most of our top earners do both.</p>
        </div>
      </section>

      {/* ── Way 1 ── */}
      <section className="mm-section" id="mm-sell">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Way 1</span>
          <h2 className="mm-h2">Sell What You Know</h2>
          <p className="mm-p mm-lead">
            If you have skills, experience, or knowledge that others want, you can sell it here.
            Coaching sessions. Consulting calls. Courses. Done-for-you services. You decide what to
            offer and what to charge.
          </p>
          <p className="mm-p">
            <strong>Listing is free. We only make money when you do.</strong>
          </p>

          <div className="mm-split">
            <div className="mm-split-part is-yours">
              <div className="mm-split-figure">{SELLER_SHARE}</div>
              <div className="mm-split-label">You keep this on every sale</div>
            </div>
            <div className="mm-split-part">
              <div className="mm-split-figure">{PLATFORM_SHARE}</div>
              <div className="mm-split-label">mindGigs takes this — only when you sell</div>
            </div>
          </div>

          <div className="mm-quote">
            A word of advice: charge premium prices.
            <span className="mm-quote-sub">
              Do not sell yourself short. Your personal brand is what lets you charge more than the
              next person. Yes, someone out there might do what you do for cheaper. But they are not
              you. They do not have your insights, your experience, or your story.
            </span>
          </div>

          <p className="mm-p">
            Want to see how it works in practice? Look at my own profile at{' '}
            {/* A real link, not a nav() call: nav('public-profile') resolves an
                expert by uid against the loaded roster, and all we have here is
                a handle. A plain href hands /amiranzur to App's vanity-URL
                resolver, which is the path built to turn a handle into a
                profile. */}
            <a href="/amiranzur" className="mm-link">mindgigs.com/AmirAnzur</a>
            . You will notice:
          </p>

          <ul className="mm-list">
            <li>
              <strong>My ebooks are free</strong> in exchange for an email address. They build trust
              with future clients.
            </li>
            <li>
              <strong>My time is sold at a premium.</strong> A 30 minute call with me is currently at
              $500. A year of coaching is $100,000. My team will even ghostwrite your book for
              $35,000.
            </li>
            <li>
              Yes, people can do what I do for cheaper, but they don’t have the insights, experience,
              team, network or story that I do.
            </li>
          </ul>

          <div className="mm-quote">
            Free content builds the relationship. Premium services make the money.
            <span className="mm-quote-sub">That is the model.</span>
          </div>

          <button className="mm-btn mm-btn-outline" onClick={startEarning}>
            Become an Expert — It’s Free <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* ── Way 2 ── */}
      <section className="mm-section" id="mm-refer">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Way 2</span>
          <h2 className="mm-h2">Help Others Sell (and Earn Forever)</h2>
          <p className="mm-p mm-lead">
            You may know this as affiliate marketing. Here is our simple formula: refer someone to
            mindGigs and you earn <strong>{AFFILIATE_RATE} of everything they sell</strong>, and{' '}
            <strong>{AFFILIATE_RATE} of everything they buy</strong>. Forever.
          </p>
          <p className="mm-p">
            You only need to bring them in once. After that, you get paid every time they make or
            spend money on the platform. Even five years from now.
          </p>

          <div className="mm-quote">
            Imagine you had told an advertiser to join Facebook on day one, and Facebook paid you{' '}
            {AFFILIATE_RATE} of their ad spend for the next ten years.
            <span className="mm-quote-sub">That is what this is. True passive income.</span>
          </div>

          <div className="mm-table-wrap">
            <table className="mm-table">
              <caption>Where the money goes on a $1,000 sale</caption>
              <thead>
                <tr>
                  <th scope="col">Who</th>
                  <th scope="col">How much</th>
                </tr>
              </thead>
              <tbody>
                {SPLIT_ROWS.map((row) => (
                  <tr key={row.who} className={row.highlight ? 'is-highlight' : ''}>
                    <td>{row.who}</td>
                    <td>{row.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mm-p">
            So if you refer an expert who sells a <strong>$1,000 monthly service</strong>, you earn{' '}
            <strong>$75 every single month</strong> for as long as those clients keep paying. Refer
            ten experts like that and you have built a real monthly income from work you did once.
          </p>

          <button className="mm-btn mm-btn-outline" onClick={goToAffiliate}>
            {currentUser ? 'Get My Referral Link' : 'Get My Referral Link — It’s Free'}{' '}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* ── Tracking ── */}
      <section className="mm-section" id="mm-tracking">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Attribution</span>
          <h2 className="mm-h2">How We Track Your Referrals</h2>
          <p className="mm-p">
            When someone signs up as a buyer or a seller, we ask them one simple question:{' '}
            <strong>“Have a Referral Code? (Optional)”</strong>
          </p>
          <p className="mm-p">
            Your referral code is just your username. Mine is <strong>amiranzur</strong>. You can
            also share links that fill this in automatically — just add{' '}
            <span className="mm-code">?a=<em>yourusername</em></span> to any page on mindgigs.com.
          </p>

          <div className="mm-recipe">
            <div className="mm-recipe-row">
              <div className="mm-recipe-label">Send people to our homepage</div>
              <div className="mm-code">mindgigs.com?a=<em>yourusername</em></div>
            </div>
            <div className="mm-recipe-row">
              <div className="mm-recipe-label">Promote someone else’s services and earn from it</div>
              <div className="mm-code">mindgigs.com/amiranzur?a=<em>yourusername</em></div>
            </div>
          </div>

          <div className="mm-quote">
            Bonus for experts: your own profile link automatically credits you as the affiliate.
            <span className="mm-quote-sub">
              So if you print <strong>mindgigs.com/yourusername</strong> on your business card, anyone
              who signs up through it counts as your referral. That means you can earn{' '}
              <strong>77.5% on your own sales</strong> — {SELLER_SHARE} as the seller, plus{' '}
              {AFFILIATE_RATE} for bringing in the buyer.
            </span>
          </div>
        </div>
      </section>

      {/* ── Promotion ── */}
      <section className="mm-section" id="mm-promote">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Getting the word out</span>
          <h2 className="mm-h2">Four Ways to Promote mindGigs</h2>
          <div className="mm-promos">
            {PROMOTIONS.map((p, i) => (
              <div className="mm-promo" key={p.title}>
                <div className="mm-promo-head">
                  <span className="mm-promo-num">{i + 1}</span>
                  <h3 className="mm-promo-title">{p.title}</h3>
                </div>
                <p className="mm-promo-body">{p.body}</p>
                <span className={`mm-tag ${p.paid ? 'mm-tag-paid' : 'mm-tag-free'}`}>{p.cost}</span>
              </div>
            ))}
          </div>
          <p className="mm-p">
            <strong>Tip:</strong> tools like Claude and ChatGPT can help you build your marketing and
            sales strategy. We will also be adding scripts and ideas here over time.
          </p>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="mm-section" id="mm-faq">
        <div className="mm-wrap">
          <span className="mm-eyebrow">Questions people ask us</span>
          <h2 className="mm-h2">The short answers</h2>
          <div className="mm-faq">
            {FAQS.map((f) => (
              <div className="mm-faq-item" key={f.q}>
                <h3 className="mm-faq-q">{f.q}</h3>
                <p className="mm-faq-a">{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Closing CTA ── */}
      <section className="mm-cta">
        <div className="mm-wrap">
          <h2 className="mm-cta-title">Ready to start?</h2>
          <p className="mm-cta-sub">
            Create a free expert or buyer account. You will find your affiliate code waiting for you
            in the affiliates section.
          </p>
          <div className="mm-cta-actions">
            <button className="mm-btn mm-btn-primary" onClick={startEarning}>
              {currentUser ? 'Go to My Dashboard' : 'Sign Up Free'} <ArrowRight size={16} />
            </button>
            <button className="mm-btn mm-btn-ghost" onClick={() => nav('experts')}>
              Browse Experts
            </button>
          </div>
        </div>
      </section>

      <footer className="mm-footer">
        <div className="mm-wrap mm-footer-inner">
          <div className="mm-footer-links">
            <button onClick={() => nav('landingboard')}>Home</button>
            <button onClick={() => nav('experts')}>Browse Experts</button>
            <a href="/privacy" onClick={(e) => { e.preventDefault(); nav('privacy'); }}>Privacy Policy</a>
            <a href="mailto:support@mindgigs.com">Contact</a>
          </div>
          <div className="mm-footer-copy">© 2026 mindGigs. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}

import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';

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
 * ── Why it looks like a document and not a landing page ─────────────────────
 * It IS a document — Ahmed's guide to making money here — and it was first
 * built with the landing page's furniture: dark hero, tinted quote panels,
 * cards for every list. That treatment fights the job. Someone on this page is
 * reading, not being sold to, so the whole thing is white, one column, one
 * accent colour, and the only rule on the page is the hairline between
 * sections. Anything that would have been a card is a list.
 *
 * The copy is Ahmed's, kept word-for-word wherever it carries a number or a
 * promise — the split, the 7.5%, the payout terms.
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
const AFFILIATE_RATE = '7.5%';

/** Where a $1,000 sale actually goes. Straight from the guide. */
const SPLIT_ROWS = [
  { who: 'The expert who sold the service', amount: '$700', you: true },
  { who: 'The affiliate who referred the expert', amount: '$75', you: true },
  { who: 'The affiliate who referred the buyer', amount: '$75', you: true },
  { who: 'Card payments and hosting', amount: '$50' },
  { who: 'mindGigs staff and profit', amount: '$100' },
];

const PROMOTIONS = [
  {
    title: 'Warm outreach',
    body: 'Message people who already know you. University friends, old colleagues, your WhatsApp contacts. Free to do — it costs only your time.',
  },
  {
    title: 'Cold outreach',
    body: 'DM influencers and experts on LinkedIn or Instagram. Tools like Apollo.io can help you find the right people. Also free.',
  },
  {
    title: 'Content marketing',
    body: 'Create useful content for your followers, then invite them to join. Free, and it builds your own brand at the same time.',
  },
  {
    title: 'Paid advertising',
    body: 'Run Facebook, Instagram, or YouTube ads. This one costs money, so only do it if you know what you are doing.',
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
            <ArrowLeft size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            Home
          </button>
          <button className="mm-topbar-link" onClick={() => nav('experts')}>Find an Expert</button>
          <button className="mm-topbar-link" onClick={() => nav('info')}>Help</button>
          <button className="mm-btn mm-btn-sm" onClick={startEarning}>
            {currentUser ? 'Dashboard' : 'Sign Up Free'}
          </button>
        </div>
      </header>

      <div className="mm-wrap mm-head">
        <h1 className="mm-h1">Make Money on mindGigs</h1>
        <p className="mm-standfirst">Turn what you know, and who you know, into income.</p>
        <p className="mm-byline">
          Hi! I am <strong>Ahmed Rauf Qureshi</strong> and I am a cofounder of mindGigs. In this short guide
          I will teach you how to make money through the mindgigs.com platform.
        </p>
      </div>

      <section className="mm-section" id="mm-ways">
        <div className="mm-wrap">
          <h2 className="mm-h2">Two ways to earn</h2>
          <p className="mm-p">
            You can sell your own knowledge. Or you can earn a share every time someone you referred
            buys or sells. Most of our top earners do both.
          </p>
          <div className="mm-actions">
            <button className="mm-btn" onClick={startEarning}>Create Your Free Account</button>
          </div>
        </div>
      </section>

      <section className="mm-section" id="mm-sell">
        <div className="mm-wrap">
          <h2 className="mm-h2">Way 1: Sell what you know</h2>
          <p className="mm-p">
            If you have skills, experience, or knowledge that others want, you can sell it here.
            Coaching sessions. Consulting calls. Courses. Done-for-you services. You decide what to
            offer and what to charge.
          </p>
          <p className="mm-p">
            Listing is free. We only make money when you do. mindGigs takes 30% of each sale, and{' '}
            <strong>you keep {SELLER_SHARE}</strong>.
          </p>

          <p className="mm-note">A word of advice: charge premium prices.</p>
          <p className="mm-p">
            Do not sell yourself short. Your personal brand is what lets you charge more than the
            next person. Yes, someone out there might do what you do for cheaper. But they are not
            you. They do not have your insights, your experience, or your story.
          </p>

          <p className="mm-p">
            Want to see how it works in practice? Look at my own profile at{' '}
            {/* A real link, not a nav() call: nav('public-profile') resolves an
                expert by uid against the loaded roster, and all we have here is
                a handle. A plain href hands /ahmedrauf999 to App's vanity-URL
                resolver, which is the path built to turn a handle into a
                profile. */}
            <a href="/ahmedrauf999" className="mm-link">mindgigs.com/ahmedrauf999</a>. You will notice:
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

          <p className="mm-note">
            Free content builds the relationship. Premium services make the money.
          </p>
          <p className="mm-p">That is the model.</p>

          <div className="mm-actions">
            <button className="mm-btn mm-btn-quiet" onClick={startEarning}>
              Become an Expert — it’s free
            </button>
          </div>
        </div>
      </section>

      <section className="mm-section" id="mm-refer">
        <div className="mm-wrap">
          <h2 className="mm-h2">Way 2: Help others sell, and earn forever</h2>
          <p className="mm-p">
            You may know this as affiliate marketing. Here is our simple formula: refer someone to
            mindGigs and you earn <strong>{AFFILIATE_RATE} of everything they sell</strong>, and{' '}
            <strong>{AFFILIATE_RATE} of everything they buy</strong>. Forever.
          </p>
          <p className="mm-p">
            You only need to bring them in once. After that, you get paid every time they make or
            spend money on the platform. Even five years from now.
          </p>
          <p className="mm-p">
            Imagine you had told an advertiser to join Facebook on day one, and Facebook paid you{' '}
            {AFFILIATE_RATE} of their ad spend for the next ten years. That is what this is. True
            passive income.
          </p>

          <h3 className="mm-h3">Where the money goes on a $1,000 sale</h3>
          <div className="mm-table-wrap">
            <table className="mm-table">
              <thead>
                <tr>
                  <th scope="col">Who</th>
                  <th scope="col">How much</th>
                </tr>
              </thead>
              <tbody>
                {SPLIT_ROWS.map((row) => (
                  <tr key={row.who} className={row.you ? 'is-you' : ''}>
                    <td>{row.who}</td>
                    <td>{row.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mm-p">
            So if you refer an expert who sells a $1,000 monthly service, you earn{' '}
            <strong>$75 every single month</strong> for as long as those clients keep paying. Refer
            ten experts like that and you have built a real monthly income from work you did once.
          </p>

          <div className="mm-actions">
            <button className="mm-btn mm-btn-quiet" onClick={goToAffiliate}>
              Get my referral link
            </button>
          </div>
        </div>
      </section>

      <section className="mm-section" id="mm-tracking">
        <div className="mm-wrap">
          <h2 className="mm-h2">How we track your referrals</h2>
          <p className="mm-p">
            When someone signs up as a buyer or a seller, we ask them one simple question:{' '}
            <strong>Have a Referral Code? (Optional)</strong>
          </p>
          <p className="mm-p">
            Your referral code is just your username. Mine is <strong>ahmedrauf999</strong>. You can
            also share links that fill this in automatically — just add{' '}
            <span className="mm-code">?a=<em>yourusername</em></span> to any page on mindgigs.com.
            For example:
          </p>
          <ul className="mm-recipe">
            <li>
              Send people to our homepage:
              <span className="mm-code mm-code-block">mindgigs.com?a=<em>yourusername</em></span>
            </li>
            <li>
              Promote someone’s services and earn from it:
              <span className="mm-code mm-code-block">mindgigs.com/ahmedrauf999?a=<em>yourusername</em></span>
            </li>
          </ul>

          <h3 className="mm-h3">Bonus for experts</h3>
          <p className="mm-p">
            Your own profile link automatically credits you as the affiliate. So if you print
            mindgigs.com/yourusername on your business card, anyone who signs up through it counts as
            your referral. That means you can earn <strong>77.5% on your own sales</strong> —{' '}
            {SELLER_SHARE} as the seller, plus {AFFILIATE_RATE} for bringing in the buyer.
          </p>
        </div>
      </section>

      <section className="mm-section" id="mm-promote">
        <div className="mm-wrap">
          <h2 className="mm-h2">Four ways to promote mindGigs</h2>
          <ol className="mm-list">
            {PROMOTIONS.map((p) => (
              <li key={p.title}>
                <strong>{p.title}.</strong> {p.body}
              </li>
            ))}
          </ol>
          <p className="mm-p">
            Tip: tools like Claude and ChatGPT can help you build your marketing and sales strategy.
            We will also be adding scripts and ideas here over time.
          </p>
        </div>
      </section>

      <section className="mm-section" id="mm-faq">
        <div className="mm-wrap">
          <h2 className="mm-h2">Questions people ask us</h2>
          {FAQS.map((f) => (
            <React.Fragment key={f.q}>
              <h3 className="mm-h3">{f.q}</h3>
              <p className="mm-p">{f.a}</p>
            </React.Fragment>
          ))}
        </div>
      </section>

      <section className="mm-section" id="mm-start">
        <div className="mm-wrap">
          <h2 className="mm-h2">Ready to start?</h2>
          <p className="mm-p">
            Create a free expert or buyer account. You will find your affiliate code waiting for you
            in the affiliates section.
          </p>
          <div className="mm-actions">
            <button className="mm-btn" onClick={startEarning}>
              {currentUser ? 'Go to my dashboard' : 'Sign Up Free'}
            </button>
            <button className="mm-btn mm-btn-quiet" onClick={() => nav('experts')}>
              Browse experts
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
          <div className="mm-footer-copy">© 2026 mindGigs</div>
        </div>
      </footer>
    </div>
  );
}

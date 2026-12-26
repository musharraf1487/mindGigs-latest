// ─────────────────────────────────────────────────────────────────────────────
// HomeNew — the NEW experts landing page.
//
// Content comes from the provided "mindGigs home page for experts v10" design;
// the look is OUR existing theme (navy + teal + Inter, soft grey/white canvas),
// reusing the shared nav (lb-nav) and footer (lb-footer) classes so the navbar
// and logo are identical to the live homepage. Everything else is styled with
// the local `hn-` classes in styles/homenew.css.
//
// The navbar and footer are exported as HomeNewNav / HomeNewFooter so the About
// page (components/pages/About.jsx) shares the exact same chrome — one source of
// truth, no drift. On this page the "Pricing" / "Affiliates" links scroll to
// sections in place; on another page they hand off to /homenew#section, which
// the hash effect below picks up.
//
// Deliberately self-contained and additive: it does NOT touch LandingBoard, so
// the current homepage is untouched and this page is trivially revertible
// (delete this file + About.jsx + homenew.css and undo the few additive lines
// in App.jsx).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from 'react';
import {
  ChevronDown, Menu, X, Check, BadgeCheck,
  Phone, Compass, Users, GraduationCap, BookOpen, Briefcase, Mic, CalendarDays, Gift,
  Lightbulb, Network, PenTool, Sparkles,
} from 'lucide-react';
import { doc, getDoc, getDocs, collection, query, where, limit } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { savePendingIntent } from '../../services/pendingIntentService';
import { formatOfferPrice } from '../../utils/price';
import { ProfileMenu } from '../common/ProfileMenu';
import '../../styles/homenew.css';
import { PromoModal } from '../common/PromoModal';

// Use Cases dropdown items. Each audience maps to its /use-cases/<slug> page
// (Speakers/Others have none yet → experts directory). "Make Money" lives as a
// top-level nav item (the /makemoney page), not in here.
const USE_CASE_MENU = [
  { label: 'Authors', slug: 'authors' },
  { label: 'Coaches', slug: 'coaches' },
  { label: 'Experts', slug: 'experts' },
  { label: 'Influencers', slug: 'influencers' },
  { label: 'Psychologists', slug: 'psychologists' },
  { label: 'Publishers', slug: 'publishers' },
  { label: 'Speakers', slug: null },
  { label: 'Teachers', slug: 'teachers' },
  { label: 'Others', slug: null },
];

// Where a dropdown item points: a real page, a use-case slug, or the directory.
const useCaseHref = (uc) => (uc.page ? `/${uc.page}` : uc.slug ? `/use-cases/${uc.slug}` : '/experts');

// ─────────────────────────────────────────────────────────────────────────────
// Shared navbar. Used by HomeNew and About so the two pages are identical up top.
//
//   onSection(id)  how an in-page anchor (Pricing, Affiliates) is handled — on
//                  HomeNew it smooth-scrolls; on About it is given as
//                  (id) => nav('homenew', { hash: id }).
//   onBrand()      logo click — scroll-to-top here, nav('homenew') elsewhere.
// ─────────────────────────────────────────────────────────────────────────────
export function HomeNewNav({ nav, onLogin, onSection, onBrand }) {
  const { currentUser, userData } = useAuth();
  const isLoggedIn = !!currentUser && !!userData?.role;
  const dashboardRoute = userData?.role === 'admin' ? 'admin-dashboard' : 'dashboard';

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [ucOpen, setUcOpen] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  // Hide-on-scroll-down navbar — identical behaviour to LandingBoard.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const cur = window.scrollY;
      setNavHidden(cur > last && cur > 80);
      last = cur;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const close = () => setIsMenuOpen(false);

  const startSelling = () => {
    close();
    if (currentUser) { nav('dashboard', { section: 'become-expert' }); return; }
    savePendingIntent({ type: 'sell' });
    nav('signup');
  };

  const goExperts = () => { close(); nav('experts'); };
  const goTo = (page) => { close(); nav(page); };

  const brand = (e) => {
    if (e) e.preventDefault();
    close();
    onBrand();
  };

  // A Use Cases dropdown item: its own /use-cases/<slug> page, or the experts
  // directory for the audiences that have no dedicated page yet.
  const goUseCase = (slug) => { close(); nav(slug ? 'use-case' : 'experts', slug ? { useCase: slug } : undefined); };

  const section = (e, id) => {
    if (e) e.preventDefault();
    close();
    onSection(id);
  };

  return (
    <nav className={`lb-nav${navHidden && !isMenuOpen ? ' lb-nav-hidden' : ''}`}>
      <div className="lb-nav-inner">
        <button onClick={brand} className="lb-brand" style={{ color: '#ffffffff', fontWeight: 800 }}>
          mind<span style={{ color: 'var(--teal)' }}>G</span>igs
        </button>

        <div className="lb-nav-links">
          <a href="/experts" onClick={(e) => { e.preventDefault(); goExperts(); }} className="lb-nav-link">Expert Profiles</a>
          <a href="/homenew#hn-pricing" onClick={(e) => section(e, 'hn-pricing')} className="lb-nav-link">Pricing</a>
          <div className="lb-nav-dropdown">
            <button type="button" className="lb-nav-link lb-nav-dropdown-trigger">
              Use Cases
              <ChevronDown style={{ width: 15, height: 15 }} className="lb-nav-dropdown-caret" />
            </button>
            <div className="lb-nav-dropdown-menu">
              {USE_CASE_MENU.map((uc) => (
                <a
                  key={uc.label}
                  href={useCaseHref(uc)}
                  onClick={(e) => { e.preventDefault(); uc.page ? goTo(uc.page) : goUseCase(uc.slug); }}
                  className="lb-nav-dropdown-item"
                >
                  {uc.label}
                </a>
              ))}
            </div>
          </div>
          <a href="/makemoney" onClick={(e) => { e.preventDefault(); goTo('makemoney'); }} className="lb-nav-link">Make Money</a>
          <a href="/homenew#hn-referral" onClick={(e) => section(e, 'hn-referral')} className="lb-nav-link">Affiliates</a>
          <a href="/info" onClick={(e) => { e.preventDefault(); goTo('info'); }} className="lb-nav-link">Help</a>
          <a href="/about" onClick={(e) => { e.preventDefault(); goTo('about'); }} className="lb-nav-link">About</a>
        </div>

        <div className="lb-nav-actions">
          {isLoggedIn ? (
            <ProfileMenu nav={nav} dark />
          ) : (
            <>
              <button className="lb-btn-join lb-hidden-sm" onClick={startSelling}>Become an Expert</button>
              <button onClick={onLogin} className="lb-btn-login">Login</button>
            </>
          )}
          <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="lb-menu-toggle">
            {isMenuOpen ? <X style={{ width: 24, height: 24 }} /> : <Menu style={{ width: 24, height: 24 }} />}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div className="lb-mobile-menu">
          <div className="lb-mobile-menu-inner">
            <a href="/experts" onClick={(e) => { e.preventDefault(); goExperts(); }} className="lb-mobile-link">Expert Profiles</a>
            <a href="/homenew#hn-pricing" onClick={(e) => section(e, 'hn-pricing')} className="lb-mobile-link">Pricing</a>
            <button
              type="button"
              className="lb-mobile-link lb-mobile-usecases-toggle"
              aria-expanded={ucOpen}
              onClick={() => setUcOpen((v) => !v)}
            >
              Use Cases
              <ChevronDown className={`lb-mobile-usecases-caret${ucOpen ? ' is-open' : ''}`} style={{ width: 18, height: 18 }} />
            </button>
            {ucOpen && USE_CASE_MENU.map((uc) => (
              <a
                key={uc.label}
                href={useCaseHref(uc)}
                onClick={(e) => { e.preventDefault(); uc.page ? goTo(uc.page) : goUseCase(uc.slug); }}
                className="lb-mobile-link lb-mobile-sublink"
              >
                {uc.label}
              </a>
            ))}
            <a href="/makemoney" onClick={(e) => { e.preventDefault(); goTo('makemoney'); }} className="lb-mobile-link">Make Money</a>
            <a href="/homenew#hn-referral" onClick={(e) => section(e, 'hn-referral')} className="lb-mobile-link">Affiliates</a>
            <a href="/info" onClick={(e) => { e.preventDefault(); goTo('info'); }} className="lb-mobile-link">Help</a>
            <a href="/about" onClick={(e) => { e.preventDefault(); goTo('about'); }} className="lb-mobile-link">About</a>
            <hr className="lb-divider" />
            {isLoggedIn ? (
              <button className="lb-btn-join-full" onClick={() => { close(); nav(dashboardRoute); }}>Profile</button>
            ) : (
              <button className="lb-btn-join-full" onClick={startSelling}>Become an Expert</button>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared footer. onSection handles the in-page anchors the same way the nav does.
// ─────────────────────────────────────────────────────────────────────────────
export function HomeNewFooter({ nav, onSection }) {
  const section = (e, id) => { if (e) e.preventDefault(); onSection(id); };
  return (
    <footer className="lb-footer">
      <div className="lb-footer-overlay" />
      <div className="lb-container lb-rel">
        <div className="lb-footer-grid">
          <div className="lb-footer-brand">
            <div className="lb-footer-logo">mind<span style={{ color: 'var(--teal)' }}>G</span>igs</div>
            <p className="lb-footer-tagline">Get paid for what you know and who you know.</p>
          </div>
          <div>
            <h4 className="lb-footer-heading">Platform</h4>
            <ul className="lb-footer-links">
              <li><a href="/homenew" onClick={(e) => { e.preventDefault(); nav('homenew'); }}>For Experts</a></li>
              <li><a href="/experts" onClick={(e) => { e.preventDefault(); nav('experts'); }}>Browse Experts</a></li>
              <li><a href="/makemoney" onClick={(e) => { e.preventDefault(); nav('makemoney'); }}>Make Money</a></li>
            </ul>
          </div>
          <div>
            <h4 className="lb-footer-heading">Company</h4>
            <ul className="lb-footer-links">
              <li><a href="/about" onClick={(e) => { e.preventDefault(); nav('about'); }}>About Us</a></li>
              <li><a href="/info" onClick={(e) => { e.preventDefault(); nav('info'); }}>Help</a></li>
              <li><a href="/homenew#hn-referral" onClick={(e) => section(e, 'hn-referral')}>Affiliate Program</a></li>
              <li><a href="/homenew#hn-faqs" onClick={(e) => section(e, 'hn-faqs')}>FAQs</a></li>
              <li><a href="mailto:support@mindgigs.com">Contact</a></li>
            </ul>
          </div>
          <div>
            <h4 className="lb-footer-heading">Legal</h4>
            <ul className="lb-footer-links">
              <li><a href="/privacy" onClick={(e) => { e.preventDefault(); nav('privacy'); }}>Privacy Policy</a></li>
              <li><a href="/privacy#cookies-and-local-storage" onClick={(e) => { e.preventDefault(); nav('privacy', { hash: 'cookies-and-local-storage' }); }}>Cookie Policy</a></li>
            </ul>
          </div>
        </div>
        <div className="lb-footer-bottom">
          <div className="lb-footer-copy">© 2026 mindGigs.  All rights reserved.</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div className="lb-footer-socials">
              <div className="lb-social-dot" />
              <div className="lb-social-dot" />
              <div className="lb-social-dot" />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

// Smooth-scroll to a section by id, offset for the fixed navbar. Shared by the
// in-page handlers and the on-load hash jump.
export function scrollToId(id, delay = 60) {
  setTimeout(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - 96;
    window.scrollTo({ top: y, behavior: 'smooth' });
  }, delay);
}

const WAYS = [
  { icon: Phone, title: 'One to one calls', body: 'Sell an hour of your time over video. Great for quick advice and second opinions.' },
  { icon: Compass, title: 'Coaching programs', body: 'Work with a client for a month, 90 days or a year. Charge by the month or the program.' },
  { icon: Users, title: 'Groups and communities', body: 'Run a paid WhatsApp group or a weekly group call. Help many people at once.' },
  { icon: GraduationCap, title: 'Courses and workshops', body: 'Teach what you know step by step. Run it live or record it once and sell it again and again.' },
  { icon: BookOpen, title: 'Books and ebooks', body: 'List your books. Then offer readers the next step, like a call or a course with you.' },
  { icon: Briefcase, title: 'Consulting and done for you work', body: 'Sell a project, an audit or a full service. Name your scope and your price.' },
  { icon: Mic, title: 'Speaking', body: 'Let companies and event teams book you for a keynote, a panel or a training day.' },
  { icon: CalendarDays, title: 'In person days', body: 'Offer a day or a weekend face to face. One good meeting can beat twenty video calls.' },
  { icon: Gift, title: 'Free guides', body: 'Give away a short guide to grow your email list and build trust before people buy.' },
];

const STEPS = [
  { n: '1', title: 'Create your free page', body: 'Sign up and get your own link, like mindgigs.com/yourname. It takes a few minutes.' },
  { n: '2', title: 'Add what you sell', body: 'List one offer or ten. You choose the price for each one. Change them any time.' },
  { n: '3', title: 'Share your link and get paid', body: 'Send your link to your fans and followers. Put it in your book, your bio and your emails. We take the payment and pay you.' },
];

const SPLIT = [
  { label: 'You', amount: '$700', pct: 70, fill: 'is-you' },
  { label: 'The person who referred you to mindGigs', amount: '$75', pct: 7.5, fill: 'is-ref' },
  { label: 'The person who referred the buyer', amount: '$75', pct: 7.5, fill: 'is-ref' },
  { label: 'Card fees and hosting', amount: '$50', pct: 5, fill: 'is-fee' },
  { label: 'mindGigs', amount: '$100', pct: 10, fill: 'is-mg' },
];

const AUDIENCE = [
  { icon: PenTool, title: 'Authors', body: 'A $15 book rarely pays the bills. Give your readers a next step and earn from your time, not just your pages.' },
  { icon: Briefcase, title: 'Experts, teachers, coaches and consultants', body: 'Put every offer on one page, from a first call to a full year of work. No website to build.' },
  { icon: Sparkles, title: 'Influencers', body: 'Your followers trust you. Offer them calls, groups and courses, not only free posts.' },
  { icon: Mic, title: 'Speakers', body: 'Send event teams one link. They see your topics and your fee, and they can book you.' },
  { icon: BookOpen, title: 'Publishers', body: 'Bring your authors on board and earn 7.5% of what they sell, long after the book launch.' },
];

const FAQS = [
  { q: 'What does it cost to join?', a: 'Nothing. Your page is free. We keep 30% of each sale and you keep 70%.' },
  { q: 'What can I sell?', a: 'Anything built on what you know. Calls, coaching, groups, courses, books, consulting, speaking and in person days.' },
  { q: 'Who sets the price?', a: 'You do. Price each offer the way you want and change it when you want.' },
  { q: 'When do I get paid?', a: 'Money clears 30 working days after a sale. Then you can withdraw to your bank or PayPal once you have $100 or more.' },
  { q: 'How do I get buyers for my services?', a: 'mindGigs offers affiliates and influencers incentives to promote you. An affiliate earns 7.5% of each sale from a buyer they bring to the mindGigs platform. If they also brought you to mindGigs, they earn another 7.5%. That is up to 15% in total. This does not come out of your 70%. It comes out of the 30% platform fee.' },
  { q: 'Do I need a big following?', a: 'No. Start with the people who already ask you for help. Send them your link. Our guides show you how to find more buyers.' },
];

// Fallback identity + offers for the hero mock, used only until the live expert
// list has arrived (or if Amir's profile is ever unavailable) so the card never
// renders empty. Once the data loads, the card below shows his REAL listed offers.
const HERO_FALLBACK = {
  handle: 'amiranzur',
  name: 'Amir Anzur',
  initials: 'AA',
  image: null,
  verified: true,
  bio: 'Author. Coach. Speaker.',
  offers: [
    { title: '1 hour strategy call', price: '$500' },
    { title: 'Book publishing coaching', price: '$2,000' },
    { title: 'Done for you book writing', price: '$3,500' },
    { title: 'In person coaching weekend', price: '$5,000' },
  ],
  // Empty until his doc loads — the 3D shelf only renders with real covers,
  // so it never shows a placeholder book.
  books: [],
};

// The handle whose real profile drives the hero mock. Amir Anzur's public
// listing is hidden from the directory, so he never appears in the shared
// `experts` list — his doc is read directly (see useHeroExpert), the same way
// the app resolves any /{handle} vanity link.
const HERO_HANDLE = 'amiranzur';

// Build the hero mock card from Amir Anzur's OWN profile doc: his real handle,
// name and up to four of his listed offers (custom offerings, 1:1 sessions, then
// products), each priced the way his profile prices it. Returns null if the doc
// hasn't loaded or has no listed, priced offers — the caller then falls back to
// HERO_FALLBACK rather than showing an empty card.
function heroCardFrom(amir) {
  if (!amir) return null;
  const listed = (list) => (list || []).filter((i) => i && i.active !== false);
  const offers = [
    ...listed(amir.customOfferingsList),
    ...listed(amir.sessionsList),
    ...listed(amir.productsList),
  ]
    .filter((o) => (o.title || '').trim() && String(o.price ?? '').trim())
    .slice(0, 4)
    .map((o) => ({ title: o.title.trim(), price: formatOfferPrice(o.price, o.currency) }));
  if (!offers.length) return null;
  const name = amir.name || HERO_FALLBACK.name;
  // Skip generated initials-avatars (placeholder / ui-avatars) the same way
  // normalizeExpertDoc does — only a real uploaded photo should show.
  const hasRealImage = amir.image
    && !amir.image.includes('placeholder')
    && !amir.image.includes('ui-avatars.com');
  // Up to four of his real, listed books (cover thumbnail preferred) for the
  // 3D shelf at the foot of the card.
  const books = (amir.booksList || [])
    .filter((b) => b && b.active !== false && (b.coverThumb || b.coverUrl))
    .slice(0, 4)
    .map((b) => ({ title: (b.title || 'Book').trim(), cover: b.coverThumb || b.coverUrl }));
  return {
    handle: amir.handle || HERO_FALLBACK.handle,
    name,
    initials: name.split(/\s+/).filter(Boolean).map((n) => n[0]).slice(0, 2).join('').toUpperCase() || 'AA',
    image: hasRealImage ? amir.image : null,
    verified: amir.verified === true,
    bio: amir.headline || HERO_FALLBACK.bio,
    offers,
    books,
  };
}

// One-shot direct read of the hero expert's doc — handles/{handle} → users/{uid},
// with a where('handle') fallback for pre-registry docs. Mirrors App.jsx's vanity
// fast path, so it resolves even though his profile is hidden from the directory.
function useHeroExpert() {
  const [amir, setAmir] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let data = null;
        const reg = await getDoc(doc(db, 'handles', HERO_HANDLE));
        const uid = reg.exists() ? reg.data()?.uid : null;
        if (uid) {
          const snap = await getDoc(doc(db, 'users', uid));
          if (snap.exists()) data = snap.data();
        }
        if (!data) {
          const fb = await getDocs(query(collection(db, 'users'), where('handle', '==', HERO_HANDLE), limit(1)));
          if (!fb.empty) data = fb.docs[0].data();
        }
        if (!cancelled && data) setAmir(data);
      } catch (err) {
        // Non-fatal: the hero just keeps HERO_FALLBACK.
        console.error('[HomeNew] hero expert load failed:', err);
      }
    })();
    return () => { cancelled = true; };
  }, []);
  return amir;
}

export function HomeNew({ nav, onLogin }) {
  const { currentUser } = useAuth();
  const [openFaq, setOpenFaq] = useState(null);

  // Amir Anzur's real profile drives the hero mock (handle, name, offers);
  // HERO_FALLBACK covers the beat before his doc loads.
  const heroExpert = useHeroExpert();
  const heroCard = heroCardFrom(heroExpert) || HERO_FALLBACK;

  // Reveal-on-scroll — reuses the .mg-reveal / .mg-in classes the landing CSS
  // already defines, so nothing new is needed in the stylesheet.
  useEffect(() => {
    const els = document.querySelectorAll('.hn .mg-reveal');
    if (!els.length) return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('mg-in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Someone arriving at /homenew#section (e.g. "Pricing" clicked on the About
  // page) is scrolled to that section once it has painted.
  useEffect(() => {
    const id = window.location.hash.replace('#', '');
    if (id) scrollToId(id, 240);
  }, []);

  const startSelling = () => {
    if (currentUser) { nav('dashboard', { section: 'become-expert' }); return; }
    savePendingIntent({ type: 'sell' });
    nav('signup');
  };

  const goExperts = () => nav('experts');

  return (
    <div className="hn">
      <HomeNewNav
        nav={nav}
        onLogin={onLogin}
        onSection={(id) => scrollToId(id)}
        onBrand={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="hn-hero">
        <div className="hn-wrap hn-hero-grid">
          <div className="hn-hero-text">
            <h1>We help experts and influencers <em>get paid for what they know and who they know.</em></h1>
            <p className="hn-sub">
              Are you an expert or an influencer? You have knowledge people want. mindGigs makes it easy
              for your fans and followers to connect with you, and for you to get paid.
            </p>
            <div className="hn-hero-cta">
              <button className="mg-btn mg-btn-teal" onClick={startSelling}>Create your free expert page</button>
            </div>
            <p className="hn-fineprint">
              Free to list. You keep up to <strong>77.5%</strong> of every sale. Up to 15% goes to affiliates
              that help you sell. We only earn when you earn.
            </p>
          </div>

          {/* mock expert page */}
          <div className="hn-hero-visual">
            <div className="hn-mock mg-reveal">
              <div className="hn-mock-top">
                <span className="hn-mock-chip"><span className="hn-mock-dot" /> mindgigs.com/{heroCard.handle}</span>
                <div className="hn-mock-id">
                  <div className={`hn-mock-avatar${heroCard.image ? ' has-photo' : ''}`}>
                    {heroCard.image
                      ? <img src={heroCard.image} alt={heroCard.name} className="hn-mock-avatar-img" loading="lazy" />
                      : heroCard.initials}
                  </div>
                  <div>
                    <div className="hn-mock-name">
                      {heroCard.name}
                      {heroCard.verified && <BadgeCheck size={17} className="hn-mock-verified" aria-label="Verified" />}
                    </div>
                    <div className="hn-mock-bio">{heroCard.bio}</div>
                  </div>
                </div>
              </div>
              <div className="hn-mock-offers">
                {heroCard.offers.map((o) => (
                  <div className="hn-mock-offer" key={o.title}>
                    <span className="hn-mock-offer-t">{o.title}</span>
                    <span className="hn-mock-offer-r">
                      <span className="hn-mock-offer-p">{o.price}</span>
                      <span className="hn-mock-book">Book</span>
                    </span>
                  </div>
                ))}
              </div>

              {heroCard.books.length > 0 && (
                <div className="hn-mock-books">
                  <div className="hn-mock-books-head">
                    <BookOpen size={14} />
                    <span>Books by {heroCard.name.split(' ')[0]}</span>
                  </div>
                  <div className="hn-shelf">
                    {heroCard.books.map((b) => (
                      <div className="hn-book" key={b.title} title={b.title}>
                        <span className="hn-book-cover">
                          <img src={b.cover} alt={b.title} loading="lazy" />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <p className="hn-mock-cap">A real expert page. Fans pick how they want to connect.</p>
          </div>
        </div>
      </section>

      {/* ── Two things that matter ───────────────────────────────────────── */}
      <section className="mg-section hn-tint">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">The opportunity</span>
            <h2>You already have the two things that matter</h2>
            <p>Knowledge and a network. Most people with both still earn very little from them. We make it easy to turn both into income.</p>
          </div>
          <div className="hn-two">
            <div className="hn-twocard mg-reveal">
              <div className="hn-twoico"><Lightbulb size={24} /></div>
              <div className="hn-lead">Your knowledge</div>
              <h3>Turn what you know into things people can buy</h3>
              <p>A book or a post only goes so far. Offer calls, coaching, courses, groups and more, all from one page with your name on it.</p>
            </div>
            <div className="hn-twocard mg-reveal">
              <div className="hn-twoico"><Network size={24} /></div>
              <div className="hn-lead">Your network</div>
              <h3>Give your fans and followers a way to reach you</h3>
              <p>They already trust you. Share one link and they can book you, learn from you or work with you. You also earn when people you refer to the platform buy or sell.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Many ways to connect ─────────────────────────────────────────── */}
      <section className="mg-section">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">What you can sell</span>
            <h2>Many ways for fans to <em>connect with you</em></h2>
            <p>Some followers want a quick call. Some want a course. Some want to work with you for a year. Put every option on one page and let each person pick what fits.</p>
          </div>
          <div className="hn-ways">
            {WAYS.map(({ icon: Icon, title, body }) => (
              <div className="hn-way mg-reveal" key={title}>
                <div className="hn-way-ico"><Icon size={22} /></div>
                <h4>{title}</h4>
                <p>{body}</p>
              </div>
            ))}
          </div>
          <p className="hn-ways-note mg-reveal">
            <strong>Have another idea?</strong> If people will pay for it, you can list it.
          </p>
        </div>
      </section>

      {/* ── Three steps (navy band) ──────────────────────────────────────── */}
      <section className="mg-section hn-steps-band">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">How it works</span>
            <h2>Start selling in three steps</h2>
          </div>
          <div className="hn-steps">
            {STEPS.map((s) => (
              <div className="hn-step mg-reveal" key={s.n}>
                <div className="hn-step-num">{s.n}</div>
                <h4>{s.title}</h4>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing / 77.5% + the $1,000 split ───────────────────────────── */}
      <section className="mg-section hn-tint" id="hn-pricing">
        <div className="hn-wrap hn-price-grid">
          <div className="mg-reveal">
            <span className="hn-eyebrow">Fair by design</span>
            <div className="hn-price-big">
              <small>You keep up to</small>
              77.5%
              <span>of every sale</span>
            </div>
            <div className="hn-price-points">
              <div className="hn-price-point"><Check size={18} /><span>There is no fee to join and no monthly bill. We take a share only when you make a sale - it pays for card fees, the people who send you buyers, and the platform.</span></div>
              <div className="hn-price-point"><Check size={18} /><span>Bring your own fans through your link and you keep 77.5%. The 7.5% for referring the buyer goes to you.</span></div>
              <div className="hn-price-point"><Check size={18} /><span>You set your own prices. This is not a place for the cheapest bid. It is a place for people who are good at what they do.</span></div>
              <div className="hn-price-point"><Check size={18} /><span>Payouts go to your bank (IBAN) or PayPal. You can withdraw from $100. Money clears 30 working days after the sale.</span></div>
            </div>
          </div>
          <div className="hn-split mg-reveal">
            <div className="hn-split-title">Where a $1,000 sale goes</div>
            {SPLIT.map((row) => (
              <div className="hn-split-row" key={row.label}>
                <div className="hn-split-top">
                  <span className="hn-split-label">{row.label}</span>
                  <span className="hn-split-amt">{row.amount}</span>
                </div>
                <div className="hn-split-track">
                  <div className={`hn-split-fill ${row.fill}`} style={{ width: `${row.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Audience ─────────────────────────────────────────────────────── */}
      <section className="mg-section" id="hn-audience">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">Who it's for</span>
            <h2>Built for people with <em>knowledge and a following</em></h2>
            <p>If people read you, follow you or ask you for advice, you are ready.</p>
          </div>
          <div className="hn-aud-grid">
            {AUDIENCE.map(({ icon: Icon, title, body }) => (
              <div className="hn-aud mg-reveal" key={title}>
                <h4><Icon size={20} /> {title}</h4>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Referral (navy band) ─────────────────────────────────────────── */}
      <section className="mg-section hn-ref-band" id="hn-referral">
        <div className="hn-wrap hn-ref-grid">
          <div className="mg-reveal">
            <span className="hn-eyebrow">A second way to earn</span>
            <h2>Your link pays you <em>for life</em></h2>
            <p>Your page link is also your referral link. When someone joins through it, you earn 7.5% of what they sell and 7.5% of what they buy. Put it on your business card, your slides, your email footer. You can even print it on a t-shirt.</p>
            <div className="hn-ref-link">mindgigs.com/<b>yourname</b></div>
          </div>
          <div className="hn-ref-stats mg-reveal">
            <div className="hn-ref-stat">
              <div className="hn-ref-pct">7.5%</div>
              <p>of everything they sell</p>
            </div>
            <div className="hn-ref-stat">
              <div className="hn-ref-pct">7.5%</div>
              <p>of everything they buy</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section className="mg-section hn-tint" id="hn-faqs">
        <div className="hn-wrap">
          <div className="hn-head mg-reveal">
            <span className="hn-eyebrow">Good to know</span>
            <h2>Questions experts ask</h2>
          </div>
          <div className="hn-faq mg-reveal">
            {FAQS.map((f, i) => {
              const open = openFaq === i;
              return (
                <div className={`hn-faq-item${open ? ' is-open' : ''}`} key={f.q}>
                  <button className="hn-faq-q" onClick={() => setOpenFaq(open ? null : i)} aria-expanded={open}>
                    {f.q}
                    <ChevronDown size={20} />
                  </button>
                  <div className="hn-faq-a" style={{ maxHeight: open ? 360 : 0 }}>
                    <div className="hn-faq-a-inner">{f.a}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Final CTA ────────────────────────────────────────────────────── */}
      <section className="hn-final">
        <div className="hn-wrap mg-reveal">
          <h2>Your knowledge took years to earn. <em>Start getting paid for it today.</em></h2>
          <div className="hn-final-cta">
            <button className="mg-btn mg-btn-teal" onClick={startSelling}>Create your free expert page</button>
          </div>
          <p className="hn-final-alt" style={{ marginTop: 22 }}>
            Looking for an expert instead? <a href="/experts" onClick={(e) => { e.preventDefault(); goExperts(); }}>Book a brilliant mind</a>
          </p>
        </div>
      </section>

      <HomeNewFooter nav={nav} onSection={(id) => scrollToId(id)} />

      {/* Homepage-only lead-magnet popup. Shows once per visitor, then never
          again; routes to the Make Money page. See common/PromoModal.jsx. */}
      <PromoModal nav={nav} />
    </div>
  );
}

export default HomeNew;

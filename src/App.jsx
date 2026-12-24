import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Notifications } from './components/common/Notifications';
import { ImpersonationBanner } from './components/common/ImpersonationBanner';
import { BookDownloadModal } from './components/common/BookDownloadModal';
// The public page components (PublicProfile, BookDetailPage, BlogPage,
// ExpertsDirectory, LoginPage, SignupPage) are now lazy — see the route-level
// code-splitting block below, which also warms the matching chunk on first load.
import { useAuth } from './context/AuthContext';
import { db } from './config/firebase';
import { collection, query, where, onSnapshot, doc, getDoc, getDocs, limit } from 'firebase/firestore';
import { RESERVED_HANDLES, normalizeHandle } from './services/handleService';
import { categorySlug, categoryFromSlug } from './data/categories';
import { useCaseBySlug } from './data/useCases';
import { captureReferralFromUrl, REFERRAL_PARAM_LEGACY } from './services/referralService';
import { getBooking } from './services/bookingService';
import { intentDestination, savePendingIntent, clearPendingIntent } from './services/pendingIntentService';
import { bookSlugOf, bookSlugMatches, offerSlug, findOfferBySlug } from './utils/slug';
import { applySeo, expertMeta, bookMeta, blogMeta, blogPostMeta, directoryMeta, defaultMeta, noindexMeta, privacyMeta, makeMoneyMeta, infoMeta, loginMeta, useCaseMeta, resolvingMeta } from './utils/seo';

import './styles/globals.css';
import './styles/utilities.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/landing-sections.css';

// Shape a raw expert doc the way the rest of the app expects one.
//
// Extracted so the two paths that can resolve a vanity URL — the direct lookup
// and the collection listener — produce byte-identical objects. They used to be
// one code path; a profile that rendered differently depending on which one won
// the race would be a miserable bug to track down.
//
// A generated initial-avatar is flattened to null rather than passed through:
// it isn't a photograph, and PublicProfile keys on `image` being falsy to draw
// its own initials block instead.
function normalizeExpertDoc(id, data) {
  const e = { ...data, id, isLive: true };
  const hasRealImage = e.image && !e.image.includes('placeholder') && !e.image.includes('ui-avatars.com');
  return hasRealImage ? e : { ...e, image: null };
}

function pathSegments() {
  return window.location.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
}

// A bare path like mindgigs.com/username is an expert's vanity URL, and
// mindgigs.com/username/book-slug is a shareable link to one of their books.
// Shared by the `page` and `pendingPath` initializers below so the initial
// render can go straight to a loading state instead of flashing the landing
// page while the expert list loads.
//
// Returns null for /experts and /experts/{category-slug}: those resolve
// synchronously in getDirectoryRouteFromLocation() below and never need the
// expert list, so they must not be held in the pending-path loading state.
function getPendingPathFromLocation() {
  const parts = pathSegments();
  if (parts.length === 0) return null;
  if (parts[0].toLowerCase() === 'experts') return null;
  // /use-cases/<slug> is its own route (getUseCaseRouteFromLocation), not a
  // vanity handle — without this it would try to resolve an expert named
  // "use-cases" and strand the visitor on the loading state.
  if (parts[0].toLowerCase() === 'use-cases') return null;
  const handle = normalizeHandle(parts[0]);
  if (!handle || RESERVED_HANDLES.has(handle)) return null;

  // /{handle}/blog and /{handle}/blog/{post-slug}.
  //
  // Checked BEFORE the book branch, so 'blog' in the second segment is always
  // the blog. A book whose title slugifies to exactly "blog" is therefore
  // unreachable at that address — an acceptable trade, since the blog is a
  // fixed part of the URL scheme and the book can be renamed, whereas the
  // reverse would make every blog shadowable by anyone's book title.
  if (parts[1] && parts[1].toLowerCase() === 'blog') {
    return { handle, bookSlug: null, blog: true, postSlug: parts[2] ? parts[2].toLowerCase() : null };
  }
  return { handle, bookSlug: parts[1] ? parts[1].toLowerCase() : null, blog: false, postSlug: null };
}

// /experts and /experts/{category-slug} — the directory's own addresses.
//
// Unlike a vanity URL there is nothing to resolve: the category comes straight
// off the path, and the directory renders whatever subset of the expert list
// has arrived. So this returns a route the first render can use immediately
// rather than routing through 'resolving-handle'.
//
// 'experts' is already in RESERVED_HANDLES (and in ogProxy's mirror of it), so
// no expert can hold that handle and these paths can't shadow a real profile.
//
// An unrecognised slug yields category:null, which renders the unfiltered
// directory. That's deliberate — a retired or mistyped category should show
// every expert, not an empty grid filtered by something the pills don't offer.
function getDirectoryRouteFromLocation() {
  const parts = pathSegments();
  if (parts.length === 0 || parts[0].toLowerCase() !== 'experts') return null;
  return { category: parts[1] ? categoryFromSlug(parts[1]) : null };
}

// /use-cases/<slug> — the per-use-case landing pages linked from the nav
// dropdown. Resolves synchronously (the slug is right there in the path), so a
// cold load goes straight to the page rather than through 'resolving-handle'.
// An unknown slug still routes here; UseCasePage falls back to a generic label.
function getUseCaseRouteFromLocation() {
  const parts = pathSegments();
  if (parts.length < 2 || parts[0].toLowerCase() !== 'use-cases') return null;
  return { slug: parts[1].toLowerCase() };
}

// Reverse of the above, so nav() and the parser can't drift apart.
function useCasePath(slug) {
  return slug ? `/use-cases/${slug}` : '/use-cases';
}

// ── Static routes ─────────────────────────────────────────────────────────────
// Pages that own a fixed address and need nothing resolved to render — no
// expert, no category, no Firestore read.
//
// They have to be recognised BEFORE the vanity-URL check below, and they can't
// simply fall through it: every one of these words is in RESERVED_HANDLES, so
// getPendingPathFromLocation() returns null for them and the app quietly
// treated /privacy as "no route at all" and rendered the homepage. Being
// reserved is what stops an expert claiming the handle; it is not a route.
//
// `login` is the odd one out: it isn't a document, it's an app screen. It's
// here because "<brand> login" is a search people actually make, and because a
// sign-in link is a thing you send someone. Both need an address. The rest of
// the app screens — signup, booking, the dashboards — still have none, and
// still render at whatever URL the visitor happened to arrive on.
// 'home-classic' is the retired original homepage (LandingBoard). HomeNew was
// promoted to '/', so LandingBoard is kept but inactive: reachable only at this
// address, noindex, and linked from nowhere. Nothing is deleted.
const STATIC_ROUTES = { privacy: 'privacy', makemoney: 'makemoney', info: 'info', login: 'login', homenew: 'homenew', about: 'about', 'home-classic': 'classic-home' };

function getStaticRouteFromLocation() {
  const parts = pathSegments();
  if (parts.length !== 1) return null;
  return STATIC_ROUTES[parts[0].toLowerCase()] || null;
}

/** Reverse of the above, so nav() and the parser can't drift apart. */
function staticRoutePath(page) {
  const entry = Object.entries(STATIC_ROUTES).find(([, target]) => target === page);
  return entry ? `/${entry[0]}` : null;
}

/**
 * Address-bar path for whatever getPendingPathFromLocation() just parsed.
 *
 * Kept next to that parser so the two can't drift: both resolvers write the URL
 * back with replaceState, and a mismatch would silently rewrite a reader's
 * address to a different page than the one rendering.
 */
function blogPathFor(handle, parsed, bookSlug) {
  if (parsed?.blog) {
    return parsed.postSlug ? `/${handle}/blog/${parsed.postSlug}` : `/${handle}/blog`;
  }
  return bookSlug ? `/${handle}/${bookSlug}` : `/${handle}`;
}

// Address-bar path for a directory view. Kept next to the parser above so the
// two stay reversible.
function directoryPath(category) {
  const slug = category ? categorySlug(categoryFromSlug(categorySlug(category)) || '') : '';
  return slug ? `/experts/${slug}` : '/experts';
}

// ─── Route-level code splitting ───────────────────────────────────────────────
//
// The whole app used to ship as one 1.44 MB chunk, so a visitor landing on an
// expert profile downloaded and executed the admin dashboard, the onboarding
// wizard, Swiper and Framer Motion before the profile could paint. Googlebot
// pays that cost too, on a render budget it does not have to extend for us.
//
// EVERY page is now lazy — including the public pages a cold search visitor
// lands on (PublicProfile, BookDetailPage, BlogPage, ExpertsDirectory, the auth
// forms). They used to be eager so that cold paint didn't wait on a second
// chunk, but that reasoning is now redundant: public/api/page.php serves every
// indexable URL its real content and <a href> links as raw pre-rendered HTML
// (see src/ssr/prerender.js), so crawlers never depend on the JS chunk, and the
// branded first-paint splash (index.html) + the identical-looking RouteFallback
// cover the human's chunk fetch with no flash of a half-built page. The win: the
// entry chunk no longer carries all six public pages at once, so a visitor who
// lands on a profile downloads the profile's code and nothing else.
//
// `warmRouteChunk()` below claws back the one trade-off — the extra round trip
// on the cold page — by kicking off the matching chunk's import the instant this
// module evaluates, so it downloads in parallel with react/firebase instead of
// waiting for React's first render to ask for it.
//
// Still lazy, and never a cold search entry point:
//   LandingBoard     the homepage; only user of Swiper (93 KB) + Framer Motion.
//   Dashboard        every expert/client section; only user of qrcode (22 KB).
//   AdminDashboard   admin-only. (Expert wizard ships inside Dashboard's chunk.)
//   BookingFlow      reached from a profile, never cold.
//   PrivacyPolicy / MakeMoneyPage / InfoPage / UseCasePage   reached from a link.

// Import factory per lazy page, shared by lazy() and warmRouteChunk() so a page
// is defined in exactly one place. BlogPage/BlogPostPage share one module, so
// both factories resolve to the same chunk.
const load = {
  LandingBoard:    () => import('./components/pages/LandingBoard').then(m => ({ default: m.LandingBoard })),
  HomeNew:         () => import('./components/pages/HomeNew').then(m => ({ default: m.HomeNew })),
  About:           () => import('./components/pages/About').then(m => ({ default: m.About })),
  PublicProfile:   () => import('./components/pages/PublicProfile').then(m => ({ default: m.PublicProfile })),
  BookDetailPage:  () => import('./components/pages/BookDetailPage').then(m => ({ default: m.BookDetailPage })),
  BlogPage:        () => import('./components/pages/BlogPage').then(m => ({ default: m.BlogPage })),
  BlogPostPage:    () => import('./components/pages/BlogPage').then(m => ({ default: m.BlogPostPage })),
  ExpertsDirectory:() => import('./components/pages/ExpertsDirectory').then(m => ({ default: m.ExpertsDirectory })),
  LoginPage:       () => import('./components/pages/LoginPage').then(m => ({ default: m.LoginPage })),
  SignupPage:      () => import('./components/pages/SignupPage').then(m => ({ default: m.SignupPage })),
  BookingFlow:     () => import('./components/pages/BookingFlow').then(m => ({ default: m.BookingFlow })),
  Dashboard:       () => import('./components/dashboards/Dashboard').then(m => ({ default: m.Dashboard })),
  AdminDashboard:  () => import('./components/dashboards/admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })),
  PrivacyPolicy:   () => import('./components/pages/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicy })),
  MakeMoneyPage:   () => import('./components/pages/MakeMoneyPage').then(m => ({ default: m.MakeMoneyPage })),
  InfoPage:        () => import('./components/pages/InfoPage').then(m => ({ default: m.InfoPage })),
  UseCasePage:     () => import('./components/pages/UseCasePage').then(m => ({ default: m.UseCasePage })),
};

// The original homepage, now retired. HomeNew is the homepage ('/'); LandingBoard
// is kept but inactive, reachable only at /home-classic (noindex), never deleted.
const LandingBoard = lazy(load.LandingBoard);
// The experts landing page — promoted to the homepage, rendered at '/' (and still
// reachable at /homenew). Self-contained — see components/pages/HomeNew.jsx.
const HomeNew = lazy(load.HomeNew);
// Standalone /about company-story page. Additive and self-contained — see
// components/pages/About.jsx; shares HomeNew's navbar + footer.
const About = lazy(load.About);
const PublicProfile = lazy(load.PublicProfile);
const BookDetailPage = lazy(load.BookDetailPage);
const BlogPage = lazy(load.BlogPage);
const BlogPostPage = lazy(load.BlogPostPage);
const ExpertsDirectory = lazy(load.ExpertsDirectory);
const LoginPage = lazy(load.LoginPage);
const SignupPage = lazy(load.SignupPage);
const BookingFlow = lazy(load.BookingFlow);
const Dashboard = lazy(load.Dashboard);
const AdminDashboard = lazy(load.AdminDashboard);
const PrivacyPolicy = lazy(load.PrivacyPolicy);
const MakeMoneyPage = lazy(load.MakeMoneyPage);
const InfoPage = lazy(load.InfoPage);
const UseCasePage = lazy(load.UseCasePage);

// Warm the chunk for the page THIS url resolves to, immediately on module load,
// so its download overlaps the entry parse and the react/firebase fetches rather
// than starting only once React's first render asks for it. It reuses the exact
// same parsers the app routes with (above), so it can never guess a different
// page than the one that will render; and a miss is harmless anyway — the real
// route still loads through Suspense, we just forgo the head start.
function warmRouteChunk() {
  try {
    if (getStaticRouteFromLocation() === 'login') return void load.LoginPage();
    if (getStaticRouteFromLocation() === 'homenew') return void load.HomeNew();
    if (getStaticRouteFromLocation() === 'classic-home') return void load.LandingBoard();
    if (getStaticRouteFromLocation() === 'about') return void load.About();
    if (getDirectoryRouteFromLocation()) return void load.ExpertsDirectory();
    if (getUseCaseRouteFromLocation()) return void load.UseCasePage();
    const parsed = getPendingPathFromLocation();
    if (parsed?.blog) return void (parsed.postSlug ? load.BlogPostPage() : load.BlogPage());
    if (parsed?.bookSlug) return void load.BookDetailPage();
    if (parsed) return void load.PublicProfile();
    if (window.location.pathname.replace(/\/+$/, '') === '') return void load.HomeNew();
  } catch { /* defensive: a parser throwing must never block the app booting */ }
}
warmRouteChunk();

// Shown while a lazy chunk is in flight. Deliberately the same mark and
// background as the 'resolving-handle' state below, so a cold load that passes
// through both shows one continuous screen rather than two different ones.
function RouteFallback() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--cr)',
    }}>
      <span style={{ fontFamily: 'var(--fb)', fontWeight: 700, fontSize: '1.1rem', color: '#0F172A' }}>
        mind<span style={{ color: 'var(--teal)' }}>G</span>igs
      </span>
    </div>
  );
}

/**
 * The retired 'home' route.
 *
 * There were two landing pages: 'landingboard' (the homepage) and 'home' (the
 * old "join as an expert" page). 'home' is gone — LandingBoard is the only
 * landing page now.
 *
 * Resolved here, in one place, rather than by editing the dozen `nav('home')`
 * call sites scattered through the logout buttons, the account switcher and
 * the directory header. Those calls still say 'home' and still work; a missed
 * one would have rendered nothing at all, since no route matches 'home' any
 * more. It also catches history entries pushed before this change — someone
 * mid-session with 'home' in their back stack presses Back and gets the
 * homepage, not a blank screen.
 */
const HOME_ALIAS = { home: 'landingboard' };
const resolvePage = (p) => HOME_ALIAS[p] || p;

// Browser-tab titles for the routes that carry no address of their own. They
// are all noindex (see noindexMeta), so these are for the tab strip and the
// history menu, not for search results — a visitor with six tabs open should
// still be able to tell which one is the booking flow.
const SEO_PAGE_LABELS = {
  login: 'Log In',
  signup: 'Sign Up',
  onboarding: 'Set Up Your Profile',
  booking: 'Book a Session',
  dashboard: 'Dashboard',
  'admin-dashboard': 'Admin',
  privacy: 'Privacy Policy',
  makemoney: 'Make Money',
  info: 'Help & Guides',
  // HomeNew is the homepage now (rendered at '/', indexed via defaultMeta). The
  // /homenew address still resolves to it but stays noindex to avoid a duplicate.
  homenew: 'For Experts',
  // Noindex while the new marketing pages are previews; promote with homenew.
  about: 'About mindGigs',
  // The retired original homepage, kept but inactive at /home-classic (noindex).
  'classic-home': 'mindGigs (classic homepage)',
};

export default function App() {
  const { currentUser, userData, authLoading, logout: firebaseLogout, refreshUserData, impersonating } = useAuth();
  const [page, setPage] = useState(() => {
    // The URL wins for a static route, ahead of history.state: the path IS the
    // page for these, and a stale state entry (say 'landingboard', left over
    // from before /privacy was routable) must not override an explicit address.
    const staticRoute = getStaticRouteFromLocation();
    if (staticRoute) return staticRoute;
    if (getUseCaseRouteFromLocation()) return 'use-case';
    if (window.history.state?.page) return resolvePage(window.history.state.page);
    if (getDirectoryRouteFromLocation()) return 'experts';
    return getPendingPathFromLocation() ? 'resolving-handle' : 'landingboard';
  });
  const [notifs, setNotifs] = useState([]);
  const [experts, setExperts] = useState([]);
  const [activeExpert, setActiveExpert] = useState(null);
  const [activeExpertId, setActiveExpertId] = useState(() => window.history.state?.expertId || null);
  const [activeSession, setActiveSession] = useState(null);
  const [activeBook, setActiveBook] = useState(null);
  // The offer slug a /{handle}/{offer-slug} link asked us to focus. PublicProfile
  // reads it and scrolls to + highlights the matching offer card. Null on every
  // other kind of profile visit. Carried in history state so Back/Forward and a
  // cold reload land on the same card.
  const [focusOffer, setFocusOffer] = useState(() => window.history.state?.focusOffer ?? null);
  // A blog post arrives either as nav context (clicked from the index) or as
  // nothing but a slug (a shared link opened cold). The slug is the durable
  // half — it survives a reload and a history entry — so it is what the URL
  // and history state carry; the object is only a head start that saves
  // BlogPostPage a fetch.
  const [activePost, setActivePost] = useState(null);
  const [activePostSlug, setActivePostSlug] = useState(
    () => window.history.state?.activePostSlug || getPendingPathFromLocation()?.postSlug || null,
  );
  // Seeded from /experts/{category-slug} so a cold load on a category URL opens
  // filtered, rather than showing every expert for a beat and then narrowing.
  const [activeCategory, setActiveCategory] = useState(
    () => window.history.state?.category ?? getDirectoryRouteFromLocation()?.category ?? null,
  );
  // Which /use-cases/<slug> page is showing. Seeded from the URL so a cold load
  // or reload on a use-case link renders the right one, and carried in history
  // state so Back/Forward restore it.
  const [activeUseCase, setActiveUseCase] = useState(
    () => window.history.state?.useCaseSlug ?? getUseCaseRouteFromLocation()?.slug ?? null,
  );
  // null until the visitor picks Expert or Client on the signup role chooser —
  // an explicit "Join as an Expert"-style CTA sets it directly via nav().
  const [signupRole, setSignupRole] = useState(() => window.history.state?.signupRole ?? null);
  // Path A referral tracking: which expert's profile link a signup came
  // from. Always set explicitly by nav('signup', ctx) below — never
  // inherited from activeExpertId, so visiting an expert profile and later
  // clicking an unrelated "Sign Up" link can't wrongly attribute a referral.
  const [signupExpertId, setSignupExpertId] = useState(() => window.history.state?.signupExpertId ?? null);
  // Which dashboard section to open on. Set by deep links from the profile
  // menu ("Affiliate", "Settings"); null means "whatever the dashboard defaults
  // to", which is Overview.
  const [dashboardSection, setDashboardSection] = useState(() => window.history.state?.dashboardSection ?? null);
  const [dashboardTargetUser, setDashboardTargetUser] = useState(() => window.history.state?.dashboardTargetUser ?? null);
  // True when an existing buyer is walking the onboarding wizard to become a
  // seller, as opposed to a fresh expert signup finishing setup.
  const [becomingExpert, setBecomingExpert] = useState(() => window.history.state?.becomingExpert ?? false);
  const [loginEmailHint, setLoginEmailHint] = useState('');
  // Carried over when a failed sign-in turns into "create an account" — saves
  // retyping the address they just entered on the login form.
  const [signupEmailHint, setSignupEmailHint] = useState('');
  const [preLoginPage, setPreLoginPage] = useState('landingboard');
  // A bare path like mindgigs.com/username is an expert's vanity URL, and
  // mindgigs.com/username/book-slug is a shareable link to one of their
  // books — held here until the experts list loads and we can resolve it.
  const [pendingPath, setPendingPath] = useState(getPendingPathFromLocation);

  // /zoom is a shareable shortcut to the standing Zoom room — a plain redirect,
  // not a route. Runs before the referral capture below so nothing else gets a
  // chance to rewrite the URL on the way out.
  useEffect(() => {
    const path = window.location.pathname.replace(/\/$/, '');
    if (path === '/zoom') {
      window.location.href = 'https://zoom.us/j/7350423750?pwd=Y2tiTThzQW1ZbzBNQSs2c2NrMHpVZz09';
    }
  }, []);

  // Capture an affiliate's referral link (?a=CODE) before anything else
  // touches the URL. Stored for 30 days and pre-filled into the signup form, so
  // a referred visitor never has to type the code by hand. Runs on every load,
  // including a vanity URL like /their-handle?a=their-handle.
  useEffect(() => {
    const captured = captureReferralFromUrl();
    if (!captured) return;
    // Also mirror it into the shared mg_referrer_* keys the profile-visit
    // tracker writes, so both systems feed the same 30-day window. Only the
    // handle is known here — resolving it to a uid needs a Firestore lookup,
    // and PublicProfile's onSnapshot overwrites both keys with the real uid
    // the moment the visitor lands on the profile itself.
    try {
      localStorage.setItem('mg_referrer_handle', captured);
      localStorage.setItem('mg_referrer_expiry',
        String(Date.now() + 30 * 24 * 60 * 60 * 1000));
    } catch (e) {}
    // Strip the referral params so the address bar (and anything the visitor
    // copies out of it) stops carrying someone else's referral around. The code
    // lives in localStorage from here on. Both spellings, since either can be
    // the one that arrived — see REFERRAL_PARAM_LEGACY.
    const params = new URLSearchParams(window.location.search);
    params.delete('a');
    params.delete(REFERRAL_PARAM_LEGACY);
    const qs = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + (qs ? `?${qs}` : '')
    );
  }, []);

  // Route the two ends of an admin "Log in as" session.
  //
  // Borrowing a session doesn't move the page, so the admin would be left on
  // 'admin-dashboard' — which renders nothing at all now that this session
  // isn't an admin (see the guards at the bottom of this file). Send them to
  // the target's own dashboard on the way in, and back to theirs on the way
  // out. An ordinary admin can never be sitting on 'dashboard', so the return
  // leg can't fire for anyone else.
  useEffect(() => {
    if (authLoading) return;
    if (impersonating && page === 'admin-dashboard') nav('dashboard');
    else if (!impersonating && userData?.role === 'admin' && page === 'dashboard') nav('admin-dashboard');
  }, [impersonating, authLoading]);

  // Set when Stripe sends a paid BOOKING back here, and cleared by the effect
  // below once auth has finished restoring. Stripe's redirect is a cold page
  // load, so `userData` isn't there yet at the moment the param is read — the
  // handoff to the dashboard has to wait for it.
  const [paidBookingReturn, setPaidBookingReturn] = useState(null);

  // ?book=<expertId>__<slug> — a bought book, arriving either straight off the
  // Stripe redirect or from the "Download Now" button in the confirmation
  // email. Held in state rather than acted on immediately: the modal has to
  // wait for auth to restore before it can ask for a download.
  const [bookDownloadRef, setBookDownloadRef] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('book');
    if (!ref) return;
    setBookDownloadRef(ref);
    params.delete('book');
    params.delete('payment');
    const qs = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
  }, []);

  // A consultation returns from Stripe as ?payment=success&consult=1 with the
  // expert + offering it was bought for. Captured during render (before the
  // generic payment effect below can scrub the URL) so the resolving effect
  // can open the calendar even after the params are cleaned away.
  const [consultReturn] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') !== 'success' || params.get('consult') !== '1') return null;
    const expertId = params.get('expertId');
    const title = params.get('title');
    if (!expertId || !title) return null;
    const amount = parseInt(params.get('amount') || '0', 10);
    return { expertId, title, amount: Number.isFinite(amount) ? amount : 0, currency: params.get('currency') || null };
  });
  const [consultHandled, setConsultHandled] = useState(false);

  // Handle Stripe redirect return (?payment=success or ?payment=cancelled)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const bookingId = params.get('bookingId');
    // A consultation return is owned by the resolving effect below — it has its
    // own message and sends the buyer to the calendar, so the generic
    // "your session is booked" toast must not fire or scrub the URL first.
    if (params.get('consult') === '1') return;
    if (payment === 'success') {
      if (bookingId) setPaidBookingReturn(bookingId);
      // Bank transfer settles 1-2 business days later — Checkout redirects
      // here right after the buyer picks it, before funds actually land, so
      // don't claim the booking is confirmed until we know paymentStatus.
      if (bookingId) {
        getBooking(bookingId)
          .then((booking) => {
            if (booking?.paymentStatus === 'pending_bank_transfer') {
              notify('Bank transfer initiated - your session will be confirmed once funds arrive (1-2 business days).', 'success');
            } else {
              notify('Payment confirmed! Your session is booked.', 'success');
            }
          })
          .catch(() => notify('Payment confirmed! Your session is booked.', 'success'));
      } else {
        notify('Payment confirmed! Your session is booked.', 'success');
      }
      // Clean URL
      window.history.replaceState({}, '', window.location.pathname);
    } else if (payment === 'cancelled') {
      notify('Payment was cancelled. Your booking was not confirmed.', 'warn');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Last step of the booking flow: paying used to drop the buyer back on the
  // landing page with a toast, which is the one place the session they just
  // paid for isn't shown. Send them to their bookings instead — the toast, the
  // confirmation email and the dashboard row then all say the same thing.
  useEffect(() => {
    if (!paidBookingReturn || authLoading) return;
    // Admins have their own dashboard and no bookings list; anyone signed out
    // here is an edge case (payment always starts from an account) and is left
    // with the toast rather than being bounced to a login form.
    if (!userData || userData.role === 'admin') return;
    setPaidBookingReturn(null);
    // My Bookings, not Overview: it's the one section every account has (a
    // seller's nav has no Overview) and it opens directly on the row they just
    // paid for instead of half a page above it.
    nav('dashboard', { section: 'my-bookings' });
  }, [paidBookingReturn, authLoading, userData]);

  // A paid consultation returning from Stripe: load the expert it was bought
  // from and drop the buyer straight onto the calendar to schedule the call.
  // The slot is booked without a second charge (BookingFlow's prepaid path),
  // and they can always come back to it later from My Purchases if they close
  // the tab before picking a time.
  useEffect(() => {
    if (!consultReturn || consultHandled || authLoading) return;
    setConsultHandled(true);
    let cancelled = false;
    (async () => {
      let expert = null;
      try {
        const snap = await getDoc(doc(db, 'users', consultReturn.expertId));
        if (snap.exists()) expert = normalizeExpertDoc(snap.id, snap.data());
      } catch (err) {
        console.error('[consult] Failed to load expert for post-payment booking:', err);
      }
      if (cancelled) return;
      // Scrub the consult params either way, so a refresh can't re-trigger the flow.
      window.history.replaceState({}, '', window.location.pathname);
      if (!expert) {
        notify('Payment confirmed! Open your dashboard to schedule your call.', 'success');
        return;
      }
      notify('Payment confirmed - now pick a time for your call.', 'success');
      nav('booking', {
        expertId: expert.id,
        expert,
        session: {
          title: consultReturn.title,
          duration: 'Flexible',
          // Already paid via the product checkout — BookingFlow skips Stripe and
          // confirms the slot through the free-booking path, but shows the price.
          prepaid: true,
          price: consultReturn.amount || 0,
          currency: consultReturn.currency || undefined,
        },
      });
    })();
    return () => { cancelled = true; };
  }, [consultReturn, consultHandled, authLoading]);

  // The "you have a new message" email links to /?open=messages. The dashboard
  // has no URL of its own, so the link parks a `message` intent: a signed-in
  // reader goes straight to the inbox, a signed-out one is sent to log in and
  // the post-login redirect (intentDestination) finishes the trip.
  const [openMessagesLink, setOpenMessagesLink] = useState(() =>
    new URLSearchParams(window.location.search).get('open') === 'messages');

  useEffect(() => {
    if (!openMessagesLink) return;
    savePendingIntent({ type: 'message' });
    const params = new URLSearchParams(window.location.search);
    params.delete('open');
    const qs = params.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? `?${qs}` : ''));
  }, []);

  useEffect(() => {
    if (!openMessagesLink || authLoading) return;
    if (!currentUser) { setOpenMessagesLink(false); nav('login'); return; }
    if (!userData) return; // signed in, user doc still loading
    setOpenMessagesLink(false);
    // Admins have no inbox — their dashboard is AdminDashboard.
    if (userData.role === 'admin') { clearPendingIntent(); return; }
    nav('dashboard', { section: 'messages' });
  }, [openMessagesLink, authLoading, currentUser, userData]);

  // Handle the Google Calendar OAuth return (?calendarConnected / ?calendarError).
  // googleCalendarCallback stores the tokens server-side and redirects here, so
  // AuthContext still holds the pre-connection user doc — it has to be refetched
  // or Settings keeps showing "Connect" until the next full reload.
  const [calendarJustConnected, setCalendarJustConnected] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('calendarConnected') === 'true';
    const failed = params.get('calendarError') === 'true';
    if (!connected && !failed) return;

    if (connected) {
      notify('Google Calendar connected!', 'success');
      setCalendarJustConnected(true);
    } else {
      notify('Failed to connect calendar. Please try again.', 'error');
    }
    // Strip the flag so a refresh doesn't re-toast.
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  // Deliberately separate from the effect above: this page load is a fresh
  // redirect back from Google, so Firebase Auth hasn't restored the session yet
  // at mount and refreshUserData() would be a no-op against a null user. Wait
  // for the uid to land, then refetch exactly once.
  useEffect(() => {
    if (!calendarJustConnected || !currentUser?.uid) return;
    if (refreshUserData) refreshUserData();
    setCalendarJustConnected(false);
  }, [calendarJustConnected, currentUser?.uid]);

  // History state init + popstate handler
  useEffect(() => {
    if (!window.history.state?.page) {
      // Seeded with the route the URL actually names, not a blanket
      // 'landingboard' — otherwise a cold load of /privacy records the homepage
      // in its own history entry, and the first Back lands on the wrong page.
      const initialPage = getStaticRouteFromLocation() || 'landingboard';
      window.history.replaceState({ page: initialPage, expertId: null, category: null, signupRole: null, signupExpertId: null, activeSession: null, activeBook: null, focusOffer: null }, '', window.location.href);
    }
    const handlePopState = (e) => {
      const s = e.state;
      if (!s) return;
      setPage(resolvePage(s.page));
      if (s.expertId !== undefined) {
        setActiveExpertId(s.expertId);
        const found = experts.find(ex => String(ex.id) === String(s.expertId));
        if (found) setActiveExpert(found);
        else if (!s.expertId) setActiveExpert(null);
      }
      if (s.signupRole !== undefined) setSignupRole(s.signupRole);
      if (s.dashboardSection !== undefined) setDashboardSection(s.dashboardSection);
      if (s.dashboardTargetUser !== undefined) setDashboardTargetUser(s.dashboardTargetUser);
      if (s.becomingExpert !== undefined) setBecomingExpert(s.becomingExpert);
      if (s.signupExpertId !== undefined) setSignupExpertId(s.signupExpertId);
      if (s.category !== undefined) setActiveCategory(s.category);
      if (s.useCaseSlug !== undefined) setActiveUseCase(s.useCaseSlug);
      if (s.activeSession !== undefined) setActiveSession(s.activeSession);
      if (s.activeBook !== undefined) setActiveBook(s.activeBook);
      // Restore (or clear) the focused offer so Back/Forward re-highlights the
      // same card, and leaving a profile for a page that carries no offer drops
      // the highlight rather than re-triggering it on return.
      setFocusOffer(s.focusOffer ?? null);
      // Only the slug is restored: the post object was never in history state
      // (it can be large, and structured-clone limits apply), so BlogPostPage
      // refetches from the slug. Clearing the stale object is what stops the
      // previous post flashing while the new one loads.
      if (s.activePostSlug !== undefined) { setActivePostSlug(s.activePostSlug); setActivePost(null); }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [experts]);

  // Guards the two paths that can resolve a vanity URL against both firing.
  // A ref, not state: the listener callback below closes over its render's
  // values, so a state flag set by the fast path would still read as false in
  // an already-registered callback. A ref is read live through that closure.
  const vanityResolvedRef = useRef(false);

  // ── Fast path: resolve /{handle} with direct document reads ────────────────
  //
  // The collection listener below can also resolve a vanity URL, but only once
  // it has streamed EVERY expert doc over a long-lived WebChannel. That made
  // the profile page's first paint wait on the slowest thing the app does, and
  // it is why Googlebot's renderer kept sampling the page while it still showed
  // the loading splash: the title and canonical were right (see resolvingMeta)
  // but the body was a spinner, so profiles were being indexed as thin content.
  //
  // This is two small one-shot reads instead — handles/{handle} for the uid,
  // then that one user doc. They are unary RPCs rather than a streaming
  // channel, so they complete in a single round trip and don't depend on the
  // listener ever delivering.
  //
  // Deliberately mirrors ogLookupExpert() in functions/index.js: registry
  // first because `handles/{handle}` is what claimHandle writes and the only
  // thing guaranteed to agree with users.handle, then a `where('handle')`
  // query as a safety net for docs that predate the registry.
  //
  // NOT filtered on profileActive: a direct link to a hidden profile still
  // resolves, matching the listener's behaviour, which resolves against the
  // full list rather than the filtered one.
  //
  // The listener still runs and still owns live updates — this only removes it
  // from the critical path for the first paint.
  useEffect(() => {
    if (!pendingPath || vanityResolvedRef.current) return;
    let cancelled = false;

    (async () => {
      try {
        const { handle, bookSlug } = pendingPath;

        let expert = null;
        const registry = await getDoc(doc(db, 'handles', handle));
        const uid = registry.exists() ? registry.data()?.uid : null;
        if (uid) {
          const userSnap = await getDoc(doc(db, 'users', uid));
          if (userSnap.exists()) expert = normalizeExpertDoc(userSnap.id, userSnap.data());
        }
        if (!expert) {
          const fallback = await getDocs(
            query(collection(db, 'users'), where('handle', '==', handle), limit(1)),
          );
          if (!fallback.empty) {
            expert = normalizeExpertDoc(fallback.docs[0].id, fallback.docs[0].data());
          }
        }

        // Bail if the listener won the race, or the visitor navigated away
        // while these reads were in flight.
        if (cancelled || vanityResolvedRef.current) return;
        // No such handle — leave it to the listener, which falls back to the
        // landing page. Doing that here too would race it to the same outcome
        // while removing the listener's chance to find a doc this missed.
        if (!expert) return;

        vanityResolvedRef.current = true;
        setActiveExpert(expert);
        setActiveExpertId(expert.id);

        // The blog is resolved by URL shape alone — the post itself is fetched
        // by BlogPostPage from the slug, because posts live in their own
        // collection rather than on the expert doc the way books do.
        // A non-blog second path segment is either an offer link (which lands
        // on the profile scrolled to that offer) or a book slug. Offers are
        // checked FIRST: their slugs are dash-free text while a real book slug
        // is dash-joined, so the two rarely collide, and when a title and a
        // book slug do coincide the offer link is the one we just shipped and
        // the one being shared.
        const offer = (!pendingPath.blog && bookSlug)
          ? findOfferBySlug(expert, bookSlug)
          : null;
        const book = (!pendingPath.blog && bookSlug && !offer)
          ? (expert.booksList || []).find(b => bookSlugMatches(b, bookSlug))
          : null;
        const focusSlug = offer ? offerSlug(offer.title) : null;
        const nextPage = pendingPath.blog
          ? (pendingPath.postSlug ? 'blog-post' : 'blog')
          : (book ? 'book-detail' : 'public-profile');
        if (book) setActiveBook(book);
        setFocusOffer(focusSlug);
        if (pendingPath.postSlug) setActivePostSlug(pendingPath.postSlug);
        setPage(nextPage);
        setPendingPath(null);
        window.history.replaceState(
          {
            page: nextPage, expertId: expert.id, category: null, signupRole: null,
            signupExpertId: null, activeSession: null, activeBook: book || null,
            activePostSlug: pendingPath.postSlug || null, focusOffer: focusSlug,
          },
          '',
          // Rewrite to the canonical address so a legacy or aliased link cleans
          // up in the bar: an offer link to its offer slug, a book to its book
          // slug, everything else to the bare profile.
          focusSlug
            ? `/${handle}/${focusSlug}`
            : blogPathFor(handle, pendingPath, book ? bookSlugOf(book) : bookSlug),
        );
      } catch (err) {
        // Swallowed on purpose: the listener below is still running and will
        // resolve the same path. Failing loudly here would replace a slower
        // success with a hard error.
        console.error('Vanity URL fast path failed, falling back to listener:', err);
      }
    })();

    return () => { cancelled = true; };
  }, []);

  // Live-subscribe to every expert from Firestore. This was previously a
  // one-time getDocs() fetch tied to [userData] — a session left open (or any
  // visitor who isn't the expert who just onboarded) would never see a newly
  // published expert without a full page reload, since nothing re-triggered
  // the fetch. onSnapshot keeps every open session in sync automatically.
  //
  // Keyed on `isExpert`, not `role` — since the single-login merge one account
  // can sell and buy, so `role` is just a frozen record of what they picked at
  // signup. A buyer who later set up a seller profile keeps role:'client' and
  // must still be listed here. NOTE: this requires scripts/backfillIsExpert.js
  // to have run — an un-backfilled expert doc has no isExpert field and drops
  // out of this query entirely.
  //
  // Deliberately NOT filtered on `onboardingComplete`. That flag is only ever
  // set by the onboarding wizard's final "Launch My Profile" submit, so an
  // expert who skipped the wizard and built their profile from the dashboard
  // instead kept `onboardingComplete: false` forever — which used to exclude
  // them from this list, and with it from vanity-URL resolution below, so
  // mindgigs.com/{their-handle} silently fell back to the landing page. Every
  // seller doc is publicly readable (see firestore.rules), so one unfiltered
  // query covers listings and link resolution alike. Visibility is controlled
  // by the admin's `profileActive` toggle, nothing else.
  useEffect(() => {
    const q = query(collection(db, 'users'), where('isExpert', '==', true));
    const unsubscribe = onSnapshot(q, (snap) => {
      const live = snap.docs.map(d => normalizeExpertDoc(d.id, d.data()));
      // Admin can toggle a profile off (defaults to on) to pull it from
      // public listings without deleting or otherwise disabling the account
      // — direct vanity-URL links below still resolve against the full list.
      setExperts(live.filter(e => e.profileActive !== false));

      // Resolve a pending vanity-URL path against the freshly-loaded expert
      // list. Only runs once — cleared below regardless of outcome, so a
      // later snapshot update (e.g. after login, or another expert publishing)
      // can't re-trigger vanity routing after the user has already navigated elsewhere.
      //
      // The fast path above normally wins this race and sets the ref, in which
      // case there is nothing left to do. This remains the fallback for a doc
      // the direct lookup couldn't find, and the ref stops it from re-routing a
      // visitor who has already moved on.
      if (pendingPath && !vanityResolvedRef.current) {
        vanityResolvedRef.current = true;
        const match = live.find(e => e.handle === pendingPath.handle);
        if (match) {
          // Offers before books, same reasoning as the fast path above.
          const offer = (!pendingPath.blog && pendingPath.bookSlug)
            ? findOfferBySlug(match, pendingPath.bookSlug)
            : null;
          const book = (!pendingPath.blog && pendingPath.bookSlug && !offer)
            ? (match.booksList || []).find(b => bookSlugMatches(b, pendingPath.bookSlug))
            : null;
          const focusSlug = offer ? offerSlug(offer.title) : null;
          setActiveExpert(match);
          setActiveExpertId(match.id);
          setFocusOffer(focusSlug);
          if (pendingPath.blog) {
            const blogPage = pendingPath.postSlug ? 'blog-post' : 'blog';
            if (pendingPath.postSlug) setActivePostSlug(pendingPath.postSlug);
            setPage(blogPage);
            window.history.replaceState(
              {
                page: blogPage, expertId: match.id, category: null, signupRole: null,
                signupExpertId: null, activeSession: null, activeBook: null,
                activePostSlug: pendingPath.postSlug || null, focusOffer: null,
              },
              '',
              blogPathFor(pendingPath.handle, pendingPath, null),
            );
          } else if (offer) {
            setPage('public-profile');
            window.history.replaceState(
              { page: 'public-profile', expertId: match.id, category: null, signupRole: null, signupExpertId: null, activeSession: null, activeBook: null, focusOffer: focusSlug },
              '',
              `/${pendingPath.handle}/${focusSlug}`
            );
          } else if (book) {
            setActiveBook(book);
            setPage('book-detail');
            window.history.replaceState(
              { page: 'book-detail', expertId: match.id, category: null, signupRole: null, signupExpertId: null, activeSession: null, activeBook: book, focusOffer: null },
              '',
              `/${pendingPath.handle}/${bookSlugOf(book)}`
            );
          } else {
            setPage('public-profile');
            window.history.replaceState(
              { page: 'public-profile', expertId: match.id, category: null, signupRole: null, signupExpertId: null, activeSession: null, activeBook: null, focusOffer: null },
              '',
              '/' + pendingPath.handle
            );
          }
        } else {
          // No expert has this handle — drop back to the landing page instead
          // of leaving 'resolving-handle' stuck on its loading screen.
          setPage('landingboard');
        }
        setPendingPath(null);
      }
    }, (err) => {
      console.error('Error fetching experts:', err);
      setExperts([]);
    });
    return () => unsubscribe();
  }, [userData]);

  // Redirect after login. One login form for everyone, and one dashboard —
  // which side it opens on is the account's own activeMode, so there is no
  // role to route on any more.
  useEffect(() => {
    if (!userData || page !== 'login') return;
    if (userData.role === 'admin') { nav('admin-dashboard'); notify('Welcome back!'); return; }
    // A flow that sent them here mid-way (booking, so far) wins over both of
    // the rules below — signing in was a detour inside it, not a destination.
    // nav() rather than setPage(): the flow needs its expert and session props
    // back, and those ride in the nav context.
    const resume = intentDestination();
    if (resume) {
      notify('Welcome back!');
      nav(resume[0], resume[1]);
      return;
    }
    // Everyone else lands back where they were. Signing in from a public or
    // marketing page shouldn't yank you into a dashboard — the navbar just
    // swaps to the profile menu, and the dashboard is one click away from
    // there. Only an explicit dashboard visit opens one.
    const dest = preLoginPage && !['login', 'signup'].includes(preLoginPage) ? preLoginPage : 'landingboard';
    // nav(), not setPage(): /login is a real address now, so leaving it has to
    // clear it. setPage() left the URL reading /login for the whole signed-in
    // session, and a reload would have dropped them back on the login form.
    nav(dest);
    notify('Welcome back!');
  }, [userData, page, preLoginPage]);

  // Retired routes. `expert-dashboard` and `client-dashboard` were two separate
  // screens behind two separate logins; `affiliate-dashboard` predates even
  // that. All three are still in bookmarks, in history entries, and in the
  // RESERVED_HANDLES list — so they resolve to the one dashboard rather than
  // rendering nothing at all.
  //
  // `onboarding` joined them when expert activation moved INSIDE the dashboard:
  // the wizard is now a dashboard section, so the old standalone route resolves
  // to the dashboard opened on it. Anything still calling nav('onboarding') —
  // an old history entry, a stale deep link — lands in the right place.
  useEffect(() => {
    if (['expert-dashboard', 'client-dashboard', 'affiliate-dashboard'].includes(page)) {
      setPage('dashboard');
    } else if (page === 'onboarding') {
      setDashboardSection('become-expert');
      setPage('dashboard');
    }
  }, [page]);

  // A signed-out visitor landing on a dashboard URL (bookmark, back button,
  // shared link) used to get a blank screen, because the dashboard only
  // renders with a user doc. Send them to the login form instead. Gated on
  // authLoading so this doesn't fire during the moment before Firebase Auth
  // has restored an existing session and log a real user out of their own
  // dashboard on every refresh.
  useEffect(() => {
    if (authLoading) return;
    if (!currentUser && ['dashboard', 'admin-dashboard', 'onboarding'].includes(page)) {
      setPage('login');
    }
  }, [authLoading, currentUser, page]);

  // On every page change, jump back to the top so a new page always opens from
  // its start instead of inheriting the previous page's scroll position.
  //
  // Unless the URL names a section. A cross-page anchor — /#lb-faqs, which the
  // Info page and the other public headers use for FAQs — asks for a specific
  // place on the next page, and this would otherwise yank it straight back to
  // the top the moment LandingBoard scrolled there. The landing page owns the
  // scrolling in that case (see its hash effect); this just stays out of the way.
  useEffect(() => {
    if (window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [page]);

  const dismissNotif = (id) => setNotifs(p => p.filter(n => n.id !== id));

  const notify = (msg, type = 'success') => {
    const id = Date.now();
    setNotifs(p => [...p, { id, msg, type }]);
    // Still self-clearing; the toast's × just gets there first when the user
    // wants the corner of the screen back.
    setTimeout(() => dismissNotif(id), 3500);
  };

  const logout = async () => {
    await firebaseLogout();
    setPage('landingboard');
    notify('Logged out successfully.');
  };

  // "Log In" goes straight to one shared login form — there is no portal to
  // pick any more. Whichever role the account turns out to have is what the
  // redirect effect above routes on. Choosing a role only matters at SIGNUP,
  // where SignupPage asks (see its role chooser).
  const goToLogin = () => nav('login');

  const nav = (rawPage, ctx) => {
    const p = resolvePage(rawPage);
    if (p === 'login' && page !== 'login') setPreLoginPage(page);
    const newExpertId = ctx?.expertId !== undefined ? ctx.expertId : (p === 'public-profile' ? activeExpertId : null);
    // Resolved once and reused below for both the active-expert state and the
    // address-bar path, so the two can never disagree on which expert this is.
    //
    // The canonical `experts` list (fully-loaded Firestore docs) always wins
    // over a caller-supplied `ctx.expert` — some entry points (e.g. the
    // LandingBoard "Featured Experts" carousel) keep their own reduced,
    // display-only projection of an expert and used to pass that straight
    // through, causing the same profile to render differently depending on
    // which button led here. `ctx.expert` is now only a fallback for experts
    // not yet present in that list (e.g. still loading, or showcase-only).
    const resolvedForNav = ctx?.expertId !== undefined
      ? (experts.find(e => String(e.id) === String(ctx.expertId)) || ctx.expert)
      : (p === 'public-profile' ? (activeExpert || experts.find(e => String(e.id) === String(newExpertId))) : null);
    if (ctx?.expertId !== undefined) {
      setActiveExpertId(ctx.expertId);
      if (resolvedForNav) setActiveExpert(resolvedForNav);
    }
    if (p === 'login' && ctx?.emailHint !== undefined) setLoginEmailHint(ctx.emailHint || '');
    else if (p !== 'login') setLoginEmailHint('');
    if (p === 'signup' && ctx?.emailHint !== undefined) setSignupEmailHint(ctx.emailHint || '');
    else if (p !== 'signup') setSignupEmailHint('');
    // No role default here — nav('signup') with nothing specified means "the
    // visitor hasn't chosen yet", and SignupPage renders its role chooser.
    // Only an explicit ctx.role (e.g. "Join as an Expert") skips that step.
    if (p === 'signup') setSignupRole(ctx?.role || null);
    // Explicit and never inherited from activeExpertId — a signup link only
    // carries a referral if this exact nav() call passed one.
    if (p === 'signup') setSignupExpertId(ctx?.expertId ?? null);
    // Deep link into a dashboard section (profile menu → Affiliate / Settings).
    // Cleared on the way out so returning to the dashboard later lands on
    // Overview rather than silently reopening the last deep-linked section.
    if (p === 'dashboard') setDashboardSection(ctx?.section ?? null);
    else setDashboardSection(null);
    setDashboardTargetUser(p === 'dashboard' ? (ctx?.targetUser ?? null) : null);
    // An existing buyer converting to a seller. OnboardingPage uses this to
    // know it's editing an account that already exists rather than finishing a
    // fresh expert signup.
    if (p === 'onboarding') setBecomingExpert(!!ctx?.becomingExpert);
    if (ctx?.category !== undefined) setActiveCategory(ctx.category);
    else if (p !== 'experts') setActiveCategory(null);
    // The use-case slug rides in ctx.useCase; cleared when navigating anywhere
    // else so a stale slug can't render under the next visit's URL.
    if (p === 'use-case') setActiveUseCase(ctx?.useCase ?? activeUseCase ?? null);
    else setActiveUseCase(null);
    if (ctx?.session !== undefined) setActiveSession(ctx.session);
    else if (p !== 'booking') setActiveSession(null);
    if (ctx?.book !== undefined) setActiveBook(ctx.book);
    else if (p !== 'book-detail') setActiveBook(null);
    // The post object is a head start, the slug is the identity. Both are
    // cleared when leaving the blog so a later visit can't render a stale post
    // under a new expert's header.
    if (ctx?.post !== undefined) { setActivePost(ctx.post); setActivePostSlug(ctx.post?.slug || null); }
    else if (p !== 'blog-post') { setActivePost(null); setActivePostSlug(null); }

    // Give an expert's public profile, a book page and the experts directory
    // real, shareable address-bar paths. Every other page keeps today's
    // behavior (URL left untouched) to avoid disturbing existing back/forward
    // navigation for the rest of the app. Navigating to/from one of these
    // always resets the path (even with no resolvable handle) so the address
    // bar never shows a stale expert's URL.
    // An in-app nav to a profile can ask to focus an offer (ctx.focusOffer is a
    // slug); every other destination clears the highlight.
    const navFocusOffer = p === 'public-profile' ? (ctx?.focusOffer ?? null) : null;
    setFocusOffer(navFocusOffer);

    let urlPath = window.location.href;
    const staticPath = staticRoutePath(p);
    if (staticPath) {
      // A static page has a real, shareable address — without this the policy
      // opened while the address bar still read '/', so the link couldn't be
      // copied and a reload bounced back to whatever the previous page was.
      //
      // ctx.hash deep-links a section (the footer's "Cookie Policy" points at
      // the privacy policy's cookies section). It goes in the URL rather than
      // being passed as a prop so the page scrolls the same way whether it was
      // reached by click or by someone pasting the link.
      urlPath = ctx?.hash ? `${staticPath}#${ctx.hash}` : staticPath;
    } else if (p === 'public-profile') {
      urlPath = resolvedForNav?.handle
        ? '/' + resolvedForNav.handle + (navFocusOffer ? `/${navFocusOffer}` : '')
        : '/';
    } else if (p === 'book-detail') {
      const bookSlug = ctx?.book ? bookSlugOf(ctx.book) : '';
      urlPath = resolvedForNav?.handle && bookSlug ? `/${resolvedForNav.handle}/${bookSlug}` : '/';
    } else if (p === 'blog') {
      urlPath = resolvedForNav?.handle ? `/${resolvedForNav.handle}/blog` : '/';
    } else if (p === 'blog-post') {
      const postSlug = ctx?.post?.slug || activePostSlug || '';
      urlPath = resolvedForNav?.handle && postSlug
        ? `/${resolvedForNav.handle}/blog/${postSlug}`
        : (resolvedForNav?.handle ? `/${resolvedForNav.handle}/blog` : '/');
    } else if (p === 'experts') {
      // Reads ctx.category rather than the activeCategory state, which this
      // same call is still in the middle of setting above.
      urlPath = directoryPath(ctx?.category ?? activeCategory);
    } else if (p === 'use-case') {
      urlPath = useCasePath(ctx?.useCase ?? activeUseCase);
    } else if (['public-profile', 'book-detail', 'blog', 'blog-post', 'experts', 'use-case'].includes(page) || staticRoutePath(page)) {
      // Leaving a page that owns a path — reset, or the address bar keeps
      // showing /privacy while the homepage renders underneath it.
      urlPath = '/';
    }

    window.history.pushState({
      page: p,
      expertId: newExpertId,
      category: ctx?.category ?? activeCategory ?? null,
      useCaseSlug: p === 'use-case' ? (ctx?.useCase ?? activeUseCase ?? null) : null,
      signupRole: p === 'signup' ? (ctx?.role ?? null) : signupRole,
      signupExpertId: p === 'signup' ? (ctx?.expertId ?? null) : signupExpertId,
      dashboardSection: p === 'dashboard' ? (ctx?.section ?? null) : null,
      dashboardTargetUser: p === 'dashboard' ? (ctx?.targetUser ?? null) : null,
      becomingExpert: p === 'onboarding' ? !!ctx?.becomingExpert : false,
      activeSession: p === 'booking' ? (ctx?.session || activeSession) : null,
      activeBook: p === 'book-detail' ? (ctx?.book || activeBook) : null,
      activePostSlug: p === 'blog-post' ? (ctx?.post?.slug || activePostSlug || null) : null,
      focusOffer: navFocusOffer,
    }, '', urlPath);
    setPage(p);
  };

  // A category pill clicked inside the directory. The filter is a refinement of
  // the page rather than a new destination, so this replaces the history entry
  // instead of pushing one — pushing would make the back button walk the
  // visitor through every filter they tried before letting them leave.
  //
  // Also lifts the choice into App state, which is what re-runs the metadata
  // effect below and moves the canonical to the new category URL.
  const onCategoryChange = (category) => {
    const normalized = categoryFromSlug(categorySlug(category)) || null;
    setActiveCategory(normalized);
    window.history.replaceState(
      { ...window.history.state, page: 'experts', category: normalized },
      '',
      directoryPath(normalized),
    );
  };

  const resolvedExpert = activeExpert || experts.find(e => String(e.id) === String(activeExpertId)) || experts[0];

  // Per-page <head> metadata. Centralised here rather than spread across the
  // page components because this is where `page` and the resolved entity
  // already live together — a component setting its own tags would have to be
  // trusted to clear them on the way out, and the one that forgot would leave
  // the previous page's title on screen.
  //
  // Without this every URL on the site shares the single title and description
  // hardcoded in index.html, which is why the expert profiles and book pages —
  // 50 of the 51 URLs in sitemap.xml — were competing as near-duplicates. See
  // src/utils/seo.js.
  useEffect(() => {
    // 'resolving-handle' is a loading state: the expert list hasn't arrived, so
    // the name isn't known yet. The URL is, though — write the canonical now
    // rather than waiting on Firestore, so a crawler that samples the page
    // mid-load still attributes it to the right address. See resolvingMeta.
    if (page === 'resolving-handle') {
      if (pendingPath) applySeo(resolvingMeta(pendingPath.handle, pendingPath.bookSlug));
      return;
    }

    // Guarded on `page` on purpose. resolvedExpert falls back to experts[0]
    // when nothing is selected, so reading it outside these two branches would
    // describe the landing page as whichever expert happens to sort first.
    let meta;
    if (page === 'public-profile') {
      meta = expertMeta(resolvedExpert);
    } else if (page === 'book-detail') {
      meta = bookMeta(activeBook, resolvedExpert, activeBook ? bookSlugOf(activeBook) : '');
    } else if (page === 'blog') {
      meta = blogMeta(resolvedExpert);
    } else if (page === 'blog-post') {
      // activePost is null on a cold load until BlogPostPage fetches it, so
      // this falls back to the blog index's meta for that beat rather than
      // stamping a half-built article card. ogProxy is what a crawler actually
      // reads, and it has the post server-side before it responds.
      meta = blogPostMeta(activePost, resolvedExpert, activePostSlug);
    } else if (page === 'experts') {
      // `experts` feeds the ItemList — the directory's structured data lists
      // the profiles it links to, so it has to see the roster.
      meta = directoryMeta(activeCategory, experts);
    } else if (page === 'privacy') {
      // Indexable, like every static route — fixed address, fixed content.
      // See privacyMeta().
      meta = privacyMeta();
    } else if (page === 'makemoney') {
      meta = makeMoneyMeta();
    } else if (page === 'info') {
      meta = infoMeta();
    } else if (page === 'login') {
      // The one app screen that's indexed. See loginMeta() for why it qualifies
      // and signup doesn't.
      meta = loginMeta();
    } else if (page === 'landingboard') {
      // Also the fallback when a vanity URL matches no expert (see the pending
      // path resolver above), so the canonical here deliberately points at the
      // homepage rather than at the /handle that failed to resolve.
      meta = defaultMeta();
    } else if (page === 'use-case') {
      // Indexable per-audience landing page; an unknown slug falls back to a
      // noindex /use-cases canonical. Title + description live in useCases.js.
      meta = useCaseMeta(useCaseBySlug(activeUseCase), activeUseCase);
    } else {
      meta = noindexMeta(SEO_PAGE_LABELS[page] || 'mindGigs');
    }
    applySeo(meta);
  }, [page, resolvedExpert, activeBook, activePost, activePostSlug, activeCategory, activeUseCase, experts, pendingPath]);

  return (
    <>
      <Notifications notifs={notifs} onDismiss={dismissNotif} />
      <ImpersonationBanner notify={notify} />
      {bookDownloadRef && (
        <BookDownloadModal
          bookRef={bookDownloadRef}
          nav={nav}
          onClose={() => setBookDownloadRef(null)}
        />
      )}
      {page === 'resolving-handle' && <RouteFallback />}
      {/* One boundary around every route rather than one per lazy route: the
          fallback is a full-screen splash, so nesting them would only add ways
          for two to render at once. The eager routes never suspend and pass
          straight through. */}
      <Suspense fallback={<RouteFallback />}>
        {/* The homepage slot ('/', defaultMeta, the 'go home' target everywhere)
            now renders HomeNew. LandingBoard, the original homepage, is kept but
            inactive at /home-classic below — nothing is deleted. */}
        {page === 'landingboard' && <HomeNew nav={nav} onLogin={goToLogin} />}
        {page === 'homenew' && <HomeNew nav={nav} onLogin={goToLogin} />}
        {page === 'classic-home' && <LandingBoard nav={nav} onLogin={goToLogin} experts={experts} />}
        {page === 'about' && <About nav={nav} onLogin={goToLogin} />}
        {page === 'login' && <LoginPage nav={nav} notify={notify} emailHint={loginEmailHint} />}
        {page === 'signup' && <SignupPage nav={nav} notify={notify} role={signupRole} expertId={signupExpertId} emailHint={signupEmailHint} />}
        {page === 'experts' && <ExpertsDirectory nav={nav} notify={notify} onLogin={goToLogin} experts={experts} selectedCategory={activeCategory} onCategoryChange={onCategoryChange} />}
        {page === 'public-profile' && <PublicProfile nav={nav} notify={notify} expert={resolvedExpert} focusOffer={focusOffer} experts={experts} />}
        {page === 'booking' && <BookingFlow nav={nav} notify={notify} expert={resolvedExpert} session={activeSession} />}
        {page === 'book-detail' && <BookDetailPage nav={nav} notify={notify} expert={resolvedExpert} book={activeBook} />}
        {page === 'blog' && <BlogPage nav={nav} notify={notify} expert={resolvedExpert} />}
        {page === 'blog-post' && (
          <BlogPostPage nav={nav} notify={notify} expert={resolvedExpert} post={activePost} slug={activePostSlug} />
        )}
        {page === 'dashboard' && userData && userData.role !== 'admin' && (
          <Dashboard user={userData} nav={nav} logout={logout} notify={notify} initialSection={dashboardSection} targetUser={dashboardTargetUser} />
        )}
        {page === 'admin-dashboard' && userData?.role === 'admin' && <AdminDashboard user={userData} nav={nav} logout={logout} notify={notify} />}
        {page === 'privacy' && <PrivacyPolicy nav={nav} />}
        {page === 'makemoney' && <MakeMoneyPage nav={nav} />}
        {page === 'info' && <InfoPage nav={nav} onLogin={goToLogin} />}
        {page === 'use-case' && <UseCasePage nav={nav} onLogin={goToLogin} slug={activeUseCase} />}
      </Suspense>
    </>
  );
}

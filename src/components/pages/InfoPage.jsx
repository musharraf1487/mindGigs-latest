import React, { useState, useMemo, useEffect, useRef } from 'react';
import { HomeNewNav } from './HomeNew';
import '../../styles/info.css';

/**
 * InfoPage — /info, the mindGigs Help Center.
 *
 * Structure and content are ported from the help-center HTML sample: a searchable
 * hero, role-filtered step-by-step guides, an FAQ accordion, an earnings
 * calculator, quick fixes, a contact section, full article views, and a floating
 * search-powered help assistant. The look is OUR theme — navy (#0E1A2B) + teal
 * (--teal #19b5a6) + Inter/DM Serif Display on a soft-grey/white canvas — not the
 * sample's own palette. All styles are namespaced `info-` (see info.css) because
 * the source used generic class names that would collide with global CSS.
 *
 * Site chrome (the shared HomeNewNav and a site-style footer) replaces the
 * sample's placeholder header/footer, per its own install note.
 */

/* ============ SETTINGS ============ */
const CFG = {
  whatsapp: '447733003930',          // international format, digits only
  email: 'support@mindgigs.com',
  updated: 'December 2026',
};

/* ============ CONTENT: guides ============ */
const GUIDES = [
  {
    id: 'sell', role: 'expert', tag: 'For experts', mins: 6,
    title: 'Create your profile and sell your knowledge',
    summary: 'Five steps from sign up to your first paid session.',
    intro: 'Your experience is the product. mindGigs handles booking, video, payments, and payouts. Your job is a profile that makes the right person say, that is exactly who I need.',
    steps: [
      { t: 'Sign up and claim your page', b: 'Create your free account and claim your handle. Your handle becomes the link you share everywhere: mindgigs.com/yourhandle. Listing costs nothing and there is no lock-in, so you can keep selling anywhere else too. It takes about a minute.' },
      { t: 'Build a profile that sells outcomes', b: 'Add a clear photo, a one-line promise, and the exact problems you solve. Skip the resume. Clients book outcomes, not job titles. "I help first-time authors land an agent" beats "20 years in publishing" every time. Tag your specialties so search can find you.', tip: 'Write your one-liner as the sentence your ideal client would type into search at 2am.' },
      { t: 'Get verified', b: 'Link your LinkedIn and add proof of your track record: published work, talks, results. Our team reviews every profile by hand before it goes live. The verified badge is why clients trust you and pay a fair rate.', path: 'Settings > Expert Profile > Verification' },
      { t: 'Set your price and build your catalog', b: 'Set your session rate. You control it and can change it any time. You keep 70% of every sale, and 77.5% on bookings you refer yourself. Then build out your catalog. One-off calls are the front door. Behind them add monthly subscriptions, workshops, digital products, and your book bundled with a session.', tip: 'Start at a price you are comfortable with. Raise it as your reviews stack up.' },
      { t: 'Connect Stripe and go live', b: 'Connect your Stripe account and publish. Every sale shows in your dashboard. You can request a payout once you reach the $100 minimum. Then drop your mindGigs link in your bio, your newsletter, and your book jacket.', path: 'Settings > Billing > Request Payout' },
    ],
    cta: { label: 'Become an expert', to: 'makemoney' },
  },
  {
    id: 'buy', role: 'client', tag: 'For clients', mins: 4,
    title: 'Book an expert as a client',
    summary: 'Find a verified expert, book a time, and meet face to face. Four steps.',
    intro: 'Skip the search results and the unanswered messages. Talk to someone who has already done the thing you are trying to do.',
    steps: [
      { t: 'Find your expert', b: 'Browse the experts directory. Filter by specialty, read the reviews, and look for the verified badge. Every expert is checked by our team before their profile goes live.' },
      { t: 'Pick a session and a time', b: "Open the expert's profile and pick the session you want. Then choose an open time slot on their calendar." },
      { t: 'Pay securely', b: 'Pay at checkout. All payments run through Stripe, so your card details never touch mindGigs servers. Within a minute you get a confirmation email with your video link and a calendar invite.', tip: 'Got a referral code from a friend or an expert? Enter it at checkout. Your price stays the same. It just gives credit to the person who sent you.' },
      { t: 'Meet face to face', b: 'Click your link at the booked time. The video room opens in your browser on a computer, tablet, or phone. There is nothing to install. Allow your camera and microphone and you are in. If one call is not enough, many experts offer a monthly subscription. You can cancel it any time from your dashboard.' },
    ],
    cta: { label: 'Find an expert', to: 'experts' },
  },
  {
    id: 'affiliate', role: 'affiliate', tag: 'For affiliates', mins: 5,
    title: 'Earn as an affiliate',
    summary: 'Share your code and earn 7.5% on every sale it drives. Onboard an expert and earn for life.',
    intro: 'mindGigs grows through people, not ads. So the marketing budget goes to you. One personal code, no cost to join.',
    steps: [
      { t: 'Get your code', b: 'Every mindGigs account comes with its own six-character code. It is made the moment you sign up. There is no separate affiliate account to open.', path: 'Dashboard > Referrals, or Settings' },
      { t: 'Share your code anywhere', b: "Put it in your newsletter, podcast, community, or bio link. You earn 7.5% each time a buyer enters your code at checkout, whether they book a session, buy a book, or start a subscription. Your code tracks the sale. It does not change the buyer's price.", tip: 'Recommend one expert by name. "Book Sofia\'s manuscript call" works far better than "check out this platform."' },
      { t: 'Onboard experts for lifetime earnings', b: 'When a new expert signs up with your code, they are linked to you for good. You earn 7.5% of every sale they make, to anyone, for as long as they sell. If you onboarded the expert and your code is also used at checkout, you earn both: 15% on that sale.', tip: 'One onboarded expert can out-earn a hundred one-off referrals. An expert selling $3,000 a month earns you $225 a month.' },
      { t: 'Track and get paid', b: 'Your dashboard shows everything in real time: experts you onboarded, code uses, lifetime earnings, one-time earnings, and pending payouts. Request a payout once you reach the $100 minimum.', path: 'Dashboard > Referrals and Affiliate Earnings' },
    ],
    cta: { label: 'Get started', to: 'makemoney' },
  },
  {
    id: 'video', role: 'all', tag: 'Sessions', mins: 3,
    title: 'One-on-one video calls, explained',
    summary: 'How private video sessions work, from booking to follow-up.',
    intro: 'A session is a private video call between one client and one expert. You get the expert\'s full attention for the whole time.',
    steps: [
      { t: 'Booking', b: "The client picks a session on the expert's profile, chooses an open time, and pays. The slot is then held on the expert's calendar." },
      { t: 'The invite', b: 'Both sides get a confirmation email with the video link and a calendar invite, usually within a minute.' },
      { t: 'The room', b: 'The call runs in your browser. No downloads. It works on a computer, tablet, or phone. Click the link, allow your camera and microphone, and you are in.', tip: 'Join two minutes early to test your camera and sound. Use headphones if the room is noisy.' },
      { t: 'Privacy', b: "Everything happens on mindGigs. An expert's email, phone number, and personal meeting links are never shared with clients." },
      { t: 'Follow-ups', b: 'Need more than one call? Many experts offer monthly subscriptions for ongoing access. Need to move a call? Contact support or message the expert through the platform.' },
    ],
  },
  {
    id: 'book', role: 'expert', tag: 'Books', mins: 4,
    title: 'Sell and bundle your book',
    summary: 'Sell your book from your profile, or bundle it with a call so readers can ask you directly.',
    intro: "Your book already earned your readers' trust. mindGigs turns that trust into direct sales and booked calls, with no retailer in the middle.",
    steps: [
      { t: 'List your book on your profile', b: 'Add the book to your catalog like any other offer. Each book gets its own page with a front cover, back cover, full description, and a buy button. The page has its own link you can share anywhere. You keep 70% of every sale.' },
      { t: 'Create the bundle', b: 'Package the book with a follow-up call and set one price for both. Readers get to ask the author, not a forum. This is the best-converting offer authors run.', tip: 'Price the bundle a little below the book and the call bought apart. The discount pays for itself.' },
      { t: 'Put the link where readers finish', b: 'Add your link to the back page of the book, your author bio, your newsletter footer, and your podcast outro. Chapter twelve ends. Your booking page begins.' },
      { t: 'Stack follow-on offers', b: 'Add an author Q&A subscription for readers who want you every month. Add a manuscript review call for the writers among your readers. The book is the front door. Your catalog is the house.' },
    ],
    cta: { label: 'Start selling', to: 'makemoney' },
  },
  {
    id: 'brief', role: 'all', tag: 'The Brief', mins: 2,
    title: 'Get the most from the Brief',
    summary: 'What our free weekly newsletter covers and how to get it.',
    intro: 'The Brief is the free mindGigs newsletter. It takes about three minutes to read. One idea worth stealing, every week.',
    steps: [
      { t: 'One expert insight', b: 'The sharpest idea an expert shared on the platform that week, drawn from real session themes.' },
      { t: 'Three new brilliant minds', b: 'Three newly verified experts, hand-picked, with what they do and what their first offer costs. Readers often book them before their calendars fill up.' },
      { t: 'One money-making tactic', b: 'For experts and creators: one clear way to turn knowledge into income. Think pricing tests, bundle ideas, and catalog moves that worked for other experts that month.' },
      { t: 'When it lands and how to get it', b: 'It arrives on Thursday mornings and goes to 12,400 readers. Subscribe free on the Newsletter page. One click to join, one click to leave. No spam, and we never sell your address.' },
    ],
  },
];

/* ============ CONTENT: FAQs ============ */
const FAQS = [
  // General
  ['general', 'What is mindGigs?', 'mindGigs is an online platform where experts sell their knowledge straight to clients. They do it through one-on-one video sessions, monthly subscriptions, digital products, and books. Experts keep 70% of every sale.'],
  ['general', 'Who can use mindGigs?', 'Anyone. Experts join to sell their knowledge. Clients join to book sessions and buy products. Affiliates join to earn commission by bringing experts and buyers to the platform.'],
  ['general', 'Does it cost anything to create an account?', 'No. Signing up is free, and listing your expertise is free. There are no hidden fees and no lock-in. Experts keep 70% of each sale.'],
  ['general', 'Is my payment information safe?', 'Yes. All payments are processed through Stripe, the same payment company used by thousands of major businesses. Your card details never touch mindGigs servers.'],
  ['general', 'What countries are supported?', 'mindGigs works worldwide. Any expert or client with an internet connection and a supported payment method can use it.'],
  ['general', 'Is my data private?', 'Yes. mindGigs uses secure sign-in through Firebase and encrypted payments through Stripe. Your personal data is never sold or shared with third parties.'],
  ['general', 'How do I reach support?', 'Message us on WhatsApp at +44 7733 003930 for the fastest reply. You can also email support@mindgigs.com with a description of the issue. We reply to email within 24 hours.'],
  // Experts
  ['expert', 'How much do I keep from each sale?', 'You keep 70% of every sale: sessions, subscriptions, digital products, and books. If the buyer came through your own referral link, you earn an extra 7.5%, for a total of 77.5%.'],
  ['expert', 'How do I set up my profile?', 'Sign up free and claim your handle. Add a photo, a one-line promise, and the problems you solve. Apply for verification, set your prices, add your offers, then connect Stripe and publish. The full guide walks you through each step.', 'sell'],
  ['expert', 'What can I sell on mindGigs?', 'One-on-one video sessions, monthly subscriptions, digital products like templates, guides, and courses, books, and custom offers like workshops or group programs.'],
  ['expert', 'Do clients get my personal contact details?', 'No. All messages and sessions happen on the platform. Your email, phone number, and personal meeting links are never shared with clients.'],
  ['expert', 'How does my referral link work?', 'Your profile URL (mindgigs.com/yourhandle) is also your referral link. When someone signs up after visiting your profile, they are tagged to you for good. You earn 7.5% on every purchase they ever make on mindGigs, even when they buy from other experts.'],
  ['expert', 'Can I use my handle as a coupon code?', 'Yes. Clients can enter your handle at checkout as a coupon code. You earn 7.5% on that purchase. If it is your own product, you get 70% plus 7.5%, for a total of 77.5%.'],
  ['expert', 'Can I sell my book on mindGigs?', 'Yes. Each book gets its own page with a front cover, back cover, full description, and a buy button. The page has its own link you can post anywhere.', 'book'],
  ['expert', 'When do I get paid?', 'Your earnings update the moment a payment clears. You can request a payout from your dashboard once you reach the $100 minimum. Payouts are processed within two business days.'],
  ['expert', 'Can I also be an affiliate?', 'You already are one. Every expert earns referral commission through their profile link. There is no separate affiliate account to create or log into.'],
  // Clients
  ['client', 'How do I book a session with an expert?', 'Browse the experts directory, open a profile, pick a session, choose an open time slot on their calendar, and pay. You get a confirmation email with your video link and a calendar invite within a minute.', 'buy'],
  ['client', 'Do I need to install any software for the video call?', 'No. The session opens in your browser on any device: computer, tablet, or phone. Click the link, allow your camera and microphone, and you are in.', 'video'],
  ['client', 'What if I need to reschedule?', 'Contact support or message the expert through the platform. We understand that plans change.'],
  ['client', 'Can I subscribe to an expert for ongoing access?', 'Yes. Many experts offer monthly subscriptions that give you regular access, such as weekly calls, group access, or ongoing mentoring. You can cancel any time from your dashboard.'],
  ['client', 'What is a referral code and should I use one?', 'If an expert or a friend gave you a referral code, enter it at checkout. It costs you nothing extra. The price stays exactly the same. It simply supports the person who sent you.'],
  ['client', 'Is there a refund policy?', 'Refund policies can vary by expert and offer. If you have a problem with a booking or purchase, contact support and we will work to fix it fairly.'],
  // Affiliates
  ['affiliate', 'What is the mindGigs affiliate program?', 'Every account can refer others. You get your own coupon code the moment you sign up. You earn 7.5% commission by onboarding experts and by sharing your code with buyers. The expert onboarding commission is for life. You earn on every sale they ever make.', 'affiliate'],
  ['affiliate', 'Do I need a separate affiliate account?', 'No. Your normal mindGigs account already includes your code and your referral dashboard. There is nothing extra to open or log into.'],
  ['affiliate', 'How do I earn lifetime commissions?', 'When a new expert signs up using your coupon code, they are linked to you for good. Every time that expert makes a sale, to anyone, of any product, for any amount, you earn 7.5%. This never expires.'],
  ['affiliate', 'How do one-time coupon commissions work?', 'When a buyer enters your coupon code at checkout, you earn 7.5% of that one purchase. This is separate from the lifetime onboarding commission.'],
  ['affiliate', 'Can I earn both lifetime and one-time commissions on the same sale?', 'Yes. If you onboarded the expert and your coupon code is also used at checkout on their product, you earn 7.5% for onboarding plus 7.5% for promotion. That is 15% on that sale.'],
  ['affiliate', 'How much can I realistically earn?', 'It depends on how many experts you onboard and how much they sell. One expert doing $3,000 a month in sales earns you $225 a month. That is $2,700 a year from one expert. Onboard ten active experts like that and you could earn $27,000 a year.'],
  ['affiliate', 'How do I get my coupon code?', 'Your code is made automatically when you create your account. It shows in your dashboard right away, under Referrals and in Settings. It is a six-character code you can share anywhere.'],
  ['affiliate', 'How do I track my earnings?', 'The Referrals and Affiliate Earnings tabs in your dashboard show everything in real time: experts you onboarded, coupon uses, lifetime earnings, one-time earnings, and pending payouts.'],
  ['affiliate', 'When and how do I get paid as an affiliate?', 'Request a payout from your dashboard once you reach the $100 minimum. Payouts are processed within two business days and sent to your bank.'],
].map((f, i) => ({ id: i, role: f[0], q: f[1], a: f[2], guide: f[3] }));

const ROLES = [['all', 'Everyone'], ['expert', 'Experts'], ['client', 'Clients'], ['affiliate', 'Affiliates']];
const GROUPS = [['general', 'General'], ['expert', 'For experts'], ['client', 'For clients'], ['affiliate', 'For affiliates']];
const POPULAR = ['When do I get paid?', 'How much do I keep?', 'How do I book a session?', 'Is there a refund policy?', 'How do I get my code?'];

/* ============ Helpers ============ */
const wa = (text) => 'https://wa.me/' + CFG.whatsapp + '?text=' + encodeURIComponent(text);
const track = (event, data) => { try { (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: 'help_' + event }, data)); } catch (e) { /* ignore */ } };

/* ============ Search engine (also powers the chat) ============ */
const STOP = new Set('a an the is are am i my me we you your do does did can could how what when where why who which to of in on for with and or it its this that be as at by from if will would should there any have has get got need want about into out up so not im mindgigs please tell much become start work works thing'.split(' '));
const SYN = {
  paid: 'payout', pay: 'payout', payouts: 'payout', withdraw: 'payout', withdrawal: 'payout', cash: 'payout', payments: 'payment', card: 'payment', stripe: 'payment', money: 'earn', earnings: 'earn', earning: 'earn', income: 'earn', make: 'earn',
  fee: 'keep', fees: 'keep', cut: 'keep', percent: 'keep', percentage: 'keep', share: 'keep', takes: 'keep', take: 'keep',
  commissions: 'commission', affiliates: 'affiliate', referrals: 'referral', refer: 'referral', coupon: 'code', codes: 'code',
  refunds: 'refund', cancel: 'refund', cancellation: 'refund', moneyback: 'refund',
  rescheduling: 'reschedule', postpone: 'reschedule', move: 'reschedule',
  camera: 'video', mic: 'video', microphone: 'video', zoom: 'video', call: 'session', calls: 'session', sessions: 'session', meeting: 'session',
  booking: 'book', bookings: 'book', booked: 'book', books: 'bookitem',
  cost: 'price', costs: 'price', pricing: 'price', rate: 'price', rates: 'price', charge: 'price', free: 'price',
  signup: 'sign', register: 'sign', join: 'sign', account: 'sign',
  secure: 'safe', security: 'safe', privacy: 'private', data: 'private',
  country: 'countries', worldwide: 'countries', pakistan: 'countries', uk: 'countries', usa: 'countries',
  human: 'support', agent: 'support', contact: 'support', help: 'support', bug: 'support',
  verify: 'verified', verification: 'verified', newsletter: 'brief', profile: 'profile', subscription: 'subscribe', subscriptions: 'subscribe', monthly: 'subscribe',
};
const PHRASES = [
  [/money back|my money returned/g, 'refund'],
  [/get(ting)? paid|cash out/g, 'payout'],
  [/(change|move|shift)( my| the)? (time|slot|booking|session|call|date)/g, 'reschedule'],
  [/not working|won'?t (start|open|load|work)|doesn'?t work|can'?t (see|hear|join)/g, 'video problem fix'],
  [/(no|didn'?t get|did not get|missing|never got)( my| the| a)? (confirmation |booking )?(email|invite)/g, 'confirmation email missing fix'],
];
const toks = (s) => (PHRASES.reduce((x, [re, to]) => x.replace(re, ' ' + to + ' '), s.toLowerCase()).replace(/[^a-z0-9% ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => {
  if (SYN[w]) return SYN[w];
  if (w.length > 4) w = w.replace(/(ing|ed|es|s)$/, '');
  return SYN[w] || w;
}));

const DOCS = [];
FAQS.forEach((f) => DOCS.push({ kind: 'faq', ref: f.id, title: f.q, text: f.a, label: 'FAQ' }));
GUIDES.forEach((g) => {
  DOCS.push({ kind: 'guide', ref: g.id, title: g.title, text: g.summary + ' ' + g.intro, label: 'Guide' });
  g.steps.forEach((s, i) => DOCS.push({ kind: 'guide', ref: g.id, step: i, title: g.title + ': ' + s.t, text: s.b + ' ' + (s.tip || ''), label: 'Guide step' }));
});
DOCS.push({ kind: 'anchor', ref: 'info-fixes', title: 'Quick fix: my video call will not start', label: 'Quick fix', text: 'Video problem fix. Open the session link from your confirmation email or calendar invite. Allow the camera and microphone when your browser asks. Still blank? Reload the page or try another browser. Close other apps that use your camera. On weak Wi-Fi, move closer to the router or switch to mobile data.' });
DOCS.push({ kind: 'anchor', ref: 'info-fixes', title: 'Quick fix: confirmation email missing', label: 'Quick fix', text: 'Confirmation email missing fix. Wait one minute. Check your spam and promotions folders. Check you used the same email as your mindGigs account. Look in your dashboard for the booking. Still missing? Message us on WhatsApp with your booking details.' });

const DF = {};
DOCS.forEach((d) => { d.tt = new Set(toks(d.title)); d.bt = new Set(toks(d.text)); new Set([...d.tt, ...d.bt]).forEach((t) => { DF[t] = (DF[t] || 0) + 1; }); });
const idf = (t) => Math.log(1 + DOCS.length / (1 + (DF[t] || 0)));
function find(query, limit = 5) {
  const q = [...new Set(toks(query))];
  if (!q.length) return [];
  const total = q.reduce((s, t) => s + idf(t), 0);
  return DOCS.map((d) => {
    let hit = 0, bonus = 0;
    q.forEach((t) => { const w = idf(t); if (d.tt.has(t)) { hit += w; bonus += w; } else if (d.bt.has(t)) hit += w; });
    return { d, cover: hit / total, score: (hit + bonus * 0.8) / total + (d.kind === 'faq' ? 0.05 : 0) };
  }).filter((r) => r.cover > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

/* Icons */
const SearchIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
const WaIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.1A8.5 8.5 0 1 1 21 11.5Z" /></svg>
);
const ChatIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5Z" /><path d="M8 9h8M8 12h5" /></svg>
);

/* ============ Helpful bar (per article) ============ */
function HelpfulBar({ title }) {
  const [state, setState] = useState(null); // null | 'yes' | 'no'
  if (state === 'yes') return <div className="info-helpful"><b>Thanks. Glad it helped.</b></div>;
  if (state === 'no') {
    return (
      <div className="info-helpful">
        <b>Sorry about that. Tell us what was missing:</b>
        <a className="info-btn info-btn-wa" href={wa('Hi mindGigs, the guide "' + title + '" did not answer my question. I need help with: ')} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
      </div>
    );
  }
  return (
    <div className="info-helpful">
      <b>Was this helpful?</b>
      <button className="info-btn" onClick={() => { track('helpful_yes', { title }); setState('yes'); }}>Yes</button>
      <button className="info-btn" onClick={() => { track('helpful_no', { title }); setState('no'); }}>No</button>
    </div>
  );
}

/* ============ Main page ============ */
export function InfoPage({ nav, onLogin }) {
  const [role, setRole] = useState('all');
  const [openFaqs, setOpenFaqs] = useState(() => new Set());
  const [flashFaq, setFlashFaq] = useState(null);
  const [article, setArticle] = useState(null);       // { id, step } | null
  const [query, setQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [calcMode, setCalcMode] = useState('exp');
  const [f1, setF1] = useState(120);
  const [f2, setF2] = useState(8);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const greetedRef = useRef(false);
  const msgsEndRef = useRef(null);

  /* Navigate to a CTA destination via the app router. */
  const go = (to) => nav(to);

  /* FAQ structured data for SEO — injected into <head>, removed on unmount. */
  useEffect(() => {
    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
    document.head.appendChild(s);
    return () => { document.head.removeChild(s); };
  }, []);

  /* Scroll to top when an article opens or changes. */
  useEffect(() => {
    if (!article) return;
    const t = article.step ? document.getElementById('info-step-' + article.step) : null;
    if (t) t.scrollIntoView();
    else window.scrollTo({ top: 0 });
  }, [article]);

  /* Keep the chat scrolled to the newest message. */
  useEffect(() => { if (chatOpen) msgsEndRef.current?.scrollIntoView(); }, [messages, chatOpen]);

  /* Escape closes the chat. */
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && chatOpen) setChatOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [chatOpen]);

  const searchHits = useMemo(() => {
    if (query.trim().length < 2) return null;
    return find(query, 6).filter((r) => r.cover >= 0.34);
  }, [query]);

  /* ── Open a FAQ (expand, scroll, flash) ── */
  function openFaq(id) {
    setArticle(null);
    const f = FAQS[id];
    if (role !== 'all' && f.role !== 'general' && f.role !== role) setRole('all');
    setOpenFaqs((prev) => { const n = new Set(prev); n.add(id); return n; });
    setShowResults(false);
    // Defer scroll until the row is rendered/visible.
    setTimeout(() => {
      const box = document.getElementById('info-faq-' + id);
      if (box) box.scrollIntoView({ block: 'center' });
      setFlashFaq(id);
      setTimeout(() => setFlashFaq((cur) => (cur === id ? null : cur)), 1800);
    }, 40);
  }

  function toggleFaq(id) {
    setOpenFaqs((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else { n.add(id); track('faq_open', { question: FAQS[id].q }); }
      return n;
    });
  }

  function openDoc(d) {
    if (d.kind === 'faq') openFaq(d.ref);
    else if (d.kind === 'anchor') {
      setArticle(null);
      setShowResults(false);
      setTimeout(() => { document.getElementById(d.ref)?.scrollIntoView(); }, 40);
    } else {
      setArticle({ id: d.ref, step: d.step != null ? d.step + 1 : null });
      setShowResults(false);
    }
  }

  function openGuide(id, step = null) {
    setArticle({ id, step });
  }

  /* ── Calculator ── */
  function switchCalc(m) {
    setCalcMode(m);
    if (m === 'exp') { setF1(120); setF2(8); }
    else { setF1(3); setF2(3000); }
  }
  const a = Math.max(0, +f1 || 0);
  const b = Math.max(0, +f2 || 0);
  const calcCells = calcMode === 'exp'
    ? [
      [money(a * b), 'Total sales each month'],
      [money(a * b * 0.7), 'You keep each month (70%)'],
      [money(a * b * 0.775), 'If buyers come through your own link (77.5%)'],
      [money(a * b * 0.7 * 12), 'You keep each year (70%)'],
    ]
    : [
      [money(a * b), 'Sales by your experts each month'],
      [money(a * b * 0.075), 'You earn each month (7.5%)'],
      [money(a * b * 0.075 * 12), 'You earn each year'],
    ];

  /* ── Chat assistant ── */
  function pushMsg(msg) { setMessages((prev) => [...prev, msg]); }

  function openChat() {
    setChatOpen(true);
    if (!greetedRef.current) {
      greetedRef.current = true;
      pushMsg({ who: 'bot', text: 'Hi! I am the mindGigs help assistant. Ask me anything about booking, selling, payouts, or the affiliate program.', quick: ['When do I get paid?', 'How do I book a session?', 'How much do I keep?', 'Talk to a person'] });
    }
    track('chat_open', {});
  }

  function answerFrom(r, q, sure) {
    const d = r.d;
    const msg = { who: 'bot', text: d.text.trim(), title: d.title, note: !sure, actions: [] };
    if (d.kind === 'guide') msg.actions.push({ type: 'guide', id: d.ref, label: 'Open the guide' });
    else if (d.kind === 'faq' && FAQS[d.ref].guide) msg.actions.push({ type: 'guide', id: FAQS[d.ref].guide, label: 'Open the full guide' });
    msg.actions.push({ type: 'wa', q, label: 'Not what I needed? WhatsApp us' });
    pushMsg(msg);
  }

  function ask(raw) {
    const q = (raw || '').trim();
    if (!q) return;
    pushMsg({ who: 'me', text: q });
    track('chat_question', { question: q });
    const low = q.toLowerCase();
    if (/^(hi|hello|hey|salam|assalam|good (morning|afternoon|evening))\b/.test(low) && low.split(' ').length < 4) {
      pushMsg({ who: 'bot', text: 'Hello! What can I help you with?', quick: ['I want to sell my knowledge', 'I want to book an expert', 'I want to earn as an affiliate'] });
      return;
    }
    if (/^(thanks|thank you|ok thanks|great|perfect)\b/.test(low)) {
      pushMsg({ who: 'bot', text: 'You are welcome. Ask me anything else, any time.' });
      return;
    }
    if (/(talk|speak|chat).*(person|human|someone|agent|team)|whatsapp|real person|call me/.test(low)) {
      pushMsg({ who: 'bot', text: 'Sure. Tap below to message our team on WhatsApp at +44 7733 003930.', actions: [{ type: 'wa', q: '', label: 'Open WhatsApp' }] });
      return;
    }
    const hits = find(q, 3);
    const best = hits[0];
    if (best && best.cover >= 0.5) return answerFrom(best, q, true);
    if (best && best.cover >= 0.3) return answerFrom(best, q, false);
    track('chat_no_answer', { question: q });
    pushMsg({ who: 'bot', text: 'I do not have a good answer for that one. Send it to our team on WhatsApp and a person will reply.', actions: [{ type: 'wa', q, label: 'Send my question on WhatsApp' }] });
  }

  const visibleGuides = GUIDES.filter((g) => role === 'all' || g.role === role || g.role === 'all');
  const visibleGroups = GROUPS.filter(([id]) => role === 'all' || id === 'general' || id === role);
  const articleGuide = article ? GUIDES.find((g) => g.id === article.id) : null;
  const articleIdx = article ? GUIDES.findIndex((g) => g.id === article.id) : -1;

  return (
    <div className="info-root">
      <HomeNewNav
        nav={nav}
        onLogin={onLogin}
        onSection={(id) => nav('homenew', { hash: id })}
        onBrand={() => nav('homenew')}
      />

      <main className="info-main">
        {/* ── HOME VIEW ── */}
        {!article && (
          <div>
            {/* Hero + search */}
            <header className="info-hero">
              <div className="info-wrap">
                <div className="info-eyebrow">Help Center</div>
                <h1 className="info-h1">How can we <em>help?</em></h1>
                <p className="info-sub">Search the guides and FAQs, ask the help assistant, or message a real person on WhatsApp.</p>
                <div className="info-search" role="search">
                  <SearchIcon />
                  <label className="info-sr" htmlFor="info-q">Search help</label>
                  <input
                    id="info-q"
                    type="search"
                    placeholder="Try: when do I get paid"
                    autoComplete="off"
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setShowResults(true); }}
                    onFocus={() => setShowResults(true)}
                  />
                </div>
                {showResults && searchHits && (
                  <div className="info-results" aria-live="polite">
                    {searchHits.length === 0 ? (
                      <div className="info-nores">
                        <p style={{ margin: '0 0 10px' }}>We could not find that. Ask us on WhatsApp and a person will answer.</p>
                        <a className="info-btn info-btn-wa" href={wa('Hi mindGigs, I have a question: ' + query)} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
                      </div>
                    ) : (
                      searchHits.map((r, i) => (
                        <button key={i} className="info-res" onClick={() => { openDoc(r.d); track('search_click', { query, title: r.d.title }); }}>
                          <small>{r.d.label}</small>
                          <b>{r.d.title}</b>
                          <span>{r.d.text.slice(0, 110)}…</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                <div className="info-chips" aria-label="Popular questions">
                  {POPULAR.map((p) => (
                    <button key={p} className="info-chip" onClick={() => { setQuery(p); setShowResults(true); document.getElementById('info-q')?.focus(); }}>{p}</button>
                  ))}
                </div>
              </div>
            </header>

            {/* Guides */}
            <section className="info-section info-wrap" id="info-guides">
              <h2 className="info-h2">Step-by-step guides</h2>
              <p className="info-subhead">Pick who you are and we will show what fits.</p>
              <div className="info-roles" role="group" aria-label="Show help for">
                {ROLES.map(([id, name]) => (
                  <button key={id} className="info-role" aria-pressed={String(id === role)} onClick={() => setRole(id)}>{name}</button>
                ))}
              </div>
              <div className="info-grid">
                {visibleGuides.map((g) => (
                  <button key={g.id} className="info-card" onClick={() => openGuide(g.id)}>
                    <span className="info-tag">{g.tag} · {g.mins} min read</span>
                    <h3>{g.title}</h3>
                    <p>{g.summary}</p>
                    <span className="info-go">Read the guide →</span>
                  </button>
                ))}
              </div>
            </section>

            {/* FAQs */}
            <section className="info-section info-wrap" id="info-faqs">
              <h2 className="info-h2">Frequently asked questions</h2>
              <p className="info-subhead">Short answers to the things people ask most.</p>
              <div>
                {visibleGroups.map(([gid, gname]) => (
                  <div className="info-faq-group" key={gid}>
                    <h3>{gname}</h3>
                    {FAQS.filter((f) => f.role === gid).map((f) => {
                      const open = openFaqs.has(f.id);
                      return (
                        <div className={'info-faq' + (flashFaq === f.id ? ' flash' : '')} id={'info-faq-' + f.id} key={f.id}>
                          <button aria-expanded={String(open)} onClick={() => toggleFaq(f.id)}>
                            <span>{f.q}</span>
                            <i aria-hidden="true">+</i>
                          </button>
                          {open && (
                            <div className="info-ans">
                              <p style={{ margin: 0 }}>{f.a}</p>
                              {f.guide && (
                                <p style={{ margin: '8px 0 0' }}>
                                  <button className="info-link-btn" onClick={() => openGuide(f.guide)}>Read the full guide →</button>
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>

            {/* Calculator */}
            <section className="info-section info-wrap" id="info-calculator">
              <div className="info-calc">
                <h2 className="info-h2">Earnings calculator</h2>
                <p className="info-subhead">See what you could take home.</p>
                <div className="info-calc-tabs" role="group" aria-label="Calculator type">
                  <button aria-pressed={String(calcMode === 'exp')} onClick={() => switchCalc('exp')}>I am an expert</button>
                  <button aria-pressed={String(calcMode === 'aff')} onClick={() => switchCalc('aff')}>I am an affiliate</button>
                </div>
                <div className="info-fields">
                  <label>
                    <span>{calcMode === 'exp' ? 'Price per session ($)' : 'Experts you onboard'}</span>
                    <input type="number" min="0" inputMode="decimal" value={f1} onChange={(e) => setF1(e.target.value)} />
                  </label>
                  <label>
                    <span>{calcMode === 'exp' ? 'Sessions per month' : 'Monthly sales per expert ($)'}</span>
                    <input type="number" min="0" inputMode="decimal" value={f2} onChange={(e) => setF2(e.target.value)} />
                  </label>
                </div>
                <div className="info-out">
                  {calcCells.map(([v, t], i) => (
                    <div key={i}><b>{v}</b><span>{t}</span></div>
                  ))}
                </div>
                <p className="info-fine">Estimates only, before taxes. Experts keep 70% of each sale, or 77.5% when the buyer came through their own referral. Affiliates earn 7.5%.</p>
              </div>
            </section>

            {/* Quick fixes */}
            <section className="info-section info-wrap" id="info-fixes">
              <h2 className="info-h2">Quick fixes</h2>
              <p className="info-subhead">Try these before you contact us.</p>
              <div className="info-two">
                <div className="info-box">
                  <h3>My video call will not start</h3>
                  <ol>
                    <li>Open the session link from your confirmation email or calendar invite.</li>
                    <li>When your browser asks, allow the camera and microphone.</li>
                    <li>Still blank? Reload the page, or open the link in another browser.</li>
                    <li>Close other apps that use your camera, like Zoom or Teams.</li>
                    <li>On weak Wi-Fi, move closer to the router or switch to mobile data.</li>
                  </ol>
                </div>
                <div className="info-box">
                  <h3>I did not get my confirmation email</h3>
                  <ol>
                    <li>Wait one minute. It usually lands within a minute of paying.</li>
                    <li>Check your spam and promotions folders.</li>
                    <li>Check you used the same email as your mindGigs account.</li>
                    <li>Look in your dashboard for the booking.</li>
                    <li>Still missing? Message us on WhatsApp with your booking details.</li>
                  </ol>
                </div>
                <div className="info-box">
                  <h3>Words we use</h3>
                  <dl>
                    <dt>Handle</dt><dd>Your unique name on mindGigs. It forms your profile link.</dd>
                    <dt>Referral link</dt><dd>Your profile link. People who sign up after visiting it are tagged to you.</dd>
                    <dt>Coupon code</dt><dd>A code buyers enter at checkout so you get credit. It tracks the sale. It does not change the price.</dd>
                    <dt>Bundle</dt><dd>Two offers sold at one price, like a book plus a follow-up call.</dd>
                    <dt>Verified</dt><dd>The badge an expert gets after our team checks their track record.</dd>
                    <dt>The Brief</dt><dd>Our free weekly newsletter.</dd>
                  </dl>
                </div>
              </div>
            </section>

            {/* Contact */}
            <section className="info-section info-wrap info-contact" id="info-contact">
              <h2 className="info-h2">Still stuck? Talk to us</h2>
              <p className="info-subhead">A real person will reply.</p>
              <div className="info-grid">
                <div className="info-card info-card-static">
                  <span className="info-tag">Fastest</span>
                  <h3>WhatsApp</h3>
                  <p>Send us your question on WhatsApp at +44 7733 003930.</p>
                  <a className="info-btn info-btn-wa" href={wa('Hi mindGigs, I have a question:')} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
                </div>
                <div className="info-card info-card-static">
                  <span className="info-tag">Reply within 24 hours</span>
                  <h3>Email</h3>
                  <p>Found a bug or have a feature idea? Tell us what happened.</p>
                  <a className="info-btn" href={'mailto:' + CFG.email}>{CFG.email}</a>
                </div>
                <div className="info-card info-card-static">
                  <span className="info-tag">Instant</span>
                  <h3>Help assistant</h3>
                  <p>Ask a question in your own words and get an answer from our guides.</p>
                  <button className="info-btn info-btn-navy" onClick={openChat}>Ask the assistant</button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ── ARTICLE VIEW ── */}
        {article && articleGuide && (
          <div className="info-wrap">
            <article className="info-article">
              <button className="info-back" onClick={() => setArticle(null)}>← All help</button>
              <div className="info-tag">{articleGuide.tag}</div>
              <h2>{articleGuide.title}</h2>
              <div className="info-meta">{articleGuide.mins} min read · Updated {CFG.updated}</div>
              <p>{articleGuide.intro}</p>
              <div className="info-toc">
                <b>In this guide</b>
                <ol>
                  {articleGuide.steps.map((s, n) => (
                    <li key={n}><button className="info-link-btn" onClick={() => setArticle({ id: articleGuide.id, step: n + 1 })}>{s.t}</button></li>
                  ))}
                </ol>
              </div>
              {articleGuide.steps.map((s, n) => (
                <div className="info-step" id={'info-step-' + (n + 1)} key={n}>
                  <div className="info-num-badge">{n + 1}</div>
                  <div>
                    <h3>{s.t}</h3>
                    <p>{s.b}</p>
                    {s.tip && <div className="info-tip"><b>Pro tip: </b>{s.tip}</div>}
                    {s.path && <span className="info-path">Where: {s.path}</span>}
                  </div>
                </div>
              ))}
              {articleGuide.cta && (
                <p><button className="info-btn info-btn-teal" onClick={() => go(articleGuide.cta.to)}>{articleGuide.cta.label} →</button></p>
              )}
              <HelpfulBar title={articleGuide.title} />
              <div className="info-pn">
                {GUIDES[articleIdx - 1] && (
                  <button className="info-btn" onClick={() => setArticle({ id: GUIDES[articleIdx - 1].id, step: null })}>← {GUIDES[articleIdx - 1].title}</button>
                )}
                {GUIDES[articleIdx + 1] && (
                  <button className="info-btn" onClick={() => setArticle({ id: GUIDES[articleIdx + 1].id, step: null })}>{GUIDES[articleIdx + 1].title} →</button>
                )}
              </div>
            </article>
          </div>
        )}
      </main>

      {/* ── Footer (site style) ── */}
      <footer className="info-footer">
        <div className="info-wrap info-footer-inner">
          <div>© {new Date().getFullYear()} mindGigs. Humans as a Service.</div>
          <div className="info-footer-links">
            <button className="info-footer-link" onClick={() => nav('experts')}>Experts</button>
            <button className="info-footer-link" onClick={() => nav('makemoney')}>Make Money</button>
            <button className="info-footer-link" onClick={() => nav('privacy')}>Privacy</button>
          </div>
        </div>
      </footer>

      {/* ── Floating help buttons ── */}
      {!chatOpen && (
        <div className="info-fabs">
          <a className="info-fab info-fab-wa" href={wa('Hi mindGigs, I have a question:')} target="_blank" rel="noopener noreferrer" aria-label="Message us on WhatsApp">
            <WaIcon /><span className="info-fab-lbl">WhatsApp</span>
          </a>
          <button className="info-fab info-fab-chat" onClick={openChat} aria-label="Open the help assistant">
            <ChatIcon /><span className="info-fab-lbl">Ask a question</span>
          </button>
        </div>
      )}

      {/* ── Chat panel ── */}
      {chatOpen && (
        <div className="info-panel" role="dialog" aria-label="mindGigs help assistant">
          <div className="info-p-head">
            <div><b>mindGigs Help</b><small>Answers from our guides. WhatsApp for a person.</small></div>
            <button onClick={() => setChatOpen(false)} aria-label="Close chat">×</button>
          </div>
          <div className="info-msgs" aria-live="polite">
            {messages.map((m, i) => (
              <div className={'info-m ' + m.who} key={i}>
                {m.note && <><span>I am not fully sure, but this is the closest answer I found:</span><br /></>}
                {m.title && <b className="info-m-t">{m.title}</b>}
                <span>{m.text}</span>
                {(m.quick || m.actions) && (
                  <div className="info-acts">
                    {m.quick && m.quick.map((t) => (
                      <button key={t} onClick={() => ask(t)}>{t}</button>
                    ))}
                    {m.actions && m.actions.map((act, j) => {
                      if (act.type === 'wa') return <a key={j} className="wa" href={wa('Hi mindGigs, I have a question: ' + act.q)} target="_blank" rel="noopener noreferrer" onClick={() => track('chat_handoff', { question: act.q })}>{act.label}</a>;
                      if (act.type === 'guide') return <button key={j} onClick={() => { openGuide(act.id); if (window.innerWidth < 521) setChatOpen(false); }}>{act.label}</button>;
                      return null;
                    })}
                  </div>
                )}
              </div>
            ))}
            <div ref={msgsEndRef} />
          </div>
          <form className="info-p-form" onSubmit={(e) => { e.preventDefault(); const inp = e.target.elements['info-chatin']; ask(inp.value); inp.value = ''; }}>
            <label className="info-sr" htmlFor="info-chatin">Type your question</label>
            <input id="info-chatin" name="info-chatin" placeholder="Type your question" autoComplete="off" maxLength={400} />
            <button type="submit">Send</button>
          </form>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, Check } from 'lucide-react';

import { useAuth } from '../../context/AuthContext';
import '../../styles/makemoney.css';

/**
 * /makemoney — the two ways to earn on mindGigs: become an affiliate (7.5%) or
 * sell your knowledge (keep at least 70%). Plus two copy-and-paste guides.
 *
 * A static marketing page: fixed address, no Firestore read, nothing resolved
 * before it can render. Routed through STATIC_ROUTES in App.jsx alongside
 * /privacy, and reserved in RESERVED_HANDLES so no expert can claim the word as
 * a vanity URL and shadow it.
 *
 * ── Theme, not the draft's palette ──────────────────────────────────────────
 * The content/structure came from a standalone HTML draft that used a green /
 * amber palette on light+dark. This page keeps mindGigs' own theme instead:
 * white ground, Inter headings, and the two earning paths colour-coded with the
 * site palette — teal (--teal) for the affiliate path, amber (--gold) for the
 * seller path. Each path sets `--mm-c` / `--mm-soft` on its wrapper so every
 * card, pill, number and rule inside picks up the right accent.
 *
 * The in-page navbar is deliberately the site's own mm-topbar, NOT the draft's
 * logo+links bar.
 *
 * ── If you change a number here, change it in the product too ────────────────
 * The 70/30 split, the 7.5% affiliate rate and the $100 payout minimum are
 * stated as fact. They are enforced in functions/index.js
 * (processCommissionSplit). This page is the public promise; that is the code.
 */

const SELLER_SHARE = '70%';
const AFFILIATE_RATE = '7.5%';

/* ── Affiliate path data ─────────────────────────────────────────────────── */

const TWO_WAYS_TO_EARN = [
  {
    n: '1',
    title: 'Bring a seller',
    body: 'Know an author, coach, consultant or speaker? Bring them to mindGigs. You earn 7.5% of everything they sell, forever.',
  },
  {
    n: '2',
    title: 'Bring a buyer',
    body: 'Send someone to mindGigs to buy. They can buy from you or from any other expert. You earn 7.5% of everything they buy, forever.',
  },
];

const HOW_IT_WORKS = [
  { b: 'Sign up for free', s: 'Your username is your affiliate code.' },
  { b: 'Share your link', s: 'Use mindgigs.com/yourname. Or add ?a=yourname to the end of any mindGigs page.' },
  { b: 'They sign up', s: 'Your name is filled into the referral box for them. They do not have to type anything.' },
  { b: 'You get paid', s: 'Every time they buy or sell, you make 7.5%. Forever.' },
];

const TRACKING = [
  { h: 'Your link', p: 'When someone clicks your link and signs up, we connect them to you.' },
  { h: 'Your code', p: 'Told someone about mindGigs in person? They can type your username into the referral box when they sign up.' },
  { h: 'For good', p: 'Once a person is connected to you, they stay connected. You earn on what they buy and sell this year, next year and after that.' },
];

const PAYOUT = [
  { h: '30 working days', p: 'We pay 30 working days after the buyer pays. This wait protects everyone from refunds and card disputes.' },
  { h: '$100 minimum', p: 'You can withdraw once your balance reaches $100.' },
  { h: 'Bank or PayPal', p: 'We pay by bank transfer (IBAN) or PayPal.' },
];

const SHARE_WAYS = [
  { h: 'WhatsApp', p: 'Message the experts you already know.' },
  { h: 'LinkedIn', p: 'Post about an expert you like and add your link.' },
  { h: 'Email and social media', p: 'Put your link in your signature and your bio.' },
  { h: 'In person', p: 'Put mindgigs.com/yourname on your business card, or even on a t-shirt.' },
];

const WEALTHOLOGY_OFFERS = [
  { what: 'Master of Business Creation', note: 'A one year program. The student gets their own team to build a business.', pay: '$75,000 a year', earn: '$5,625 a year' },
  { what: 'Private mentoring', note: 'Life and business mentoring with Amir.', pay: '$3,500 a month', earn: '$262.50 a month' },
  { what: 'Strategy call', note: 'One hour, one to one.', pay: '$500', earn: '$37.50' },
];

/* ── Seller path data ────────────────────────────────────────────────────── */

const THREE_WAYS_TO_SELL = [
  { n: '1', title: 'Sell your time', body: 'Offer a 30 minute one-to-one call at a price you set. The buyer brings a problem. You bring the answer.' },
  { n: '2', title: 'Sell a service', body: 'Offer the work you do best, such as ghostwriting, building software, consulting or speaking.' },
  { n: '3', title: 'Sell a membership', body: 'Offer group coaching or teaching that people pay for every month.' },
];

const FAQS = [
  { q: 'Does it cost anything to join?', a: 'No. It is free to become an affiliate and free to list what you sell.' },
  { q: 'Can I be an affiliate and a seller?', a: 'Yes. Many people do both. One account does it all.' },
  { q: 'Does my affiliate share reduce what the expert earns?', a: 'No. The expert always keeps at least 70%. Your share comes out of the mindGigs fee.' },
  { q: 'How long do I earn on someone I brought?', a: 'Forever. As long as they keep buying or selling, you keep earning.' },
  { q: 'Can I earn on both sides of one sale?', a: 'Yes. If you brought the seller and the buyer, you earn 7.5% for each. That is 15%.' },
  { q: 'When do I get my money?', a: 'We pay 30 working days after the buyer pays, once your balance reaches $100. We pay by bank transfer or PayPal.' },
];

/* ── Guides: shared ──────────────────────────────────────────────────────── */

const FIVE_RULES = [
  { b: 'Change the words in [brackets].', s: "Add the person's name and what they know." },
  { b: 'Start with people you know.', s: 'A message to a friend works better than a message to a stranger.' },
  { b: 'Send one message, then one follow-up.', s: 'If they do not reply after that, move on.' },
  { b: 'Be honest.', s: 'Tell people you earn a small commission. It costs them nothing extra.' },
  { b: 'Do not promise income.', s: 'Say what mindGigs does. Do not say how much someone will make.' },
];

const PLATFORMS = [
  { id: 'wa', label: 'WhatsApp' },
  { id: 'em', label: 'Email' },
  { id: 'li', label: 'LinkedIn' },
  { id: 'ig', label: 'Instagram' },
  { id: 'fb', label: 'Facebook' },
  { id: 'yt', label: 'YouTube' },
  { id: 'tt', label: 'TikTok' },
  { id: 'x', label: 'X' },
  { id: 'ip', label: 'In person' },
  { id: 'wb', label: 'Wealthology book' },
];

/* ── Seller guide: personas ──────────────────────────────────────────────── */

const SELLER_PERSONAS = [
  {
    id: 'authors', path: 'sell', title: 'Authors',
    intro: 'A book sells for a few dollars. Your knowledge is worth far more. Use your book to bring readers in. Then sell them your time and your help on mindGigs.',
    rows: [
      { k: 'Time', b: 'Ask the author call', t: 'Readers book 30 minutes with you. They ask how to use the ideas in your book in their own life or business.' },
      { k: 'Time', b: 'Book clarity call', t: 'Help new writers decide what to write, who it is for and how to publish it. You have done it. They have not.' },
      { k: 'Service', b: 'Talks and workshops', t: 'Companies, schools and events book you to speak on the topic of your book.' },
      { k: 'Service', b: 'Done-for-you help', t: 'Do for the reader what your book teaches. A plan, a review of their work, or writing a book for them.' },
      { k: 'Membership', b: "Readers' club", t: 'A monthly group for your biggest fans. Live question and answer calls, new lessons and early chapters.' },
    ],
    move: 'Print your mindGigs link in the back of your book. Then every reader knows where to find you.',
  },
  {
    id: 'coaches', path: 'sell', title: 'Coaches',
    intro: 'Life coaches, business coaches, health coaches and career coaches can run their whole practice from one page. Start people with a single call, then move them into a program.',
    rows: [
      { k: 'Time', b: 'Strategy call', t: 'One hour on one problem. A simple way for a new client to try working with you.' },
      { k: 'Membership', b: 'Private coaching', t: 'One to one coaching, paid by the month. Regular calls plus messages between calls.' },
      { k: 'Membership', b: 'Group coaching', t: 'A weekly group call and a chat group for questions. Lower price, and you help many people at once.' },
      { k: 'Service', b: '90 day program', t: 'A set program with a clear goal and an end date. Buyers know just what they will get.' },
      { k: 'Service', b: 'In-person intensive', t: 'A full day or a weekend face to face. Great for clients who want fast results.' },
    ],
    move: 'Use a paid call as your front door. People who pay for one call are serious. Offer them your program at the end.',
  },
  {
    id: 'experts', path: 'sell', title: 'Experts',
    intro: 'Consultants, engineers, marketers, finance people, doctors and anyone with deep skill can sell on mindGigs. If people often ask for your advice, you have something to sell.',
    rows: [
      { k: 'Time', b: 'Pick my brain call', t: 'Turn the free coffee chat into a paid call. The buyer brings questions. You bring years of experience.' },
      { k: 'Time', b: 'Second opinion', t: 'Look over a plan, a quote or a deal before someone makes a big choice. A short call can save a costly mistake.' },
      { k: 'Service', b: 'Review with a written report', t: 'Check a website, a business plan, a budget or a piece of work. Send back clear notes on what to fix.' },
      { k: 'Service', b: 'Done-for-you project', t: 'A set job at a set price. The buyer knows the cost and the result before they start.' },
      { k: 'Membership', b: 'Advisor on call', t: 'A business pays you each month to be there when questions come up.' },
    ],
    move: 'Next time someone asks to pick your brain, send them your mindGigs link.',
  },
  {
    id: 'influencers', path: 'sell', title: 'Influencers',
    intro: 'Your followers already trust you. Give them a way to pay for more of your time and advice. You can also earn when you recommend other experts.',
    rows: [
      { k: 'Time', b: 'One to one call with a fan', t: 'Followers book a private call to get advice from you directly.' },
      { k: 'Time', b: 'Profile or channel review', t: 'Help smaller creators grow. Look at their page and tell them what to change.' },
      { k: 'Service', b: 'Advice for brands', t: 'Companies pay you to help them plan content or reach an audience like yours.' },
      { k: 'Membership', b: 'Paid inner circle', t: 'A members-only group with weekly live sessions, behind the scenes content and direct access to you.' },
      { k: 'Refer', b: 'Recommend experts', t: 'Share experts you trust with your followers. You earn 7.5% of what your followers buy.' },
    ],
    move: 'Put your mindGigs link in your bio. It is also your affiliate link, so you earn both ways.',
  },
  {
    id: 'lawyers', path: 'sell', title: 'Lawyers',
    intro: 'Many people need a lawyer but do not know one. mindGigs lets them book you by the hour. It is also a steady source of leads for your firm.',
    rows: [
      { k: 'Time', b: 'Sell your time by the hour', t: 'Clients book a set time at a set price. No long talks about fees before you start.' },
      { k: 'Time', b: 'First consultation', t: 'A 30 minute call to hear the problem and explain the options. Many callers will need your full service next.' },
      { k: 'Service', b: 'Document review', t: 'Check a contract, a lease or an agreement for a fixed price. Send back your notes and advice.' },
      { k: 'Service', b: 'Fixed price packages', t: 'Offer common jobs at one clear price: setting up a company, filing a trademark or writing a will.' },
      { k: 'Membership', b: 'Legal help plan', t: 'Small businesses pay each month so they can ask you questions when they come up.' },
    ],
    move: 'Use paid calls as a source of leads. Each caller has a real legal need and has already shown they will pay for help.',
    fine: 'Follow the rules of your bar on fees, advertising and referrals.',
  },
  {
    id: 'psychologists', path: 'sell', title: 'Psychologists',
    intro: 'Psychologists, therapists and counselors can offer sessions online and reach people beyond their own city. Clients can find you, book you and pay in one place.',
    rows: [
      { k: 'Time', b: 'Online session', t: 'A full session by video. Clients book the time that suits them.' },
      { k: 'Time', b: 'First meeting', t: 'A shorter first call so you and the client can see if you are a good fit.' },
      { k: 'Service', b: 'Talks and training', t: 'Workplaces and schools book you to speak on topics like stress, burnout or parenting.' },
      { k: 'Membership', b: 'Guided group', t: 'A weekly group you lead on one topic, such as stress at work or being a new parent.' },
      { k: 'Time', b: 'Mentoring for new professionals', t: 'Guide students and people who are new to the field.' },
    ],
    move: 'Use the first meeting to fill your practice. Many people who book one call go on to become regular clients.',
    fine: 'Follow the rules of your license and the privacy laws where you and your client live. mindGigs is not for emergencies.',
  },
  {
    id: 'publishers', path: 'aff', title: 'Publishers',
    intro: 'Book sales are small. Authors often earn more from talks, coaching and consulting after the book is out. Until now, publishers got none of that. On mindGigs you can.',
    rows: [
      { k: 'Refer', b: 'Bring your authors', t: 'Sign up each author with your link. You earn 7.5% of everything they sell on mindGigs, for as long as they sell.' },
      { k: 'Refer', b: 'Put a link in every book', t: 'Add a page that tells readers where to book the author. Use your code in the link. You earn 7.5% of what those readers buy.' },
      { k: 'Service', b: 'Sell your own services', t: 'List your editing, cover design and publishing packages for new writers.' },
      { k: 'Time', b: 'Publishing advice calls', t: 'New authors pay to ask you how to get their book written, published and sold.' },
    ],
    move: 'Add one page at the back of every book: "Want to talk to the author? Book them on mindGigs." Each book becomes a way to earn.',
  },
  {
    id: 'speakers', path: 'sell', title: 'Speakers',
    intro: 'Event planners want an easy way to find and book speakers. Put your talks, prices and topics on one page and share it after every event.',
    rows: [
      { k: 'Service', b: 'Keynote talk', t: 'Your main talk for a conference or company event.' },
      { k: 'Service', b: 'Workshop or training day', t: 'A hands-on session where a team learns and practices with you.' },
      { k: 'Service', b: 'Online talk', t: 'A shorter talk by video. It suits smaller budgets and teams in other countries.' },
      { k: 'Service', b: 'Event host or panel lead', t: 'Run the stage, guide the panel and keep the event on time.' },
      { k: 'Time', b: 'Speech coaching', t: 'Help someone get ready for a big talk, a pitch or a wedding speech.' },
    ],
    move: 'Put your mindGigs link on your last slide. People in the room can book you while they still remember your talk.',
  },
  {
    id: 'teachers', path: 'sell', title: 'Teachers',
    intro: 'School teachers, tutors, trainers and university lecturers can teach students anywhere. Sell single lessons, full courses or weekly classes.',
    rows: [
      { k: 'Time', b: 'One to one lesson', t: 'A private lesson on the subject you teach.' },
      { k: 'Time', b: 'Help for parents', t: 'A call with parents on how to support their child at home.' },
      { k: 'Service', b: 'Exam prep package', t: 'A set number of lessons before a big exam, with practice papers and feedback.' },
      { k: 'Service', b: 'Feedback on written work', t: 'Students send an essay or project. You send back notes on how to make it better.' },
      { k: 'Membership', b: 'Weekly group class', t: 'Students pay each month to join your live class. You teach once and many students learn.' },
    ],
    move: 'A group class can earn more per hour than a private lesson. Start with one class a week.',
  },
];

const MORE_IDEAS = [
  {
    h: 'Software and tech people',
    rows: [
      { k: 'Time', b: 'Code review call', t: 'Look at code with someone and show them how to improve it.' },
      { k: 'Service', b: 'Build a website or app', t: 'A set project at a set price.' },
      { k: 'Service', b: 'Set up AI tools', t: 'Help a business choose and start using AI in its daily work.' },
      { k: 'Membership', b: 'Part-time tech lead', t: "Guide a startup's tech team for a monthly fee." },
    ],
  },
  {
    h: 'Marketers',
    rows: [
      { k: 'Time', b: 'Marketing check-up call', t: 'Review what a business is doing now and say what to fix first.' },
      { k: 'Service', b: '30 day content plan', t: 'A ready plan of what to post and when.' },
      { k: 'Service', b: 'Ad account setup', t: 'Set up ads the right way from day one.' },
      { k: 'Membership', b: 'Social media done for you', t: "Run a company's pages each month." },
    ],
  },
  {
    h: 'Designers and creatives',
    rows: [
      { k: 'Time', b: 'Portfolio review', t: 'Tell a young designer what to keep, cut and improve.' },
      { k: 'Service', b: 'Logo and brand kit', t: 'A full look for a new business.' },
      { k: 'Service', b: 'Book cover or video edit', t: 'One clear job with a clear price.' },
      { k: 'Membership', b: 'Design help each month', t: 'A set amount of design work for a monthly fee.' },
    ],
  },
  {
    h: 'Career and hiring experts',
    rows: [
      { k: 'Time', b: 'Practice interview', t: 'Run a mock interview and give honest feedback.' },
      { k: 'Time', b: 'Pay raise practice', t: 'Help someone plan and practice asking for more pay.' },
      { k: 'Service', b: 'Resume rewrite', t: 'Turn a weak resume into a strong one.' },
      { k: 'Membership', b: "Job seekers' group", t: 'Weekly check-ins until members land a job.' },
    ],
  },
  {
    h: 'Founders and business owners',
    rows: [
      { k: 'Time', b: 'Founder to founder call', t: 'Share what you learned building your own company.' },
      { k: 'Service', b: 'Pitch deck review', t: 'Mark up a deck before it goes to investors.' },
      { k: 'Service', b: 'Help entering your country', t: 'Guide a foreign company on how to start in your market.' },
      { k: 'Membership', b: 'Monthly mentoring', t: 'Be a steady guide for a newer founder.' },
    ],
  },
  {
    h: 'Accountants',
    rows: [
      { k: 'Time', b: 'Question and answer call', t: 'Answer tax and money questions for a person or a small firm.' },
      { k: 'Service', b: 'Company setup', t: 'Register a business and set up its books.' },
      { k: 'Service', b: 'Year-end accounts', t: 'Prepare the accounts for a fixed price.' },
      { k: 'Membership', b: 'Monthly bookkeeping', t: "Keep a company's books up to date." },
    ],
  },
  {
    h: 'Fitness, food and life skills',
    rows: [
      { k: 'Time', b: 'Form check on video', t: 'Watch someone exercise and correct their form.' },
      { k: 'Service', b: 'Custom training plan', t: "A plan built for one person's goal." },
      { k: 'Service', b: 'Lesson pack', t: 'A set of cooking, music or language lessons.' },
      { k: 'Membership', b: 'Weekly live class', t: 'Members join your class each week.' },
    ],
  },
];

const AMIR_OFFERS = [
  { offer: 'Strategy Call', note: 'One hour, one to one, to get clear on a life or business problem', type: 'Time', price: '$500' },
  { offer: 'Private Mentoring', note: 'Ongoing life and business mentoring', type: 'Membership', price: '$3,500 a month' },
  { offer: 'Master of Business Creation', note: 'Your own CTO and CMO build your business with you, with mentoring as you go', type: 'Service', price: '$7,500 a month, or $75,000 a year' },
];

const PRICING_TIPS = [
  { b: 'Price the result, not the minutes.', s: 'A 30 minute call that saves someone a month of work is worth a lot.' },
  { b: 'Start with one small offer.', s: 'A single call is the easiest thing to list and the easiest thing to buy.' },
  { b: 'Add one bigger offer.', s: 'Some buyers will want more help after the call. Give them a next step.' },
  { b: 'Do not race to the lowest price.', s: 'A low price tells buyers your knowledge is not worth much.' },
  { b: 'Raise your price as you get busy.', s: 'When your time fills up, it is time to charge more.' },
];

/* ── Small building blocks ───────────────────────────────────────────────── */

/** Pill that labels a sell type or a template side. */
function Pill({ kind, children }) {
  const cls =
    kind === 'Time' || kind === 'buyer' ? 'mm-pill mm-pill-b'
    : kind === 'Service' || kind === 'seller' ? 'mm-pill mm-pill-s'
    : kind === 'Refer' ? 'mm-pill mm-pill-r'
    : 'mm-pill mm-pill-m';
  return <span className={cls}>{children}</span>;
}

/** Copy-to-clipboard button. Copies the given text and shows a tick briefly. */
function CopyBtn({ text, className = 'mm-copy' }) {
  const [done, setDone] = useState(false);
  const onCopy = () => {
    const write = () => { setDone(true); setTimeout(() => setDone(false), 1500); };
    try {
      navigator.clipboard.writeText(text).then(write, write);
    } catch (e) {
      write();
    }
  };
  return (
    <button type="button" className={className} onClick={onCopy}>
      {done ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
    </button>
  );
}

const money = (n) => '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const scrollToId = (id) => document.getElementById(id)?.scrollIntoView();

export function MakeMoneyPage({ nav }) {
  const { currentUser, isExpert } = useAuth();

  // 'main' | 'affiliate-guide' | 'seller-guide'
  const [view, setView] = useState('main');
  const [username, setUsername] = useState('');
  const [expertname, setExpertname] = useState('');
  const [sale, setSale] = useState(1000);

  const u = (username || 'yourname').replace(/[^A-Za-z0-9_.-]/g, '') || 'yourname';
  const e = (expertname || 'expertname').replace(/[^A-Za-z0-9_.-]/g, '') || 'expertname';

  // Deep-link support: /makemoney#mm-sell still jumps to a section on cold load.
  // The page is a lazy chunk, so the section doesn't exist when the hash is
  // first processed — one deferred scrollIntoView, which respects
  // scroll-margin-top. No hash: App already scrolls to top on page change.
  useEffect(() => {
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    const timer = setTimeout(() => document.getElementById(id)?.scrollIntoView(), 200);
    return () => clearTimeout(timer);
  }, []);

  const openGuide = (g) => { setView(g); window.scrollTo(0, 0); };
  const backToMain = () => { setView('main'); window.scrollTo(0, 0); };

  /** Every "start selling / dashboard" button lands here. */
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

  // Personalised links (full URLs used inside copy templates).
  const LS = `https://www.mindgigs.com/signup?a=${u}`;
  const LB = `https://www.mindgigs.com/${e}?a=${u}`;
  const LO = `https://www.mindgigs.com/${u}`;
  const LW = `https://www.mindgigs.com/AmirAnzur?a=${u}`;

  // Copy templates for the Affiliate Guide, grouped by platform. Built here so
  // they close over the current username / expert name.
  const TEMPLATES = useMemo(() => ({
    wa: [
      { title: 'Message to an expert you know', pill: 'seller',
        body: `Hi [Name], I thought of you today. You know so much about [topic], and people would pay to learn it from you.\n\nThere is a site called mindGigs where experts sell their time, services and memberships. It is free to join. You set your own price and keep at least 70% of every sale.\n\nHere is my link if you want to look: ${LS}\n\nWant me to show you how it works?` },
      { title: 'Message to a friend who needs help', pill: 'buyer',
        body: `Hi [Name], you told me you were stuck on [problem]. I know someone who can help.\n\n[Expert name] helps people with [what they do]. You can book them here: ${LB}\n\nOne talk with the right person could save you months. Tell me how it goes!` },
      { title: 'Follow-up after 3 days', pill: 'both',
        body: `Hi [Name], just checking you saw my message about mindGigs. No pressure at all. I am happy to answer any questions.` },
      { title: 'Status update', pill: 'buyer',
        body: `Stuck on [problem]? Talk to someone who has solved it before. I recommend [Expert name]: ${LB}` },
    ],
    em: [
      { title: 'Email to an expert', pill: 'seller',
        body: `Subject: A simple way to get paid for what you know\n\nHi [Name],\n\nI have followed your work on [topic] for a while. A lot of people would pay to learn from you directly.\n\nmindGigs is a site where experts sell their knowledge in three ways:\n1. Time, like a 30 minute call\n2. Services, like consulting, writing or speaking\n3. Memberships, like group coaching\n\nIt is free to join. You set your own price and keep at least 70% of every sale.\n\nYou can set up a page in a few minutes here:\n${LS}\n\nI am happy to help you get started. Just reply to this email.\n\nBest,\n[Your name]\n\nP.S. This is my referral link. I earn a small commission from mindGigs if you join. It does not come out of your share.` },
      { title: 'Email to someone who needs help', pill: 'buyer',
        body: `Subject: Someone who can help with [problem]\n\nHi [Name],\n\nYou said you were working on [problem]. I wanted to share someone who can help.\n\n[Expert name] has [one line on their experience]. You can book time with them or buy their services here:\n${LB}\n\nAsking an expert is often the fastest way to get unstuck.\n\nBest,\n[Your name]\n\nP.S. This is my referral link. I earn a small commission if you buy. You pay the same price.` },
    ],
    li: [
      { title: 'Direct message to an expert', pill: 'seller',
        body: `Hi [Name], I enjoy your posts on [topic]. Have you thought about selling your time or services directly to your followers?\n\nmindGigs lets you do that. It is free to list, you set the price, and you keep at least 70% of every sale.\n\nHere is the link if you would like to look: ${LS}\n\nHappy to share how I use it.` },
      { title: 'Post for experts', pill: 'seller',
        body: `Most experts give away their best advice for free in DMs and coffee chats.\n\nYou can get paid for it instead.\n\nOn mindGigs you can sell:\n- Your time, like a 30 minute call\n- A service, like consulting or speaking\n- A membership, like group coaching\n\nIt is free to join. You set the price. You keep at least 70%.\n\nLink in the comments. (It is my referral link.)\n\nComment to post: ${LS}` },
      { title: 'Post to recommend an expert', pill: 'buyer',
        body: `If you are working on [problem], talk to [Expert name].\n\n[One or two lines on why you trust them or how they helped you.]\n\nYou can book them directly on mindGigs. Link in the comments. (It is my referral link.)\n\nComment to post: ${LB}` },
    ],
    ig: [
      { title: 'DM to a creator', pill: 'seller',
        body: `Hi [Name]! Love your content on [topic]. Your followers would pay for a call or a coaching group with you.\n\nmindGigs makes that easy. Free to join, you set the price, and you keep at least 70%.\n\nTake a look: ${LS}` },
      { title: 'Story or post caption', pill: 'buyer',
        body: `Stuck on [problem]? Stop guessing. Ask someone who has done it.\n\nI recommend [Expert name]. Book them through the link in my bio.\n\n#mindGigs #[topic] #affiliate` },
      { title: 'Line for your bio', pill: 'both',
        body: `Book an expert or sell what you know: ${LO}` },
    ],
    fb: [
      { title: 'Post on your page or in a group', pill: 'seller',
        body: `Question for my coach, consultant, author and teacher friends:\n\nHow many times a week does someone ask to "pick your brain" for free?\n\nYou can get paid for those talks. On mindGigs you sell your time, your services or a membership. It is free to join, you set the price, and you keep at least 70% of every sale.\n\nSign up here: ${LS}\n\n(This is my referral link. Message me if you want help setting up.)` },
      { title: 'Post to recommend an expert', pill: 'buyer',
        body: `If anyone here needs help with [problem], I recommend [Expert name].\n\n[One line on why you trust them.]\n\nYou can book them here: ${LB}\n\n(This is my referral link. You pay the same price.)` },
    ],
    yt: [
      { title: 'What to say in your video (20 seconds)', pill: 'buyer',
        body: `If you want help with [topic] one to one, you can book a call with [me / Expert name] on mindGigs. The link is in the description below.` },
      { title: 'Video description and pinned comment', pill: 'buyer',
        body: `Want one to one help with [topic]? Book [Expert name] here: ${LB}\n\n(Referral link. I may earn a commission. You pay the same price.)` },
      { title: 'Description line for experts watching', pill: 'seller',
        body: `Are you an expert? Sell your time, services or memberships on mindGigs. Free to join and you keep at least 70%: ${LS}` },
    ],
    tt: [
      { title: 'Short video script (15 seconds)', pill: 'seller',
        body: `People keep asking you for free advice? Here is how to get paid for it.\n\nStep 1: Join mindGigs. It is free.\nStep 2: List a 30 minute call and set your price.\nStep 3: Share your link.\n\nYou keep at least 70% of every sale. Link in my bio.` },
      { title: 'Caption', pill: 'buyer',
        body: `Stuck on [problem]? Book [Expert name] and get answers in one call. Link in bio. #mindGigs #[topic] #affiliate` },
    ],
    x: [
      { title: 'Post for experts', pill: 'seller',
        body: `Experts: stop giving your best advice away for free.\n\nSell your time, services or a membership on mindGigs. Free to join. You set the price. You keep at least 70%.\n\n${LS} (referral link)` },
      { title: 'Post to recommend an expert', pill: 'buyer',
        body: `Working on [problem]? Talk to [Expert name]. One call can save you months.\n\n${LB} (referral link)` },
    ],
    ip: [
      { title: 'What to say', pill: 'both',
        body: `"You should sell that knowledge. Go to ${LO} and sign up. It is free."` },
    ],
    wb: [
      { title: 'Message to send with the book', pill: 'buyer',
        body: `Hi [Name], I just read a free book called Wealthology by Amir Anzur. It is about how to build wealth, and it is easy to read. I thought of you.\n\nI am sending you the book with this message. If you want to work with the author after you read it, here is his page: ${LW}\n\nTell me what you think of it!` },
      { title: 'Message to someone who wants to start a business', pill: 'buyer',
        body: `Hi [Name], you said you want to start your own business. Take a look at Master of Business Creation by Amir Anzur. You get your own team to build the business with you, and Amir mentors you along the way.\n\nStart with his free book, Wealthology. I am sending it with this message. His page is here: ${LW}\n\n(This is my referral link. You pay the same price.)` },
      { title: 'Post for groups and social media', pill: 'buyer',
        body: `Free book worth reading: Wealthology by Amir Anzur. It explains how wealth is created in plain words.\n\nMessage me and I will send you a copy. You can also see how to work with the author here: ${LW} (referral link)` },
    ],
  }), [LS, LB, LO, LW]);

  const r1 = money(sale * 0.7);
  const r2 = money(sale * 0.075);
  const r3 = money(sale * 0.075);
  const r4 = money(sale * 0.15);

  const pillLabel = (p) => (p === 'seller' ? 'Brings a seller' : p === 'buyer' ? 'Brings a buyer' : 'Both');

  return (
    <div className="mm-root">
      {/* The site's own navbar, not the draft's — unchanged on purpose. */}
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

      {view === 'main' && (
        <>
          {/* ── Hero ── */}
          <header className="mm-hero">
            <div className="mm-wrap">
              <h1 className="mm-h1">
                Get paid for <span className="mm-ink-aff">who you know</span> and{' '}
                <span className="mm-ink-sell">what you know</span>.
              </h1>
              <p className="mm-lead">
                There are two ways to make money on mindGigs. Share a link and earn for life. Or sell
                your knowledge and keep at least 70% of every sale. It is free to join either way.
              </p>
              <div className="mm-paths">
                <button className="mm-path mm-aff" onClick={() => scrollToId('mm-affiliate')}>
                  <span className="mm-path-big">7.5%</span>
                  <span className="mm-path-h">Become an affiliate</span>
                  <span className="mm-path-p">Bring buyers and sellers to mindGigs. Earn on everything they buy or sell, forever.</span>
                  <span className="mm-path-go">See how it works <ArrowRight size={15} /></span>
                </button>
                <button className="mm-path mm-sell" onClick={() => scrollToId('mm-sell')}>
                  <span className="mm-path-big">70%</span>
                  <span className="mm-path-h">Sell your knowledge</span>
                  <span className="mm-path-p">Sell your time, a service or a membership. You set the price and keep at least 70%.</span>
                  <span className="mm-path-go">See what you can sell <ArrowRight size={15} /></span>
                </button>
              </div>
            </div>
          </header>

          {/* ── Way 1: affiliate ── */}
          <section className="mm-section mm-aff" id="mm-affiliate">
            <div className="mm-wrap">
              <span className="mm-tag">Way 1: Become an affiliate</span>
              <h2 className="mm-h2">Get paid for who you know</h2>
              <p className="mm-lead">
                An affiliate tells people about mindGigs. When those people join and then buy or sell,
                you get paid. You do not need a product. You do not need a website. You only need a
                link and people to share it with.
              </p>

              <h3 className="mm-h3">Two ways to earn</h3>
              <div className="mm-two">
                {TWO_WAYS_TO_EARN.map((w) => (
                  <div className="mm-box" key={w.title}>
                    <span className="mm-num">{w.n}</span>
                    <h4 className="mm-box-h">{w.title}</h4>
                    <p className="mm-box-p">{w.body}</p>
                  </div>
                ))}
              </div>
              <p className="mm-callout">Bring both the seller and the buyer and you earn 15% of that sale.</p>

              {/* Sale-split calculator */}
              <h3 className="mm-h3">See how a sale is split</h3>
              <div className="mm-calc">
                <label className="mm-calc-label" htmlFor="mm-sale">
                  Move the slider to change the sale price
                  <output className="mm-calc-out">{money(sale)}</output>
                </label>
                <input
                  id="mm-sale" type="range" min="50" max="10000" step="50"
                  value={sale} onChange={(ev) => setSale(+ev.target.value)}
                  className="mm-range"
                />
                <div className="mm-bar" aria-hidden="true">
                  <i className="mm-k1" style={{ width: '70%' }} />
                  <i className="mm-k2" style={{ width: '7.5%' }} />
                  <i className="mm-k3" style={{ width: '7.5%' }} />
                  <i className="mm-k4" style={{ width: '15%' }} />
                </div>
                <div className="mm-rows">
                  <div className="mm-crow"><i className="mm-k1" /><span>The expert who made the sale</span><em>70%</em><b>{r1}</b></div>
                  <div className="mm-crow"><i className="mm-k2" /><span>The affiliate who brought the seller</span><em>7.5%</em><b>{r2}</b></div>
                  <div className="mm-crow"><i className="mm-k3" /><span>The affiliate who brought the buyer</span><em>7.5%</em><b>{r3}</b></div>
                  <div className="mm-crow"><i className="mm-k4" /><span>mindGigs (payments, hosting, team)</span><em>15%</em><b>{r4}</b></div>
                </div>
              </div>
              <p className="mm-callout">
                Your share comes out of the mindGigs fee. It never comes out of the expert's 70%. So
                the people you bring lose nothing by joining through you.
              </p>

              {/* Wealthology example */}
              <h3 className="mm-h3" id="mm-wealthology">Example: share a free book and earn $5,625 a year</h3>
              <div className="mm-box mm-box-lg">
                <p className="mm-box-p">
                  Wealthology is a free book by Amir Anzur, the founder of mindGigs. You can forward it
                  to anyone. It teaches people how to build wealth, and it shows them how to work with
                  Amir. When you send the book with your link, you are the affiliate for every reader
                  who becomes his client.
                </p>
                <ol className="mm-tips">
                  <li><b>Get the book.</b> It is free to read and free to share.</li>
                  <li><b>Forward it with your link.</b> Send it to friends, family and groups. Add this link to your message: <span className="mm-code">mindgigs.com/AmirAnzur?a={u}</span></li>
                  <li><b>A reader becomes a client.</b> They click your link and buy from Amir.</li>
                  <li><b>You earn 7.5%.</b> You are paid on everything they pay, for as long as they stay.</li>
                </ol>
                <div className="mm-table-wrap">
                  <table className="mm-table mm-table-3">
                    <thead><tr><th>If your reader buys</th><th>They pay</th><th>You earn</th></tr></thead>
                    <tbody>
                      {WEALTHOLOGY_OFFERS.map((o) => (
                        <tr key={o.what}>
                          <td><b>{o.what}</b><br /><span className="mm-td-note">{o.note}</span></td>
                          <td>{o.pay}</td>
                          <td className="mm-td-earn">{o.earn}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mm-callout">
                  Find just one student for Master of Business Creation and you earn $5,625 a year.
                  That is 7.5% of $75,000. Find two and you earn $11,250 a year.
                </p>
                <div className="mm-link-row">
                  <small>Your Wealthology link. Type your username in "Build your link" below to fill it in.</small>
                  <code className="mm-link-code">mindgigs.com/AmirAnzur?a={u}</code>
                  <CopyBtn text={`https://www.mindgigs.com/AmirAnzur?a=${u}`} />
                </div>
                <div className="mm-actions">
                  <a className="mm-btn" href="/AmirAnzur">Get the Wealthology book</a>
                  <button className="mm-btn mm-btn-quiet" onClick={() => openGuide('affiliate-guide')}>Copy a ready message</button>
                </div>
              </div>

              {/* How it works */}
              <h3 className="mm-h3">How it works</h3>
              <ol className="mm-steps">
                {HOW_IT_WORKS.map((s, i) => (
                  <li key={s.b}><span className="mm-step-n">{i + 1}</span><b>{s.b}</b><span className="mm-step-s">{s.s}</span></li>
                ))}
              </ol>

              {/* Build your link */}
              <h3 className="mm-h3">Try it: build your link</h3>
              <div className="mm-build">
                <label className="mm-field-label">
                  Type the username you want
                  <input
                    type="text" className="mm-input" placeholder="yourname" maxLength={30}
                    autoComplete="off" value={username} onChange={(ev) => setUsername(ev.target.value)}
                  />
                </label>
                <div className="mm-link-row">
                  <small>Your own link. Great for business cards, bios and even a t-shirt.</small>
                  <code className="mm-link-code">mindgigs.com/{u}</code>
                  <CopyBtn text={`https://www.mindgigs.com/${u}`} />
                </div>
                <div className="mm-link-row">
                  <small>Your link to any expert's page. Just add ?a= and your name.</small>
                  <code className="mm-link-code">mindgigs.com/someexpert?a={u}</code>
                  <CopyBtn text={`https://www.mindgigs.com/someexpert?a=${u}`} />
                </div>
              </div>

              {/* Tracking */}
              <h3 className="mm-h3">How we track who you brought</h3>
              <div className="mm-two mm-three">
                {TRACKING.map((t) => (
                  <div className="mm-box" key={t.h}><h4 className="mm-box-h">{t.h}</h4><p className="mm-box-p">{t.p}</p></div>
                ))}
              </div>

              {/* Payout */}
              <h3 className="mm-h3">When you get paid</h3>
              <div className="mm-two mm-three">
                {PAYOUT.map((t) => (
                  <div className="mm-box" key={t.h}><h4 className="mm-box-h">{t.h}</h4><p className="mm-box-p">{t.p}</p></div>
                ))}
              </div>

              {/* Share */}
              <h3 className="mm-h3">Easy ways to share your link</h3>
              <div className="mm-two mm-four">
                {SHARE_WAYS.map((t) => (
                  <div className="mm-box" key={t.h}><h4 className="mm-box-h">{t.h}</h4><p className="mm-box-p">{t.p}</p></div>
                ))}
              </div>

              <div className="mm-cta">
                <h3 className="mm-cta-h">Get the free Affiliate Guide</h3>
                <p>The guide gives you ready-made messages for WhatsApp, LinkedIn and email. It shows you how to bring both sellers and buyers to mindGigs, step by step.</p>
                <div className="mm-actions">
                  <button className="mm-btn" onClick={goToAffiliate}>Become an affiliate</button>
                  <button className="mm-btn mm-btn-quiet" onClick={() => openGuide('affiliate-guide')}>Open the Affiliate Guide</button>
                </div>
              </div>
            </div>
          </section>

          {/* ── Way 2: seller ── */}
          <section className="mm-section mm-sell" id="mm-sell">
            <div className="mm-wrap">
              <span className="mm-tag">Way 2: Sell your knowledge</span>
              <h2 className="mm-h2">Get paid for what you know</h2>
              <p className="mm-lead">
                You have spent years learning what you know. People will pay to learn it faster. On
                mindGigs you choose what to sell and you set the price. It is free to list, and you
                keep at least 70% of every sale.
              </p>

              <h3 className="mm-h3">Three ways to sell</h3>
              <div className="mm-two mm-three">
                {THREE_WAYS_TO_SELL.map((w) => (
                  <div className="mm-box" key={w.title}>
                    <span className="mm-num">{w.n}</span>
                    <h4 className="mm-box-h">{w.title}</h4>
                    <p className="mm-box-p">{w.body}</p>
                  </div>
                ))}
              </div>

              <h3 className="mm-h3">How to start</h3>
              <ol className="mm-steps">
                <li><span className="mm-step-n">1</span><b>Create your free profile</b><span className="mm-step-s">Tell people who you are and what you know.</span></li>
                <li><span className="mm-step-n">2</span><b>Add what you sell</b><span className="mm-step-s">Pick time, a service or a membership. Set your price.</span></li>
                <li><span className="mm-step-n">3</span><b>Share your link</b><span className="mm-step-s">Send mindgigs.com/yourname to your fans, followers and clients.</span></li>
                <li><span className="mm-step-n">4</span><b>Get paid</b><span className="mm-step-s">You keep at least 70% of every sale.</span></li>
              </ol>
              <p className="mm-callout">
                Bring your own buyers and earn more. Your profile link is also your affiliate link.
                When you bring your own buyer, you earn the 7.5% buyer share on top of your 70%. That
                is 77.5% of the sale.
              </p>

              <div className="mm-cta">
                <h3 className="mm-cta-h">Get the free Seller Guide</h3>
                <p>Not sure what to sell or what to charge? The guide shows how each kind of expert can use mindGigs, with ideas for what to offer and how to price it.</p>
                <div className="mm-actions">
                  <button className="mm-btn" onClick={startEarning}>Start selling</button>
                  <button className="mm-btn mm-btn-quiet" onClick={() => openGuide('seller-guide')}>Open the Seller Guide</button>
                </div>
              </div>
            </div>
          </section>

          {/* ── Questions ── */}
          <section className="mm-section" id="mm-questions">
            <div className="mm-wrap">
              <h2 className="mm-h2">Questions people ask</h2>
              <div className="mm-faqs">
                {FAQS.map((f, i) => (
                  <details className="mm-faq" key={f.q} open={i === 0}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </div>
              <div className="mm-end">
                <h2 className="mm-h2">Pick your way to earn. Or pick both.</h2>
                <p className="mm-lead">It takes two minutes to sign up, and it is free.</p>
                <div className="mm-actions">
                  <button className="mm-btn mm-btn-aff" onClick={goToAffiliate}>Become an affiliate</button>
                  <button className="mm-btn mm-btn-sell" onClick={startEarning}>Start selling</button>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* ── Affiliate Guide ── */}
      {view === 'affiliate-guide' && (
        <section className="mm-section mm-aff mm-guide" id="mm-affiliate-guide">
          <div className="mm-wrap">
            <button className="mm-back" onClick={backToMain}><ArrowLeft size={14} /> Back to Make Money</button>
            <span className="mm-tag">Free guide</span>
            <h1 className="mm-h1">The mindGigs Affiliate Guide</h1>
            <p className="mm-lead">
              Ready-made messages you can copy, paste and send. Use them to bring sellers and buyers
              to mindGigs. You earn 7.5% on what they sell or buy.
            </p>

            <h3 className="mm-h3">Step 1: Add your details</h3>
            <div className="mm-build mm-build-2">
              <label className="mm-field-label">
                Your mindGigs username
                <input type="text" className="mm-input" placeholder="yourname" maxLength={30} autoComplete="off" value={username} onChange={(ev) => setUsername(ev.target.value)} />
              </label>
              <label className="mm-field-label">
                Username of the expert you want to share
                <input type="text" className="mm-input" placeholder="expertname" maxLength={30} autoComplete="off" value={expertname} onChange={(ev) => setExpertname(ev.target.value)} />
              </label>
              <p className="mm-field-hint">
                We put your links into every message below. Do not have a username yet?{' '}
                <button type="button" className="mm-link mm-link-btn" onClick={() => nav('signup')}>Sign up for free</button> first.
              </p>
            </div>

            <h3 className="mm-h3">Step 2: Know your three links</h3>
            <div className="mm-tpls">
              <div className="mm-link-row"><small>To bring a seller. They sign up and are connected to you.</small><code className="mm-link-code">mindgigs.com/signup?a={u}</code><CopyBtn text={LS} /></div>
              <div className="mm-link-row"><small>To bring a buyer to another expert.</small><code className="mm-link-code">mindgigs.com/{e}?a={u}</code><CopyBtn text={LB} /></div>
              <div className="mm-link-row"><small>To bring a buyer to your own page.</small><code className="mm-link-code">mindgigs.com/{u}</code><CopyBtn text={LO} /></div>
            </div>

            <h3 className="mm-h3">Step 3: Five rules before you send</h3>
            <ol className="mm-tips">
              {FIVE_RULES.map((r) => (<li key={r.b}><b>{r.b}</b> {r.s}</li>))}
            </ol>

            <h3 className="mm-h3">Step 4: Pick a platform and copy</h3>
            <div className="mm-chips">
              {PLATFORMS.map((p) => (
                <button className="mm-chip" key={p.id} type="button" onClick={() => scrollToId(`mm-p-${p.id}`)}>{p.label}</button>
              ))}
            </div>

            {PLATFORMS.map((p) => (
              <React.Fragment key={p.id}>
                <h3 className="mm-h3 mm-plat" id={`mm-p-${p.id}`}>{p.label === 'Wealthology book' ? 'Share the Wealthology book' : p.label}</h3>
                {p.id === 'wb' && (
                  <p className="mm-lead mm-lead-sm">
                    Wealthology is a free book by Amir Anzur. Forward it with your link. If a reader
                    becomes a Master of Business Creation student at $75,000 a year, you earn 7.5%.
                    That is $5,625 a year.
                  </p>
                )}
                {p.id === 'ip' && (
                  <p className="mm-callout">
                    Put your link on your business card, your email signature or even a t-shirt.
                    Anyone who signs up from your page is connected to you.
                  </p>
                )}
                <div className="mm-tpls">
                  {TEMPLATES[p.id].map((tpl) => (
                    <div className="mm-tpl" key={tpl.title}>
                      <div className="mm-tpl-h">
                        <b>{tpl.title}</b>
                        <Pill kind={tpl.pill}>{pillLabel(tpl.pill)}</Pill>
                        <CopyBtn text={tpl.body} />
                      </div>
                      <pre className="mm-pre">{tpl.body}</pre>
                    </div>
                  ))}
                </div>
              </React.Fragment>
            ))}

            <div className="mm-cta">
              <h3 className="mm-cta-h">Ready to share?</h3>
              <p>Sign up for free to get your username. Then come back here and copy your first message.</p>
              <div className="mm-actions">
                <button className="mm-btn" onClick={goToAffiliate}>Become an affiliate</button>
                <button className="mm-btn mm-btn-quiet" onClick={() => openGuide('seller-guide')}>Read the Seller Guide</button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Seller Guide ── */}
      {view === 'seller-guide' && (
        <section className="mm-section mm-sell mm-guide" id="mm-seller-guide">
          <div className="mm-wrap">
            <button className="mm-back" onClick={backToMain}><ArrowLeft size={14} /> Back to Make Money</button>
            <span className="mm-tag">Free guide</span>
            <h1 className="mm-h1">The mindGigs Seller Guide</h1>
            <p className="mm-lead">
              Not sure what to sell? See how authors, coaches, lawyers, teachers and others use
              mindGigs. Pick an idea, set your price and start. You keep at least 70% of every sale.
            </p>

            <h3 className="mm-h3">The three things you can sell</h3>
            <div className="mm-two mm-three">
              <div className="mm-box"><Pill kind="Service">Time</Pill><h4 className="mm-box-h mm-box-h-sp">Sell your time</h4><p className="mm-box-p">A call or meeting at a price you set. Best for quick answers and advice.</p></div>
              <div className="mm-box"><Pill kind="Time">Service</Pill><h4 className="mm-box-h mm-box-h-sp">Sell a service</h4><p className="mm-box-p">You do the work for the buyer. Best for bigger jobs with a clear result.</p></div>
              <div className="mm-box"><Pill kind="member">Membership</Pill><h4 className="mm-box-h mm-box-h-sp">Sell a membership</h4><p className="mm-box-p">People pay every month to learn from you. Best for groups and steady income.</p></div>
            </div>

            <h3 className="mm-h3">How each kind of person can use mindGigs</h3>
            <p className="mm-lead mm-lead-sm">Tap your type to jump to it.</p>
            <div className="mm-chips">
              {SELLER_PERSONAS.map((p) => (
                <button className="mm-chip" key={p.id} type="button" onClick={() => scrollToId(`mm-for-${p.id}`)}>{p.title}</button>
              ))}
            </div>

            <div className="mm-personas">
              {SELLER_PERSONAS.map((p) => (
                <div className={`mm-box mm-persona mm-${p.path}`} id={`mm-for-${p.id}`} key={p.id}>
                  <h4 className="mm-persona-h">{p.title}</h4>
                  <p className="mm-box-p">{p.intro}</p>
                  <ul className="mm-uc">
                    {p.rows.map((row) => (
                      <li key={row.b}><Pill kind={row.k}>{row.k}</Pill><div><b>{row.b}</b>{row.t}</div></li>
                    ))}
                  </ul>
                  <p className="mm-move"><b>Smart move:</b> {p.move}</p>
                  {p.fine && <p className="mm-fine">{p.fine}</p>}
                </div>
              ))}
            </div>

            <h3 className="mm-h3">More ideas for other experts</h3>
            <div className="mm-ideas">
              {MORE_IDEAS.map((box) => (
                <div className="mm-box" key={box.h}>
                  <h4 className="mm-box-h">{box.h}</h4>
                  <ul className="mm-uc mm-uc-one">
                    {box.rows.map((row) => (
                      <li key={row.b}><Pill kind={row.k}>{row.k}</Pill><div><b>{row.b}</b>{row.t}</div></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <h3 className="mm-h3">A real example: Amir Anzur</h3>
            <p className="mm-lead mm-lead-sm">One expert can sell all three types. Here is what the founder of mindGigs sells on his own page.</p>
            <div className="mm-table-wrap">
              <table className="mm-table mm-table-3">
                <thead><tr><th>Offer</th><th>Type</th><th>Price</th></tr></thead>
                <tbody>
                  {AMIR_OFFERS.map((o) => (
                    <tr key={o.offer}>
                      <td><b>{o.offer}</b><br /><span className="mm-td-note">{o.note}</span></td>
                      <td><Pill kind={o.type === 'Time' ? 'Service' : o.type === 'Service' ? 'Time' : 'member'}>{o.type}</Pill></td>
                      <td>{o.price}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mm-callout">
              See the live page at <a className="mm-link" href="/AmirAnzur">mindgigs.com/amiranzur</a>. Notice the
              ladder: a small call first, then bigger offers for people who want more. He also gives
              away a free book, Wealthology, to bring new readers to his page.
            </p>

            <h3 className="mm-h3">How to set your price</h3>
            <ol className="mm-tips">
              {PRICING_TIPS.map((t) => (<li key={t.b}><b>{t.b}</b> {t.s}</li>))}
            </ol>

            <h3 className="mm-h3">Write your first offer</h3>
            <div className="mm-tpls">
              <div className="mm-tpl">
                <div className="mm-tpl-h"><b>Fill in the blanks</b><CopyBtn text={'[Name of your offer]\n\nI help [who you help] to [the result they want] in [how long].\n\nWhat you get:\n- [First thing]\n- [Second thing]\n- [Third thing]\n\nPrice: $[your price]'} /></div>
                <pre className="mm-pre">{'[Name of your offer]\n\nI help [who you help] to [the result they want] in [how long].\n\nWhat you get:\n- [First thing]\n- [Second thing]\n- [Third thing]\n\nPrice: $[your price]'}</pre>
              </div>
              <div className="mm-tpl">
                <div className="mm-tpl-h"><b>Example</b><CopyBtn text={'Book Clarity Call\n\nI help first-time authors to plan their book in 30 minutes.\n\nWhat you get:\n- A clear idea of what your book is and who it is for\n- A simple plan to write and publish it\n- Ways to earn from it after it is out\n\nPrice: $[your price]'} /></div>
                <pre className="mm-pre">{'Book Clarity Call\n\nI help first-time authors to plan their book in 30 minutes.\n\nWhat you get:\n- A clear idea of what your book is and who it is for\n- A simple plan to write and publish it\n- Ways to earn from it after it is out\n\nPrice: $[your price]'}</pre>
              </div>
            </div>

            <div className="mm-cta">
              <h3 className="mm-cta-h">Ready to sell?</h3>
              <p>Create your free profile, add your first offer and share your link.</p>
              <div className="mm-actions">
                <button className="mm-btn" onClick={startEarning}>Start selling</button>
                <button className="mm-btn mm-btn-quiet" onClick={() => openGuide('affiliate-guide')}>Read the Affiliate Guide</button>
              </div>
            </div>
          </div>
        </section>
      )}

      <footer className="mm-footer">
        <div className="mm-wrap mm-footer-inner">
          <div className="mm-footer-links">
            <button onClick={() => nav('landingboard')}>Home</button>
            <button onClick={() => nav('experts')}>Browse Experts</button>
            {view !== 'main' && <button onClick={backToMain}>Make Money</button>}
            <a href="/privacy" onClick={(e2) => { e2.preventDefault(); nav('privacy'); }}>Privacy Policy</a>
            <a href="mailto:support@mindgigs.com">Contact</a>
          </div>
          <div className="mm-footer-copy">© 2026 mindGigs</div>
        </div>
      </footer>
    </div>
  );
}

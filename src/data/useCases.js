/**
 * useCases.js — the single source of truth for the "Use Cases" menu and pages.
 *
 * `USE_CASE_CONTENT` is keyed by slug; every entry drives both the shared
 * UseCasePage guide template and its SEO (seoTitle/seoDescription). `USE_CASES`
 * is the ordered menu list the navbar dropdown renders, derived from the same
 * object so the links, the /use-cases/<slug> addresses and the pages can never
 * drift apart.
 *
 * These pages are written as GUIDES, not landing pages: each one teaches a
 * specific audience how mindGigs works for them, what they can offer, how to
 * set it up, and what to expect — with persona-specific examples, tips and FAQs.
 *
 * Field contract (per entry):
 *   menuLabel        short label for the navbar + breadcrumb
 *   title            H1 / hero headline
 *   subtitle         one-line deck under the headline
 *   readTime         e.g. "4 min read" (shown in the hero meta row)
 *   intro            opening overview paragraph ("What mindGigs is for …")
 *   earn             lead paragraph for the "How you get paid" section
 *   offerings        [{ title, text }] — concrete things this persona can sell
 *   tips             [string] — practical, persona-specific advice
 *   faqs             [{ q, a }] — the questions this audience actually asks
 *   testimonial      optional override of SHARED_TESTIMONIAL
 *   seoTitle         <title> used as-is (already carries the brand)
 *   seoDescription   meta description / SERP snippet
 *
 * Every CTA on these pages points at the live site (www.mindgigs.com).
 */

// The one testimonial shown as the fallback on every page, and featured on the
// coaches page. The name and photo are deliberate placeholders — swap in a real
// mindGigs coach's name and avatar when supplied.
export const SHARED_TESTIMONIAL = {
  quote:
    'I earned over $1,500 coaching on mindGigs in my first few weeks, just doing the calls I already loved doing.',
  // PLACEHOLDER — replace with the real coach's name once confirmed.
  name: 'Placeholder Name',
  role: 'mindGigs Coach',
  // PLACEHOLDER — drop in the real avatar URL to replace the initials circle.
  avatar: null,
};

export const USE_CASE_CONTENT = {
  authors: {
    menuLabel: 'Authors',
    title: 'A guide for authors: turn readers into clients',
    subtitle:
      'How to use mindGigs to meet your readers, sell sessions, and keep your books earning — all from one link.',
    readTime: '4 min read',
    intro:
      'Readers who finish your book want more of you. mindGigs gives you a single page to meet them, talk to them, and sell to them — no website to build, no platform to wrangle. This guide walks through what you can offer, how to set it up, and how to make it earn.',
    earn:
      'You set a price and take paid reader sessions, manuscript reviews, or writing advice. Your books sit on the same page ready to buy, and a newsletter keeps every reader close.',
    offerings: [
      { title: 'Reader sessions', text: 'One-on-one calls where fans ask about your book, your world, or your writing life.' },
      { title: 'Manuscript reviews', text: 'Paid feedback for aspiring writers on their pages, pitches, or opening chapters.' },
      { title: 'Your books', text: 'List your titles right on your page so readers can buy the moment they land.' },
      { title: 'A newsletter', text: 'Capture emails from everyone who visits and keep your next launch one message away.' },
    ],
    tips: [
      'Put your mindGigs link in the back matter of your book and your email signature — that is where finished readers go looking for more.',
      'Price a short "ask me anything" session low to fill your calendar, then add a premium manuscript review for serious writers.',
      'Announce each new session type to your newsletter first; your existing readers book fastest.',
    ],
    faqs: [
      { q: 'Do I need a big following to earn?', a: 'No. Even a few hundred engaged readers can fill a calendar. mindGigs works from one link, so every reader who already has your book is a potential booking.' },
      { q: 'Can I sell my books here too?', a: 'Yes. Your titles live on the same page as your sessions, so a reader can buy a book and book a call in the same visit.' },
      { q: 'What does it cost me?', a: 'Setting up your page is free. You keep 70% of everything you earn, and only pay when you get paid — there is no monthly fee.' },
    ],
    seoTitle: 'mindGigs for Authors',
    seoDescription:
      'A practical guide to earning as an author on mindGigs: sell reader sessions, manuscript reviews and your books from one page, and keep 70% of everything.',
  },

  experts: {
    menuLabel: 'Experts',
    title: 'A guide for experts: get paid for what you know',
    subtitle:
      'How to turn your knowledge into booked, paid one-on-one sessions on mindGigs, on your own schedule.',
    readTime: '4 min read',
    intro:
      'You have answers people pay for. mindGigs turns your expertise into booked, paid calls without the back-and-forth of scheduling and invoicing. This guide covers what to offer, how to set your page up, and how to keep your calendar full.',
    earn:
      'Offer sessions, packages, or digital products from one simple page. Clients book, pay upfront, and the video call link is created for you automatically.',
    offerings: [
      { title: 'One-on-one sessions', text: 'Paid video calls where you solve a specific problem or answer the questions only you can.' },
      { title: 'Multi-session packages', text: 'Bundle several calls at a set price for clients who need ongoing help.' },
      { title: 'Digital products', text: 'Sell templates, guides, or recordings alongside your live time.' },
      { title: 'Consultations', text: 'Let prospects pay to pick your brain before committing to bigger work.' },
    ],
    tips: [
      'Name your session after the outcome, not the format — "Fix your pricing in 45 minutes" beats "30-min call".',
      'Set your real hourly rate from day one; mindGigs handles the payment so you never have to negotiate it live.',
      'Add a package for repeat clients so your best customers can rebook in one click.',
    ],
    faqs: [
      { q: 'How do clients pay me?', a: 'Clients pay upfront when they book. The money is handled for you, so there is no invoicing and no chasing — you just show up for the call.' },
      { q: 'Do I need my own video software?', a: 'No. When a session is booked, the call link is created and shared with your client automatically.' },
      { q: 'What is the fee?', a: 'Your page is free to set up. You keep 70% of every booking and only pay when you are paid.' },
    ],
    seoTitle: 'mindGigs for Experts',
    seoDescription:
      'A guide to getting paid for what you know: book paid one-on-one video sessions, packages and digital products on mindGigs, on your schedule, and keep 70%.',
  },

  influencers: {
    menuLabel: 'Influencers',
    title: 'A guide for influencers: earn direct from your audience',
    subtitle:
      'How to sell your time and knowledge straight to the followers who already trust you — one link, no middleman.',
    readTime: '4 min read',
    intro:
      'Brand deals come and go. mindGigs lets you earn straight from your audience with paid calls, shoutouts, and digital products they actually want. This guide shows what to put behind your link and how to turn followers into income.',
    earn:
      'Drop one link in your bio. Followers book one-on-ones, buy your products, and join your list — all in one place, and you own the relationship.',
    offerings: [
      { title: 'Personal calls', text: 'Face-to-face time your most dedicated followers will happily pay for.' },
      { title: 'Shoutouts & messages', text: 'Custom video messages for fans, birthdays, or small businesses.' },
      { title: 'Digital products', text: 'Presets, guides, courses, or templates your audience keeps asking for.' },
      { title: 'A mailing list', text: 'Own your audience off-platform so an algorithm change never cuts your reach.' },
    ],
    tips: [
      'Pin your mindGigs link in your bio and mention it in your highest-performing content, not just once.',
      'Start with a low-priced shoutout to prove demand, then layer on calls and products.',
      'Use your list to launch — a single email to engaged followers outperforms a feed post.',
    ],
    faqs: [
      { q: 'Will this replace my brand deals?', a: 'It complements them. Brand deals pay once; your mindGigs page earns every day from the audience you already have, and you keep the relationship.' },
      { q: 'What if my following is small?', a: 'A smaller, engaged audience often earns more than a large passive one. One link is all you need to start.' },
      { q: 'How much do I keep?', a: 'You keep 70% of everything, the page is free to set up, and you only pay when you earn.' },
    ],
    seoTitle: 'mindGigs for Influencers',
    seoDescription:
      'A guide to earning direct from your audience on mindGigs: sell paid calls, shoutouts and digital products from one link in your bio, keep 70%, and own the relationship.',
  },

  publishers: {
    menuLabel: 'Publishers',
    title: 'A guide for publishers: monetise your whole roster',
    subtitle:
      'How to put your authors on mindGigs as a branded house and earn a commission every time they sell.',
    readTime: '5 min read',
    intro:
      'Your authors are experts people want to meet. mindGigs gives your house a branded page, lists your authors as experts, and sells their sessions and books worldwide. This guide explains how the house model works and how to roll it out.',
    earn:
      'Your authors keep 70%, you take a publisher commission on everything they sell, and your catalog reaches readers far beyond the shelf — with no setup cost and no tech to build.',
    offerings: [
      { title: 'A branded house page', text: 'A single destination that carries your name and lists your whole roster.' },
      { title: 'Author sessions', text: 'Each author takes paid reader calls, workshops, and reviews under your brand.' },
      { title: 'Your catalog', text: 'Sell every title worldwide from the same pages your authors live on.' },
      { title: 'A commission stream', text: 'Earn a slice of everything your authors sell, tracked automatically.' },
    ],
    tips: [
      'Onboard your most active authors first — their bookings prove the model to the rest of the roster.',
      'Bundle a reader session with each new release to turn launches into recurring revenue.',
      'Feature your house page in catalogs, email footers, and author bios so every channel points back to it.',
    ],
    faqs: [
      { q: 'How is the commission handled?', a: 'Every author keeps 70% and your publisher commission is tracked and paid automatically on everything they sell — no manual accounting.' },
      { q: 'Is there a setup cost?', a: 'No. There is no setup fee and nothing to build. Your house page and author listings are created on the platform.' },
      { q: 'Do authors need their own tech?', a: 'No. Scheduling, payment, and the video call are all handled for them, so authors just show up.' },
    ],
    seoTitle: 'mindGigs for Publishers',
    seoDescription:
      'A guide for publishers: put your whole author roster on mindGigs, sell their sessions and books worldwide, and earn a publisher commission on everything. No setup cost.',
  },

  affiliates: {
    menuLabel: 'Affiliates',
    title: 'A guide for affiliates: earn without a product of your own',
    subtitle:
      'How to promote the experts and books you believe in on mindGigs and get paid on every sale you send.',
    readTime: '4 min read',
    intro:
      'You do not need your own product to earn on mindGigs. Promote the experts and books you rate, and earn a commission when your audience buys. This guide covers how to get your link, where to share it, and how earnings are tracked.',
    earn:
      'Grab your personal link or code, share it anywhere, and every purchase it brings is tracked and paid to you — simply, transparently, and lifetime on the clients you refer.',
    offerings: [
      { title: 'Expert referrals', text: 'Send your audience to coaches and experts they will genuinely benefit from.' },
      { title: 'Book promotions', text: 'Recommend titles you love and earn when readers buy them.' },
      { title: 'Your personal link', text: 'One trackable link or code that works across every channel you use.' },
      { title: 'Lifetime earnings', text: 'Keep earning on the clients you refer, not just their first purchase.' },
    ],
    tips: [
      'Promote only what you would recommend for free — trust is what converts, and it compounds over time.',
      'Share your link where buying intent is high: reviews, resource lists, and comparison posts.',
      'Track which placements convert and double down on the ones that work.',
    ],
    faqs: [
      { q: 'Do I need my own product?', a: 'No. You earn purely by referring buyers to experts and books already on mindGigs.' },
      { q: 'How are my referrals tracked?', a: 'You get a personal link or code. Every purchase it brings is attributed to you automatically and paid out.' },
      { q: 'Is it a one-time payout?', a: 'No. You earn lifetime on the clients you refer, so a single good referral can pay for a long time.' },
    ],
    seoTitle: 'mindGigs for Affiliates',
    seoDescription:
      'A guide to earning on mindGigs with no product of your own: share your personal link, and every purchase it brings is tracked and paid to you, lifetime on referred clients.',
  },

  coaches: {
    menuLabel: 'Coaches',
    title: 'A guide for coaches: fill your calendar with paying clients',
    subtitle:
      'How to sell coaching sessions and packages on mindGigs without the admin — booking and payment handled for you.',
    readTime: '4 min read',
    intro:
      'Coaching is your craft, not chasing payments and calendars. mindGigs handles booking, payment, and the call so you just show up and coach. This guide walks through what to offer, how to price it, and how to keep clients rebooking.',
    earn:
      'Set your rate, offer single sessions or packages, and get paid upfront. You keep 70% of every booking, and your clients rebook from the same page.',
    offerings: [
      { title: 'Single sessions', text: 'A focused one-on-one call for clients who want help with one thing.' },
      { title: 'Coaching packages', text: 'Bundle a block of sessions for clients committing to real change.' },
      { title: 'Discovery calls', text: 'A low-cost or free intro that turns curious prospects into clients.' },
      { title: 'Group sessions', text: 'Coach several clients at once to scale your time and lower their cost.' },
    ],
    tips: [
      'Offer a short discovery call to remove the risk for first-timers, then convert them into a package.',
      'Price packages so the per-session rate beats a single booking — it rewards commitment and smooths your income.',
      'End every call by letting the client rebook from your page while the momentum is fresh.',
    ],
    faqs: [
      { q: 'Do I have to chase payments?', a: 'No. Clients pay upfront when they book, so there is no invoicing and nothing to chase.' },
      { q: 'Can I sell packages, not just single calls?', a: 'Yes. You can offer single sessions, multi-session packages, and group sessions from the same page.' },
      { q: 'What do I keep?', a: 'You keep 70% of every booking. The page is free to set up and you only pay when you get paid.' },
    ],
    testimonial: SHARED_TESTIMONIAL,
    seoTitle: 'mindGigs for Coaches',
    seoDescription:
      'A guide to filling your calendar with paying clients: sell coaching sessions and packages on mindGigs, get paid upfront, and keep 70% of every booking.',
  },

  psychologists: {
    menuLabel: 'Psychologists',
    title: 'A guide for psychologists: offer sessions on your terms',
    subtitle:
      'How to run private wellbeing and counselling sessions on mindGigs, with scheduling and payment handled for you.',
    readTime: '4 min read',
    intro:
      'mindGigs connects you with clients seeking support and gives you a calm, professional space to meet them — with scheduling and payment handled for you. This guide covers how to set your hours, what to offer, and how to build a steady practice.',
    earn:
      'Offer confidential one-on-one sessions, set your own hours, and get paid upfront for every booking. You keep 70%, and you build a steady practice without the busywork.',
    offerings: [
      { title: 'One-on-one sessions', text: 'Confidential video appointments on a schedule you control.' },
      { title: 'Session packages', text: 'Offer a block of appointments for clients in ongoing care.' },
      { title: 'Intro consultations', text: 'A first call that lets a client find the right fit before committing.' },
      { title: 'Flexible hours', text: 'Open only the times you want to work, and close your calendar when you do not.' },
    ],
    tips: [
      'Set your available hours clearly so bookings only land when you want to work.',
      'Use an intro consultation to establish fit — it protects both your time and the client experience.',
      'Offer a package for ongoing clients so continuity of care is built into the booking.',
    ],
    faqs: [
      { q: 'Are sessions private?', a: 'Yes. Sessions are one-on-one video appointments, and you control who can book and when.' },
      { q: 'Do I set my own schedule?', a: 'Entirely. You open only the hours you want to work, and bookings can only land in those slots.' },
      { q: 'How am I paid?', a: 'Clients pay upfront when they book. You keep 70% and only pay when you are paid.' },
    ],
    seoTitle: 'mindGigs for Psychologists',
    seoDescription:
      'A guide to offering private wellbeing and counselling sessions on your own terms: mindGigs handles scheduling and payment, you set your hours and keep 70%.',
  },

  actors: {
    menuLabel: 'Actors',
    title: 'A guide for actors: earn from your audience between roles',
    subtitle:
      'How to monetise your reach on mindGigs with fan calls, custom shoutouts, and acting masterclasses.',
    readTime: '4 min read',
    intro:
      'Between roles, your audience is still there. mindGigs lets you earn from them with one-on-one calls, personalized messages, and acting workshops. This guide shows what to offer and how to set your price.',
    earn:
      'Offer fan calls, custom video shoutouts, or coach the next generation of actors. Set your price, get booked, and keep 70% — all from one page you share anywhere.',
    offerings: [
      { title: 'Fan calls', text: 'Live one-on-one video time your fans will remember for years.' },
      { title: 'Custom shoutouts', text: 'Personalized video messages for fans, gifts, or special occasions.' },
      { title: 'Acting masterclasses', text: 'Coach aspiring actors on audition technique, scenes, or the craft.' },
      { title: 'Q&A sessions', text: 'Group calls where fans or students get to ask you anything.' },
    ],
    tips: [
      'Open a limited number of fan calls at a time — scarcity lifts both demand and price.',
      'Price shoutouts to sell in volume and reserve live calls as your premium offer.',
      'Share your link right after a release or announcement, when attention is highest.',
    ],
    faqs: [
      { q: 'Do I need a huge following?', a: 'No. Even a dedicated niche audience will pay for personal access. One shareable link is enough to start.' },
      { q: 'Can I limit how many bookings I take?', a: 'Yes. You control your availability, so you can open only the slots you want and close them anytime.' },
      { q: 'What do I keep?', a: 'You keep 70% of every booking, the page is free to set up, and you only pay when you earn.' },
    ],
    seoTitle: 'mindGigs for Actors',
    seoDescription:
      'A guide to monetising your reach between roles: offer fan calls, custom video shoutouts and acting masterclasses on mindGigs, set your price and keep 70%.',
  },

  teachers: {
    menuLabel: 'Teachers',
    title: 'A guide for teachers: teach beyond the classroom',
    subtitle:
      'How to sell tutoring, classes, and your own materials to students anywhere, with mindGigs handling the rest.',
    readTime: '4 min read',
    intro:
      'Your lessons are worth more than one classroom. mindGigs lets you tutor one-on-one, run group classes, and sell your notes and courses to students worldwide. This guide covers what to offer, how to set it up, and how to grow it.',
    earn:
      'Set your rate, take bookings, and sell your materials from the same page. Payment and scheduling are handled, so you teach while mindGigs does the rest.',
    offerings: [
      { title: 'One-on-one tutoring', text: 'Focused sessions for students who need help with a specific subject.' },
      { title: 'Group classes', text: 'Teach several students at once to reach more and lower their cost.' },
      { title: 'Notes & courses', text: 'Sell your study materials, worksheets, and recorded lessons.' },
      { title: 'Exam prep', text: 'Timed revision sessions and packages around exam season.' },
    ],
    tips: [
      'Package a block of tutoring sessions around exam dates — parents book ahead when results are on the line.',
      'Sell your notes and recordings so you keep earning from lessons you have already taught.',
      'Run a group class at a lower price point to fill quieter hours and reach more students.',
    ],
    faqs: [
      { q: 'Can I teach students anywhere?', a: 'Yes. Sessions are online, so you can tutor or run classes for students worldwide from one page.' },
      { q: 'Can I sell materials as well as time?', a: 'Yes. Your notes, worksheets, and recorded courses sit on the same page as your live sessions.' },
      { q: 'How much do I keep?', a: 'You keep 70% of everything you earn. The page is free to set up and you only pay when you are paid.' },
    ],
    seoTitle: 'mindGigs for Teachers',
    seoDescription:
      'A guide to teaching beyond the classroom: tutor one-on-one, run group classes and sell your notes and courses to students worldwide on mindGigs. Keep 70%.',
  },
};

// Menu order — matches the order the navbar dropdown renders.
const MENU_ORDER = [
  'authors', 'experts', 'influencers', 'publishers', 'affiliates',
  'coaches', 'psychologists', 'actors', 'teachers',
];

export const USE_CASES = MENU_ORDER.map((slug) => ({
  slug,
  label: USE_CASE_CONTENT[slug].menuLabel,
}));

export const useCaseBySlug = (slug) => {
  const entry = USE_CASE_CONTENT[String(slug || '').toLowerCase()];
  return entry ? { slug: String(slug).toLowerCase(), ...entry } : null;
};

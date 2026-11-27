/**
 * useCases.js — the single source of truth for the "Use Cases" menu and pages.
 *
 * `USE_CASE_CONTENT` is keyed by slug; every entry drives both the shared
 * UseCasePage template (title/subtitle/intro/earn/testimonial) and its SEO
 * (seoTitle/seoDescription). `USE_CASES` is the ordered menu list the navbar
 * dropdown renders, derived from the same object so the links, the
 * /use-cases/<slug> addresses and the pages can never drift apart.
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
    title: 'Your book was just the beginning',
    subtitle:
      'Turn readers into paying clients with one-on-one sessions, right where your books already live.',
    intro:
      'Readers who finish your book want more of you. mindGigs gives you a page to meet them, talk to them, and sell to them, without building a website or chasing platforms.',
    earn:
      'You set a price and take paid reader sessions, manuscript reviews, or writing advice. Your books sit on the same page ready to buy, and a newsletter keeps every reader close. You keep 70% of everything.',
    seoTitle: 'mindGigs for Authors',
    seoDescription:
      'Turn readers into paying clients. Sell one-on-one sessions, manuscript reviews and your books from one page on mindGigs, and keep 70% of everything.',
  },

  experts: {
    menuLabel: 'Experts',
    title: 'Get paid for what you already know',
    subtitle:
      'Book paid one-on-one sessions with people who need your expertise, on your schedule.',
    intro:
      'You have answers people pay for. mindGigs turns your knowledge into booked, paid calls without the back and forth of scheduling and invoicing.',
    earn:
      'Offer sessions, packages, or digital products from one simple page. Clients book, pay upfront, and the call link is created for you. You keep 70%, every time.',
    seoTitle: 'mindGigs for Experts',
    seoDescription:
      'Get paid for what you already know. Book paid one-on-one video sessions, packages and digital products on mindGigs, on your schedule. Keep 70%.',
  },

  influencers: {
    menuLabel: 'Influencers',
    title: 'Your audience is worth more than a sponsorship',
    subtitle:
      'Sell your time and your knowledge directly to the followers who already trust you.',
    intro:
      'Brand deals come and go. mindGigs lets you earn straight from your audience with paid calls, shoutouts, and digital products they actually want.',
    earn:
      'Drop one link in your bio. Followers book one-on-ones, buy your products, and join your list, all in one place. You keep 70% and you own the relationship.',
    seoTitle: 'mindGigs for Influencers',
    seoDescription:
      'Earn straight from your audience with paid calls, shoutouts and digital products. One link in your bio, you keep 70%, and you own the relationship.',
  },

  publishers: {
    menuLabel: 'Publishers',
    title: 'Turn your authors into a global revenue stream',
    subtitle: 'Put your whole roster on mindGigs and earn every time they do.',
    intro:
      'Your authors are experts people want to meet. mindGigs gives your house a branded page, lists your authors as experts, and sells their sessions and books worldwide.',
    earn:
      'Your authors keep 70%, you take a publisher commission on everything they sell, and your catalog reaches readers far beyond the shelf. No setup cost and no tech to build.',
    seoTitle: 'mindGigs for Publishers',
    seoDescription:
      'Put your whole author roster on mindGigs. Sell their sessions and books worldwide and earn a publisher commission on everything. No setup cost.',
  },

  affiliates: {
    menuLabel: 'Affiliates',
    title: 'Earn by sending people to experts they will love',
    subtitle: 'Share what you believe in and get paid on every sale.',
    intro:
      'You do not need your own product to earn on mindGigs. Promote the experts and books you rate, and earn a commission when your audience buys.',
    earn:
      'Grab your personal link or code, share it anywhere, and every purchase it brings is tracked and paid to you. Simple, transparent, and lifetime on the clients you refer.',
    seoTitle: 'mindGigs for Affiliates',
    seoDescription:
      'Earn on mindGigs with no product of your own. Share your personal link, and every purchase it brings is tracked and paid to you, lifetime on referred clients.',
  },

  coaches: {
    menuLabel: 'Coaches',
    title: 'Fill your calendar with clients who are ready to pay',
    subtitle: 'Sell coaching sessions and packages without the admin headache.',
    intro:
      'Coaching is your craft, not chasing payments and calendars. mindGigs handles booking, payment, and the call so you just show up and coach.',
    earn:
      'Set your rate, offer single sessions or packages, and get paid upfront. You keep 70% of every booking, and your clients rebook from the same page.',
    testimonial: SHARED_TESTIMONIAL,
    seoTitle: 'mindGigs for Coaches',
    seoDescription:
      'Fill your calendar with clients ready to pay. Sell coaching sessions and packages on mindGigs, get paid upfront, and keep 70% of every booking.',
  },

  psychologists: {
    menuLabel: 'Psychologists',
    title: 'Reach the people who need your guidance',
    subtitle: 'Offer private wellbeing and counselling sessions on your own terms.',
    intro:
      'mindGigs connects you with clients seeking support and gives you a calm, professional space to meet them, with scheduling and payment handled for you.',
    earn:
      'Offer confidential one-on-one sessions, set your own hours, and get paid upfront for every booking. You keep 70%, and you build a steady practice without the busywork.',
    seoTitle: 'mindGigs for Psychologists',
    seoDescription:
      'Offer private wellbeing and counselling sessions on your own terms. mindGigs handles scheduling and payment, you set your hours and keep 70%.',
  },

  actors: {
    menuLabel: 'Actors',
    title: 'Your fans will pay to meet the real you',
    subtitle: 'Monetize your reach with personal calls, shoutouts, and masterclasses.',
    intro:
      'Between roles, your audience is still there. mindGigs lets you earn from them with one-on-one calls, personalized messages, and acting workshops.',
    earn:
      'Offer fan calls, custom video shoutouts, or coach the next generation of actors. Set your price, get booked, and keep 70%, all from one page you share anywhere.',
    seoTitle: 'mindGigs for Actors',
    seoDescription:
      'Monetize your reach between roles. Offer fan calls, custom video shoutouts and acting masterclasses on mindGigs, set your price and keep 70%.',
  },

  teachers: {
    menuLabel: 'Teachers',
    title: 'Teach beyond the classroom and get paid for it',
    subtitle: 'Sell tutoring, classes, and your own materials to students anywhere.',
    intro:
      'Your lessons are worth more than one classroom. mindGigs lets you tutor one-on-one, run group classes, and sell your notes and courses to students worldwide.',
    earn:
      'Set your rate, take bookings, and sell your materials from the same page. Payment and scheduling are handled, so you teach while mindGigs does the rest. You keep 70%.',
    seoTitle: 'mindGigs for Teachers',
    seoDescription:
      'Teach beyond the classroom. Tutor one-on-one, run group classes and sell your notes and courses to students worldwide on mindGigs. Keep 70%.',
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

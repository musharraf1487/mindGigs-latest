/**
 * handles.js — the pure half of handleService.
 *
 * Split out so code that must not pull in the Firebase client SDK can share
 * these: src/ssr/prerender.js is bundled into functions/ (see
 * vite.prerender.config.js), and importing handleService there would drag
 * config/firebase — and its initializeApp side effect — into a Cloud Function.
 * handleService re-exports both, so existing imports are unchanged.
 */

export const RESERVED_HANDLES = new Set([
  // App.jsx page names — must never be shadowed by a user handle
  'home', 'landingboard', 'login', 'signup', 'onboarding', 'experts',
  'public-profile', 'booking', 'expert-dashboard', 'admin-dashboard',
  'affiliate-dashboard', 'client-dashboard',
  // Static routes (STATIC_ROUTES in App.jsx) — a handle here would shadow a page
  'privacy', 'makemoney', 'info', 'homenew', 'about', 'home-classic', 'classic-home',
  // Use-case landing pages live under /use-cases/<slug>; reserve the prefix so
  // no expert can claim the word and shadow the route.
  'use-cases',
  // General reserved words
  'admin', 'api', 'dashboard', 'assets', 'www', 'mindgigs', 'settings',
  'help', 'support', 'terms', 'pricing', 'blog', 'ref',
]);

export function normalizeHandle(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * useCases.js — the single source of truth for the "Use Cases" menu.
 *
 * Both the public nav (LandingBoard) and the router (App.jsx, UseCasePage) read
 * from this list so the dropdown links, the /use-cases/<slug> addresses and the
 * page that renders them can never drift apart. The dedicated landing page for
 * each use case is built later; until then every slug resolves to the
 * UseCasePage placeholder, so the menu is already clickable and shareable.
 */
export const USE_CASES = [
  { slug: 'authors', label: 'Authors' },
  { slug: 'experts', label: 'Experts' },
  { slug: 'influencers', label: 'Influencers' },
  { slug: 'publishers', label: 'Publishers' },
  { slug: 'affiliates', label: 'Affiliates' },
  { slug: 'coaches', label: 'Coaches' },
  { slug: 'psychologists', label: 'Psychologists' },
  { slug: 'mindset-coaches', label: 'Mindset Coaches' },
  { slug: 'actors', label: 'Actors' },
  { slug: 'fitness-coaches', label: 'Fitness Coaches' },
  { slug: 'teachers', label: 'Teachers' },
];

export const useCaseBySlug = (slug) =>
  USE_CASES.find((u) => u.slug === String(slug || '').toLowerCase()) || null;

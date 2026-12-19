/**
 * prerender.js — the HTML a URL is served with BEFORE any JavaScript runs.
 * ========================================================================
 *
 * Why this exists. Search Console had 103 of the site's URLs parked in
 * "Discovered – currently not indexed": Google knew the addresses (from the
 * sitemap) but kept deferring the crawl. Three things about the raw HTML every
 * URL returned made that the rational choice for Googlebot:
 *
 *   1. Every page was the same empty `<div id="root">`. Nothing to index until
 *      the page had been queued for, and survived, a full JavaScript render.
 *   2. Every page's raw `<link rel="canonical">` pointed at the HOMEPAGE (the
 *      static default in index.html). seo.js corrected it after render, so the
 *      same URL declared two different canonicals depending on when you looked.
 *   3. No page linked to any other in a way a crawler follows — expert cards
 *      are `<button onClick>`. The sitemap was the only way in, which tells
 *      Google nothing about which pages matter.
 *
 * This module fixes all three at the source: for any public path it returns
 * the page's real `<head>` (title, description, canonical, robots, Open Graph,
 * JSON-LD) and a semantic `<body>` fragment — the expert's name, bio, sessions,
 * books and prices, with real `<a href>` links between profiles, books,
 * categories and posts. public/api/page.php splices both into index.html and
 * serves the result to EVERY visitor. React then mounts over it.
 *
 * ── Not cloaking, by construction ────────────────────────────────────────────
 * No User-Agent is inspected anywhere in this path. Browsers and crawlers get
 * byte-identical HTML, and the metadata comes from the SAME builders
 * (expertMeta, bookMeta, …) that src/utils/seo.js applies after mount, so the
 * pre-render and the rendered page cannot disagree about titles or canonicals.
 * Blog posts use the same renderPostBlocks the live page does.
 *
 * ── How it reaches the server ────────────────────────────────────────────────
 * functions/ cannot import from src/, so `npm run build:prerender` bundles this
 * file (and seo.js, categories.js, … which it imports) into
 * functions/generated/prerender.js — see vite.prerender.config.js. Everything
 * reachable from here must therefore stay free of browser globals at module
 * load and must not import the Firebase CLIENT SDK. Data comes in through the
 * `store` argument, which the Cloud Function implements with the Admin SDK.
 */

import {
  SITE_ORIGIN,
  bookMeta,
  blogMeta,
  blogPostMeta,
  defaultMeta,
  directoryMeta,
  expertMeta,
  infoMeta,
  loginMeta,
  makeMoneyMeta,
  noindexMeta,
  privacyMeta,
  useCaseMeta,
  safeImageUrl,
  serializeLd,
} from '../utils/seo';
import { EXPERT_CATEGORIES, categoryFromSlug, categorySlug, normalizeCategory, categoryBlurb } from '../data/categories';
import { RESERVED_HANDLES, normalizeHandle } from '../utils/handles';
import { USE_CASES, useCaseBySlug } from '../data/useCases';
import { bookSlugOf, bookSlugMatches } from '../utils/slug';
import { formatOfferPrice } from '../utils/price';
import { syntaxToHtml } from '../utils/richTextSyntax';
import { safeExternalUrl } from '../utils/externalUrl';
import { renderPostBlocks } from '../utils/blogRenderer';

/**
 * Mirrors STATIC_ROUTES in src/App.jsx: pages with a fixed address and fixed
 * content. Everything else that is reserved is an app screen with no address.
 */
const STATIC_PAGES = {
  privacy: { meta: privacyMeta, heading: 'Privacy Policy' },
  makemoney: { meta: makeMoneyMeta, heading: 'Make Money on mindGigs' },
  info: { meta: infoMeta, heading: 'Help & Guides' },
  login: { meta: loginMeta, heading: 'Log in to mindGigs' },
};

/**
 * Head for a path that has no content of its own to pre-render — an app screen
 * or a hidden profile. The generic title (the app replaces it after mount),
 * no canonical, noindex. Mirrors noindexMeta() minus a label we don't know yet.
 */
const APP_SCREEN_META = { ...defaultMeta(), canonical: null, noindex: true, jsonLd: null };

/** Same `active !== false` listing filter PublicProfile applies. */
const isListed = (item) => item && item.active !== false;

const LANDING_EXPERT_CAP = 24;
const POSTS_ON_PROFILE = 5;

// ─── HTML helpers ─────────────────────────────────────────────────────────────

/**
 * Escapes text for both element content and double-quoted attributes. Every
 * expert-controlled string goes through this or through a renderer that
 * escapes on its own (syntaxToHtml, renderPostBlocks) — never both, or the
 * page shows literal `&amp;`.
 */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/** Site-relative link from path segments that already passed URL checks. */
function href(...segments) {
  const clean = segments.map((s) => String(s || '').toLowerCase());
  if (clean.some((s) => !/^[a-z0-9-]+$/.test(s))) return null;
  return `/${clean.join('/')}`;
}

function link(url, label, attrs = '') {
  if (!url) return esc(label);
  return `<a href="${esc(url)}"${attrs}>${esc(label)}</a>`;
}

/** The expert's own rich-text syntax → HTML. syntaxToHtml escapes internally. */
function rich(value) {
  const raw = String(value ?? '').trim();
  return raw ? syntaxToHtml(raw) : '';
}

// `currencySource` is the ITEM's own currency (per-item), the caller passing
// `item.currency || expert` so a crawler sees the price in the same currency the
// buyer is charged, falling back to the expert's account currency.
function price(raw, currencySource) {
  const formatted = formatOfferPrice(raw, currencySource);
  return formatted ? `<p class="ssr-price">${esc(formatted)}</p>` : '';
}

function image(url, alt, size) {
  const safe = safeImageUrl(url);
  if (!safe || safe.includes('placeholder') || safe.includes('ui-avatars.com')) return '';
  return `<img src="${esc(safe)}" alt="${esc(alt)}" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}

function breadcrumbs(trail) {
  const items = trail.map((c) => `<li>${c.url ? link(c.url, c.name) : `<span aria-current="page">${esc(c.name)}</span>`}</li>`);
  return `<nav class="ssr-crumbs" aria-label="Breadcrumb"><ol>${items.join('')}</ol></nav>`;
}

function expertCard(e) {
  const url = href(e.handle);
  if (!url) return '';
  const category = normalizeCategory(e.category);
  return '<li class="ssr-card">'
    + `<a href="${esc(url)}">${image(e.imageThumb || e.image, e.name || e.handle, 64)}<strong>${esc(text(e.name) || e.handle)}</strong></a>`
    + (text(e.headline) ? `<p>${esc(text(e.headline))}</p>` : '')
    + (category ? `<p class="ssr-muted">${link(href('experts', categorySlug(category)), category)}</p>` : '')
    + '</li>';
}

function expertList(experts) {
  const cards = experts.map(expertCard).filter(Boolean);
  return cards.length ? `<ul class="ssr-grid">${cards.join('')}</ul>` : '';
}

/** Categories that actually have experts behind them — an empty one is thin content. */
function categoriesInUse(experts) {
  const counts = new Map();
  for (const e of experts) {
    const c = normalizeCategory(e.category);
    if (c && EXPERT_CATEGORIES.includes(c)) counts.set(c, (counts.get(c) || 0) + 1);
  }
  return EXPERT_CATEGORIES.filter((c) => counts.has(c)).map((c) => ({ name: c, count: counts.get(c) }));
}

function categoryLinks(experts) {
  const cats = categoriesInUse(experts);
  if (!cats.length) return '';
  return `<ul class="ssr-tags">${cats.map((c) => `<li>${link(href('experts', categorySlug(c.name)), `${c.name} (${c.count})`)}</li>`).join('')}</ul>`;
}

// ─── Page chrome ──────────────────────────────────────────────────────────────

/**
 * Deliberately plain. This is on screen only until React's first commit
 * replaces it, so it has to be readable and unbroken, not pretty. Scoped under
 * .ssr so nothing leaks into the app once it mounts.
 */
const STYLE = `<style>
.ssr{font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;max-width:1040px;margin:0 auto;padding:0 16px 48px}
.ssr a{color:#0f766e}.ssr img{border-radius:12px;object-fit:cover;max-width:100%;height:auto}
.ssr-top{display:flex;flex-wrap:wrap;gap:16px;align-items:center;padding:16px 0;border-bottom:1px solid #e2e8f0}
.ssr-top a{text-decoration:none;font-weight:600}.ssr-brand{font-size:1.25rem;margin-right:auto}
.ssr-crumbs ol{list-style:none;display:flex;flex-wrap:wrap;gap:6px;padding:0;margin:16px 0;font-size:.85rem}
.ssr-crumbs li+li:before{content:"›";margin-right:6px;color:#94a3b8}
.ssr h1{font-size:2rem;line-height:1.2;margin:16px 0 8px}.ssr h2{margin-top:32px}
.ssr-muted{color:#64748b;font-size:.9rem}.ssr-price{font-weight:700}
.ssr-grid,.ssr-items{list-style:none;padding:0;display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
.ssr-card,.ssr-items>li{border:1px solid #e2e8f0;border-radius:12px;padding:16px}
.ssr-card a{display:flex;gap:12px;align-items:center;text-decoration:none}
.ssr-tags{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.ssr-tags a{display:inline-block;padding:4px 12px;border-radius:99px;background:#f1f5f9;text-decoration:none;font-size:.85rem}
.ssr-foot{margin-top:48px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:.85rem}
</style>`;

function chrome(main, experts) {
  return `<div class="ssr" data-ssr>${STYLE}`
    + '<header class="ssr-top"><a class="ssr-brand" href="/">mindGigs</a>'
    + '<nav aria-label="Main"><a href="/experts">Experts</a> · <a href="/makemoney">Make Money</a> · <a href="/info">Help</a> · <a href="/login">Log in</a></nav></header>'
    + `<main>${main}</main>`
    + '<footer class="ssr-foot">'
    + (experts?.length ? `<h2>Browse experts by category</h2>${categoryLinks(experts)}` : '')
    + '<p><a href="/">Home</a> · <a href="/experts">All experts</a> · <a href="/makemoney">Make money</a> · <a href="/info">Help &amp; guides</a> · <a href="/privacy">Privacy</a></p>'
    + '</footer></div>';
}

// ─── <head> ───────────────────────────────────────────────────────────────────

/**
 * The same tags applySeo() writes into the live DOM, as a string. Replaces the
 * static defaults between the `ssr-head` markers in index.html, so there is
 * never a second og:title or a leftover homepage canonical for a crawler to
 * choose between.
 */
export function renderHead(meta) {
  const m = { ...defaultMeta(), jsonLd: null, ...meta };
  const url = m.canonical || `${SITE_ORIGIN}/`;
  const lines = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    m.canonical ? `<link rel="canonical" href="${esc(m.canonical)}">` : null,
    m.noindex ? '<meta name="robots" content="noindex, follow">' : null,
    `<meta property="og:type" content="${esc(m.type)}">`,
    '<meta property="og:site_name" content="mindGigs">',
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:image" content="${esc(m.image)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    '<meta property="og:locale" content="en_US">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${esc(m.image)}">`,
    // data-seo so applySeo() adopts this tag instead of appending a second.
    !m.noindex && m.jsonLd?.length
      ? `<script type="application/ld+json" data-seo>${serializeLd(m.jsonLd)}</script>`
      : null,
  ];
  return lines.filter(Boolean).join('\n  ');
}

// ─── Page bodies ──────────────────────────────────────────────────────────────

function landingBody(experts) {
  return '<h1>Stuck On Something? Book a Brilliant Mind</h1>'
    + '<p>Book a 1:1 video session with a verified expert who already solved the problem and get answers face to face.</p>'
    + '<p><a href="/experts">Book an Expert</a> · <a href="/makemoney">Become an Expert</a></p>'
    + '<p>Helping authors, experts, influencers and publishers monetize their knowledge, expertise, and audience.</p>'
    + (experts.length ? `<h2>Featured Experts</h2>${expertList(experts.slice(0, LANDING_EXPERT_CAP))}` : '')
    + (experts.length > LANDING_EXPERT_CAP ? `<p><a href="/experts">See all ${experts.length} experts</a></p>` : '')
    + '<h2>How it works</h2><ol><li>Pick your expert — browse verified experts and trusted specialties.</li>'
    + '<li>Book a session — choose a time that works for you.</li><li>Meet face to face over video and get your answer.</li></ol>';
}

function directoryBody(category, experts) {
  const listed = category ? experts.filter((e) => normalizeCategory(e.category) === category) : experts;
  const trail = [{ name: 'Home', url: '/' }, ...(category ? [{ name: 'Experts', url: '/experts' }, { name: category }] : [{ name: 'Experts' }])];
  return breadcrumbs(trail)
    + `<h1>${category ? `${esc(category)} Experts` : 'Explore Experts'}</h1>`
    + `<p>${category
      ? esc(categoryBlurb(category) || `Book a 1:1 video session with a verified ${category} expert. Compare profiles, sessions and pricing, then book in minutes.`)
      : 'Find and book 1-on-1 video sessions with verified experts in business, tech, finance, law, health, creative and coaching.'}</p>`
    + `<h2>Categories</h2>${categoryLinks(experts)}`
    + `<h2>${listed.length} ${listed.length === 1 ? 'expert' : 'experts'}</h2>`
    + (expertList(listed) || '<p>No experts listed in this category yet. <a href="/experts">Browse all experts</a>.</p>');
}

function itemsSection(title, items, renderItem) {
  const rendered = items.map(renderItem).filter(Boolean);
  return rendered.length ? `<section><h2>${esc(title)}</h2><ul class="ssr-items">${rendered.join('')}</ul></section>` : '';
}

function profileBody(expert, posts) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  const category = normalizeCategory(expert.category);
  const categoryUrl = category && EXPERT_CATEGORIES.includes(category) ? href('experts', categorySlug(category)) : null;

  const sessions = (expert.sessionsList || []).filter(isListed);
  const products = (expert.productsList || []).filter(isListed);
  const books = (expert.booksList || []).filter(isListed);
  const custom = (expert.customOfferingsList || []).filter(isListed);
  const highlights = (expert.highlightsList || []).filter(isListed);

  return breadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Experts', url: '/experts' },
    ...(categoryUrl ? [{ name: category, url: categoryUrl }] : []),
    { name },
  ])
    + '<article>'
    + image(expert.imageThumb || expert.image, name, 160)
    + `<h1>${esc(name)}</h1>`
    + (text(expert.headline) ? `<p><strong>${esc(text(expert.headline))}</strong></p>` : '')
    + (categoryUrl ? `<p class="ssr-muted">${link(categoryUrl, category)}</p>` : '')
    // Visible rating in the pre-render, so a non-JS crawler sees the same rating
    // the AggregateRating JSON-LD declares (the live app renders the full
    // Reviews section). Only when there's at least one real review.
    + (Number(expert.ratingCount) > 0 && Number(expert.ratingAvg) > 0
      ? `<p class="ssr-muted">Rated ${(Math.round(Number(expert.ratingAvg) * 10) / 10).toFixed(1)} out of 5 from ${Math.round(Number(expert.ratingCount))} review${Math.round(Number(expert.ratingCount)) === 1 ? '' : 's'}</p>`
      : '')
    + (expert.bio ? `<section><h2>About ${esc(name)}</h2>${rich(expert.bio)}</section>` : '')
    + itemsSection('1:1 Sessions', sessions, (s) => `<li><h3>${esc(text(s.title) || `Session with ${name}`)}</h3>`
      + (text(s.duration) ? `<p class="ssr-muted">${esc(text(s.duration))}</p>` : '')
      + rich(s.desc) + price(s.price, s.currency || expert) + '</li>')
    + itemsSection('Books', books, (b) => {
      const title = text(b.title);
      if (!title) return '';
      return `<li>${image(b.coverThumb || b.coverUrl, title, 120)}<h3>${link(href(handle, bookSlugOf(b)), title)}</h3>`
        + (text(b.tagline) ? `<p>${esc(text(b.tagline))}</p>` : '') + price(b.price, b.currency || expert) + '</li>';
    })
    + itemsSection('Products', products, (p) => text(p.title) && `<li><h3>${esc(text(p.title))}</h3>`
      + rich(p.description || p.desc) + price(p.price, p.currency || expert) + '</li>')
    + itemsSection('Custom Offerings', custom, (c) => text(c.title) && `<li><h3>${esc(text(c.title))}</h3>`
      + (text(c.duration) ? `<p class="ssr-muted">${esc(text(c.duration))}</p>` : '')
      + rich(c.desc) + price(c.price, c.currency || expert) + '</li>')
    + itemsSection('Highlights', highlights, (h) => {
      const title = text(h.title);
      if (!title) return '';
      const url = safeExternalUrl(h.link);
      // External and expert-supplied: nofollow so the profile doesn't vouch
      // for wherever it points.
      return `<li>${url ? link(url, title, ' rel="nofollow noopener"') : esc(title)}</li>`;
    })
    + (expert.blogEnabled && posts.length
      ? `<section><h2>${link(href(handle, 'blog'), `${name}'s Blog`)}</h2><ul>`
        + posts.slice(0, POSTS_ON_PROFILE).map((p) => `<li>${link(href(handle, 'blog', p.slug), text(p.title))}</li>`).join('')
        + '</ul></section>'
      : '')
    + '</article>';
}

function bookBody(book, expert) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  const title = text(book.title);
  const author = text(book.author) || name;
  const otherBooks = (expert.booksList || []).filter((b) => isListed(b) && text(b.title) && text(b.title) !== title);
  // The expert's optional book website. Normalised to an absolute URL and
  // restricted to http(s) so a stray "javascript:" value can't become a link.
  const websiteUrl = (() => {
    const raw = text(book.websiteUrl);
    if (!raw) return null;
    const abs = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return /^https?:\/\//i.test(abs) ? abs : null;
  })();

  return breadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Experts', url: '/experts' },
    { name, url: href(handle) },
    { name: title },
  ])
    + '<article>'
    + image(book.coverThumb || book.coverUrl, title, 240)
    + `<h1>${esc(title)}</h1>`
    + `<p>by ${link(href(handle), author)}</p>`
    + (text(book.tagline) ? `<p><strong>${esc(text(book.tagline))}</strong></p>` : '')
    + (text(book.format) ? `<p class="ssr-muted">${esc(text(book.format))}</p>` : '')
    + (websiteUrl ? `<p>${link(websiteUrl, 'Visit Website', ' target="_blank" rel="noopener noreferrer nofollow"')}</p>` : '')
    + price(book.price, book.currency || expert)
    + (book.overview ? `<section><h2>About this book</h2>${rich(book.overview)}</section>` : '')
    + `<p>${link(href(handle), `Book a 1:1 session with ${name}`)}</p>`
    + '</article>'
    + (otherBooks.length
      ? `<section><h2>More books by ${esc(name)}</h2><ul>${otherBooks.map((b) => `<li>${link(href(handle, bookSlugOf(b)), text(b.title))}</li>`).join('')}</ul></section>`
      : '');
}

function blogIndexBody(expert, posts) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  return breadcrumbs([{ name: 'Home', url: '/' }, { name, url: href(handle) }, { name: 'Blog' }])
    + `<h1>${esc(`${name}'s Blog`)}</h1>`
    + (text(expert.headline) ? `<p>${esc(text(expert.headline))}</p>` : '')
    + (posts.length
      ? `<ul class="ssr-items">${posts.map((p) => `<li><h2>${link(href(handle, 'blog', p.slug), text(p.title))}</h2>`
        + (text(p.excerpt) ? `<p>${esc(text(p.excerpt))}</p>` : '')
        + (p.publishedAt ? `<p class="ssr-muted"><time datetime="${esc(p.publishedAt)}">${esc(String(p.publishedAt).slice(0, 10))}</time></p>` : '')
        + '</li>').join('')}</ul>`
      : '<p>No posts published yet.</p>')
    + `<p>${link(href(handle), `Book a 1:1 session with ${name}`)}</p>`;
}

function blogPostBody(post, expert) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  const title = text(post.title);
  return breadcrumbs([
    { name: 'Home', url: '/' },
    { name, url: href(handle) },
    { name: 'Blog', url: href(handle, 'blog') },
    { name: title },
  ])
    + '<article>'
    + `<h1>${esc(title)}</h1>`
    + `<p class="ssr-muted">By ${link(href(handle), name)}`
    + (post.publishedAt ? ` · <time datetime="${esc(post.publishedAt)}">${esc(String(post.publishedAt).slice(0, 10))}</time>` : '')
    + '</p>'
    // Already escaped and sanitised by the shared renderer — the same one the
    // live page uses — so it is not escaped again here.
    + renderPostBlocks(post.blocks, post.style)
    + '</article>'
    + `<p>${link(href(handle, 'blog'), `More from ${name}'s blog`)} · ${link(href(handle), `Book a 1:1 session with ${name}`)}</p>`;
}

function staticBody(page) {
  const meta = page.meta();
  return breadcrumbs([{ name: 'Home', url: '/' }, { name: page.heading }])
    + `<h1>${esc(page.heading)}</h1><p>${esc(meta.description)}</p>`;
}

// Crawlable body for a /use-cases/{slug} page. The React template renders the
// same copy client-side; this gives a crawler the headline, subtitle, intro and
// earn paragraphs plus the CTA without waiting on hydration.
function useCaseBody(entry) {
  const persona = String(entry.menuLabel || '').toLowerCase();
  const offerings = Array.isArray(entry.offerings) ? entry.offerings : [];
  const tips = Array.isArray(entry.tips) ? entry.tips : [];
  const faqs = Array.isArray(entry.faqs) ? entry.faqs : [];

  const offerHtml = offerings.length
    ? `<h2>What you can offer</h2><ul>`
      + offerings.map((o) => `<li><strong>${esc(o.title)}</strong> — ${esc(o.text)}</li>`).join('')
      + `</ul>`
    : '';

  const setupHtml = `<h2>How to get started</h2><ol>`
    + `<li>Create your page — claim your personal mindGigs link.</li>`
    + `<li>Add what you offer and set your own prices.</li>`
    + `<li>Set your availability so bookings land only when you want to work.</li>`
    + `<li>Share your link anywhere your audience already is.</li>`
    + `<li>Get booked and paid upfront, and keep 70%.</li>`
    + `</ol>`;

  const tipsHtml = tips.length
    ? `<h2>Tips to earn more</h2><ul>`
      + tips.map((t) => `<li>${esc(t)}</li>`).join('')
      + `</ul>`
    : '';

  const faqHtml = faqs.length
    ? `<h2>Frequently asked questions</h2>`
      + faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')
    : '';

  return breadcrumbs([{ name: 'Home', url: '/' }, { name: 'Guides' }, { name: entry.menuLabel }])
    + `<h1>${esc(entry.title)}</h1>`
    + `<p>${esc(entry.subtitle)}</p>`
    + `<h2>What mindGigs is for ${esc(persona)}</h2>`
    + `<p>${esc(entry.intro)}</p>`
    + offerHtml
    + setupHtml
    + `<h2>How you get paid</h2>`
    + `<p>${esc(entry.earn)}</p>`
    + tipsHtml
    + faqHtml
    + `<p>${link(SITE_ORIGIN, 'Get started on mindGigs')}</p>`;
}

function notFoundBody() {
  return '<h1>Page not found</h1>'
    + '<p>There is no expert or page at this address. It may have been renamed.</p>'
    + '<p><a href="/experts">Browse all experts</a> · <a href="/">Go to the homepage</a></p>';
}

// ─── Router ───────────────────────────────────────────────────────────────────

/**
 * A path → { status, head, body }.
 *
 * Mirrors the route parsing in src/App.jsx (getPendingPathFromLocation,
 * getDirectoryRouteFromLocation, getStaticRouteFromLocation). Keep them in
 * step: a path this reads differently from the app would pre-render one page
 * and then mount another.
 *
 * `store` is the data layer, supplied by the caller:
 *   listExperts()            → public experts (isExpert, profileActive !== false)
 *   findExpert(handle)       → { state: 'public' | 'hidden' | 'missing', expert }
 *   listPosts(handle)        → published posts, newest first
 *   findPost(handle, slug)   → one published post, or null
 *
 * `status` is 404 only when the store positively says a handle does not exist.
 * App screens (dashboards, signup, …) return 200 with a noindex head and no
 * body — they have no content of their own to pre-render.
 */
export async function prerenderPath(rawPath, store) {
  const parts = String(rawPath || '')
    .split('?')[0]
    .split('#')[0]
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try { return decodeURIComponent(p); } catch { return p; }
    });
  const first = (parts[0] || '').toLowerCase();

  if (!parts.length) {
    const experts = await store.listExperts();
    return { status: 200, head: renderHead(defaultMeta()), body: chrome(landingBody(experts), experts) };
  }

  if (first === 'experts') {
    const experts = await store.listExperts();
    const category = parts[1] ? categoryFromSlug(parts[1]) : null;
    return {
      status: 200,
      head: renderHead(directoryMeta(category, category ? experts.filter((e) => normalizeCategory(e.category) === category) : experts)),
      body: chrome(directoryBody(category, experts), experts),
    };
  }

  if (parts.length === 1 && STATIC_PAGES[first]) {
    const page = STATIC_PAGES[first];
    const experts = await store.listExperts();
    return { status: 200, head: renderHead(page.meta()), body: chrome(staticBody(page), experts) };
  }

  // /use-cases/{slug} — the per-audience landing pages. A known slug pre-renders
  // its own indexable head and a crawlable body; the bare /use-cases parent and
  // an unknown slug carry no page, so they stay noindex (parent) or 404 (slug).
  if (first === 'use-cases') {
    const slug = (parts[1] || '').toLowerCase();
    if (!slug) {
      return { status: 200, head: renderHead(useCaseMeta(null, null)), body: '' };
    }
    const entry = useCaseBySlug(slug);
    if (!entry) {
      const experts = await store.listExperts();
      return { status: 404, head: renderHead(noindexMeta('Page not found')), body: chrome(notFoundBody(), experts) };
    }
    const experts = await store.listExperts();
    return { status: 200, head: renderHead(useCaseMeta(entry, slug)), body: chrome(useCaseBody(entry), experts) };
  }

  const handle = normalizeHandle(parts[0]);
  if (!handle || RESERVED_HANDLES.has(handle)) {
    return { status: 200, head: renderHead(APP_SCREEN_META), body: '' };
  }

  const found = await store.findExpert(handle);
  if (!found || found.state === 'missing') {
    const experts = await store.listExperts();
    return { status: 404, head: renderHead(noindexMeta('Page not found')), body: chrome(notFoundBody(), experts) };
  }
  if (found.state !== 'public') {
    // Pulled from public view by an admin. The app may still render it for a
    // direct link, but nothing about it should be indexed.
    return { status: 200, head: renderHead(APP_SCREEN_META), body: '' };
  }

  // The canonical and every link below are built from the handle ON THE DOC,
  // not the one typed in the address bar, so /AhmedRauf999 and /ahmedrauf999/ both
  // point at the same canonical URL.
  const expert = { ...found.expert, handle: normalizeHandle(found.expert.handle) || handle };
  const experts = await store.listExperts();
  const second = (parts[1] || '').toLowerCase();

  if (second === 'blog') {
    if (expert.blogEnabled) {
      const postSlug = (parts[2] || '').toLowerCase();
      const post = postSlug ? await store.findPost(handle, postSlug) : null;
      if (post) {
        return {
          status: 200,
          head: renderHead(blogPostMeta(post, expert, postSlug)),
          body: chrome(blogPostBody(post, expert), experts),
        };
      }
      const posts = await store.listPosts(handle);
      return { status: 200, head: renderHead(blogMeta(expert)), body: chrome(blogIndexBody(expert, posts), experts) };
    }
    // No blog: the app shows the profile, so the profile is what this is.
  } else if (second) {
    const book = (expert.booksList || []).find((b) => isListed(b) && bookSlugMatches(b, second));
    if (book) {
      return {
        status: 200,
        head: renderHead(bookMeta(book, expert, bookSlugOf(book))),
        body: chrome(bookBody(book, expert), experts),
      };
    }
    // Unknown book: the app falls back to the expert's profile, and the
    // canonical (the profile URL) tells Google this address is that page.
  }

  const posts = expert.blogEnabled ? await store.listPosts(handle) : [];
  return { status: 200, head: renderHead(expertMeta(expert)), body: chrome(profileBody(expert, posts), experts) };
}

// ─── Sitemap ──────────────────────────────────────────────────────────────────

const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]
));

function urlEntry(loc, lastmod) {
  return `  <url>\n    <loc>${xmlEsc(loc)}</loc>${lastmod ? `\n    <lastmod>${xmlEsc(lastmod)}</lastmod>` : ''}\n  </url>`;
}

/**
 * sitemap.xml, from live data, on every request (cached upstream).
 *
 * Replaces the hand-run scripts/generateSitemap.js as the source of truth —
 * that one needed Firestore credentials on the build machine and silently
 * drifted whenever an expert joined between deploys. Same inclusion rules.
 *
 * No changefreq/priority: Google ignores both. `lastmod` is emitted only where
 * the data actually records a modification time — a made-up lastmod teaches
 * Google to ignore the field for the whole site.
 */
export function renderSitemap(experts, postsByHandle) {
  const entries = [
    urlEntry(`${SITE_ORIGIN}/`),
    urlEntry(`${SITE_ORIGIN}/experts`),
    urlEntry(`${SITE_ORIGIN}/makemoney`),
    urlEntry(`${SITE_ORIGIN}/info`),
    urlEntry(`${SITE_ORIGIN}/privacy`),
    urlEntry(`${SITE_ORIGIN}/login`),
    ...USE_CASES.map((uc) => urlEntry(`${SITE_ORIGIN}/use-cases/${uc.slug}`)),
    ...categoriesInUse(experts).map((c) => urlEntry(`${SITE_ORIGIN}/experts/${categorySlug(c.name)}`)),
  ];

  const sorted = [...experts].sort((a, b) => String(a.handle || '').localeCompare(String(b.handle || '')));
  for (const e of sorted) {
    const handle = normalizeHandle(e.handle);
    if (!handle || RESERVED_HANDLES.has(handle)) continue;
    entries.push(urlEntry(`${SITE_ORIGIN}/${handle}`));

    const posts = e.blogEnabled ? (postsByHandle.get(handle) || []) : [];
    if (posts.length) {
      entries.push(urlEntry(`${SITE_ORIGIN}/${handle}/blog`));
      for (const p of posts) {
        if (!/^[a-z0-9-]+$/.test(String(p.slug || ''))) continue;
        entries.push(urlEntry(`${SITE_ORIGIN}/${handle}/blog/${p.slug}`, String(p.updatedAt || p.publishedAt || '').slice(0, 10) || null));
      }
    }

    for (const b of (e.booksList || [])) {
      if (!isListed(b)) continue;
      const slug = bookSlugOf(b);
      if (slug) entries.push(urlEntry(`${SITE_ORIGIN}/${handle}/${slug}`));
    }
  }

  return ['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''].join('\n');
}

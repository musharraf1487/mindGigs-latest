/**
 * MindGigs – Sitemap generator
 * ============================
 * SUPERSEDED for the live site (2026-09-19): /sitemap.xml is now generated on
 * request by the `sitemap` Cloud Function via public/api/sitemap.php — see
 * docs-vault/prerender.md. This script now only refreshes public/sitemap.xml,
 * which page.php serves as a last-resort fallback if the function is down.
 *
 * Writes public/sitemap.xml from the live Firestore expert list.
 *
 * This has to be generated rather than hand-written because the crawlable URL
 * surface IS the expert list. Look at nav() in src/App.jsx: it only ever writes
 * a real address-bar path for five pages —
 *
 *   /{handle}              public-profile
 *   /{handle}/{book-slug}  book-detail
 *   /experts               the directory
 *   /experts/{category}    the directory, filtered
 *   /privacy               the privacy policy
 *   /login                 the sign-in page
 *
 * — and leaves the URL untouched for everything else. Login, signup and the
 * dashboards have no distinct URL at all; they render at whatever path the
 * visitor happened to be on, and src/utils/seo.js marks them noindex.
 *
 * The category pages come from the taxonomy in src/data/categories.js, but
 * which of them are LISTED depends on the roster, so they belong here with the
 * rest of the live data rather than in a static file.
 *
 * Mirrors the public query in src/App.jsx exactly: isExpert === true, minus
 * anyone the admin has toggled off with profileActive === false. An expert with
 * no claimed handle has no URL and is skipped.
 *
 * Usage:
 *   node scripts/generateSitemap.js            # write public/sitemap.xml
 *   node scripts/generateSitemap.js --dry-run  # print what it would write
 *
 * Re-run it before a deploy when experts have joined, then upload public/ (or
 * dist/, which Vite copies it into) alongside the rest of the build. It is NOT
 * wired into `npm run build` on purpose — the build would then need Firestore
 * credentials, and a build machine without them would silently ship an empty
 * sitemap.
 */

import { createRequire } from 'module';
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { slugify } from '../src/utils/slug.js';
import { EXPERT_CATEGORIES, normalizeCategory, categorySlug } from '../src/data/categories.js';

const require = createRequire(import.meta.url);
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();

const DRY_RUN = process.argv.includes('--dry-run');
const ORIGIN = 'https://www.mindgigs.com';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sitemap.xml');

// XML predefined entities. Handles are already restricted to [a-z0-9-] by
// normalizeHandle, but book slugs derive from expert-entered titles, so this
// stays honest rather than trusting the input.
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]
  ));

function urlEntry({ loc, changefreq, priority, lastmod }) {
  return [
    '  <url>',
    `    <loc>${esc(loc)}</loc>`,
    lastmod ? `    <lastmod>${lastmod}</lastmod>` : null,
    `    <changefreq>${changefreq}</changefreq>`,
    `    <priority>${priority}</priority>`,
    '  </url>',
  ].filter(Boolean).join('\n');
}

async function main() {
  const snap = await db.collection('users').where('isExpert', '==', true).get();

  const today = new Date().toISOString().slice(0, 10);
  const entries = [urlEntry({ loc: `${ORIGIN}/`, changefreq: 'daily', priority: '1.0', lastmod: today })];

  let experts = 0;
  let books = 0;
  let categories = 0;
  let skippedInactive = 0;
  let skippedNoHandle = 0;

  // Sorted by handle so an unchanged expert list produces a byte-identical
  // file — otherwise every run churns the diff for no reason.
  const docs = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.handle || '').localeCompare(String(b.handle || '')));

  // The directory index, plus one page per category that actually has experts
  // behind it. Only categories in use are listed, matching the pills the
  // directory renders — submitting /experts/{slug} for an empty category asks
  // Google to index a page that shows nothing and reads as thin content.
  //
  // Collected from the same normalizeCategory() the directory filters on, so a
  // legacy value like "Designers" counts toward the page that replaced it
  // rather than generating a URL of its own.
  const inUse = new Set();
  for (const e of docs) {
    if (e.profileActive === false || !e.handle) continue;
    const c = normalizeCategory(e.category);
    if (c) inUse.add(c);
  }

  entries.push(urlEntry({ loc: `${ORIGIN}/experts`, changefreq: 'daily', priority: '0.9', lastmod: today }));

  // The privacy policy and the login page. The only non-expert pages here
  // besides the homepage and the directory — both have a fixed address and
  // fixed content, so unlike the rest of the signed-in app screens they're
  // real, citable URLs. Low priority and yearly: they should be findable, not
  // competing with the pages that sell anything.
  //
  // A login page in a sitemap is unusual, and it's here on purpose: "<brand>
  // login" is a navigational search, and without this the only way Google
  // finds the URL is the header link on every page.
  // /info is the Help & Guides hub — real content answering the questions people
  // search before they've heard of us, so it ranks above privacy/login. Monthly
  // because the article list grows.
  entries.push(urlEntry({ loc: `${ORIGIN}/info`, changefreq: 'monthly', priority: '0.6' }));
  entries.push(urlEntry({ loc: `${ORIGIN}/privacy`, changefreq: 'yearly', priority: '0.3' }));
  entries.push(urlEntry({ loc: `${ORIGIN}/login`, changefreq: 'yearly', priority: '0.3' }));

  for (const c of EXPERT_CATEGORIES) {
    if (!inUse.has(c)) continue;
    entries.push(urlEntry({ loc: `${ORIGIN}/experts/${categorySlug(c)}`, changefreq: 'weekly', priority: '0.7' }));
    categories++;
  }

  // Published posts, keyed by handle. One query for the whole platform rather
  // than one per expert: a sitemap run touching every seller doc individually
  // would be hundreds of reads to list what is a single indexed query.
  const postsByHandle = new Map();
  let posts = 0;
  {
    const snap = await db.collection('blogPosts').where('status', '==', 'published').get();
    for (const d of snap.docs) {
      const p = d.data();
      if (!p.handle || !p.slug) continue;
      if (!postsByHandle.has(p.handle)) postsByHandle.set(p.handle, []);
      postsByHandle.get(p.handle).push(p);
    }
  }

  for (const e of docs) {
    if (e.profileActive === false) { skippedInactive++; continue; }
    if (!e.handle) { skippedNoHandle++; continue; }

    entries.push(urlEntry({ loc: `${ORIGIN}/${e.handle}`, changefreq: 'weekly', priority: '0.8' }));
    experts++;

    // The blog index and every published post. Gated on blogEnabled for the
    // same reason ogProxy is: an expert who never turned the blog on has no
    // blog page, and listing one would submit a URL that renders empty.
    if (e.blogEnabled) {
      const mine = postsByHandle.get(e.handle) || [];
      if (mine.length) {
        entries.push(urlEntry({ loc: `${ORIGIN}/${e.handle}/blog`, changefreq: 'weekly', priority: '0.7' }));
        for (const p of mine) {
          entries.push(urlEntry({
            loc: `${ORIGIN}/${e.handle}/blog/${p.slug}`,
            changefreq: 'monthly',
            priority: '0.6',
            // The article's own dateline, so a re-crawl is prompted by an edit
            // rather than by the day the sitemap happened to be regenerated.
            lastmod: (p.updatedAt || p.publishedAt || '').slice(0, 10) || undefined,
          }));
          posts++;
        }
      }
    }

    // Same `active !== false` listing filter PublicProfile applies before it
    // renders a book card — an unlisted book has no reachable page.
    for (const b of (e.booksList || [])) {
      if (b?.active === false) continue;
      const slug = slugify(b?.title);
      if (!slug) continue;
      entries.push(urlEntry({ loc: `${ORIGIN}/${e.handle}/${slug}`, changefreq: 'monthly', priority: '0.6' }));
      books++;
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');

  console.log(`experts: ${experts}  books: ${books}  posts: ${posts}  categories: ${categories}  urls: ${entries.length}`);
  if (skippedInactive) console.log(`skipped (profileActive false): ${skippedInactive}`);
  if (skippedNoHandle) console.log(`skipped (no handle claimed): ${skippedNoHandle}`);

  if (DRY_RUN) {
    console.log('\n--- dry run, not written ---\n');
    console.log(xml);
    return;
  }

  writeFileSync(OUT, xml, 'utf8');
  console.log(`wrote ${OUT}`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('Sitemap generation failed:', err);
  process.exit(1);
});

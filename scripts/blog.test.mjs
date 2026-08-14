/**
 * Tests for the expert blog — the parts a wrong answer ships publicly.
 *
 *   npm run test:blog
 *
 * Four jobs:
 *
 * 1. The web renderer emits SEMANTIC html, not the email renderer's tables. A
 *    blog page built from `<table>` layout is invisible as an article to the
 *    thing the blog exists for, so this is not a style preference.
 * 2. The ESM source and the generated CJS copy render byte-identically, so the
 *    crawler HTML and the reader's page cannot drift — the same guarantee
 *    test:newsletter makes for the mailer, and the reason a crawler being shown
 *    different words from a reader is impossible here by construction.
 * 3. The structured data is correct and stays correct: `datePublished` is the
 *    dateline and must not move when a typo is fixed, canonical URLs point at
 *    the reader-facing address, and a post with no dates omits them rather than
 *    emitting nulls.
 * 4. Hostile input stays inert. Post titles and blocks are written by an expert
 *    and rendered into a page served to strangers AND into a JSON-LD block, so
 *    a title containing `</script>` must not be able to break out of it.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import * as esm from '../src/utils/blogRenderer.js';
import { blogMeta, blogPostMeta } from '../src/utils/seo.js';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`ok   ${name}`); return; }
  fail += 1;
  console.log(`FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
};

/* ── 1. the generated copy is current ─────────────────────────────────────── */

try {
  execFileSync('node', [resolve(here, 'syncNewsletterRenderer.mjs'), '--check'], { stdio: 'pipe' });
  ok('functions/blogRenderer.js is up to date', true);
} catch {
  ok('functions/blogRenderer.js is up to date', false,
    'STALE — the crawler HTML would differ from the page. Run: npm run sync:newsletter');
}

const cjs = require('../functions/blogRenderer.js');

/* ── fixtures ─────────────────────────────────────────────────────────────── */

const textBlock = (nodes) => ({ type: 'text', doc: { content: nodes } });
const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

const FIXTURES = {
  'headings and prose': [textBlock([
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why pricing matters' }] },
    para('Charge what it is worth.'),
  ])],
  'marks and links': [textBlock([{
    type: 'paragraph',
    content: [
      { type: 'text', marks: [{ type: 'bold' }], text: 'Bold' },
      { type: 'text', text: ' and ' },
      { type: 'text', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }], text: 'a link' },
    ],
  }])],
  'lists and quotes': [textBlock([
    { type: 'bulletList', content: [{ type: 'listItem', content: [para('One')] }] },
    { type: 'blockquote', content: [para('Quoted')] },
  ])],
  'image, button, divider, spacer': [
    { type: 'image', url: 'https://example.com/a.png', alt: 'A chart' },
    { type: 'button', label: 'Book a call', href: 'https://example.com' },
    { type: 'divider' },
    { type: 'spacer', height: 32 },
  ],
  'hostile input': [
    textBlock([para('<script>alert(1)</script>')]),
    { type: 'image', url: 'javascript:alert(1)', alt: '"><script>x</script>' },
    { type: 'button', label: '</a><script>x</script>', href: 'javascript:alert(1)' },
  ],
};

/* ── 2. ESM and CJS agree, and the output is semantic ─────────────────────── */

for (const [name, blocks] of Object.entries(FIXTURES)) {
  const a = esm.renderPostBlocks(blocks, {});
  const b = cjs.renderPostBlocks(blocks, {});
  ok(`${name}: ESM and CJS render identically`, a === b);
  ok(`${name}: no email tables`, !/<table|<td[ >]|<tr[ >]/.test(a), a.slice(0, 120));
}

const semantic = esm.renderPostBlocks(FIXTURES['headings and prose'], {});
ok('heading renders as <h2>', /<h2[^>]*>Why pricing matters<\/h2>/.test(semantic));
ok('prose renders as <p>', /<p[^>]*>Charge what it is worth\.<\/p>/.test(semantic));

const media = esm.renderPostBlocks(FIXTURES['image, button, divider, spacer'], {});
ok('image renders as <figure>', /<figure/.test(media));
ok('image is lazy-loaded', /loading="lazy"/.test(media));
ok('divider renders as a real <hr>', /<hr/.test(media));

ok('firstPostImage finds the cover', esm.firstPostImage(FIXTURES['image, button, divider, spacer']) === 'https://example.com/a.png');
ok('firstPostImage returns null when there is none', esm.firstPostImage(FIXTURES['headings and prose']) === null);
ok('firstPostImage rejects a javascript: url', esm.firstPostImage([{ type: 'image', url: 'javascript:alert(1)' }]) === null);

/* ── 4. hostile input stays inert ─────────────────────────────────────────── */

const hostile = esm.renderPostBlocks(FIXTURES['hostile input'], {});
ok('script tag in prose is escaped', !/<script>alert/.test(hostile), hostile.slice(0, 200));
ok('javascript: image src is dropped', !/src="javascript:/.test(hostile));
ok('javascript: button href is dropped', !/href="javascript:/.test(hostile));
ok('button with no valid href renders inert', /<span style="[^"]*">&lt;\/a&gt;/.test(hostile), hostile.slice(-260));

/* ── 3. structured data ───────────────────────────────────────────────────── */

const expert = { handle: 'janedoe', name: 'Jane Doe', headline: 'Brand strategist', image: 'https://x.test/a.jpg' };
const post = {
  title: 'Why pricing matters',
  slug: 'why-pricing-matters',
  excerpt: 'A short lead-in about pricing.',
  publishedAt: '2026-08-01T10:00:00.000Z',
  updatedAt: '2026-08-10T09:00:00.000Z',
};

const bm = blogMeta(expert);
ok('blog index canonical', bm.canonical === 'https://www.mindgigs.com/janedoe/blog', String(bm.canonical));
ok('blog index is a Blog, not a BlogPosting', bm.jsonLd.some((n) => n['@type'] === 'Blog'));

const pm = blogPostMeta(post, expert, 'why-pricing-matters');
const ld = pm.jsonLd.find((n) => n['@type'] === 'BlogPosting');
ok('post canonical', pm.canonical === 'https://www.mindgigs.com/janedoe/blog/why-pricing-matters', String(pm.canonical));
ok('post og:type is article', pm.type === 'article');
ok('datePublished is the dateline, not the edit time', ld.datePublished === '2026-08-01T10:00:00.000Z');
ok('dateModified carries the edit', ld.dateModified === '2026-08-10T09:00:00.000Z');
ok('author links to the profile', ld.author.url === 'https://www.mindgigs.com/janedoe');
ok('post isPartOf the blog', ld.isPartOf['@id'] === 'https://www.mindgigs.com/janedoe/blog');
ok('no post falls back to the blog index', blogPostMeta(null, expert).canonical === bm.canonical);
ok('no handle yields no canonical', blogMeta({ name: 'X' }).canonical === null);

const dateless = blogPostMeta({ title: 'T', slug: 't' }, expert, 't').jsonLd.find((n) => n['@type'] === 'BlogPosting');
ok('missing dates are omitted, not null-filled', !('datePublished' in dateless));

/* ── the crawler response builder, extracted from the shipped source ──────── */

const fnSrc = readFileSync(resolve(here, '../functions/index.js'), 'utf8');
const start = fnSrc.indexOf('  const isDocument = !!og.body;');
const end = fnSrc.indexOf('</html>`;', start) + '</html>`;'.length;
ok('ogProxy response builder is findable', start > 0 && end > start);

const esc = (s) => String(s || '')
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');

function buildResponse(og) {
  const ctx = { og, esc, JSON, html: null };
  vm.createContext(ctx);
  vm.runInContext(`${fnSrc.slice(start, end)}\nthis.html = html;`, ctx);
  return ctx.html;
}

const postHtml = buildResponse({
  title: 'Why pricing matters — mindGigs',
  description: 'A lead-in.',
  image: 'https://www.mindgigs.com/i.png',
  url: 'https://www.mindgigs.com/janedoe/blog/why-pricing-matters',
  type: 'article',
  publishedTime: '2026-08-01T10:00:00.000Z',
  modifiedTime: '2026-08-10T09:00:00.000Z',
  author: 'Jane Doe',
  jsonLd: { '@type': 'BlogPosting', headline: 'Pricing </script><script>alert(1)</script>' },
  body: esm.renderPostBlocks(FIXTURES['headings and prose'], {}),
});

// The important one: a meta refresh reads as a redirect to a search crawler,
// so a post served with one would never be indexed.
ok('crawler post: no meta refresh', !/http-equiv="refresh"/.test(postHtml));
ok('crawler post: canonical points at the reader URL', postHtml.includes('<link rel="canonical" href="https://www.mindgigs.com/janedoe/blog/why-pricing-matters"'));
ok('crawler post: article:published_time', postHtml.includes('article:published_time'));
ok('crawler post: body text is present', postHtml.includes('Charge what it is worth.'));
ok('crawler post: </script> in JSON-LD is neutralised', !/<\/script><script>alert/.test(postHtml));

const cardHtml = buildResponse({
  title: 'Jane Doe — mindGigs', description: 'Brand strategist', image: 'https://x.test/i.png',
  url: 'https://www.mindgigs.com/janedoe', type: 'profile',
  jsonLd: null, body: null, publishedTime: null, modifiedTime: null, author: null,
});
ok('social card: meta refresh preserved', /http-equiv="refresh"/.test(cardHtml));
ok('social card: no article tags leak in', !/article:published_time/.test(cardHtml));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

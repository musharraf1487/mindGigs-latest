/**
 * Tests for the server-rendered first paint — src/ssr/prerender.js, as bundled
 * into functions/generated/prerender.js.
 *
 *   npm run test:prerender
 *
 * What a wrong answer here costs: every public page is served with this HTML,
 * to every visitor and to Google. So:
 *
 * 1. The committed bundle is what the source builds to. The Cloud Function
 *    requires the bundle, not the source; a stale one means shipping the old
 *    renderer with no error anywhere.
 * 2. Status codes are honest: 404 only for a handle nobody holds, never for an
 *    app screen or a hidden profile (either would de-index or leak).
 * 3. Canonicals match the ones seo.js sets after mount, whatever case or
 *    trailing slash the URL was typed with.
 * 4. Expert-controlled text stays inert in the body and in JSON-LD.
 * 5. The page is crawlable: profiles link to their own books and category
 *    (peer/"More experts" suggestions were removed by request).
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const require = createRequire(import.meta.url);

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`ok   ${name}`); return; }
  fail += 1;
  console.log(`FAIL ${name}${detail ? `\n     ${detail}` : ''}`);
};

// ── 1. bundle is fresh ───────────────────────────────────────────────────────
const committedPath = resolve(root, 'functions/generated/prerender.js');
const outDir = mkdtempSync(resolve(tmpdir(), 'prerender-'));
execFileSync('npx', ['vite', 'build', '--config', 'vite.prerender.config.js', '--outDir', outDir, '--logLevel', 'silent'], { cwd: root });
ok('functions/generated/prerender.js is up to date (run npm run build:prerender)',
  readFileSync(committedPath, 'utf8') === readFileSync(resolve(outDir, 'prerender.js'), 'utf8'));

const lib = require(committedPath);

// ── fixtures ─────────────────────────────────────────────────────────────────
const experts = [
  {
    handle: 'amiranzur', name: 'Amir </script><b>Anzur</b>', headline: 'Author & coach',
    category: 'Writing & Publishing', blogEnabled: true,
    bio: 'Hello [evil](javascript:alert(1)) and **bold**',
    sessionsList: [{ title: 'Strategy call', duration: '30 min', price: '150' }, { title: 'Unlisted', active: false }],
    booksList: [{ title: 'The Brand Tax ', tagline: 'Stop paying it', price: '20' }],
  },
  { handle: 'ali', name: 'Ali', category: 'Writing & Publishing' },
  { handle: 'zed', name: 'Zed', category: 'Sales' },
];
const store = {
  listExperts: async () => experts,
  findExpert: async (h) => {
    if (h === 'hiddenone') return { state: 'hidden' };
    const e = experts.find((x) => x.handle === h);
    return e ? { state: 'public', expert: e } : { state: 'missing' };
  },
  listPosts: async () => [{ slug: 'first-post', title: 'First post', publishedAt: '2026-09-01T00:00:00Z' }],
  findPost: async (h, s) => (s === 'first-post'
    ? { slug: 'first-post', title: 'First post', blocks: [], publishedAt: '2026-09-01T00:00:00Z' } : null),
};
const canonical = (r) => (r.head.match(/rel="canonical" href="([^"]+)"/) || [])[1] || null;
const render = (p) => lib.prerenderPath(p, store);

// ── 2. status codes ──────────────────────────────────────────────────────────
ok('unknown handle is a 404', (await render('nobody-here')).status === 404);
ok('app screen is 200, noindex, no body', await (async () => {
  const r = await render('dashboard');
  return r.status === 200 && /noindex/.test(r.head) && r.body === '' && !canonical(r);
})());
ok('hidden profile is 200, noindex, no content', await (async () => {
  const r = await render('hiddenone');
  return r.status === 200 && /noindex/.test(r.head) && r.body === '';
})());
ok('unknown book falls back to the profile, not a 404', await (async () => {
  const r = await render('amiranzur/no-such-book');
  return r.status === 200 && canonical(r) === 'https://www.mindgigs.com/amiranzur';
})());

// ── 3. canonicals ────────────────────────────────────────────────────────────
const cases = [
  ['', 'https://www.mindgigs.com/'],
  ['experts', 'https://www.mindgigs.com/experts'],
  ['experts/writing-publishing', 'https://www.mindgigs.com/experts/writing-publishing'],
  ['experts/not-a-category', 'https://www.mindgigs.com/experts'],
  ['AmirAnzur/', 'https://www.mindgigs.com/amiranzur'],
  ['amiranzur/the-brand-tax', 'https://www.mindgigs.com/amiranzur/the-brand-tax'],
  ['amiranzur/blog', 'https://www.mindgigs.com/amiranzur/blog'],
  ['amiranzur/blog/first-post', 'https://www.mindgigs.com/amiranzur/blog/first-post'],
  ['privacy', 'https://www.mindgigs.com/privacy'],
];
for (const [path, want] of cases) {
  const got = canonical(await render(path));
  ok(`canonical for /${path}`, got === want, `got ${got}`);
}

// ── 4. hostile input ─────────────────────────────────────────────────────────
{
  const r = await render('amiranzur');
  ok('name is escaped in the body', !r.body.includes('<b>Anzur</b>') && r.body.includes('&lt;b&gt;Anzur'));
  ok('no raw </script> anywhere in the head', !/<\/script><b>/i.test(r.head)
    && (r.head.match(/<\/script>/g) || []).length === 1);
  ok('javascript: link in the bio is dropped', !/javascript:/i.test(r.body));
  ok('unlisted session is not rendered', !r.body.includes('Unlisted'));
}

// ── 5. crawlability ──────────────────────────────────────────────────────────
{
  const r = await render('amiranzur');
  ok('profile links to its book', r.body.includes('href="/amiranzur/the-brand-tax"'));
  ok('profile links to its category', r.body.includes('href="/experts/writing-publishing"'));
  ok('profile no longer suggests other experts', !r.body.includes('href="/ali"') && !/>More .*experts</i.test(r.body));
  ok('profile links to its blog post', r.body.includes('href="/amiranzur/blog/first-post"'));
  const d = await render('experts');
  ok('directory links to every expert', ['/amiranzur', '/ali', '/zed'].every((h) => d.body.includes(`href="${h}"`)));
  const s = lib.renderSitemap(experts, new Map([['amiranzur', [{ slug: 'first-post', publishedAt: '2026-09-01T00:00:00Z' }]]]));
  ok('sitemap lists profiles, books, posts and used categories only',
    s.includes('/amiranzur/the-brand-tax</loc>') && s.includes('/amiranzur/blog/first-post</loc>')
    && s.includes('/experts/sales</loc>') && !s.includes('/experts/legal-compliance</loc>'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

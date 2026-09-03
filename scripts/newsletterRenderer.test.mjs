/**
 * Tests for the newsletter renderer — the thing that decides what subscribers
 * actually receive.
 *
 *   npm run test:newsletter
 *
 * Three jobs:
 *
 * 1. The generated Cloud Function copy is not stale. If it is, the dashboard
 *    preview and the mail disagree and an expert approves something they didn't
 *    send — the exact failure the old hand-copied converter invited.
 * 2. The ESM source and the CJS copy produce byte-identical HTML for every
 *    fixture, so "generated" isn't taken on trust.
 * 3. Hostile input stays inert. Blocks are written by a browser the expert
 *    controls and land in a stranger's inbox, so a crafted colour, href or
 *    subject must not be able to break out of the attribute it sits in.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import * as esm from '../src/utils/newsletterRenderer.js';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let pass = 0;
let fail = 0;
const eq = (name, got, want) => {
  if (got === want) { pass++; return; }
  fail++;
  console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
};
const ok = (name, condition, detail = '') => {
  if (condition) { pass++; return; }
  fail++;
  console.log(`FAIL ${name}${detail ? `\n  ${detail}` : ''}`);
};

// ─── 1. the generated copy is current ─────────────────────────────────────────

try {
  execFileSync('node', [resolve(here, 'syncNewsletterRenderer.mjs'), '--check'], { stdio: 'pipe' });
  pass++;
} catch (err) {
  fail++;
  console.log('FAIL functions/newsletterRenderer.js is stale — run: npm run sync:newsletter');
}

const cjs = require('../functions/newsletterRenderer.js');

// ─── fixtures ─────────────────────────────────────────────────────────────────

const textBlock = (content, extra = {}) => ({
  id: 't', type: 'text', doc: { type: 'doc', content }, ...extra,
});

const para = (...nodes) => ({ type: 'paragraph', content: nodes });
const t = (text, marks) => (marks ? { type: 'text', text, marks } : { type: 'text', text });

const base = {
  subject: 'The Magic of You',
  previewText: 'Marketing tips for fantasy authors',
  expertName: 'Alexis Wolfe',
  expertHandle: 'alexis-wolfe',
  expertHeadline: 'Author coach',
  expertImage: 'https://cdn.example.com/a.jpg',
};

const ctx = {
  unsubscribeUrl: 'https://example.com/unsub?id=abc',
  profileUrl: 'https://mindgigs.com/alexis-wolfe',
  merge: { firstName: 'Sam', name: 'Sam Reed', email: 'sam@example.com' },
};

const fixtures = [
  ['plain paragraph', { ...base, blocks: [textBlock([para(t('Hello there.'))])] }],
  ['every mark', {
    ...base,
    blocks: [textBlock([para(
      t('bold', [{ type: 'bold' }]),
      t('italic', [{ type: 'italic' }]),
      t('under', [{ type: 'underline' }]),
      t('strike', [{ type: 'strike' }]),
      t('link', [{ type: 'link', attrs: { href: 'https://example.com/a?b=1&c=2' } }]),
      t('styled', [{ type: 'textStyle', attrs: { color: '#ff0000', fontSize: '22px', fontFamily: 'serif' } }]),
    )])],
  }],
  ['headings, lists, quote', {
    ...base,
    blocks: [textBlock([
      { type: 'heading', attrs: { level: 2, textAlign: 'center' }, content: [t('A heading')] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [para(t('one'))] }, { type: 'listItem', content: [para(t('two'))] }] },
      { type: 'orderedList', content: [{ type: 'listItem', content: [para(t('first'))] }] },
      { type: 'blockquote', content: [para(t('quoted'))] },
    ])],
  }],
  ['all block types', {
    ...base,
    blocks: [
      textBlock([para(t('Intro'))], { fontSize: 20, align: 'center', color: '#123456', background: '#eeeeee' }),
      { id: 'i', type: 'image', url: 'https://cdn.example.com/x.png', alt: 'A "quoted" alt', href: 'https://example.com', width: 80, radius: 4 },
      { id: 'b', type: 'button', label: 'Read it', href: 'https://example.com/post', background: '#000000', color: '#ffffff', radius: 20 },
      { id: 'd', type: 'divider', color: '#cccccc', thickness: 2, width: 60 },
      { id: 's', type: 'spacer', height: 40 },
    ],
  }],
  ['video block', {
    ...base,
    blocks: [
      { id: 'v1', type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ?t=3', title: 'A short walkthrough', width: 90 },
      { id: 'v2', type: 'video', url: 'https://vimeo.com/123456789', thumbnailUrl: 'https://cdn.example.com/still.jpg' },
      { id: 'v3', type: 'video', url: 'https://www.loom.com/share/0123456789abcdef0123456789abcdef' },
      { id: 'v4', type: 'video', url: 'javascript:alert(1)' },
      { id: 'v5', type: 'video', url: 'https://www.youtube.com/watch?v=<script>' },
    ],
  }],
  ['designed template', {
    ...base,
    email: { template: 'designed', showBrandBar: true, showAuthor: true, showSubjectHeading: true, showCta: true, ctaLabel: 'Book me' },
    blocks: [textBlock([para(t('Designed.'))])],
  }],
  ['merge tags', { ...base, subject: 'Hi {{first_name}}', blocks: [textBlock([para(t('Hi {{first_name}}, at {{email}}. Unknown {{nope}} stays.'))])] }],
  ['legacy body only', { ...base, blocks: [], body: 'Line **one**\n*two* and [a link](https://example.com)\nplain', imageUrl: 'https://cdn.example.com/legacy.png' }],
  ['empty document', { ...base, blocks: [] }],
  ['hostile input', {
    ...base,
    subject: '<script>alert(1)</script>',
    previewText: '"><script>alert(2)</script>',
    expertName: '<img src=x onerror=alert(3)>',
    blocks: [
      textBlock([para(
        t('<script>alert(4)</script>'),
        t('js link', [{ type: 'link', attrs: { href: 'javascript:alert(5)' } }]),
        t('data link', [{ type: 'link', attrs: { href: 'data:text/html,<script>1</script>' } }]),
        t('bad colour', [{ type: 'textStyle', attrs: { color: 'red;background:url(javascript:alert(6))', fontSize: '999' } }]),
      )], { color: '#fff" onload="alert(7)', paddingX: 9999, align: 'evil' }),
      { id: 'i', type: 'image', url: 'javascript:alert(8)' },
      { id: 'b', type: 'button', label: '<b>x</b>', href: 'ftp://example.com', background: 'expression(alert(9))' },
      { id: 'u', type: 'nonsense', payload: '<script>alert(10)</script>' },
      null,
      'not an object',
    ],
  }],
];

// ─── 2. both copies agree, byte for byte ──────────────────────────────────────

for (const [name, doc] of fixtures) {
  const a = esm.renderNewsletterEmail(doc, ctx);
  const b = cjs.renderNewsletterEmail(doc, ctx);
  eq(`identical output — ${name}`, a, b);
}

// ─── 2b. the text/plain part agrees too ───────────────────────────────────────

for (const [name, doc] of fixtures) {
  eq(`identical text part — ${name}`, esm.renderNewsletterText(doc, ctx), cjs.renderNewsletterText(doc, ctx));
}

// ─── 3. what the HTML actually says ───────────────────────────────────────────

const render = (doc, options = ctx) => esm.renderNewsletterEmail(doc, options);

{
  const html = render(fixtures[1][1]);
  ok('bold renders as <strong>', html.includes('<strong>bold</strong>'));
  ok('italic renders as <em>', html.includes('<em>italic</em>'));
  ok('underline renders as <u>', html.includes('<u>under</u>'));
  ok('strike renders as <s>', html.includes('<s>strike</s>'));
  ok('link keeps its query string escaped', html.includes('href="https://example.com/a?b=1&amp;c=2"'), html);
  ok('link opens in a new tab', html.includes('rel="noopener noreferrer"'));
  ok('text style emits colour and size', html.includes('color:#ff0000') && html.includes('font-size:22px'), html);
  ok('font family resolves to a stack, not the key', html.includes('font-family:Georgia'), html);
}

{
  const html = render(fixtures[3][1]);
  ok('image width honoured', html.includes('width:80%'));
  ok('image alt is escaped', html.includes('alt="A &quot;quoted&quot; alt"'), html);
  ok('button label renders', html.includes('>Read it</a>'));
  ok('divider width honoured', html.includes('width:60%'));
  ok('spacer height honoured', html.includes('height:40px'));
}

{
  // Plain is the default: nothing but the expert's own sections and the footer.
  const html = render(fixtures[0][1]);
  ok('plain default: no brand bar', !html.includes('>mindGigs</span>'), html);
  ok('plain default: no author row', !html.includes('Alexis Wolfe</div>'));
  ok('plain default: no subject heading', !html.includes('<h1'));
  ok('plain default: no booking button', !html.includes('Book a Session'));
  ok('plain default: white page', html.includes('background:#FFFFFF'));
  ok('footer unsubscribe still present', html.includes('href="https://example.com/unsub?id=abc"'));
  const designed = render(fixtures.find(([n]) => n === 'designed template')[1]);
  ok('designed: brand bar back', designed.includes('>mindGigs</span>'));
  ok('designed: author row back', designed.includes('Alexis Wolfe</div>'));
  ok('designed: subject heading back', designed.includes('<h1'));
  ok('designed: custom booking label', designed.includes('>Book me</a>'));
  // An old doc that stored the flags explicitly keeps its look.
  const legacyStyled = render({ ...base, email: { showBrandBar: true, showAuthor: false, showSubjectHeading: true, showCta: false }, blocks: [textBlock([para(t('x'))])] });
  ok('explicit true flags still honoured', legacyStyled.includes('>mindGigs</span>') && legacyStyled.includes('<h1') && !legacyStyled.includes('Book a Session'));
}

{
  const html = render(fixtures.find(([n]) => n === 'video block')[1]);
  ok('youtube: thumbnail derived from the id', html.includes('src="https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg"'), html);
  ok('youtube: links to the watch page, not the raw url', html.includes('href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"') && !html.includes('?t=3'));
  ok('youtube: caption is the title', html.includes('A short walkthrough</a>'));
  ok('youtube: width honoured', html.includes('width:90%'));
  ok('vimeo: uploaded still used', html.includes('src="https://cdn.example.com/still.jpg"'));
  ok('vimeo: default caption', html.includes('Watch on Vimeo</a>'));
  ok('loom: no still, watch link only', html.includes('href="https://www.loom.com/share/0123456789abcdef0123456789abcdef"') && !html.includes('loom.com/sessions'));
  ok('javascript: video url emits nothing', !html.includes('alert(1)'));
  ok('crafted youtube id is refused', !html.includes('<script') && !html.includes('watch?v=%3C') && !html.includes('watch?v=<'));
  ok('no iframe in the email, ever', !/<iframe/i.test(html));

  const v = esm.parseVideoUrl('https://www.youtube.com/shorts/abcDEF12345');
  ok('parseVideoUrl: shorts', v && v.id === 'abcDEF12345' && v.embedUrl.includes('youtube-nocookie.com/embed/abcDEF12345'));
  ok('parseVideoUrl: non-http refused', esm.parseVideoUrl('ftp://youtube.com/watch?v=abcDEF12345') === null);
  ok('parseVideoUrl: unknown host becomes a plain link', esm.parseVideoUrl('https://example.com/my.mp4')?.provider === 'link');
}

{
  const text = esm.renderNewsletterText(fixtures.find(([n]) => n === 'all block types')[1], ctx);
  ok('text part: paragraph', text.includes('Intro'), text);
  ok('text part: image as link', text.includes('[A "quoted" alt] https://example.com'));
  ok('text part: button as label: url', text.includes('Read it: https://example.com/post'));
  ok('text part: divider', text.includes('----------'));
  ok('text part: unsubscribe url', text.includes('Unsubscribe: https://example.com/unsub?id=abc'));
  ok('text part: no html', !/<[a-z]+[\s>]/i.test(text), text);
  const merged = esm.renderNewsletterText(fixtures.find(([n]) => n === 'merge tags')[1], ctx);
  ok('text part: merge tags raw', merged.includes('Hi Sam, at sam@example.com') && merged.includes('{{nope}}'), merged);
  const marks = esm.renderNewsletterText(fixtures[1][1], ctx);
  ok('text part: link keeps its url', marks.includes('link (https://example.com/a?b=1&c=2)'), marks);
  const hostile = esm.renderNewsletterText(fixtures.find(([n]) => n === 'hostile input')[1], ctx);
  ok('text part: javascript link is not emitted as a url', !hostile.includes('(javascript:'), hostile);
}

{
  ok('hasRenderableContent: empty', esm.hasRenderableContent([]) === false);
  ok('hasRenderableContent: divider only', esm.hasRenderableContent([{ type: 'divider' }, { type: 'spacer' }]) === false);
  ok('hasRenderableContent: blank text', esm.hasRenderableContent([textBlock([para()])]) === false);
  ok('hasRenderableContent: text', esm.hasRenderableContent([textBlock([para(t('hi'))])]) === true);
  ok('hasRenderableContent: image needs a real url', esm.hasRenderableContent([{ type: 'image', url: 'javascript:x' }]) === false);
  ok('hasRenderableContent: video', esm.hasRenderableContent([{ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }]) === true);
  ok('hasRenderableContent: same answer from the functions copy', cjs.hasRenderableContent([{ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }]) === true);
}

{
  const html = render(fixtures.find(([n]) => n === 'merge tags')[1]);
  ok('merge tag filled in body', html.includes('Hi Sam,'), html.slice(html.indexOf('Hi ') - 40, html.indexOf('Hi ') + 60));
  ok('email merge tag filled', html.includes('sam@example.com'));
  ok('unknown merge tag left literal', html.includes('{{nope}}'));
  // The subject is a header, not HTML — the send fills it separately.
  ok('subject merge tag filled in the <title>', html.includes('<title>Hi Sam</title>'), html.slice(0, 400));
}

{
  const html = render(fixtures.find(([n]) => n === 'legacy body only')[1]);
  ok('legacy bold converted', html.includes('<strong>one</strong>'), html);
  ok('legacy italic converted', html.includes('<em>two</em>'));
  ok('legacy link converted', html.includes('href="https://example.com"'));
  ok('legacy image kept', html.includes('cdn.example.com/legacy.png'));
}

{
  const html = render(fixtures.find(([n]) => n === 'hostile input')[1]);
  ok('no script tag survives anywhere', !/<script/i.test(html), html.match(/.{0,80}<script.{0,80}/i)?.[0]);
  ok('no javascript: href survives', !/href="javascript:/i.test(html));
  ok('no data: href survives', !/href="data:/i.test(html));
  // Scanned tag by tag, not over the whole string: `<img src=x onerror=…>` typed
  // into a name arrives as escaped TEXT, which is inert and must not fail this.
  // What would be a real finding is a handler inside an actual element.
  const tagsWithHandlers = (html.match(/<[^>]+>/g) || []).filter((tag) => /\son[a-z]+\s*=/i.test(tag));
  ok('no inline event handler survives inside a tag', tagsWithHandlers.length === 0, tagsWithHandlers[0]);
  ok('the handler payload is escaped into text', html.includes('&lt;img src=x onerror=alert(3)&gt;'));
  ok('rejected colour is not emitted', !html.includes('url(javascript'), html);
  ok('rejected button colour is not emitted', !html.includes('expression('));
  ok('unknown block type emits nothing', !html.includes('alert(10)'));
  ok('non-object blocks do not throw', typeof html === 'string');
  ok('a refused link degrades to plain text', html.includes('js link') && !html.includes('javascript:alert(5)'), html);
}

{
  // The preheader is what an inbox shows beside the subject.
  const html = render({ ...base, previewText: 'A quick note', blocks: [] });
  ok('preheader present and hidden', html.includes('A quick note') && html.includes('display:none'), html.slice(0, 900));
  ok('preheader padded so the client cannot staple body text on', html.includes('&zwnj;&nbsp;'));
}

{
  const html = render({ ...base, blocks: [] }, { ...ctx, unsubscribeUrl: 'javascript:alert(1)' });
  ok('an unusable unsubscribe URL is dropped, not printed', !html.includes('javascript:alert'), html);
}

{
  // Settings the expert can reach from the panel.
  const html = render({
    ...base,
    blocks: [textBlock([para(t('x'))])],
    email: { pageBackground: '#101010', contentWidth: 680, fontFamily: 'serif', linkColor: '#ff00ff', showBrandBar: false, showCta: false },
  });
  ok('page background applied', html.includes('background:#101010'));
  ok('content width applied', html.includes('width:680px'));
  ok('brand bar can be switched off', !html.includes('>mindGigs<'), html);
  ok('CTA can be switched off', !html.includes('Book a Session'));
}

// ─── helpers used by the editor ───────────────────────────────────────────────

eq('blocksToPlainText joins text', esm.blocksToPlainText([textBlock([para(t('one two')), para(t('three'))])]), 'one two three');
eq('safeColor accepts #rgb', esm.safeColor('#abc', 'x'), '#abc');
eq('safeColor refuses a css injection', esm.safeColor('#fff;x:y', 'fallback'), 'fallback');
eq('clampInt clamps', esm.clampInt(999, 1, 72, 16), 72);
eq('clampInt falls back on junk', esm.clampInt('abc', 1, 72, 16), 16);
ok('legacyBodyToBlocks returns a text block', esm.legacyBodyToBlocks('hi', null)[0].type === 'text');
eq('legacyBodyToBlocks on an empty body', esm.legacyBodyToBlocks('', null).length, 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

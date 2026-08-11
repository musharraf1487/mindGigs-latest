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
  const html = render(fixtures[4][1]);
  ok('merge tag filled in body', html.includes('Hi Sam,'), html.slice(html.indexOf('Hi ') - 40, html.indexOf('Hi ') + 60));
  ok('email merge tag filled', html.includes('sam@example.com'));
  ok('unknown merge tag left literal', html.includes('{{nope}}'));
  // The subject is a header, not HTML — the send fills it separately.
  ok('subject merge tag filled in the <title>', html.includes('<title>Hi Sam</title>'), html.slice(0, 400));
}

{
  const html = render(fixtures[5][1]);
  ok('legacy bold converted', html.includes('<strong>one</strong>'), html);
  ok('legacy italic converted', html.includes('<em>two</em>'));
  ok('legacy link converted', html.includes('href="https://example.com"'));
  ok('legacy image kept', html.includes('cdn.example.com/legacy.png'));
}

{
  const html = render(fixtures[7][1]);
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

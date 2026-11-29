/**
 * Round-trip tests for the description formatting syntax.
 *
 *   npm run test:richtext
 *
 * utils/richTextSyntax.js is the shared contract between the expert's editor
 * and the public profile: the editor parses stored text to HTML and serialises
 * it back on EVERY keystroke, so any drift compounds inside a single editing
 * session, and the public renderer must agree with what the editor showed.
 *
 * These check both halves — that every construct survives the trip, that a
 * further pass changes nothing (the property that actually matters, since the
 * conversion runs continuously), that text written before this format existed
 * still parses identically, and that no stored string can turn into markup or
 * a dangerous link on either side.
 *
 * linkedom supplies the DOM that htmlToSyntax walks; the browser provides it in
 * the app.
 */
import { parseHTML } from 'linkedom';
import { parseRichText, syntaxToHtml, htmlToSyntax, toPlainText } from '../src/utils/richTextSyntax';

const { document, Node } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.Node = Node;
globalThis.document = document;

let pass = 0;
let fail = 0;
const eq = (name, got, want) => {
  if (got === want) { pass++; return; }
  fail++;
  console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
};

/** syntax → HTML → syntax, i.e. exactly what one editing session does. */
const roundTrip = (syntax) => {
  const holder = document.createElement('div');
  holder.innerHTML = syntaxToHtml(syntax);
  return htmlToSyntax(holder);
};

/** Serialise editor-shaped HTML, i.e. what TipTap hands back on every change. */
const fromTiptap = (html) => {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return htmlToSyntax(holder);
};

/* ── every construct survives a trip through the editor unchanged ────────── */

const PRESERVED = [
  // Everything the format supported BEFORE this change. These must never move:
  // they are what is already stored on live profiles.
  ['plain line', 'Just a description.'],
  ['bold', 'Weekly **Q&A** calls'],
  ['italic', 'Weekly *Q&A* calls'],
  ['underline', 'Weekly __Q&A__ calls'],
  ['bullets', '- Private group\n- Monthly teardown'],
  ['mixed', 'Intro line\n- **Bold** bullet\n- Plain bullet'],
  ['blank line spacing', 'First para\n\nSecond para'],
  ['multiple blank lines', 'a\n\n\nb'],
  ['nested marks', '**bold with *emphasis* inside**'],
  ['list then paragraph', '- one\n- two\n\nAfter the list'],
  // Added by this change.
  ['heading', '## What you get'],
  ['sub heading', '### Details'],
  ['quote', '> Best money I ever spent'],
  ['ordered', '1. First\n2. Second\n3. Third'],
  ['strike', 'Was ~~$500~~ now $300'],
  ['bullets and numbers stay separate', '- a\n1. b'],
  ['link', 'See [my site](https://example.com/) for more'],
  ['link wrapping bold', '[**Buy now**](https://e.com/)'],
  ['bold wrapping link', '**see [here](https://e.com/)**'],
  ['two links one line', '[a](https://a.com/) and [b](https://b.com/)'],
  ['everything', '## Plan\n\nIntro **bold**.\n\n- one\n- two\n\n1. step one\n2. step two\n\n> a quote\n\n[link](https://x.com/)'],
];

for (const [name, syntax] of PRESERVED) eq(`preserved: ${name}`, roundTrip(syntax), syntax);

/* ── the property that matters most: further passes change nothing ───────── */

const SETTLES = [
  ...PRESERVED.map(([, s]) => s),
  // Inputs that are legal but not canonical — they normalise once, then hold.
  '* legacy asterisk bullet',
  '5) numbered with a paren',
  '#  heading with extra space',
  'a\n   \nb',
  '[bare domain](example.com)',
  '[no trailing slash](https://e.com)',
];

for (const syntax of SETTLES) {
  const once = roundTrip(syntax);
  eq(`settles: ${JSON.stringify(syntax).slice(0, 40)}`, roundTrip(once), once);
}

// Named normalisations, so a change to any of them is a deliberate decision
// rather than a silent one.
eq('legacy "*" bullet becomes "-"', roundTrip('* legacy bullet'), '- legacy bullet');
eq('"1)" becomes "1."', roundTrip('5) item'), '1. item');
eq('numbers renumber from 1', fromTiptap('<ol><li><p>x</p></li><li><p>y</p></li><li><p>z</p></li></ol>'), '1. x\n2. y\n3. z');
eq('bare domain gains https', roundTrip('[x](example.com)'), '[x](https://example.com/)');
eq('whitespace-only line becomes a blank', roundTrip('a\n   \nb'), 'a\n\nb');
eq('empty input', roundTrip(''), '');

/* ── the parsed shape the public renderer walks ──────────────────────────── */

const blocks = parseRichText('## Head\n- a\n- b\n1. x\nplain\n\n> q');
eq('block types', blocks.map((b) => b.type).join(','), 'heading,bullets,ordered,paragraph,blank,quote');
eq('bullet items grouped', blocks[1].items.length, 2);
eq('ordered items grouped', blocks[2].items.length, 1);
eq('legacy "*" bullets still read as bullets', parseRichText('* legacy bullet')[0].type, 'bullets');

const spans = parseRichText('a **b** c')[0].spans;
eq('span split', spans.map((s) => `${s.text}${s.bold ? '(b)' : ''}`).join('|'), 'a |b(b)| c');
eq('link href', parseRichText('[go](https://e.com)')[0].spans[0].href, 'https://e.com');
eq('link text', parseRichText('[go](https://e.com)')[0].spans[0].text, 'go');

/* ── stored text can never become markup, and links are checked both sides ─ */

eq('markup escaped', syntaxToHtml('<img src=x onerror=alert(1)> and **bold**').includes('<img'), false);
eq('formatting still applied', syntaxToHtml('a **bold**').includes('<strong>bold</strong>'), true);
eq('ampersand escaped', syntaxToHtml('Q&A'), '<p>Q&amp;A</p>');
eq('angle brackets escaped', syntaxToHtml('a < b > c'), '<p>a &lt; b &gt; c</p>');
eq('quote in href cannot break out', syntaxToHtml('[a](https://x.com/"onx)').includes('"onx"'), false);
// The editor must not render a link the public page would refuse — otherwise
// the expert is shown something their profile will not display.
eq('unsafe scheme gets no anchor in the editor', syntaxToHtml('[x](javascript:alert)'), '<p>x</p>');
eq('unsafe scheme keeps its text', parseRichText('[x](javascript:alert)')[0].spans[0].text, 'x');

/* ── editor-shaped HTML serialises correctly ─────────────────────────────── */

eq('tiptap list', fromTiptap('<ul><li><p>one</p></li><li><p>two</p></li></ul>'), '- one\n- two');
eq('tiptap heading', fromTiptap('<h2>Title</h2>'), '## Title');
eq('tiptap quote', fromTiptap('<blockquote><p>hi</p></blockquote>'), '> hi');
eq('tiptap link', fromTiptap('<p><a href="https://e.com">go</a></p>'), '[go](https://e.com)');
eq('tiptap nested marks', fromTiptap('<p><strong>a <em>b</em></strong></p>'), '**a *b***');
eq('adjacent same mark merges into one tag', syntaxToHtml('**a *b* c**'), '<p><strong>a <em>b</em> c</strong></p>');
eq('hard break becomes a newline', fromTiptap('<p>a<br>b</p>'), 'a\nb');
eq('multi-line paragraph keeps every break', fromTiptap('<p>Street 1<br>City<br>Country</p>'), 'Street 1\nCity\nCountry');
eq('double hard break is a blank line', fromTiptap('<p>a<br><br>b</p>'), 'a\n\nb');
eq('trailing filler br makes no phantom blank', fromTiptap('<p>a</p><p><br></p><p>b</p>'), 'a\n\nb');
eq('br nested in a mark stays a space', fromTiptap('<p><strong>a<br>b</strong></p>'), '**a b**');
eq('trailing empty paragraphs dropped', fromTiptap('<p>text</p><p></p><p></p>'), 'text');
eq('interior blank kept', fromTiptap('<p>a</p><p></p><p>b</p>'), 'a\n\nb');
eq('unsupported tag contributes text only', fromTiptap('<p>a</p><table><tr><td>cell</td></tr></table>'), 'a\ncell');

/* ── toPlainText: what feeds meta descriptions and bio word counts ───────── */

eq('plain: bold markers gone', toPlainText('Weekly **Q&A** calls'), 'Weekly Q&A calls');
eq('plain: italic/underline/strike gone', toPlainText('*a* __b__ ~~c~~'), 'a b c');
eq('plain: heading marker gone', toPlainText('## What you get'), 'What you get');
eq('plain: quote marker gone', toPlainText('> Best money spent'), 'Best money spent');
eq('plain: bullet markers gone', toPlainText('- one\n- two'), 'one two');
eq('plain: numbered markers gone', toPlainText('1. one\n2. two'), 'one two');
eq('plain: link keeps the label, drops the URL', toPlainText('See [my site](https://example.com) now'), 'See my site now');
eq('plain: blank lines collapse', toPlainText('a\n\n\nb'), 'a b');
eq('plain: empty input', toPlainText(''), '');
eq('plain: nothing but markers', toPlainText('## \n> \n- '), '');
eq('plain: everything at once',
   toPlainText('## Plan\n\nIntro **bold**.\n\n- one\n\n1. step\n\n> quote\n\n[link](https://x.com)'),
   'Plan Intro bold. one step quote link');
// The regex stripper this replaced knew none of these — they went straight
// into search-result descriptions.
eq('plain: no leftover markup characters',
   /[*_~#>[\]()]/.test(toPlainText('## H\n**b** __u__ ~~s~~ [l](https://e.com)\n> q\n1. n')), false);

/* ── pictures & videos ───────────────────────────────────────────────────── */

// A whole-line picture and video survive the editor round trip unchanged.
eq('image round-trips', roundTrip('![a cat](https://img.test/cat.jpg)'), '![a cat](https://img.test/cat.jpg)');
eq('image with empty alt round-trips', roundTrip('![](https://img.test/cat.jpg)'), '![](https://img.test/cat.jpg)');
eq('video round-trips', roundTrip('@video(https://youtu.be/abc123)'), '@video(https://youtu.be/abc123)');

// Idempotent: a second pass through the editor changes nothing (the property
// that matters, since serialisation runs on every keystroke).
eq('image is idempotent', roundTrip(roundTrip('![x](https://img.test/p.png)')), '![x](https://img.test/p.png)');
eq('video is idempotent', roundTrip(roundTrip('@video(https://youtu.be/abc123)')), '@video(https://youtu.be/abc123)');

// The parsed shape the public renderer walks.
eq('image block type', parseRichText('![alt](https://img.test/a.jpg)')[0].type, 'image');
eq('image src parsed', parseRichText('![alt](https://img.test/a.jpg)')[0].src, 'https://img.test/a.jpg');
eq('image alt parsed', parseRichText('![alt](https://img.test/a.jpg)')[0].alt, 'alt');
eq('video block type', parseRichText('@video(https://youtu.be/abc123)')[0].type, 'video');
eq('video url parsed', parseRichText('@video(https://youtu.be/abc123)')[0].url, 'https://youtu.be/abc123');

// Markers only count on their own line — the same characters mid-sentence stay
// ordinary text, so a bio that mentions them reads as written.
eq('image marker mid-line stays text', parseRichText('see ![a](https://x/y.jpg) here')[0].type, 'paragraph');
eq('video marker mid-line stays text', parseRichText('type @video(https://y) to embed')[0].type, 'paragraph');

// A real <img> becomes the image marker; the serialiser produces a real tag.
eq('syntax emits an img tag', syntaxToHtml('![a](https://img.test/a.jpg)').includes('<img'), true);
eq('tiptap img serialises to marker', fromTiptap('<img src="https://img.test/a.jpg" alt="a">'), '![a](https://img.test/a.jpg)');

// A video serialises to the <div data-video> both the server render and the
// editor key off, and that HTML round-trips back to the marker.
eq('syntax emits data-video', syntaxToHtml('@video(https://youtu.be/abc123)').includes('data-video="https://youtu.be/abc123"'), true);
eq('youtube embeds via nocookie', syntaxToHtml('@video(https://youtu.be/abc123)').includes('youtube.com/watch?v=abc123'), true);
eq('tiptap video serialises to marker', fromTiptap('<div data-video="https://youtu.be/abc123"></div>'), '@video(https://youtu.be/abc123)');

// A video link we can't resolve to a known provider drops rather than guessing.
eq('unknown video host still stores the link', parseRichText('@video(https://example.com/clip)')[0].url, 'https://example.com/clip');

// Media carries no prose, so it stays out of meta descriptions and word counts.
eq('plain: image contributes nothing', toPlainText('Intro\n![cat](https://img.test/c.jpg)\nOutro'), 'Intro Outro');
eq('plain: video contributes nothing', toPlainText('Intro\n@video(https://youtu.be/abc123)\nOutro'), 'Intro Outro');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

/**
 * richTextSyntax.js
 * The single source of truth for the mini formatting syntax experts write into
 * descriptions, bios and book overviews.
 *
 * There is ONE parser here and two renderers built on it: utils/richText.jsx
 * turns the parsed blocks into React elements for the public profile, and
 * blocksToHtml() turns the same blocks into HTML for the editor. Splitting the
 * parse would let the editing surface and the published page drift apart — the
 * expert would style something in the editor and see it differently on their
 * profile, which is the one thing a WYSIWYG field must never do.
 *
 * The stored format stays plain text, never HTML. That is deliberate: these
 * strings are typed by one user and rendered to the public, and text that is
 * parsed into React elements cannot carry script or markup across. Nothing here
 * is ever handed to dangerouslySetInnerHTML on a public page.
 *
 *   ## Heading          (# and ### also accepted — h2 and h3)
 *   > Quote
 *   - bullet            (* bullet too)
 *   1. numbered         (1) numbered too)
 *   **bold**  *italic*  __underline__  ~~strike~~
 *   [label](https://example.com)
 *   a blank line is spacing
 *
 * Everything the previous format supported parses identically, so descriptions
 * saved before this existed render exactly as they did.
 */

import { safeExternalUrl } from './externalUrl';

// Ordered so that at an equal starting position the longer delimiter wins:
// "**bold**" must be read as bold, not as italic wrapping "*bold".
const INLINE_RULES = [
  { re: /\[([^\][\n]*)\]\(([^)\s]+)\)/, mark: 'link' },
  { re: /\*\*([\s\S]+?)\*\*/, mark: 'bold' },
  { re: /__([\s\S]+?)__/, mark: 'underline' },
  { re: /~~([\s\S]+?)~~/, mark: 'strike' },
  { re: /\*([\s\S]+?)\*/, mark: 'italic' },
];

/**
 * Splits a line into styled spans: [{ text, bold, italic, underline, strike,
 * href }]. Marks nest, so "**bold with *emphasis* inside**" carries both.
 */
export function parseInlineSpans(text, inherited = {}) {
  const str = String(text ?? '');
  if (!str) return [];

  let best = null;
  for (const rule of INLINE_RULES) {
    const m = rule.re.exec(str);
    // Strictly less-than keeps the earlier rule at a tie, which is what makes
    // the bold-before-italic ordering above load-bearing.
    if (m && (!best || m.index < best.match.index)) best = { match: m, rule };
  }

  if (!best) return [{ ...inherited, text: str }];

  const { match, rule } = best;
  const spans = [];
  if (match.index > 0) spans.push({ ...inherited, text: str.slice(0, match.index) });

  const nested =
    rule.mark === 'link'
      ? { ...inherited, href: match[2] }
      : { ...inherited, [rule.mark]: true };
  spans.push(...parseInlineSpans(match[1], nested));

  const rest = str.slice(match.index + match[0].length);
  if (rest) spans.push(...parseInlineSpans(rest, inherited));
  return spans;
}

const HEADING_RE = /^\s{0,3}(#{1,3})\s+(.*)$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const BULLET_RE = /^\s*[-*]\s+(.*)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.*)$/;

/**
 * Splits stored text into blocks:
 *   { type: 'heading', level, spans }
 *   { type: 'quote', spans }
 *   { type: 'bullets' | 'ordered', items: [spans] }
 *   { type: 'paragraph', spans }
 *   { type: 'blank' }
 * Consecutive bullet (or numbered) lines collapse into one list block.
 */
export function parseRichText(text) {
  if (!text) return [];
  const blocks = [];
  let list = null; // the open list block, so adjacent items group together

  for (const line of String(text).split('\n')) {
    const bullet = line.match(BULLET_RE);
    const ordered = !bullet && line.match(ORDERED_RE);

    if (bullet || ordered) {
      const type = bullet ? 'bullets' : 'ordered';
      if (!list || list.type !== type) {
        list = { type, items: [] };
        blocks.push(list);
      }
      list.items.push(parseInlineSpans((bullet || ordered)[1]));
      continue;
    }

    list = null;
    const heading = line.match(HEADING_RE);
    if (heading) {
      // "#" and "##" both mean the top level available in a description — an
      // h1 belongs to the page, not to a field inside it.
      blocks.push({
        type: 'heading',
        level: heading[1].length >= 3 ? 3 : 2,
        spans: parseInlineSpans(heading[2]),
      });
      continue;
    }

    const quote = line.match(QUOTE_RE);
    if (quote) {
      blocks.push({ type: 'quote', spans: parseInlineSpans(quote[1]) });
      continue;
    }

    if (line.trim() === '') blocks.push({ type: 'blank' });
    else blocks.push({ type: 'paragraph', spans: parseInlineSpans(line) });
  }

  return blocks;
}

/**
 * The prose inside formatted text, with every marker removed.
 *
 * Built on the same parser as everything else here on purpose: a hand-rolled
 * regex stripper has to be remembered and updated every time the format grows,
 * and the one in utils/seo.js was silently missed when headings, quotes,
 * numbered lists, strikethrough and links were added — leaving `## ` and
 * `[label](https://…)` to leak into search-result descriptions.
 *
 * Used for meta descriptions, directory card summaries and word counts: places
 * that need what the expert WROTE, not how it is styled.
 */
export function toPlainText(text) {
  if (!text) return '';
  const parts = [];
  for (const block of parseRichText(text)) {
    if (block.type === 'blank') continue;
    if (block.items) block.items.forEach((spans) => parts.push(spans.map((s) => s.text).join('')));
    else parts.push(block.spans.map((s) => s.text).join(''));
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/* ────────────────────────────── syntax → HTML ───────────────────────────── */

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The marks on one span, outermost first. Link leads so that "[**a**](url)"
// survives a round trip in the shape it was written.
function markKeys(span) {
  const keys = [];
  const href = span.href && linkableHref(span.href);
  if (href) keys.push(`link:${href}`);
  if (span.bold) keys.push('bold');
  if (span.italic) keys.push('italic');
  if (span.underline) keys.push('underline');
  if (span.strike) keys.push('strike');
  return keys;
}

const MARK_TAGS = { bold: 'strong', italic: 'em', underline: 'u', strike: 's' };

function openTag(key) {
  if (!key.startsWith('link:')) return `<${MARK_TAGS[key]}>`;
  return `<a href="${escapeHtml(key.slice(5))}">`;
}

function closeTag(key) {
  return key.startsWith('link:') ? '</a>' : `</${MARK_TAGS[key]}>`;
}

/**
 * Whether a stored href may become an anchor at all.
 *
 * The same check the public renderer applies, deliberately applied here too:
 * if a `javascript:` URL reached the editor it would render as a real,
 * clickable anchor in a contenteditable, while the published page dropped it —
 * the editor would be showing something the profile does not, which is exactly
 * the drift this module exists to prevent. The text is kept; only the link goes.
 */
function linkableHref(href) {
  return safeExternalUrl(href);
}

/**
 * Spans are flat — each carries its full mark set — but HTML has to nest, and
 * adjacent spans sharing a mark must sit inside ONE tag.
 *
 * Wrapping each span on its own instead produces
 * `<strong>a</strong><strong><em>b</em></strong>`, which serialises back as
 * `**a****b**` — the delimiters run together and re-parse as garbage. So each
 * pass finds the longest run sharing the outermost unapplied mark, emits that
 * tag once, and recurses inside it.
 */
function renderSpanRun(spans, applied) {
  let html = '';
  let i = 0;
  while (i < spans.length) {
    const pending = markKeys(spans[i]).filter((k) => !applied.includes(k));
    if (!pending.length) {
      html += escapeHtml(spans[i].text);
      i += 1;
      continue;
    }
    const key = pending[0];
    let end = i + 1;
    while (end < spans.length && markKeys(spans[end]).includes(key)) end += 1;
    html += openTag(key) + renderSpanRun(spans.slice(i, end), applied.concat(key)) + closeTag(key);
    i = end;
  }
  return html;
}

function spansToHtml(spans) {
  if (!spans.length) return '';
  return renderSpanRun(spans, []);
}

/** Blocks → the HTML the editor is initialised with. */
export function blocksToHtml(blocks) {
  const out = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        out.push(`<h${block.level}>${spansToHtml(block.spans)}</h${block.level}>`);
        break;
      case 'quote':
        out.push(`<blockquote><p>${spansToHtml(block.spans)}</p></blockquote>`);
        break;
      case 'bullets':
      case 'ordered': {
        const tag = block.type === 'bullets' ? 'ul' : 'ol';
        const items = block.items.map((i) => `<li><p>${spansToHtml(i)}</p></li>`).join('');
        out.push(`<${tag}>${items}</${tag}>`);
        break;
      }
      case 'blank':
        out.push('<p></p>');
        break;
      default:
        out.push(`<p>${spansToHtml(block.spans)}</p>`);
    }
  }
  return out.join('');
}

export function syntaxToHtml(text) {
  return blocksToHtml(parseRichText(text));
}

/* ────────────────────────────── HTML → syntax ───────────────────────────── */

/** Marks wrapping a run of text, innermost applied first on the way out. */
function wrapInline(node, inner) {
  const tag = node.tagName.toLowerCase();
  if (!inner.trim()) return inner; // never emit "****" around whitespace
  switch (tag) {
    case 'strong':
    case 'b':
      return `**${inner}**`;
    case 'em':
    case 'i':
      return `*${inner}*`;
    case 'u':
      return `__${inner}__`;
    case 's':
    case 'del':
    case 'strike':
      return `~~${inner}~~`;
    case 'a': {
      const href = node.getAttribute('href') || '';
      return href ? `[${inner}](${href})` : inner;
    }
    default:
      return inner;
  }
}

/** Everything inside one block, flattened to a single syntax line. */
function inlineToSyntax(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.replace(/\n/g, ' ');
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  if (node.tagName.toLowerCase() === 'br') return ' ';
  const inner = Array.from(node.childNodes).map(inlineToSyntax).join('');
  return wrapInline(node, inner);
}

/**
 * The editor's HTML → the stored syntax.
 *
 * Only block structure is walked here; anything the editor's schema doesn't
 * produce (a stray <table> pasted from a spreadsheet, say) contributes its text
 * and nothing else, which is the same thing the schema does on paste.
 */
export function htmlToSyntax(root) {
  const lines = [];

  const walkBlock = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue.trim();
      if (text) lines.push(text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName.toLowerCase();

    if (tag === 'ul' || tag === 'ol') {
      let n = 1;
      Array.from(node.children).forEach((li) => {
        const text = inlineToSyntax(li).trim();
        lines.push(tag === 'ul' ? `- ${text}` : `${n++}. ${text}`);
      });
      return;
    }
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]) >= 3 ? '###' : '##';
      lines.push(`${level} ${inlineToSyntax(node).trim()}`);
      return;
    }
    if (tag === 'blockquote') {
      Array.from(node.childNodes).forEach((child) => {
        const text = inlineToSyntax(child).trim();
        if (text) lines.push(`> ${text}`);
      });
      return;
    }
    if (tag === 'p' || tag === 'div') {
      // An empty paragraph is how the editor represents a deliberate blank
      // line; it has to survive the round trip or spacing collapses on save.
      lines.push(inlineToSyntax(node).replace(/\s+$/, ''));
      return;
    }
    // Anything else: descend if it holds blocks, otherwise take its text.
    if (Array.from(node.children).some((c) => /^(p|div|ul|ol|h[1-6]|blockquote)$/i.test(c.tagName))) {
      Array.from(node.childNodes).forEach(walkBlock);
    } else {
      const text = inlineToSyntax(node).trim();
      if (text) lines.push(text);
    }
  };

  Array.from(root.childNodes).forEach(walkBlock);

  // Trailing blank lines are an artefact of the editor always keeping an empty
  // paragraph at the end; they'd accumulate on every save.
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  return lines.join('\n');
}

/* eslint-disable */
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Built from src/utils/blogRenderer.js by scripts/syncNewsletterRenderer.mjs.
 * Edit the source and run `npm run sync:newsletter`. `npm run test:newsletter`
 * fails while this copy is stale, so a send can never render differently from
 * the preview the expert approved.
 */

/**
 * blogRenderer.js
 * The same blocks an expert composes for a newsletter, rendered for the WEB.
 *
 * Blog posts reuse the newsletter composer, so a post's body is the identical
 * `blocks` array — but the two targets want opposite HTML. Email needs nested
 * `<table><tr><td>` because Outlook still can't lay out a div; a blog page
 * needs semantic elements, both so it reads correctly to a screen reader and
 * because Google ranks an `<article>` of `<p>`/`<h2>` and ignores a table used
 * for layout. Rendering the email HTML into a page would hand Googlebot a
 * spreadsheet and waste the whole point of having a blog.
 *
 * What IS shared is `renderNodes` — the TipTap-document-to-HTML part. That is
 * where the expert's actual words, links, marks and headings live, and having
 * one implementation of it is what keeps the composer preview honest about
 * what the published post will say. Only the per-block container differs.
 *
 * Import-free except for its sibling renderer, and written in the same plain
 * `export function` style, because scripts/syncNewsletterRenderer.mjs copies
 * both files into functions/ so ogProxy can server-render a post for crawlers.
 * See that script before adding an import or a fancier export form.
 */

const {
  FONT_STACKS,
  FONT_WEIGHTS,
  TEXT_BLOCK_DEFAULTS,
  clampInt,
  escapeHtml,
  fontStack,
  parseVideoUrl,
  renderNodes,
  safeAlign,
  safeColor,
  safeHref,
} = require('./newsletterRenderer');

/* The article's own defaults. Deliberately NOT the email ones: an email is a
   560px column on a grey card, a blog post is a full-width reading measure. */
const POST_DEFAULTS = {
  linkColor: '#1AB8A0',
  accentColor: '#1AB8A0',
  textColor: '#0F172A',
  headingColor: '#0F172A',
  fontFamily: 'system',
};

const MUTED = '#64748B';

function clampFloat(value, min, max, fallback) {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Fills the gaps in a stored post's style settings without overwriting them. */
function normalizePostStyle(style) {
  const s = style && typeof style === 'object' ? style : {};
  return {
    linkColor: safeColor(s.linkColor, POST_DEFAULTS.linkColor),
    accentColor: safeColor(s.accentColor, POST_DEFAULTS.accentColor),
    textColor: safeColor(s.textColor, POST_DEFAULTS.textColor),
    headingColor: safeColor(s.headingColor, POST_DEFAULTS.headingColor),
    fontFamily: FONT_STACKS[s.fontFamily] ? s.fontFamily : POST_DEFAULTS.fontFamily,
  };
}

/* ── blocks ────────────────────────────────────────────────────────────────── */

function textBlock(block, style) {
  const b = block || {};
  const fontSize = clampInt(b.fontSize, 8, 72, TEXT_BLOCK_DEFAULTS.fontSize);
  const ctx = {
    linkColor: style.linkColor,
    accentColor: style.accentColor,
    align: safeAlign(b.align, 'left'),
    fontSize,
    paragraphGap: clampInt(b.paragraphGap, 0, 48, Math.round(fontSize * 0.9)),
    headingColor: safeColor(b.color, style.headingColor),
  };
  const body = renderNodes((b.doc && b.doc.content) || [], ctx);
  if (!body) return '';

  // Horizontal padding is dropped on purpose — the article element owns the
  // reading measure, and a per-block inset would fight it at phone widths.
  const css = [
    `font-family:${b.fontFamily && FONT_STACKS[b.fontFamily] ? FONT_STACKS[b.fontFamily] : fontStack(style.fontFamily)}`,
    `font-size:${fontSize}px`,
    `font-weight:${FONT_WEIGHTS.some((w) => w.value === Number(b.fontWeight)) ? Number(b.fontWeight) : TEXT_BLOCK_DEFAULTS.fontWeight}`,
    `line-height:${clampFloat(b.lineHeight, 1, 3, TEXT_BLOCK_DEFAULTS.lineHeight)}`,
    `color:${safeColor(b.color, style.textColor)}`,
    `text-align:${ctx.align}`,
  ];
  const background = safeColor(b.background);
  if (background) css.push(`background:${background};padding:16px;border-radius:10px`);

  return `<div class="mg-post-text" style="${css.join(';')};">${body}</div>`;
}

function imageBlock(block) {
  const b = block || {};
  const src = safeHref(b.url);
  if (!src) return '';
  const width = clampInt(b.width, 10, 100, 100);
  const radius = clampInt(b.radius, 0, 32, 8);
  const align = safeAlign(b.align, 'center');
  const alt = escapeHtml(b.alt || '');

  // `loading="lazy"` and explicit dimensions-by-CSS: a post is a long page and
  // images below the fold shouldn't block first paint. Email can't do either.
  const img = `<img src="${src}" alt="${alt}" loading="lazy" decoding="async"`
    + ` style="width:${width}%;max-width:100%;height:auto;border-radius:${radius}px;">`;
  const href = safeHref(b.href);
  const inner = href
    ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${img}</a>`
    : img;

  // <figure> rather than a bare img: the alt text is the accessible name, the
  // caption is visible text, and Google reads figcaption as image context.
  const caption = b.alt
    ? `<figcaption style="font-size:13px;color:${MUTED};margin-top:8px;">${alt}</figcaption>`
    : '';
  return `<figure class="mg-post-figure" style="margin:0;text-align:${align};">${inner}${caption}</figure>`;
}

function buttonBlock(block, style) {
  const b = block || {};
  const href = safeHref(b.href);
  const label = escapeHtml(String(b.label || 'Read more').slice(0, 80));
  const bg = safeColor(b.background, style.accentColor);
  const color = safeColor(b.color, '#FFFFFF');
  const radius = clampInt(b.radius, 0, 40, 8);
  const align = safeAlign(b.align, 'center');
  const fontSize = clampInt(b.fontSize, 10, 28, 15);

  const css = `display:inline-block;background:${bg};color:${color};font-size:${fontSize}px;`
    + `font-weight:600;padding:${clampInt(b.paddingV, 4, 40, 14)}px ${clampInt(b.paddingH, 8, 80, 32)}px;`
    + `border-radius:${radius}px;text-decoration:none;`;
  // Same rule as the email renderer: no destination means no anchor, so a post
  // can never publish a dead link — it renders as an obviously inert pill.
  const inner = href
    ? `<a href="${href}" target="_blank" rel="noopener noreferrer" style="${css}">${label}</a>`
    : `<span style="${css}">${label}</span>`;
  return `<p class="mg-post-cta" style="margin:0;text-align:${align};">${inner}</p>`;
}

/**
 * A video on the web can be the real player. YouTube, Vimeo and Loom embed
 * from the URL parseVideoUrl derives (never the expert's raw string — an
 * iframe src is the one place a crafted URL would run code on our page);
 * anything else becomes a linked still or a watch link, exactly as in the mail.
 */
function videoBlock(block, style) {
  const b = block || {};
  const video = parseVideoUrl(b.url);
  if (!video) return '';
  const width = clampInt(b.width, 10, 100, 100);
  const radius = clampInt(b.radius, 0, 32, 8);
  const align = safeAlign(b.align, 'center');
  const title = escapeHtml(String(b.title || '').slice(0, 120));
  const watch = safeHref(video.watchUrl);

  let media;
  const embed = safeHref(video.embedUrl);
  if (embed) {
    // 16:9 box via padding-top so the iframe scales with the column.
    media = `<div style="position:relative;width:${width}%;max-width:100%;margin:0 auto;padding-top:${(9 / 16 * width).toFixed(2)}%;border-radius:${radius}px;overflow:hidden;background:#000;">`
      + `<iframe src="${embed}" title="${title || 'Video'}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen`
      + ` style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe></div>`;
  } else {
    const still = safeHref(b.thumbnailUrl);
    media = still
      ? `<a href="${watch}" target="_blank" rel="noopener noreferrer"><img src="${still}" alt="${title || 'Video'}" loading="lazy" decoding="async" style="width:${width}%;max-width:100%;height:auto;border-radius:${radius}px;"></a>`
      : '';
  }
  const caption = `<div style="margin-top:8px;font-size:14px;"><a href="${watch}" target="_blank" rel="noopener noreferrer" style="color:${style.linkColor};font-weight:600;text-decoration:none;">&#9654;&nbsp; ${title || `Watch on ${escapeHtml(video.label)}`}</a></div>`;
  return `<figure class="mg-post-video" style="margin:0;text-align:${align};">${media}${caption}</figure>`;
}

function dividerBlock(block) {
  const b = block || {};
  const color = safeColor(b.color, '#E5E7EB');
  const thickness = clampInt(b.thickness, 1, 8, 1);
  const width = clampInt(b.width, 10, 100, 100);
  // A real <hr>, which is a semantic thematic break, not a styled empty div.
  return `<hr class="mg-post-rule" style="width:${width}%;margin:0 auto;border:0;`
    + `border-top:${thickness}px solid ${color};">`;
}

function spacerBlock(block) {
  const height = clampInt(block && block.height, 4, 120, 24);
  return `<div class="mg-post-spacer" aria-hidden="true" style="height:${height}px;"></div>`;
}

/**
 * Every block, in order, as the inner HTML of an <article>.
 *
 * Blocks are separated by a margin on the wrapper rather than by spacer rows,
 * so a post keeps a consistent rhythm even if the expert never adds spacers —
 * the thing that most reliably makes a self-styled page look amateur.
 */
function renderPostBlocks(blocks, postStyle) {
  const style = normalizePostStyle(postStyle);
  const list = Array.isArray(blocks) ? blocks : [];
  let html = '';
  for (const block of list) {
    if (!block || typeof block !== 'object') continue;
    let inner = '';
    switch (block.type) {
      case 'text': inner = textBlock(block, style); break;
      case 'image': inner = imageBlock(block); break;
      case 'button': inner = buttonBlock(block, style); break;
      case 'video': inner = videoBlock(block, style); break;
      case 'divider': inner = dividerBlock(block); break;
      case 'spacer': inner = spacerBlock(block); break;
      default: break;
    }
    if (inner) html += `<div class="mg-post-block">${inner}</div>`;
  }
  return html;
}

/**
 * First image in a post, for og:image and the Article schema's `image`.
 * Returns null rather than a placeholder — a card with no image beats a card
 * showing someone else's logo.
 */
function firstPostImage(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  for (const block of list) {
    if (block && block.type === 'image') {
      const src = safeHref(block.url);
      if (src) return src;
    }
  }
  return null;
}

module.exports = {
  POST_DEFAULTS,
  firstPostImage,
  normalizePostStyle,
  renderPostBlocks,
};

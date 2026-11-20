/* eslint-disable */
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Built from src/utils/newsletterRenderer.js by scripts/syncNewsletterRenderer.mjs.
 * Edit the source and run `npm run sync:newsletter`. `npm run test:newsletter`
 * fails while this copy is stale, so a send can never render differently from
 * the preview the expert approved.
 */

/**
 * newsletterRenderer.js
 * A newsletter document → the exact HTML that gets mailed.
 *
 * ── ONE renderer, two runtimes ───────────────────────────────────────────────
 * `functions/newsletterRenderer.js` is GENERATED from this file by
 * `npm run sync:newsletter` (scripts/syncNewsletterRenderer.mjs) — it is the
 * same code with CommonJS exports. The old arrangement duplicated the converter
 * by hand and relied on a KEEP IN SYNC comment; the whole point of a preview is
 * that it cannot drift from what ships, and a comment does not enforce that.
 * `npm run test:newsletter` fails if the generated copy is stale.
 *
 * Because of that, this file may only import named bindings from a sibling
 * synced module (see MODULES in the sync script) and use only `export
 * function` / `export const` at the top level.
 *
 * ── Why the preview renders THIS, not a React lookalike ──────────────────────
 * The dashboard drops the output of `renderNewsletterEmail` into a sandboxed
 * iframe. An email is a string of inline-styled table HTML, and a React preview
 * of "roughly that" is exactly where the two representations diverge.
 *
 * ── Nothing is passed through ────────────────────────────────────────────────
 * Text is escaped, hrefs must be http(s), colours must match a hex pattern,
 * sizes are clamped integers and font families are enum keys — never the
 * expert's own string. Blocks come from a browser the expert controls, so the
 * renderer treats every field as hostile and falls back to a default rather
 * than emitting what it was given.
 */

const { displayFirstName } = require('./names');

const BRAND_TEAL = '#1AB8A0';
const INK = '#0F172A';
const MUTED = '#64748B';

/**
 * Font choices are keys, not strings: an arbitrary family would land inside a
 * style attribute, and email clients ignore anything not installed anyway.
 */
const FONT_STACKS = {
  system: "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',Times,serif",
  mono: "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace",
  georgia: "Georgia,'Times New Roman',serif",
  helvetica: "Helvetica,Arial,sans-serif",
  verdana: "Verdana,Geneva,sans-serif",
  trebuchet: "'Trebuchet MS',Helvetica,sans-serif",
};

const FONT_LABELS = {
  system: 'System Font',
  serif: 'Serif',
  mono: 'Monospace',
  georgia: 'Georgia',
  helvetica: 'Helvetica',
  verdana: 'Verdana',
  trebuchet: 'Trebuchet',
};

const CONTENT_WIDTHS = [520, 560, 600, 680];

/**
 * Email-level settings — the "Email" step of the settings breadcrumb.
 *
 * The default is the PLAIN template (2026-09-03): white page, no brand bar,
 * no author card, no booking button, no rounded card — the mail reads like a
 * note from a person, which is what lands in Primary rather than Promotions.
 * Pictures, videos and buttons the expert adds inside the body still render;
 * "plain" is about the chrome around their words, not their content.
 *
 * `normalizeEmail` reads every show* flag as `=== true`, so a document that
 * predates this default (which stored the flags explicitly) keeps the designed
 * look it was written with, and a document with no flags at all is plain.
 */
const EMAIL_DEFAULTS = {
  template: 'plain',
  pageBackground: '#FFFFFF',
  cardBackground: '#FFFFFF',
  contentWidth: 600,
  fontFamily: 'system',
  textColor: '#1F2937',
  linkColor: BRAND_TEAL,
  accentColor: BRAND_TEAL,
  showBrandBar: false,
  showAuthor: false,
  showSubjectHeading: false,
  showCta: false,
  ctaLabel: '',
  cornerRadius: 0,
};

/**
 * The two looks the Email panel offers as one switch. Each is a patch over the
 * current settings, so colours and width the expert already picked survive.
 */
const EMAIL_TEMPLATES = {
  plain: {
    label: 'Plain',
    hint: 'Looks like a personal email. No header, no card — just your words, pictures and videos.',
    patch: {
      template: 'plain', pageBackground: '#FFFFFF', cardBackground: '#FFFFFF', cornerRadius: 0,
      showBrandBar: false, showAuthor: false, showSubjectHeading: false, showCta: false,
    },
  },
  designed: {
    label: 'Designed',
    hint: 'A branded card with your name and photo, the subject as a heading and a booking button at the end.',
    patch: {
      template: 'designed', pageBackground: '#F4F4F5', cardBackground: '#FFFFFF', cornerRadius: 12,
      showBrandBar: true, showAuthor: true, showSubjectHeading: true, showCta: true,
    },
  },
};

/** Block-level defaults — the "Section" step. */
const TEXT_BLOCK_DEFAULTS = {
  fontFamily: '',            // '' = inherit the email's font
  fontSize: 16,
  fontWeight: 400,
  lineHeight: 1.7,
  color: '',                 // '' = inherit the email's text colour
  align: 'left',
  background: '',
  paddingY: 8,
  paddingX: 32,
};

/** The weights the panel offers. Anything else is refused, not rounded. */
const FONT_WEIGHTS = [
  { value: 300, label: 'Light' },
  { value: 400, label: 'Normal' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
];

const MERGE_TAGS = [
  { token: '{{first_name}}', label: 'First name' },
  { token: '{{name}}', label: 'Full name' },
  { token: '{{email}}', label: 'Email address' },
];

// ─── video links ──────────────────────────────────────────────────────────────

/**
 * Where a pasted video link points, and the still we can show for it.
 *
 * Email clients do not play video — Gmail, Outlook and Apple Mail all strip
 * <video> and <iframe> — so a video section is mailed as its thumbnail linking
 * out to the player, with a "Watch" line underneath. YouTube publishes a
 * predictable thumbnail URL; Vimeo and Loom do not, so those need the expert to
 * upload a still (or the section falls back to a plain watch link). The blog
 * renderer, which runs in a real browser, embeds the player from `embedUrl`.
 *
 * Returns null for anything that isn't http(s) — the same rule as safeHref.
 */
function parseVideoUrl(url) {
  const raw = String(url ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  let u;
  try { u = new URL(raw); } catch (err) { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase();
  const idOk = (v) => /^[A-Za-z0-9_-]{6,64}$/.test(v || '');

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    let id = '';
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]+)/);
      id = m ? m[1] : '';
    }
    if (!idOk(id)) return null;
    return {
      provider: 'youtube',
      id,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
      label: 'YouTube',
    };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = u.pathname.match(/(\d{6,12})/);
    if (!m) return null;
    return {
      provider: 'vimeo',
      id: m[1],
      watchUrl: `https://vimeo.com/${m[1]}`,
      embedUrl: `https://player.vimeo.com/video/${m[1]}`,
      thumbnailUrl: '',
      label: 'Vimeo',
    };
  }
  if (host === 'loom.com') {
    const m = u.pathname.match(/^\/(?:share|embed)\/([a-f0-9]{16,40})/i);
    if (!m) return null;
    return {
      provider: 'loom',
      id: m[1],
      watchUrl: `https://www.loom.com/share/${m[1]}`,
      embedUrl: `https://www.loom.com/embed/${m[1]}`,
      thumbnailUrl: '',
      label: 'Loom',
    };
  }
  // Any other https link is still a video the expert can point at — it just
  // has no player we know how to embed and no thumbnail we can guess.
  return { provider: 'link', id: '', watchUrl: raw, embedUrl: '', thumbnailUrl: '', label: 'video' };
}

// ─── primitives ───────────────────────────────────────────────────────────────

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Only http(s) survives. A `javascript:` or `data:` href is either stripped by
 * the mail client or a phishing vector, and mailto: is a support burden nobody
 * asked for. Returns null so the caller can decide what a rejected link becomes
 * (everywhere here: plain text, so the expert sees it didn't take).
 */
function safeHref(url) {
  const raw = String(url ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  return escapeHtml(raw);
}

/** #rgb / #rrggbb only. Anything else — including a crafted `red;x:y` — is refused. */
function safeColor(value, fallback = '') {
  const raw = String(value ?? '').trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return raw;
  return fallback;
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function clampFloat(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function fontStack(key, fallbackKey = 'system') {
  return FONT_STACKS[key] || FONT_STACKS[fallbackKey] || FONT_STACKS.system;
}

function safeAlign(value, fallback = 'left') {
  return ['left', 'center', 'right', 'justify'].includes(value) ? value : fallback;
}

/** Email settings, defaulted field by field — a partial object is normal. */
function normalizeEmail(email) {
  const e = email || {};
  return {
    template: e.template === 'designed' ? 'designed' : 'plain',
    pageBackground: safeColor(e.pageBackground, EMAIL_DEFAULTS.pageBackground),
    cardBackground: safeColor(e.cardBackground, EMAIL_DEFAULTS.cardBackground),
    contentWidth: clampInt(e.contentWidth, 480, 720, EMAIL_DEFAULTS.contentWidth),
    fontFamily: FONT_STACKS[e.fontFamily] ? e.fontFamily : EMAIL_DEFAULTS.fontFamily,
    textColor: safeColor(e.textColor, EMAIL_DEFAULTS.textColor),
    linkColor: safeColor(e.linkColor, EMAIL_DEFAULTS.linkColor),
    accentColor: safeColor(e.accentColor, EMAIL_DEFAULTS.accentColor),
    // `=== true`, not `!== false`: a flag that was never written means plain.
    showBrandBar: e.showBrandBar === true,
    showAuthor: e.showAuthor === true,
    showSubjectHeading: e.showSubjectHeading === true,
    showCta: e.showCta === true,
    ctaLabel: String(e.ctaLabel || '').slice(0, 60),
    cornerRadius: clampInt(e.cornerRadius, 0, 24, EMAIL_DEFAULTS.cornerRadius),
  };
}

// ─── inline content (TipTap / ProseMirror JSON) ───────────────────────────────

const MARK_WRAPPERS = {
  bold: ['<strong>', '</strong>'],
  italic: ['<em>', '</em>'],
  underline: ['<u>', '</u>'],
  strike: ['<s>', '</s>'],
};

/**
 * One text node with its marks.
 *
 * Marks are applied outside-in in a fixed order so the same document always
 * produces byte-identical HTML — the send and the preview are compared by eye,
 * and gratuitous ordering differences make a real difference impossible to see.
 * The link is outermost so its colour doesn't fight a nested span.
 */
function renderTextNode(node, ctx) {
  let html = escapeHtml(node.text ?? '');
  if (!html) return '';
  const marks = Array.isArray(node.marks) ? node.marks : [];

  const style = marks.find((m) => m && m.type === 'textStyle');
  if (style && style.attrs) {
    const parts = [];
    const color = safeColor(style.attrs.color);
    const background = safeColor(style.attrs.backgroundColor);
    if (color) parts.push(`color:${color}`);
    if (background) parts.push(`background-color:${background}`);
    if (style.attrs.fontSize) {
      const size = clampInt(String(style.attrs.fontSize).replace(/px$/i, ''), 8, 72, 0);
      if (size) parts.push(`font-size:${size}px`);
    }
    if (FONT_STACKS[style.attrs.fontFamily]) {
      parts.push(`font-family:${FONT_STACKS[style.attrs.fontFamily]}`);
    }
    if (parts.length) html = `<span style="${parts.join(';')};">${html}</span>`;
  }

  for (const type of ['strike', 'underline', 'italic', 'bold']) {
    if (marks.some((m) => m && m.type === type)) {
      html = `${MARK_WRAPPERS[type][0]}${html}${MARK_WRAPPERS[type][1]}`;
    }
  }

  const link = marks.find((m) => m && m.type === 'link');
  if (link) {
    const href = safeHref(link.attrs && link.attrs.href);
    // A rejected href leaves the label as plain text rather than a dead anchor,
    // which is what makes a bad link visible in the preview.
    if (href) {
      html = `<a href="${href}" target="_blank" rel="noopener noreferrer" `
        + `style="color:${ctx.linkColor};font-weight:600;text-decoration:underline;">${html}</a>`;
    }
  }

  return html;
}

function renderInline(content, ctx) {
  if (!Array.isArray(content)) return '';
  let out = '';
  for (const node of content) {
    if (!node || typeof node !== 'object') continue;
    if (node.type === 'text') out += renderTextNode(node, ctx);
    else if (node.type === 'hardBreak') out += '<br>';
    else if (Array.isArray(node.content)) out += renderInline(node.content, ctx);
  }
  return out;
}

/**
 * Block-level nodes inside one text section.
 *
 * `margin` is set on every element and never left to the client's stylesheet:
 * Outlook and Gmail disagree about default paragraph margins, and the gap
 * between paragraphs is the single most visible thing an expert lays out.
 */
function renderNodes(content, ctx) {
  if (!Array.isArray(content)) return '';
  const nodes = content.filter((n) => n && typeof n === 'object');
  let out = '';

  nodes.forEach((node, i) => {
    // The gap below the LAST element is the section's padding's job. A margin
    // left on it stacks with that padding and opens a hole nobody asked for,
    // which is the classic reason email sections look mysteriously bottom-heavy.
    const gap = i === nodes.length - 1 ? 0 : ctx.paragraphGap;
    const align = safeAlign(node.attrs && node.attrs.textAlign, ctx.align);
    const alignStyle = `text-align:${align};`;

    switch (node.type) {
      case 'paragraph': {
        const inner = renderInline(node.content, ctx);
        // An empty paragraph is a deliberate blank line, not nothing.
        out += `<p style="margin:0 0 ${gap}px;${alignStyle}">${inner || '&nbsp;'}</p>`;
        break;
      }
      case 'heading': {
        const level = [1, 2, 3].includes(node.attrs && node.attrs.level) ? node.attrs.level : 2;
        const scale = { 1: 1.9, 2: 1.5, 3: 1.22 };
        const size = Math.round(ctx.fontSize * scale[level]);
        out += `<h${level} style="margin:0 0 ${Math.round(gap * 0.75)}px;`
          + `font-size:${size}px;line-height:1.25;font-weight:700;color:${ctx.headingColor};${alignStyle}">`
          + `${renderInline(node.content, ctx)}</h${level}>`;
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        const tag = node.type === 'bulletList' ? 'ul' : 'ol';
        const items = (Array.isArray(node.content) ? node.content : [])
          .map((li) => `<li style="margin:0 0 6px;">${renderNodes(li && li.content, { ...ctx, paragraphGap: 0 })}</li>`)
          .join('');
        out += `<${tag} style="margin:0 0 ${gap}px;padding-left:22px;${alignStyle}">${items}</${tag}>`;
        break;
      }
      case 'blockquote': {
        out += `<blockquote style="margin:0 0 ${gap}px;padding:2px 0 2px 16px;`
          + `border-left:3px solid ${ctx.accentColor};color:${MUTED};font-style:italic;">`
          + `${renderNodes(node.content, ctx)}</blockquote>`;
        break;
      }
      case 'text':
      case 'hardBreak':
        out += renderInline([node], ctx);
        break;
      default:
        // Unknown node — keep its text rather than dropping the expert's words.
        if (Array.isArray(node.content)) out += renderNodes(node.content, ctx);
    }
  });

  return out;
}

// ─── blocks ───────────────────────────────────────────────────────────────────

function cell(inner, style) {
  return `<tr><td style="${style}">${inner}</td></tr>`;
}

function renderTextBlock(block, email) {
  const b = block || {};
  const fontSize = clampInt(b.fontSize, 8, 72, TEXT_BLOCK_DEFAULTS.fontSize);
  const ctx = {
    linkColor: email.linkColor,
    accentColor: email.accentColor,
    align: safeAlign(b.align, 'left'),
    fontSize,
    paragraphGap: clampInt(b.paragraphGap, 0, 48, Math.round(fontSize * 0.9)),
    headingColor: safeColor(b.color, INK),
  };
  const body = renderNodes((b.doc && b.doc.content) || [], ctx);
  if (!body) return '';

  const style = [
    `padding:${clampInt(b.paddingY, 0, 80, TEXT_BLOCK_DEFAULTS.paddingY)}px `
      + `${clampInt(b.paddingX, 0, 80, TEXT_BLOCK_DEFAULTS.paddingX)}px`,
    `font-family:${b.fontFamily && FONT_STACKS[b.fontFamily] ? FONT_STACKS[b.fontFamily] : fontStack(email.fontFamily)}`,
    `font-size:${fontSize}px`,
    `font-weight:${FONT_WEIGHTS.some((w) => w.value === Number(b.fontWeight)) ? Number(b.fontWeight) : TEXT_BLOCK_DEFAULTS.fontWeight}`,
    `line-height:${clampFloat(b.lineHeight, 1, 3, TEXT_BLOCK_DEFAULTS.lineHeight)}`,
    `color:${safeColor(b.color, email.textColor)}`,
    `text-align:${ctx.align}`,
  ];
  const background = safeColor(b.background);
  if (background) style.push(`background:${background}`);

  return cell(body, `${style.join(';')};`);
}

function renderImageBlock(block, email) {
  const b = block || {};
  const src = safeHref(b.url);
  if (!src) return '';
  const width = clampInt(b.width, 10, 100, 100);
  const radius = clampInt(b.radius, 0, 32, 8);
  const align = safeAlign(b.align, 'center');
  const img = `<img src="${src}" alt="${escapeHtml(b.alt || '')}" `
    + `style="width:${width}%;max-width:100%;height:auto;border-radius:${radius}px;display:inline-block;border:0;">`;
  const href = safeHref(b.href);
  const inner = href
    ? `<a href="${href}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">${img}</a>`
    : img;

  return cell(
    inner,
    `padding:${clampInt(b.paddingY, 0, 80, 10)}px ${clampInt(b.paddingX, 0, 80, 32)}px;text-align:${align};`,
  );
}

function renderButtonBlock(block, email) {
  const b = block || {};
  const href = safeHref(b.href);
  const label = escapeHtml(String(b.label || 'Click here').slice(0, 80));
  const bg = safeColor(b.background, email.accentColor);
  const color = safeColor(b.color, '#FFFFFF');
  const radius = clampInt(b.radius, 0, 40, 8);
  const align = safeAlign(b.align, 'center');
  const fontSize = clampInt(b.fontSize, 10, 28, 15);

  // A button with no valid destination renders as an unlinked pill: it keeps
  // the layout honest in the preview and can't mail out a dead <a href="">.
  const style = `display:inline-block;background:${bg};color:${color};font-size:${fontSize}px;`
    + `font-weight:600;padding:${clampInt(b.paddingV, 4, 40, 14)}px ${clampInt(b.paddingH, 8, 80, 32)}px;`
    + `border-radius:${radius}px;text-decoration:none;`;
  const inner = href
    ? `<a href="${href}" target="_blank" rel="noopener noreferrer" style="${style}">${label}</a>`
    : `<span style="${style}">${label}</span>`;

  return cell(
    inner,
    `padding:${clampInt(b.paddingY, 0, 80, 12)}px ${clampInt(b.paddingX, 0, 80, 32)}px;text-align:${align};`,
  );
}

/**
 * A video, as email can carry it: the still, linked to the player, and a
 * "Watch" line beneath. No overlay play button — an absolutely positioned
 * badge is exactly the CSS Outlook drops, and a thumbnail with a caption is
 * understood by every client. The composer canvas draws the badge for the
 * expert's benefit; the preview shows the honest version.
 */
function renderVideoBlock(block, email) {
  const b = block || {};
  const video = parseVideoUrl(b.url);
  if (!video) return '';
  const href = safeHref(video.watchUrl);
  const still = safeHref(b.thumbnailUrl) || safeHref(video.thumbnailUrl);
  const width = clampInt(b.width, 10, 100, 100);
  const radius = clampInt(b.radius, 0, 32, 8);
  const align = safeAlign(b.align, 'center');
  const title = escapeHtml(String(b.title || '').slice(0, 120));
  const caption = title || `Watch on ${escapeHtml(video.label)}`;

  const link = (inner, extra) => `<a href="${href}" target="_blank" rel="noopener noreferrer" style="${extra}">${inner}</a>`;
  let inner = '';
  if (still) {
    inner += link(
      `<img src="${still}" alt="${title || 'Video'}" `
        + `style="width:${width}%;max-width:100%;height:auto;border-radius:${radius}px;display:inline-block;border:0;">`,
      'text-decoration:none;',
    );
  }
  inner += `<div style="margin-top:${still ? 10 : 0}px;font-size:14px;line-height:1.5;">`
    + link(`&#9654;&nbsp; ${caption}`, `color:${email.linkColor};font-weight:600;text-decoration:none;`)
    + `</div>`;

  return cell(
    inner,
    `padding:${clampInt(b.paddingY, 0, 80, 10)}px ${clampInt(b.paddingX, 0, 80, 32)}px;text-align:${align};`,
  );
}

function renderDividerBlock(block) {
  const b = block || {};
  const color = safeColor(b.color, '#E5E7EB');
  const thickness = clampInt(b.thickness, 1, 8, 1);
  const width = clampInt(b.width, 10, 100, 100);
  return cell(
    `<div style="width:${width}%;margin:0 auto;border-top:${thickness}px solid ${color};font-size:0;line-height:0;">&nbsp;</div>`,
    `padding:${clampInt(b.paddingY, 0, 80, 12)}px ${clampInt(b.paddingX, 0, 80, 32)}px;`,
  );
}

function renderSpacerBlock(block) {
  const height = clampInt(block && block.height, 4, 120, 24);
  return cell('&nbsp;', `padding:0;height:${height}px;font-size:0;line-height:${height}px;`);
}

/** Every block, in order, as table rows. Unknown types are skipped, not guessed. */
function renderBlocks(blocks, emailSettings) {
  const email = normalizeEmail(emailSettings);
  const list = Array.isArray(blocks) ? blocks : [];
  let html = '';
  for (const block of list) {
    if (!block || typeof block !== 'object') continue;
    switch (block.type) {
      case 'text': html += renderTextBlock(block, email); break;
      case 'image': html += renderImageBlock(block, email); break;
      case 'button': html += renderButtonBlock(block, email); break;
      case 'video': html += renderVideoBlock(block, email); break;
      case 'divider': html += renderDividerBlock(block); break;
      case 'spacer': html += renderSpacerBlock(block); break;
      default: break;
    }
  }
  return html;
}

// ─── merge tags ───────────────────────────────────────────────────────────────

/**
 * `{{first_name}}` and friends, filled per recipient.
 *
 * Values are escaped here because they arrive from a subscriber-supplied name
 * field. An unknown `{{token}}` is left exactly as typed — same reasoning as a
 * rejected link: the expert should be able to see their typo in the preview
 * rather than have it silently disappear from what was mailed.
 */
function applyMergeTags(html, merge, opts) {
  const escape = !(opts && opts.raw);
  const values = merge || {};
  const first = String(values.firstName || '').trim();
  const full = String(values.name || '').trim();
  const email = String(values.email || '').trim();
  const map = {
    '{{first_name}}': first || full.split(' ')[0] || 'there',
    '{{name}}': full || first || 'there',
    '{{email}}': email,
  };
  return String(html ?? '').replace(/\{\{(?:first_name|name|email)\}\}/g, (token) => {
    const value = map[token] ?? '';
    return escape ? escapeHtml(value) : value;
  });
}

// ─── the whole email ──────────────────────────────────────────────────────────

/**
 * Hidden preheader — the line inboxes show after the subject.
 *
 * The trailing run of zero-width non-joiners is the standard trick: without it
 * the client pads its snippet with whatever text comes next in the body, so a
 * carefully written preview line arrives with the first sentence stapled on.
 */
function preheader(text) {
  const clean = escapeHtml(String(text || '').slice(0, 200));
  if (!clean) return '';
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#ffffff;opacity:0;">`
    + `${clean}${'&zwnj;&nbsp;'.repeat(60)}</div>`;
}

function brandBar(email) {
  return `<tr><td style="background:${email.accentColor};padding:16px 32px;">`
    + `<span style="font-size:17px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</span>`
    + `<span style="font-size:12px;color:rgba(255,255,255,0.65);margin-left:8px;">Newsletter</span>`
    + `</td></tr>`;
}

function authorRow(nl, email) {
  const name = escapeHtml(nl.expertName || 'Your expert');
  const avatar = safeHref(nl.expertImage);
  const initial = escapeHtml(String(nl.expertName || 'E').charAt(0).toUpperCase());
  return `<tr><td style="padding:28px 32px 0;">`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>`
    + `<td style="padding-right:12px;vertical-align:middle;">`
    + (avatar
      ? `<img src="${avatar}" alt="" width="44" height="44" style="width:44px;height:44px;border-radius:22px;object-fit:cover;display:block;border:0;">`
      : `<div style="width:44px;height:44px;border-radius:22px;background:${INK};color:#ffffff;font-weight:700;font-size:18px;line-height:44px;text-align:center;">${initial}</div>`)
    + `</td><td style="vertical-align:middle;">`
    + `<div style="font-weight:700;color:${INK};font-size:15px;">${name}</div>`
    + (nl.expertHeadline ? `<div style="font-size:12px;color:${MUTED};">${escapeHtml(nl.expertHeadline)}</div>` : '')
    + `</td></tr></table>`
    + `<div style="height:1px;background:#E5E7EB;margin-top:24px;"></div>`
    + `</td></tr>`;
}

function ctaRow(nl, email, profileUrl) {
  const href = safeHref(profileUrl);
  if (!href) return '';
  const firstName = escapeHtml(displayFirstName(nl.expertName, 'them'));
  const label = email.ctaLabel ? escapeHtml(email.ctaLabel) : `Book a Session with ${firstName} &rarr;`;
  return `<tr><td style="padding:16px 32px 36px;text-align:center;">`
    + `<a href="${href}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:${email.accentColor};color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">${label}</a>`
    + `<div style="font-size:12px;color:#9CA3AF;margin-top:8px;">mindgigs.com/${escapeHtml(nl.expertHandle || '')}</div>`
    + `</td></tr>`;
}

/**
 * The complete document, exactly as a subscriber receives it.
 *
 * ctx: { unsubscribeUrl, profileUrl, merge: { firstName, name, email } }
 * The dashboard passes a placeholder unsubscribe URL and sample merge values;
 * everything else about the two calls is identical.
 */
function renderNewsletterEmail(nl, ctx) {
  const doc = nl || {};
  const options = ctx || {};
  const email = normalizeEmail(doc.email);
  const blocks = Array.isArray(doc.blocks) && doc.blocks.length
    ? doc.blocks
    : legacyBodyToBlocks(doc.body, doc.imageUrl);

  const subjectRow = email.showSubjectHeading && doc.subject
    ? `<tr><td style="padding:24px 32px 0;">`
      + `<h1 style="margin:0;font-size:24px;line-height:1.3;font-weight:700;color:${INK};">${escapeHtml(doc.subject)}</h1>`
      + `</td></tr>`
    : '';

  const unsub = safeHref(options.unsubscribeUrl);
  const footer = `<tr><td style="border-top:1px solid #E5E7EB;padding:16px 32px 20px;font-size:11px;color:#9CA3AF;line-height:1.6;">`
    + `You received this because you subscribed to ${escapeHtml(doc.expertName || 'this expert')}'s newsletter on mindGigs.<br>`
    + (unsub ? `<a href="${unsub}" style="color:${email.accentColor};">Unsubscribe</a> &middot; ` : '')
    + `mindgigs.com</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(doc.subject || 'Newsletter')}</title>
</head>
<body style="margin:0;padding:0;background:${email.pageBackground};font-family:${fontStack(email.fontFamily)};">
${preheader(doc.previewText)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${email.pageBackground};">
<tr><td align="center" style="padding:${email.template === 'plain' ? '20px 12px' : '32px 12px'};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${email.contentWidth}" style="width:${email.contentWidth}px;max-width:100%;background:${email.cardBackground};border-radius:${email.cornerRadius}px;overflow:hidden;">
${email.showBrandBar ? brandBar(email) : ''}
${email.showAuthor ? authorRow(doc, email) : ''}
${subjectRow}
<tr><td style="padding:16px 0 8px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
${renderBlocks(blocks, email)}
</table></td></tr>
${email.showCta ? ctaRow(doc, email, options.profileUrl) : ''}
${footer}
</table>
</td></tr>
</table>
</body>
</html>`;

  return applyMergeTags(html, options.merge);
}

// ─── content checks ───────────────────────────────────────────────────────────

/**
 * Is there anything in this document a subscriber would actually see?
 *
 * Shared by the composer (gates Send) and the Cloud Function (refuses to mail
 * an empty newsletter) so the two can never disagree about what "empty" means.
 * A divider or a spacer on its own is layout, not content.
 */
function hasRenderableContent(blocks) {
  if (!Array.isArray(blocks)) return false;
  return blocks.some((b) => {
    if (!b || typeof b !== 'object') return false;
    if (b.type === 'text') return blocksToPlainText([b]).trim().length > 0;
    if (b.type === 'image') return !!safeHref(b.url);
    if (b.type === 'video') return !!parseVideoUrl(b.url);
    if (b.type === 'button') return !!String(b.label || '').trim();
    return false;
  });
}

// ─── the text/plain part ──────────────────────────────────────────────────────

/** One ProseMirror node → readable text, links kept as "label (url)". */
function nodeToText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') {
    const text = String(node.text || '');
    const link = (node.marks || []).find((m) => m && m.type === 'link');
    const href = link && safeHref(link.attrs && link.attrs.href);
    // safeHref escapes for HTML; this is plain text, so unescape the one
    // character that pattern can change.
    return href && href.replace(/&amp;/g, '&') !== text ? `${text} (${href.replace(/&amp;/g, '&')})` : text;
  }
  if (node.type === 'hardBreak') return '\n';
  const kids = Array.isArray(node.content) ? node.content : [];
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    return kids.map((li, i) => {
      const bullet = node.type === 'bulletList' ? '- ' : `${i + 1}. `;
      return `${bullet}${(li.content || []).map(nodeToText).join('\n').trim()}`;
    }).join('\n');
  }
  if (node.type === 'blockquote') {
    return kids.map(nodeToText).join('\n').split('\n').map((l) => `> ${l}`).join('\n');
  }
  return kids.map(nodeToText).join('');
}

/**
 * The same newsletter as plain text — the second half of a multipart/
 * alternative message.
 *
 * A text part is what "simple" mail carries: spam filters score an HTML-only
 * bulk message down, text-only clients and watch faces show this, and it is
 * what a reader with images off gets. Images become their link, buttons
 * become "Label: url", a video becomes its watch link.
 *
 * Merge tags are filled raw — this is not markup.
 */
function renderNewsletterText(nl, ctx) {
  const doc = nl || {};
  const options = ctx || {};
  const blocks = Array.isArray(doc.blocks) && doc.blocks.length
    ? doc.blocks
    : legacyBodyToBlocks(doc.body, doc.imageUrl);
  const email = normalizeEmail(doc.email);
  const out = [];

  if (email.showSubjectHeading && doc.subject) out.push(String(doc.subject).toUpperCase(), '');

  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;
    switch (b.type) {
      case 'text': {
        const paragraphs = ((b.doc && b.doc.content) || []).map(nodeToText).map((t) => t.trim()).filter(Boolean);
        if (paragraphs.length) out.push(paragraphs.join('\n\n'), '');
        break;
      }
      case 'image': {
        const src = String(b.url || '').trim();
        if (/^https?:\/\//i.test(src)) out.push(`[${b.alt ? String(b.alt) : 'Image'}] ${b.href && safeHref(b.href) ? String(b.href).trim() : src}`, '');
        break;
      }
      case 'video': {
        const v = parseVideoUrl(b.url);
        if (v) out.push(`\u25B6 ${b.title ? String(b.title) : `Watch on ${v.label}`}: ${v.watchUrl}`, '');
        break;
      }
      case 'button': {
        const label = String(b.label || '').trim();
        const href = safeHref(b.href) ? String(b.href).trim() : '';
        if (label) out.push(href ? `${label}: ${href}` : label, '');
        break;
      }
      case 'divider': out.push('----------', ''); break;
      default: break;
    }
  }

  const profile = /^https?:\/\//i.test(String(options.profileUrl || '')) ? String(options.profileUrl) : '';
  if (email.showCta && profile) {
    const firstName = displayFirstName(doc.expertName, 'them');
    out.push(`${email.ctaLabel || `Book a session with ${firstName}`}: ${profile}`, '');
  }

  out.push('--');
  out.push(`You received this because you subscribed to ${doc.expertName || 'this expert'}'s newsletter on mindGigs.`);
  const unsub = String(options.unsubscribeUrl || '');
  if (/^https?:\/\//i.test(unsub)) out.push(`Unsubscribe: ${unsub}`);
  out.push('mindgigs.com');

  return applyMergeTags(out.join('\n').replace(/\n{3,}/g, '\n\n'), options.merge, { raw: true });
}

// ─── legacy drafts ────────────────────────────────────────────────────────────

/**
 * The old plain-text body (`**bold**`, `*italic*`, `[label](url)`, newlines)
 * as one text block.
 *
 * Every newsletter written before the block editor is stored that way, and the
 * Sent tab reopens them. Converting on read rather than migrating the
 * collection means a send that already went out still renders from exactly what
 * was mailed.
 */
function legacyBodyToBlocks(body, imageUrl) {
  const blocks = [];
  const image = safeHref(imageUrl);
  if (image) {
    blocks.push({ id: 'legacy-image', type: 'image', url: String(imageUrl).trim(), width: 100, align: 'center' });
  }
  const text = String(body || '');
  if (!text.trim() && !blocks.length) return [];
  if (text.trim()) {
    blocks.push({
      id: 'legacy-text',
      type: 'text',
      doc: { type: 'doc', content: text.split('\n').map((line) => parseLegacyLine(line)) },
      ...TEXT_BLOCK_DEFAULTS,
    });
  }
  return blocks;
}

/** One line of the old syntax → a paragraph node. */
function parseLegacyLine(line) {
  const content = [];
  const pattern = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let match = pattern.exec(line);
  while (match) {
    if (match.index > last) content.push({ type: 'text', text: line.slice(last, match.index) });
    if (match[1] !== undefined) {
      content.push({ type: 'text', text: match[1], marks: [{ type: 'bold' }] });
    } else if (match[2] !== undefined) {
      content.push({ type: 'text', text: match[2], marks: [{ type: 'italic' }] });
    } else {
      const href = safeHref(match[4]);
      // A link the old renderer would have refused stays literal here too, so a
      // reopened draft looks the same as the mail that went out.
      if (href) content.push({ type: 'text', text: match[3], marks: [{ type: 'link', attrs: { href: match[4] } }] });
      else content.push({ type: 'text', text: match[0] });
    }
    last = match.index + match[0].length;
    match = pattern.exec(line);
  }
  if (last < line.length) content.push({ type: 'text', text: line.slice(last) });
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
}

/** Plain text of the whole document — word counts and the preview-text hint. */
function blocksToPlainText(blocks) {
  const out = [];
  const walk = (nodes) => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      if (node.type === 'text' && node.text) out.push(node.text);
      if (Array.isArray(node.content)) walk(node.content);
    }
  };
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (!block) continue;
    if (block.type === 'text') { walk(block.doc && block.doc.content); out.push('\n'); }
    else if (block.type === 'button' && block.label) out.push(`${block.label}\n`);
    else if (block.type === 'video' && block.title) out.push(`${block.title}\n`);
  }
  return out.join(' ').replace(/[ \t]+/g, ' ').trim();
}

module.exports = {
  CONTENT_WIDTHS,
  EMAIL_DEFAULTS,
  EMAIL_TEMPLATES,
  FONT_LABELS,
  FONT_STACKS,
  FONT_WEIGHTS,
  MERGE_TAGS,
  TEXT_BLOCK_DEFAULTS,
  applyMergeTags,
  blocksToPlainText,
  clampInt,
  escapeHtml,
  fontStack,
  hasRenderableContent,
  legacyBodyToBlocks,
  normalizeEmail,
  parseVideoUrl,
  renderBlocks,
  renderNewsletterEmail,
  renderNewsletterText,
  renderNodes,
  safeAlign,
  safeColor,
  safeHref,
};

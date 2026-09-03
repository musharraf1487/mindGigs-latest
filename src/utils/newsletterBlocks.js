/**
 * newsletterBlocks.js
 * The editor's half of the newsletter document — creating, moving and copying
 * sections. Rendering lives in newsletterRenderer.js, which is shared with the
 * Cloud Function and therefore has to stay import-free; this file is the part
 * only the dashboard needs.
 *
 * A newsletter is:
 *   { subject, previewText, email: {…settings}, blocks: [ …sections ] }
 *
 * Blocks carry their own styling rather than inheriting a template, which is
 * what makes the settings panel per-section. `''` on a style field means
 * "inherit the email-level value" — distinct from a colour that happens to
 * match, so changing the email default still moves everything that never got
 * an explicit override.
 */

import { TEXT_BLOCK_DEFAULTS, EMAIL_DEFAULTS, blocksToPlainText, hasRenderableContent } from './newsletterRenderer';

export const BLOCK_LABELS = {
  text: 'Text',
  image: 'Image',
  button: 'Button',
  video: 'Video',
  divider: 'Divider',
  spacer: 'Spacer',
};

/**
 * Ids only have to be unique within one document — they key React lists and the
 * selection, and they are never looked up across documents.
 */
let counter = 0;
export function blockId(prefix = 'b') {
  counter += 1;
  return `${prefix}-${counter.toString(36)}-${Math.floor(performance.now()).toString(36)}`;
}

const emptyDoc = (text = '') => ({
  type: 'doc',
  content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }],
});

export function createBlock(type, seed = {}) {
  const id = blockId(type.charAt(0));
  switch (type) {
    case 'heading':
      // Not a block type of its own — a text section that starts as a heading,
      // so the expert can keep typing prose underneath without adding another.
      return {
        id, type: 'text', ...TEXT_BLOCK_DEFAULTS, fontSize: 28, fontWeight: 700,
        doc: { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: seed.text ? [{ type: 'text', text: seed.text }] : [] }] },
      };
    case 'image':
      return { id, type: 'image', url: '', alt: '', href: '', width: 100, radius: 8, align: 'center', paddingY: 10, paddingX: 32 };
    case 'button':
      return {
        id, type: 'button', label: 'Read more', href: '', background: EMAIL_DEFAULTS.accentColor,
        color: '#FFFFFF', radius: 8, align: 'center', fontSize: 15, paddingV: 14, paddingH: 32, paddingY: 12, paddingX: 32,
      };
    case 'video':
      // Mailed as a linked thumbnail — see renderVideoBlock. `thumbnailUrl` is
      // an expert-uploaded still for providers with no guessable one (Vimeo,
      // Loom); YouTube's is derived from the link at render time.
      return { id, type: 'video', url: '', thumbnailUrl: '', title: '', width: 100, radius: 8, align: 'center', paddingY: 10, paddingX: 32 };
    case 'divider':
      return { id, type: 'divider', color: '#E5E7EB', thickness: 1, width: 100, paddingY: 12, paddingX: 32 };
    case 'spacer':
      return { id, type: 'spacer', height: 24 };
    case 'text':
    default:
      return { id, type: 'text', ...TEXT_BLOCK_DEFAULTS, doc: emptyDoc(seed.text || '') };
  }
}

/**
 * A starting document for someone who has never written one.
 *
 * Deliberately just a greeting and an empty paragraph: the default template is
 * plain, and a plain email that opens with a headline and ends on a button
 * reads as marketing, which is the one thing it is trying not to be. The
 * expert's name is in the From: line already.
 */
export function starterBlocks(expertName) { // eslint-disable-line no-unused-vars
  return [
    createBlock('text', { text: 'Hi {{first_name}},' }),
    createBlock('text'),
  ];
}

export function duplicateBlock(block) {
  // Structured-cloned so the copy's TipTap document is not the same object —
  // editing one would otherwise type into both.
  const copy = JSON.parse(JSON.stringify(block));
  copy.id = blockId(String(block.type || 'b').charAt(0));
  return copy;
}

export function moveBlock(blocks, index, direction) {
  const next = index + direction;
  if (next < 0 || next >= blocks.length) return blocks;
  const out = [...blocks];
  [out[index], out[next]] = [out[next], out[index]];
  return out;
}

export function insertBlock(blocks, block, index) {
  const out = [...blocks];
  out.splice(index == null ? out.length : index, 0, block);
  return out;
}

/**
 * Does this document have anything in it?
 *
 * Used to decide whether Send is allowed. A page of empty sections is not a
 * newsletter, and the old check (`body.trim()`) has no meaning once the body is
 * a block array.
 */
export function hasContent(blocks) {
  // One definition, shared with the Cloud Function through the renderer, so
  // the dashboard and the sender can never disagree about what "empty" is.
  return hasRenderableContent(blocks);
}

export function wordCount(blocks) {
  const text = blocksToPlainText(blocks).trim();
  return text ? text.split(/\s+/).length : 0;
}

import React from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react';
import { Film } from 'lucide-react';
import { parseVideoUrl } from '../../utils/newsletterRenderer';

/**
 * The picture and video nodes for RichTextEditorCore.
 *
 * Both are block-level ATOMS: an expert inserts one as a single object, clicks
 * to select it and presses Backspace to remove it — there is no caret inside.
 * That mirrors the stored syntax exactly, where `![alt](src)` and `@video(url)`
 * each own a whole line, so what TipTap lets you build is what the format can
 * hold and nothing silently vanishes on Save.
 *
 * The HTML these serialise to is the shared one in utils/richTextSyntax.js:
 * `<img>` for a picture and `<div data-video="URL">` for a video. htmlToSyntax
 * reads exactly those back, so the editor and the public renderer never drift.
 */

export const RtImage = Node.create({
  name: 'rtImage',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
    };
  },

  // Keyed off a real <img> so the HTML that syntaxToHtml produces parses back
  // into this node when the editor loads an existing bio.
  parseHTML() {
    return [{ tag: 'img[src]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)];
  },
});

/** The preview card shown in the editor for a video node — never the player. */
function VideoNodeView({ node }) {
  const info = parseVideoUrl(node.attrs.url);
  const label = info ? info.label : 'Video';
  const thumb = info && info.thumbnailUrl;
  return (
    <NodeViewWrapper className="rt-video-node" as="div">
      <div className="rt-video-card" contentEditable={false} data-drag-handle>
        {thumb ? (
          <img className="rt-video-thumb" src={thumb} alt="" />
        ) : (
          <span
            className="rt-video-thumb"
            style={{ display: 'grid', placeItems: 'center', color: '#fff' }}
          >
            <Film size={18} />
          </span>
        )}
        <div className="rt-video-meta">
          <div className="rt-video-title">{label} video</div>
          <div className="rt-video-sub">Plays inline on your profile</div>
        </div>
      </div>
    </NodeViewWrapper>
  );
}

export const RtVideo = Node.create({
  name: 'rtVideo',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      url: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-video'),
        renderHTML: (attrs) => (attrs.url ? { 'data-video': attrs.url } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-video]' }];
  },

  // Serialises to the same <div data-video="URL"> the stored syntax expands to;
  // the inner thumbnail the server render adds is dropped on parse, which is
  // fine — the URL alone is all htmlToSyntax needs.
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(VideoNodeView);
  },
});

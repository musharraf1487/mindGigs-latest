import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import { TextStyle, Color, FontSize, BackgroundColor } from '@tiptap/extension-text-style';
import { TextAlign } from '@tiptap/extension-text-align';
import {
  Bold, Italic, Underline, Strikethrough, AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Undo2, Redo2, Link2, Link2Off, AtSign, Eye, Maximize2, Minimize2, Pilcrow, Type,
  Droplet, PenLine, ChevronUp, ChevronDown, Copy, Trash2, Plus, Image as ImageIcon,
  MousePointerClick, Minus, MoveVertical, List, ListOrdered, Quote, Play, Video as VideoIcon,
} from 'lucide-react';
import {
  TEXT_BLOCK_DEFAULTS, MERGE_TAGS, normalizeEmail, fontStack, safeColor, parseVideoUrl,
} from '../../../../../utils/newsletterRenderer';
import { createBlock, duplicateBlock, moveBlock, insertBlock, BLOCK_LABELS } from '../../../../../utils/newsletterBlocks';
import { safeExternalUrl } from '../../../../../utils/externalUrl';
import { SettingsPanel } from './SettingsPanel';
import '../../../../../styles/newsletter.css';

/**
 * The broadcast composer — sections on the left, settings for the selected one
 * on the right.
 *
 * ── One TipTap editor per text section, not one for the document ─────────────
 * Sections carry their own font, size, colour, padding and background, and
 * those are FIELDS on the block rather than marks inside a document: the Cloud
 * Function has to reproduce them without a ProseMirror schema, so anything the
 * settings panel changes must be plain JSON. Marks (bold, colour, links,
 * inline size) live inside a section's own document, which the renderer walks
 * node by node. That split is the whole reason the preview can be the real
 * email — see utils/newsletterRenderer.js.
 *
 * The editor is never the source of truth for longer than a keystroke: every
 * update writes the section's document back up to the draft state, so saving,
 * previewing and sending all read the same object.
 */

const SECTION_TYPES = [
  { type: 'text', label: 'Text', Icon: Pilcrow },
  { type: 'heading', label: 'Heading', Icon: Type },
  { type: 'image', label: 'Image', Icon: ImageIcon },
  { type: 'button', label: 'Button', Icon: MousePointerClick },
  { type: 'video', label: 'Video', Icon: VideoIcon },
  { type: 'divider', label: 'Divider', Icon: Minus },
  { type: 'spacer', label: 'Spacer', Icon: MoveVertical },
];

const FONT_SIZE_STEPS = [12, 14, 16, 18, 20, 24, 30, 36, 48];

/* ── toolbar ───────────────────────────────────────────────────────────────── */

function Tool({ Icon, label, active, disabled, onRun, children }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ? 'true' : 'false'}
      disabled={disabled}
      className={`nlc-tool${active ? ' is-active' : ''}`}
      // onMouseDown, not onClick: clicking blurs the section and collapses the
      // selection, so the format would apply to nothing.
      onMouseDown={(e) => { e.preventDefault(); if (!disabled) onRun(); }}
    >
      {Icon && <Icon size={15} />}
      {children}
    </button>
  );
}

const Sep = () => <span className="nlc-tool-sep" aria-hidden="true" />;

/**
 * Reads its lit state straight off the active section's editor.
 *
 * useEditorState subscribes this component alone to the editor's transactions,
 * so typing re-renders the toolbar rather than the whole document — with one
 * editor per section, lifting that into the parent would re-render every
 * section on every keystroke.
 */
function ActiveToolbar({ editor, onOpenLink, onInsertMergeTag }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => (ed ? {
      bold: ed.isActive('bold'),
      italic: ed.isActive('italic'),
      underline: ed.isActive('underline'),
      strike: ed.isActive('strike'),
      bulletList: ed.isActive('bulletList'),
      orderedList: ed.isActive('orderedList'),
      blockquote: ed.isActive('blockquote'),
      heading: ed.isActive('heading', { level: 2 }),
      link: ed.isActive('link'),
      align: ['left', 'center', 'right', 'justify'].find((a) => ed.isActive({ textAlign: a })) || 'left',
      canUndo: ed.can().undo(),
      canRedo: ed.can().redo(),
      color: ed.getAttributes('textStyle')?.color || '',
      highlight: ed.getAttributes('textStyle')?.backgroundColor || '',
      fontSize: ed.getAttributes('textStyle')?.fontSize || '',
    } : null),
  });

  if (!editor || !state) return null;
  const chain = () => editor.chain().focus();

  return (
    <>
      <Tool Icon={Pilcrow} label="Heading" active={state.heading} onRun={() => chain().toggleHeading({ level: 2 }).run()} />
      <Sep />
      <Tool Icon={Undo2} label="Undo (⌘Z)" disabled={!state.canUndo} onRun={() => chain().undo().run()} />
      <Tool Icon={Redo2} label="Redo (⇧⌘Z)" disabled={!state.canRedo} onRun={() => chain().redo().run()} />
      <Sep />
      <Tool Icon={Bold} label="Bold (⌘B)" active={state.bold} onRun={() => chain().toggleBold().run()} />
      <Tool Icon={Italic} label="Italic (⌘I)" active={state.italic} onRun={() => chain().toggleItalic().run()} />
      <Tool Icon={Underline} label="Underline (⌘U)" active={state.underline} onRun={() => chain().toggleUnderline().run()} />
      <Tool Icon={Strikethrough} label="Strikethrough" active={state.strike} onRun={() => chain().toggleStrike().run()} />
      <Sep />
      <Tool Icon={AlignLeft} label="Align left" active={state.align === 'left'} onRun={() => chain().setTextAlign('left').run()} />
      <Tool Icon={AlignCenter} label="Align centre" active={state.align === 'center'} onRun={() => chain().setTextAlign('center').run()} />
      <Tool Icon={AlignRight} label="Align right" active={state.align === 'right'} onRun={() => chain().setTextAlign('right').run()} />
      <Tool Icon={AlignJustify} label="Justify" active={state.align === 'justify'} onRun={() => chain().setTextAlign('justify').run()} />
      <Sep />
      <Tool Icon={List} label="Bullet list" active={state.bulletList} onRun={() => chain().toggleBulletList().run()} />
      <Tool Icon={ListOrdered} label="Numbered list" active={state.orderedList} onRun={() => chain().toggleOrderedList().run()} />
      <Tool Icon={Quote} label="Quote" active={state.blockquote} onRun={() => chain().toggleBlockquote().run()} />
      <Sep />

      {/* Inline size, distinct from the section's own size in the panel: this
          one marks the selection, that one styles the whole section. */}
      <label className="nlc-tool" title="Size of the selected text" style={{ padding: '0 4px' }}>
        <Type size={15} />
        <select
          value={String(parseInt(state.fontSize, 10) || '')}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) editor.chain().focus().unsetFontSize().run();
            else editor.chain().focus().setFontSize(`${v}px`).run();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ border: 'none', background: 'transparent', font: 'inherit', cursor: 'pointer', outline: 'none' }}
          aria-label="Font size of selected text"
        >
          <option value="">Auto</option>
          {FONT_SIZE_STEPS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>

      <label className="nlc-tool" title="Highlight colour">
        <Droplet size={15} />
        <input
          type="color"
          value={safeColor(state.highlight, '#FFF3B0')}
          onChange={(e) => editor.chain().focus().setBackgroundColor(e.target.value).run()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ width: 16, height: 16, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
          aria-label="Highlight colour"
        />
      </label>

      <label className="nlc-tool" title="Text colour">
        <PenLine size={15} />
        <input
          type="color"
          value={safeColor(state.color, '#0F172A')}
          onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ width: 16, height: 16, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
          aria-label="Text colour"
        />
      </label>

      <Sep />
      <Tool
        Icon={state.link ? Link2Off : Link2}
        label={state.link ? 'Remove link' : 'Add link'}
        active={state.link}
        onRun={onOpenLink}
      />
      {/* Omitted entirely on a post: Tool calls onRun() unconditionally, and a
          blog has no recipient to personalise for. */}
      {onInsertMergeTag && <Tool Icon={AtSign} label="Insert a personalisation tag" onRun={onInsertMergeTag} />}
    </>
  );
}

/* ── text section ──────────────────────────────────────────────────────────── */

function TextSection({ block, email, onChange, onActivate }) {
  const latest = useRef({ block, onChange });
  latest.current = { block, onChange };

  const editor = useEditor({
    extensions: [
      // Narrower than the default on purpose: an editor must not create
      // something the renderer can't express, because that formatting would
      // vanish the moment the mail is built. Code, code blocks and horizontal
      // rules have no block in the email model, so they are off rather than lossy.
      StarterKit.configure({
        code: false,
        codeBlock: false,
        horizontalRule: false,
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          // Refused at the schema level, so a pasted `javascript:` URL can never
          // become an anchor in the first place. The renderer re-checks anyway.
          protocols: ['http', 'https'],
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
        },
      }),
      Placeholder.configure({ placeholder: 'Write something…' }),
      TextStyle,
      Color,
      FontSize,
      BackgroundColor,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: block.doc,
    editorProps: { attributes: { class: 'nlc-surface' } },
    onUpdate: ({ editor: ed }) => {
      const { block: current, onChange: cb } = latest.current;
      cb({ ...current, doc: ed.getJSON() });
    },
    // The toolbar acts on whichever section has the caret, so the composer is
    // told which editor that is the moment focus lands.
    onFocus: ({ editor: ed }) => onActivate(ed),
  });

  // Re-sync only when the document arrived from somewhere other than this
  // editor — reopening a draft, or an undo at the section level. Our own
  // onUpdate writes back exactly getJSON(), so the comparison holds and the
  // caret is never dropped to the top mid-sentence.
  useEffect(() => {
    if (!editor) return;
    if (JSON.stringify(editor.getJSON()) === JSON.stringify(block.doc)) return;
    editor.commands.setContent(block.doc, { emitUpdate: false });
  }, [block.doc, editor]);

  // The section renders with the styles the email will use, so the canvas is
  // WYSIWYG rather than a rough approximation.
  const style = {
    fontFamily: block.fontFamily ? fontStack(block.fontFamily) : fontStack(email.fontFamily),
    fontSize: `${block.fontSize || TEXT_BLOCK_DEFAULTS.fontSize}px`,
    fontWeight: block.fontWeight || TEXT_BLOCK_DEFAULTS.fontWeight,
    lineHeight: block.lineHeight || TEXT_BLOCK_DEFAULTS.lineHeight,
    color: safeColor(block.color, email.textColor),
    textAlign: block.align || 'left',
    background: safeColor(block.background) || 'transparent',
    padding: `${block.paddingY ?? TEXT_BLOCK_DEFAULTS.paddingY}px ${block.paddingX ?? TEXT_BLOCK_DEFAULTS.paddingX}px`,
  };

  return <div style={style}><EditorContent editor={editor} /></div>;
}

/* ── non-text sections ─────────────────────────────────────────────────────── */

function ImageSection({ block, onPick }) {
  if (!block.url) {
    return (
      <div style={{ padding: `${block.paddingY ?? 10}px ${block.paddingX ?? 32}px` }}>
        <button
          type="button"
          onClick={onPick}
          style={{
            width: '100%', border: '1px dashed #D1D5DB', borderRadius: 8, background: '#FAFAFA',
            padding: '28px 16px', cursor: 'pointer', color: '#6B7280', fontSize: '0.85rem', fontFamily: 'inherit',
          }}
        >
          <ImageIcon size={20} style={{ display: 'block', margin: '0 auto 8px' }} />
          Click to upload an image
        </button>
      </div>
    );
  }
  return (
    <div style={{ padding: `${block.paddingY ?? 10}px ${block.paddingX ?? 32}px`, textAlign: block.align || 'center' }}>
      <img
        src={block.url}
        alt={block.alt || ''}
        style={{ width: `${block.width || 100}%`, maxWidth: '100%', borderRadius: block.radius ?? 8, display: 'inline-block' }}
      />
    </div>
  );
}

/**
 * A video section on the canvas.
 *
 * Email cannot play video, so what is mailed is the still linking to the
 * player (see renderVideoBlock). The canvas draws a play badge over the still
 * so the expert can tell a video from a picture at a glance; the preview shows
 * the honest mailed version, badge-free.
 */
function VideoSection({ block, email, onChange }) {
  const video = parseVideoUrl(block.url);
  const still = block.thumbnailUrl || (video && video.thumbnailUrl) || '';
  const pad = `${block.paddingY ?? 10}px ${block.paddingX ?? 32}px`;

  if (!video) {
    return (
      <div style={{ padding: pad }}>
        <div style={{ border: '1px dashed #D1D5DB', borderRadius: 8, background: '#FAFAFA', padding: '20px 16px', textAlign: 'center' }}>
          <VideoIcon size={20} style={{ display: 'block', margin: '0 auto 8px', color: '#6B7280' }} />
          <input
            className="nlc-input"
            value={block.url || ''}
            onChange={(e) => onChange({ ...block, url: e.target.value })}
            onMouseDown={(e) => e.stopPropagation()}
            placeholder="Paste a YouTube, Vimeo or Loom link"
            style={{ maxWidth: 420, margin: '0 auto', textAlign: 'center' }}
          />
          <div style={{ fontSize: '0.72rem', color: '#9CA3AF', marginTop: 8 }}>
            Sent as a clickable thumbnail — inboxes don't play video.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: pad, textAlign: block.align || 'center' }}>
      <div style={{ position: 'relative', display: 'inline-block', width: `${block.width || 100}%`, maxWidth: '100%' }}>
        {still ? (
          <img
            src={still}
            alt={block.title || ''}
            style={{ width: '100%', display: 'block', borderRadius: block.radius ?? 8, background: '#0F172A', minHeight: 80 }}
          />
        ) : (
          <div style={{
            width: '100%', aspectRatio: '16 / 9', borderRadius: block.radius ?? 8, background: '#0F172A',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9CA3AF', fontSize: '0.78rem',
          }}>
            No thumbnail yet — upload one in the panel
          </div>
        )}
        <span style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          width: 56, height: 56, borderRadius: '50%', background: 'rgba(15,23,42,0.75)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
        }}>
          <Play size={22} color="#fff" fill="#fff" style={{ marginLeft: 3 }} />
        </span>
      </div>
      <div style={{ marginTop: 10, fontSize: 14, fontWeight: 600, color: safeColor(email.linkColor, '#1AB8A0') }}>
        ▶&nbsp; {block.title || `Watch on ${video.label}`}
      </div>
    </div>
  );
}

function ButtonSection({ block, email }) {
  return (
    <div style={{ padding: `${block.paddingY ?? 12}px ${block.paddingX ?? 32}px`, textAlign: block.align || 'center' }}>
      <span style={{
        display: 'inline-block',
        background: safeColor(block.background, email.accentColor),
        color: safeColor(block.color, '#FFFFFF'),
        fontSize: block.fontSize || 15,
        fontWeight: 600,
        padding: `${block.paddingV ?? 14}px ${block.paddingH ?? 32}px`,
        borderRadius: block.radius ?? 8,
      }}>
        {block.label || 'Button'}
      </span>
    </div>
  );
}

function DividerSection({ block }) {
  return (
    <div style={{ padding: `${block.paddingY ?? 12}px ${block.paddingX ?? 32}px` }}>
      <div style={{ width: `${block.width || 100}%`, margin: '0 auto', borderTop: `${block.thickness || 1}px solid ${safeColor(block.color, '#E5E7EB')}` }} />
    </div>
  );
}

function SpacerSection({ block }) {
  return (
    <div style={{ height: block.height ?? 24, background: 'repeating-linear-gradient(45deg, rgba(15,23,42,0.03) 0 6px, transparent 6px 12px)' }} />
  );
}

/* ── insert row ────────────────────────────────────────────────────────────── */

function InsertRow({ onInsert }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`nlc-insert${open ? ' is-open' : ''}`}>
      <span className="nlc-insert-line" />
      {open ? (
        SECTION_TYPES.map(({ type, label, Icon }) => (
          <button key={type} type="button" className="nlc-add" onClick={() => { onInsert(type); setOpen(false); }}>
            <Icon size={12} /> {label}
          </button>
        ))
      ) : (
        <button type="button" className="nlc-add" onClick={() => setOpen(true)} aria-label="Add a section here">
          <Plus size={12} /> Add
        </button>
      )}
      <span className="nlc-insert-line" />
    </div>
  );
}

/* ── the composer ──────────────────────────────────────────────────────────── */

/**
 * `variant` decides which chrome belongs on screen.
 *
 * 'email' (default) is the newsletter: a subject line, preview text and merge
 * tags, all of which are inbox concepts. 'post' is a blog article, which has
 * none of them — its title is owned by the page around this component, there is
 * no inbox to preview into, and a merge tag would publish the literal
 * "{{first_name}}" to every stranger who reads the post.
 *
 * Added when blog posts started reusing this composer: those two header fields
 * were rendering in the blog editor bound to `value.subject`, which a post
 * never has, so they read as text boxes that silently swallowed everything
 * typed into them.
 */
export default function BroadcastComposerCore({ value, onChange, onPreview, onUploadImage, notify, variant = 'email' }) {
  const isPost = variant === 'post';
  const email = useMemo(() => normalizeEmail(value.email), [value.email]);
  const blocks = Array.isArray(value.blocks) ? value.blocks : [];

  const [selectedId, setSelectedId] = useState(null);   // null = the email itself
  const [activeEditor, setActiveEditor] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [uploadingFor, setUploadingFor] = useState(null);
  const fileInputRef = useRef(null);
  // { id, field } — which block asked for a file, and which field the URL
  // lands in ('url' for an image section, 'thumbnailUrl' for a video's still).
  const pendingImageBlock = useRef(null);

  // Always points at the draft as of the last render, so an async result can be
  // merged into what is on screen NOW rather than the state it was started from.
  const valueRef = useRef(value);
  valueRef.current = value;

  const selected = blocks.find((b) => b.id === selectedId) || null;

  const setBlocks = (next) => onChange({ ...value, blocks: next });
  const patchBlock = (block) => setBlocks(blocks.map((b) => (b.id === block.id ? block : b)));

  const addBlock = (type, index) => {
    const block = createBlock(type);
    setBlocks(insertBlock(blocks, block, index));
    setSelectedId(block.id);
  };

  const removeBlock = (id) => {
    setBlocks(blocks.filter((b) => b.id !== id));
    if (selectedId === id) { setSelectedId(null); setActiveEditor(null); }
  };

  const selectSection = (id, editorInstance = null) => {
    setSelectedId(id);
    // A non-text section has no editor, and leaving the previous one registered
    // would point the toolbar at a section that is no longer selected.
    setActiveEditor(editorInstance);
  };

  /* Images upload to the same storage path the old single-image field used. */
  const pickImageFor = useCallback((blockId, field = 'url') => {
    pendingImageBlock.current = { id: blockId, field };
    fileInputRef.current?.click();
  }, []);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    const pending = pendingImageBlock.current;
    // Cleared immediately so picking the same file twice still fires a change.
    e.target.value = '';
    if (!file || !pending) return;
    const { id: blockId, field } = pending;
    setUploadingFor(blockId);
    try {
      const url = await onUploadImage(file);
      const current = valueRef.current;
      onChange({
        ...current,
        blocks: (current.blocks || []).map((b) => (b.id === blockId ? { ...b, [field]: url } : b)),
      });
    } catch (err) {
      console.error('Newsletter image upload failed:', err);
      notify?.('Could not upload that image. Please try again.', 'error');
    } finally {
      setUploadingFor(null);
      pendingImageBlock.current = null;
    }
  };

  const openLink = useCallback(() => {
    const ed = activeEditor;
    if (!ed) return;
    if (ed.isActive('link')) { ed.chain().focus().unsetLink().run(); return; }
    const existing = ed.getAttributes('link')?.href || '';
    // eslint-disable-next-line no-alert -- a modal on top of the composer for one
    // field is worse than the browser prompt, which is what this needs.
    const entered = window.prompt('Link URL', existing || 'https://');
    if (entered === null) return;
    const url = safeExternalUrl(entered);
    if (!url) {
      if (entered.trim() === '') ed.chain().focus().unsetLink().run();
      else notify?.('That link needs to start with http:// or https://', 'warn');
      return;
    }
    if (ed.state.selection.empty) {
      ed.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
    } else {
      ed.chain().focus().setLink({ href: url }).run();
    }
  }, [activeEditor, notify]);

  const insertMergeTag = useCallback(() => {
    const ed = activeEditor;
    if (!ed) return;
    ed.chain().focus().insertContent(MERGE_TAGS[0].token).run();
  }, [activeEditor]);

  const previewCount = (value.previewText || '').length;

  return (
    <div className={`nlc${expanded ? ' is-expanded' : ''}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        style={{ display: 'none' }}
        onChange={handleFile}
      />

      <div className="nlc-main">
        {!isPost && (
        <div className="nlc-head">
          <label className="nlc-label" htmlFor="nl-subject">Subject Line</label>
          <input
            id="nl-subject"
            className="nlc-input nlc-subject"
            value={value.subject || ''}
            onChange={(e) => onChange({ ...value, subject: e.target.value })}
            placeholder="New Broadcast"
          />
          <div style={{ height: 14 }} />
          <label className="nlc-label" htmlFor="nl-preview">Preview Text</label>
          <div style={{ position: 'relative' }}>
            <input
              id="nl-preview"
              className="nlc-input"
              style={{ paddingRight: 62 }}
              value={value.previewText || ''}
              maxLength={150}
              onChange={(e) => onChange({ ...value, previewText: e.target.value })}
              placeholder="Give a quick overview of the email in 150 characters or less"
            />
            <span className="nlc-counter">{previewCount}/150</span>
          </div>
          <div className="nlc-hint">Appears after the subject line in the inbox.</div>
          <div style={{ height: 14 }} />
        </div>
        )}

        <div className="nlc-toolbar" role="toolbar" aria-label="Formatting">
          {activeEditor ? (
            <ActiveToolbar editor={activeEditor} onOpenLink={openLink} onInsertMergeTag={isPost ? null : insertMergeTag} />
          ) : (
            <span style={{ fontSize: '0.78rem', color: '#9CA3AF', padding: '0 6px' }}>
              Click into a text section to format it
            </span>
          )}
          <span className="nlc-tool-spacer" />
          <Tool Icon={Eye} label="Preview" onRun={onPreview} />
          <Tool
            Icon={expanded ? Minimize2 : Maximize2}
            label={expanded ? 'Collapse editor' : 'Expand editor'}
            onRun={() => setExpanded((x) => !x)}
          />
        </div>

        <div className="nlc-canvas" style={{ background: email.pageBackground }}>
          <div
            className="nlc-sheet"
            style={{ maxWidth: email.contentWidth, background: email.cardBackground, borderRadius: email.cornerRadius }}
            onClick={(e) => { if (e.target === e.currentTarget) selectSection(null); }}
          >
            {blocks.length === 0 && (
              <div style={{ padding: '44px 24px', textAlign: 'center', color: '#9CA3AF', fontSize: '0.85rem' }}>
                {isPost ? 'Empty post — add your first section below.' : 'Empty email — add your first section below.'}
              </div>
            )}

            {blocks.map((block, i) => (
              <React.Fragment key={block.id}>
                <InsertRow onInsert={(type) => addBlock(type, i)} />
                <div
                  className={`nlc-section${selectedId === block.id ? ' is-selected' : ''}`}
                  onMouseDown={() => { if (block.type !== 'text') selectSection(block.id); else setSelectedId(block.id); }}
                >
                  <span className="nlc-section-tag">{BLOCK_LABELS[block.type] || 'Section'}</span>
                  <div className="nlc-section-rail">
                    <button type="button" className="nlc-rail-btn" disabled={i === 0} onClick={() => setBlocks(moveBlock(blocks, i, -1))} aria-label="Move section up"><ChevronUp size={14} /></button>
                    <button type="button" className="nlc-rail-btn" disabled={i === blocks.length - 1} onClick={() => setBlocks(moveBlock(blocks, i, 1))} aria-label="Move section down"><ChevronDown size={14} /></button>
                    <button type="button" className="nlc-rail-btn" onClick={() => setBlocks(insertBlock(blocks, duplicateBlock(block), i + 1))} aria-label="Duplicate section"><Copy size={13} /></button>
                    <button type="button" className="nlc-rail-btn is-danger" onClick={() => removeBlock(block.id)} aria-label="Delete section"><Trash2 size={13} /></button>
                  </div>

                  {block.type === 'text' && (
                    <TextSection
                      block={block}
                      email={email}
                      onChange={patchBlock}
                      onActivate={(ed) => selectSection(block.id, ed)}
                    />
                  )}
                  {block.type === 'image' && <ImageSection block={block} onPick={() => pickImageFor(block.id)} />}
                  {block.type === 'button' && <ButtonSection block={block} email={email} />}
                  {block.type === 'video' && <VideoSection block={block} email={email} onChange={patchBlock} />}
                  {block.type === 'divider' && <DividerSection block={block} />}
                  {block.type === 'spacer' && <SpacerSection block={block} />}
                </div>
              </React.Fragment>
            ))}

            <div className="nlc-addbar">
              {SECTION_TYPES.map(({ type, label, Icon }) => (
                <button key={type} type="button" className="nlc-add" onClick={() => addBlock(type)}>
                  <Icon size={12} /> {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <SettingsPanel
        block={selected}
        email={email}
        onBlockChange={patchBlock}
        onEmailChange={(patch) => onChange({ ...value, email: { ...email, ...patch } })}
        onSelectEmail={() => selectSection(null)}
        onPickImage={() => selected && pickImageFor(selected.id, selected.type === 'video' ? 'thumbnailUrl' : 'url')}
        uploadingImage={!!uploadingFor}
        variant={variant}
      />
    </div>
  );
}

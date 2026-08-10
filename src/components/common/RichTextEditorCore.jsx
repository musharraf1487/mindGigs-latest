import React, { useEffect, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import {
  Bold, Italic, Underline, Strikethrough, Heading2, Quote,
  List, ListOrdered, Link2, Link2Off, Undo2, Redo2,
} from 'lucide-react';
import { syntaxToHtml, htmlToSyntax } from '../../utils/richTextSyntax';
import { safeExternalUrl } from '../../utils/externalUrl';

/**
 * The TipTap half of RichTextEditor — loaded on demand by its wrapper, never on
 * the public site. See RichTextEditor.jsx for why the split exists.
 *
 * The STORED value is still the mini-syntax in utils/richTextSyntax.js, not
 * HTML. TipTap is the editing surface only: syntax comes in as HTML, and the
 * document is serialised straight back to syntax on every change. Keeping the
 * stored format as parsed-not-injected text is what keeps a public profile
 * unable to carry markup or script from whoever typed the description.
 */

// The schema is deliberately narrower than StarterKit's default: an editor must
// not let an expert create something the stored syntax can't express, because
// that formatting would vanish silently the moment they hit Save. Code blocks,
// inline code and horizontal rules have no representation in the format, so
// they are off rather than lossy.
const buildExtensions = (placeholder) => [
  StarterKit.configure({
    code: false,
    codeBlock: false,
    horizontalRule: false,
    heading: { levels: [2, 3] },
    link: {
      openOnClick: false,
      autolink: true,
      // Anything not http(s) is refused at the schema level, so a pasted
      // `javascript:` URL can never become an anchor in the first place. The
      // public renderer re-checks with safeExternalUrl regardless.
      protocols: ['http', 'https'],
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
    },
  }),
  Placeholder.configure({ placeholder }),
];

function ToolButton({ icon: Icon, label, active, disabled, onRun }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ? 'true' : 'false'}
      disabled={disabled}
      // onMouseDown, not onClick: clicking blurs the editor and collapses the
      // selection, so the format would apply to nothing.
      onMouseDown={(e) => { e.preventDefault(); if (!disabled) onRun(); }}
      className={`rte-tool${active ? ' is-active' : ''}`}
    >
      <Icon size={14} />
    </button>
  );
}

const Divider = () => <span className="rte-divider" aria-hidden="true" />;

export default function RichTextEditorCore({ value, onChange, placeholder = '', minHeight = 110 }) {
  const editor = useEditor({
    extensions: buildExtensions(placeholder),
    content: syntaxToHtml(value || ''),
    editorProps: {
      attributes: {
        class: 'rte-surface',
        style: `min-height:${minHeight}px`,
      },
    },
    onUpdate: ({ editor: ed }) => {
      // Serialise from the rendered DOM rather than ed.getHTML(): it is the
      // same tree htmlToSyntax walks on the public side, so what the expert
      // sees is literally what gets parsed.
      const holder = document.createElement('div');
      holder.innerHTML = ed.getHTML();
      onChange(htmlToSyntax(holder));
    },
  });

  // Re-sync only when the value arrived from somewhere other than this editor
  // (opening a modal, loading a record). Comparing through the same serialiser
  // avoids a feedback loop: our own onChange output round-trips to an identical
  // document, and setContent on every keystroke would drop the caret to the top.
  useEffect(() => {
    if (!editor) return;
    const holder = document.createElement('div');
    holder.innerHTML = editor.getHTML();
    if (htmlToSyntax(holder) === (value || '')) return;
    editor.commands.setContent(syntaxToHtml(value || ''), { emitUpdate: false });
  }, [value, editor]);

  const toggleLink = useCallback(() => {
    if (!editor) return;
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const existing = editor.getAttributes('link')?.href || '';
    // eslint-disable-next-line no-alert -- a modal-in-a-modal for one field is
    // worse UX than the browser prompt, which is what the field needs here.
    const entered = window.prompt('Link URL', existing || 'https://');
    if (entered === null) return;
    const url = safeExternalUrl(entered);
    if (!url) {
      // Clearing the box is how you remove a link; anything else that won't
      // normalise is a typo worth refusing rather than storing broken.
      if (entered.trim() === '') editor.chain().focus().unsetLink().run();
      return;
    }
    if (editor.state.selection.empty) {
      // Nothing selected means there is no text to turn into a link, so the
      // URL becomes its own label rather than the click silently doing nothing.
      editor.chain().focus().insertContent({
        type: 'text',
        text: url,
        marks: [{ type: 'link', attrs: { href: url } }],
      }).run();
    } else {
      editor.chain().focus().setLink({ href: url }).run();
    }
  }, [editor]);

  if (!editor) {
    return <div className="rte-shell"><div className="rte-surface" style={{ minHeight }} /></div>;
  }

  const chain = () => editor.chain().focus();

  return (
    <div className="rte-shell">
      <div className="rte-toolbar" role="toolbar" aria-label="Text formatting">
        <ToolButton icon={Bold} label="Bold (⌘B)" active={editor.isActive('bold')} onRun={() => chain().toggleBold().run()} />
        <ToolButton icon={Italic} label="Italic (⌘I)" active={editor.isActive('italic')} onRun={() => chain().toggleItalic().run()} />
        <ToolButton icon={Underline} label="Underline (⌘U)" active={editor.isActive('underline')} onRun={() => chain().toggleUnderline().run()} />
        <ToolButton icon={Strikethrough} label="Strikethrough" active={editor.isActive('strike')} onRun={() => chain().toggleStrike().run()} />
        <Divider />
        <ToolButton icon={Heading2} label="Heading" active={editor.isActive('heading', { level: 2 })} onRun={() => chain().toggleHeading({ level: 2 }).run()} />
        <ToolButton icon={Quote} label="Quote" active={editor.isActive('blockquote')} onRun={() => chain().toggleBlockquote().run()} />
        <Divider />
        <ToolButton icon={List} label="Bullet list" active={editor.isActive('bulletList')} onRun={() => chain().toggleBulletList().run()} />
        <ToolButton icon={ListOrdered} label="Numbered list" active={editor.isActive('orderedList')} onRun={() => chain().toggleOrderedList().run()} />
        <ToolButton icon={editor.isActive('link') ? Link2Off : Link2} label={editor.isActive('link') ? 'Remove link' : 'Add link'} active={editor.isActive('link')} onRun={toggleLink} />
        <Divider />
        <ToolButton icon={Undo2} label="Undo (⌘Z)" disabled={!editor.can().undo()} onRun={() => chain().undo().run()} />
        <ToolButton icon={Redo2} label="Redo (⇧⌘Z)" disabled={!editor.can().redo()} onRun={() => chain().redo().run()} />
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

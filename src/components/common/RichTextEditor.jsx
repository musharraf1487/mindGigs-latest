import React, { useRef, useEffect, useState } from 'react';
import { Bold, Italic, Underline, List } from 'lucide-react';

/**
 * RichTextEditor — a small WYSIWYG description field.
 *
 * Replaces the old FormattingToolbar + <textarea> + "Preview" pane combo, where
 * bold text was typed and shown as literal `**asterisks**` and you had to read
 * a second box below to see what it would actually look like.
 *
 * The STORED value is unchanged: the same mini-syntax (`**bold**`, `*italic*`,
 * `__underline__`, `- bullet`) that utils/richText.jsx renders on the public
 * profile. Only the editing surface is different — this converts that syntax to
 * HTML for editing and back again on every keystroke, so nothing downstream
 * (public profile, dashboard cards, existing saved descriptions) has to change.
 */

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** `**bold**` etc. → the equivalent HTML, mirroring richText.jsx's parser. */
function inlineToHtml(line) {
  return escapeHtml(line).replace(/(\*\*.+?\*\*|__.+?__|\*.+?\*)/g, (token) => {
    if (token.startsWith('**')) return `<strong>${token.slice(2, -2)}</strong>`;
    if (token.startsWith('__')) return `<u>${token.slice(2, -2)}</u>`;
    return `<em>${token.slice(1, -1)}</em>`;
  });
}

function syntaxToHtml(text) {
  if (!text) return '';
  const blocks = [];
  let list = null;
  String(text).split('\n').forEach((line) => {
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      if (!list) { list = []; blocks.push({ type: 'list', items: list }); }
      list.push(bullet[1]);
    } else {
      list = null;
      blocks.push({ type: 'line', text: line });
    }
  });
  return blocks
    .map((b) =>
      b.type === 'list'
        ? `<ul>${b.items.map((i) => `<li>${inlineToHtml(i)}</li>`).join('')}</ul>`
        : `<div>${b.text.trim() === '' ? '<br>' : inlineToHtml(b.text)}</div>`
    )
    .join('');
}

/** The editable DOM → the mini-syntax we persist. */
function nodeToSyntax(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const tag = node.tagName.toLowerCase();
  if (tag === 'br') return '\n';

  const inner = Array.from(node.childNodes).map(nodeToSyntax).join('');

  switch (tag) {
    case 'b':
    case 'strong':
      return inner.trim() ? `**${inner}**` : inner;
    case 'i':
    case 'em':
      return inner.trim() ? `*${inner}*` : inner;
    case 'u':
      return inner.trim() ? `__${inner}__` : inner;
    case 'li':
      // An empty bullet is written by the browser as <li><br></li>; keeping
      // that newline would emit "- \n\n" and the blank line it creates splits
      // the list in two the next time the syntax is parsed back to HTML.
      return `- ${inner.replace(/\n+$/, '')}\n`;
    case 'ul':
    case 'ol':
      return inner;
    case 'div':
    case 'p':
      // A browser writes an empty line as <div><br></div>; without this it
      // would count twice and blank lines would multiply on every keystroke.
      return inner === '\n' ? '\n' : `${inner}\n`;
    default:
      return inner;
  }
}

const BLOCK_TAGS = ['div', 'p', 'ul', 'ol'];

function htmlToSyntax(root) {
  let out = '';
  Array.from(root.childNodes).forEach((node) => {
    const isBlock =
      node.nodeType === Node.ELEMENT_NODE &&
      BLOCK_TAGS.includes(node.tagName.toLowerCase());
    // Browsers leave the FIRST line of a contenteditable unwrapped and only
    // wrap subsequent ones ("first<div>second</div>"), so a block that follows
    // inline content has to open its own line — otherwise the two run together
    // as "firstsecond" the moment the expert presses Enter.
    if (isBlock && out && !out.endsWith('\n')) out += '\n';
    out += nodeToSyntax(node);
  });
  return out.replace(/\n$/, '');
}

const TOOLS = [
  { cmd: 'bold', icon: Bold, label: 'Bold' },
  { cmd: 'italic', icon: Italic, label: 'Italic' },
  { cmd: 'underline', icon: Underline, label: 'Underline' },
  { cmd: 'insertUnorderedList', icon: List, label: 'Bullet list' },
];

export function RichTextEditor({ value, onChange, placeholder = '', minHeight = 110 }) {
  const ref = useRef(null);
  // What we last handed to onChange. The value prop comes straight back as the
  // parent re-renders; rewriting innerHTML then would drop the caret to the top
  // on every character typed, so we only re-sync when the change came from
  // somewhere else (opening the modal, loading a record).
  const lastEmitted = useRef(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || value === lastEmitted.current) return;
    el.innerHTML = syntaxToHtml(value || '');
  }, [value]);

  const emit = () => {
    if (!ref.current) return;
    const syntax = htmlToSyntax(ref.current);
    lastEmitted.current = syntax;
    onChange(syntax);
  };

  // execCommand silently no-ops when the caret isn't inside the editable, and
  // clicking a toolbar button before ever typing leaves it that way — .focus()
  // alone doesn't create a selection range in every browser. Put a caret at the
  // end so the very first click on a tool (bullets especially) still applies.
  const ensureCaretInside = () => {
    const el = ref.current;
    if (!el) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) return;
    // A completely empty contenteditable has nothing to anchor a range to.
    if (!el.firstChild) el.innerHTML = '<div><br></div>';
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  const applyCommand = (cmd) => {
    ref.current?.focus();
    ensureCaretInside();
    // Force tag-based output (<b>/<i>/<u>) rather than <span style="...">.
    // With styleWithCSS on — which some browsers default to — bold would come
    // back as inline CSS that nodeToSyntax has no way to recognise, and the
    // formatting would silently vanish on save.
    try { document.execCommand('styleWithCSS', false, false); } catch { /* not supported — tags are the default anyway */ }
    // Deprecated but still the only cross-browser way to format a selection
    // inside a contenteditable without shipping a full editor library.
    document.execCommand(cmd, false, null);
    emit();
  };

  const isEmpty = !value || !String(value).trim();

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
        {TOOLS.map(({ cmd, icon: Icon, label }) => (
          <button
            key={cmd}
            type="button"
            title={label}
            aria-label={label}
            // onMouseDown, not onClick: clicking a button blurs the editable and
            // collapses the selection, so the format would apply to nothing.
            onMouseDown={(e) => { e.preventDefault(); applyCommand(cmd); }}
            style={{
              width: 30, height: 30, borderRadius: 6, cursor: 'pointer',
              border: '1px solid rgba(0,0,0,0.1)', background: '#fff',
              color: 'var(--sl)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Icon size={14} />
          </button>
        ))}
      </div>

      <div style={{ position: 'relative' }}>
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          onInput={emit}
          onBlur={() => { setFocused(false); emit(); }}
          onFocus={() => setFocused(true)}
          className="input rte-surface"
          style={{
            width: '100%',
            minHeight,
            // Grows with the text, scrolls once it gets tall, and stays
            // drag-resizable — `resize` needs a non-visible overflow to work.
            maxHeight: 420,
            overflowY: 'auto',
            resize: 'vertical',
            textAlign: 'left',
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            outline: focused ? '2px solid rgba(26,184,160,0.35)' : 'none',
          }}
        />
        {isEmpty && (
          <div style={{
            position: 'absolute', top: 12, left: 14, right: 14,
            color: 'var(--mu)', fontSize: '0.9rem', pointerEvents: 'none',
          }}>
            {placeholder}
          </div>
        )}
      </div>
    </div>
  );
}

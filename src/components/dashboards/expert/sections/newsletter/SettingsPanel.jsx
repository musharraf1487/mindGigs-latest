import React, { useState } from 'react';
import { ChevronDown, ChevronRight, AlignLeft, AlignCenter, AlignRight, AlignJustify } from 'lucide-react';
import {
  FONT_LABELS, FONT_WEIGHTS, CONTENT_WIDTHS, EMAIL_DEFAULTS, EMAIL_TEMPLATES, TEXT_BLOCK_DEFAULTS,
  safeColor, parseVideoUrl,
} from '../../../../../utils/newsletterRenderer';
import { BLOCK_LABELS } from '../../../../../utils/newsletterBlocks';

/**
 * The right-hand settings pane: Email › Section › {block type}.
 *
 * Everything here writes a plain field on the selected block (or on the email
 * settings object) — no command is issued to the editor. That split is what
 * keeps section styling reproducible on the server: block fields are rendered
 * by newsletterRenderer, while the toolbar's marks live inside the section's
 * own document. A control that has to reach into a TipTap selection belongs in
 * the toolbar, not here.
 */

function Field({ label, children, hint }) {
  return (
    <div className="nlc-group">
      {label && <label className="nlc-label">{label}</label>}
      {children}
      {hint && <div className="nlc-hint">{hint}</div>}
    </div>
  );
}

function ColorField({ value, onChange, fallback, allowInherit }) {
  // The text box accepts a partially-typed hex without fighting the user: it
  // only commits once the value is a valid colour, so deleting back to "#" does
  // not reset the swatch to black on the way through.
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (value || '');
  const effective = safeColor(value, fallback || '#000000');

  const commit = (next) => {
    const clean = next.trim();
    setDraft(clean);
    if (!clean && allowInherit) { onChange(''); return; }
    const withHash = clean.startsWith('#') ? clean : `#${clean}`;
    if (safeColor(withHash)) onChange(withHash);
  };

  return (
    <div className="nlc-swatchbox">
      <span className="nlc-swatch" style={{ background: effective }}>
        <input
          type="color"
          value={effective}
          onChange={(e) => { setDraft(null); onChange(e.target.value); }}
          aria-label="Pick a colour"
        />
      </span>
      <span style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>#</span>
      <input
        className="nlc-hex"
        value={shown.replace(/^#/, '')}
        placeholder={allowInherit ? 'inherit' : effective.replace('#', '')}
        onChange={(e) => commit(e.target.value)}
        onBlur={() => setDraft(null)}
        spellCheck={false}
      />
    </div>
  );
}

function SliderField({ value, onChange, min, max, step = 1, unit = 'px', fallback }) {
  const current = Number.isFinite(Number(value)) ? Number(value) : fallback;
  return (
    <div className="nlc-row">
      <input
        className="nlc-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="nlc-num">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={current}
          onChange={(e) => {
            const n = Number(e.target.value);
            // Out-of-range typing is ignored rather than clamped mid-keystroke:
            // clamping turns "1" on the way to "18" into the minimum.
            if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
          }}
        />
        <span>{unit}</span>
      </span>
    </div>
  );
}

const ALIGNMENTS = [
  { value: 'left', Icon: AlignLeft },
  { value: 'center', Icon: AlignCenter },
  { value: 'right', Icon: AlignRight },
  { value: 'justify', Icon: AlignJustify },
];

function AlignField({ value, onChange, withJustify = true }) {
  return (
    <div className="nlc-seg">
      {ALIGNMENTS.filter((a) => withJustify || a.value !== 'justify').map(({ value: v, Icon }) => (
        <button
          key={v}
          type="button"
          className={value === v ? 'is-active' : ''}
          onClick={() => onChange(v)}
          aria-label={`Align ${v}`}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <div className="nlc-toggle-row">
      <span>{label}</span>
      <button
        type="button"
        className={`nlc-switch${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
        role="switch"
        aria-checked={checked}
        aria-label={label}
      />
    </div>
  );
}

function Advanced({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="nlc-disclose" onClick={() => setOpen((o) => !o)}>
        Advanced
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>
      {open && <div style={{ paddingTop: 14 }}>{children}</div>}
    </>
  );
}

/* ── per-type settings ─────────────────────────────────────────────────────── */

function TextSettings({ block, set, email, variant }) {
  return (
    <>
      <Field label="Font">
        <div className="nlc-row">
          <select className="nlc-select" value={block.fontFamily || ''} onChange={(e) => set({ fontFamily: e.target.value })}>
            {/* The inherit option — named after whatever the document is, so a
                blog post doesn't offer to inherit from "the email". */}
            <option value="">{FONT_LABELS[email.fontFamily] || 'System Font'} ({variant === 'post' ? 'post' : 'email'})</option>
            {Object.entries(FONT_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
          <select
            className="nlc-select"
            style={{ width: 118 }}
            value={block.fontWeight ?? TEXT_BLOCK_DEFAULTS.fontWeight}
            onChange={(e) => set({ fontWeight: Number(e.target.value) })}
          >
            {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
          </select>
        </div>
      </Field>

      <Field label="Size">
        <SliderField
          value={block.fontSize}
          onChange={(v) => set({ fontSize: v })}
          min={10}
          max={48}
          fallback={TEXT_BLOCK_DEFAULTS.fontSize}
        />
      </Field>

      <Field label="Color">
        <ColorField
          value={block.color}
          onChange={(v) => set({ color: v })}
          fallback={email.textColor}
          allowInherit
        />
      </Field>

      <Advanced>
        <Field label="Alignment">
          <AlignField value={block.align || 'left'} onChange={(v) => set({ align: v })} />
        </Field>
        <Field label="Line height">
          <SliderField value={block.lineHeight} onChange={(v) => set({ lineHeight: v })} min={1} max={2.4} step={0.05} unit="×" fallback={TEXT_BLOCK_DEFAULTS.lineHeight} />
        </Field>
        <Field label="Space between paragraphs">
          <SliderField value={block.paragraphGap ?? Math.round((block.fontSize || 16) * 0.9)} onChange={(v) => set({ paragraphGap: v })} min={0} max={48} fallback={14} />
        </Field>
        <Field label="Padding (vertical)">
          <SliderField value={block.paddingY} onChange={(v) => set({ paddingY: v })} min={0} max={64} fallback={TEXT_BLOCK_DEFAULTS.paddingY} />
        </Field>
        <Field label="Padding (horizontal)">
          <SliderField value={block.paddingX} onChange={(v) => set({ paddingX: v })} min={0} max={64} fallback={TEXT_BLOCK_DEFAULTS.paddingX} />
        </Field>
        <Field label="Background" hint="Leave empty to keep the email's background.">
          <ColorField value={block.background} onChange={(v) => set({ background: v })} fallback={email.cardBackground} allowInherit />
        </Field>
      </Advanced>
    </>
  );
}

function ImageSettings({ block, set, onPickFile, uploading }) {
  return (
    <>
      <Field label="Image">
        <button type="button" className="btn btn-gh btn-sm" style={{ width: '100%' }} onClick={onPickFile} disabled={uploading}>
          {uploading ? 'Uploading…' : block.url ? 'Replace image' : 'Upload image'}
        </button>
      </Field>
      <Field label="Image URL" hint="Uploads land here automatically.">
        <input className="nlc-input" value={block.url || ''} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" />
      </Field>
      <Field label="Alt text" hint="Shown while the image loads, and read aloud by screen readers.">
        <input className="nlc-input" value={block.alt || ''} onChange={(e) => set({ alt: e.target.value })} placeholder="Describe the image" />
      </Field>
      <Field label="Links to">
        <input className="nlc-input" value={block.href || ''} onChange={(e) => set({ href: e.target.value })} placeholder="https://… (optional)" />
      </Field>
      <Field label="Width">
        <SliderField value={block.width} onChange={(v) => set({ width: v })} min={20} max={100} unit="%" fallback={100} />
      </Field>
      <Advanced>
        <Field label="Alignment">
          <AlignField value={block.align || 'center'} onChange={(v) => set({ align: v })} withJustify={false} />
        </Field>
        <Field label="Corner radius">
          <SliderField value={block.radius} onChange={(v) => set({ radius: v })} min={0} max={32} fallback={8} />
        </Field>
        <Field label="Padding (vertical)">
          <SliderField value={block.paddingY} onChange={(v) => set({ paddingY: v })} min={0} max={64} fallback={10} />
        </Field>
      </Advanced>
    </>
  );
}

function ButtonSettings({ block, set }) {
  return (
    <>
      <Field label="Label">
        <input className="nlc-input" value={block.label || ''} onChange={(e) => set({ label: e.target.value })} maxLength={80} />
      </Field>
      <Field label="Links to" hint="http:// or https:// — anything else won't be clickable in the email.">
        <input className="nlc-input" value={block.href || ''} onChange={(e) => set({ href: e.target.value })} placeholder="https://…" />
      </Field>
      <Field label="Background">
        <ColorField value={block.background} onChange={(v) => set({ background: v })} fallback={EMAIL_DEFAULTS.accentColor} />
      </Field>
      <Field label="Text color">
        <ColorField value={block.color} onChange={(v) => set({ color: v })} fallback="#FFFFFF" />
      </Field>
      <Advanced>
        <Field label="Alignment">
          <AlignField value={block.align || 'center'} onChange={(v) => set({ align: v })} withJustify={false} />
        </Field>
        <Field label="Font size">
          <SliderField value={block.fontSize} onChange={(v) => set({ fontSize: v })} min={11} max={24} fallback={15} />
        </Field>
        <Field label="Corner radius">
          <SliderField value={block.radius} onChange={(v) => set({ radius: v })} min={0} max={40} fallback={8} />
        </Field>
        <Field label="Height">
          <SliderField value={block.paddingV} onChange={(v) => set({ paddingV: v })} min={6} max={30} fallback={14} />
        </Field>
        <Field label="Width">
          <SliderField value={block.paddingH} onChange={(v) => set({ paddingH: v })} min={10} max={70} fallback={32} />
        </Field>
      </Advanced>
    </>
  );
}

function VideoSettings({ block, set, onPickFile, uploading }) {
  const video = parseVideoUrl(block.url);
  const derived = video && video.thumbnailUrl;
  return (
    <>
      <Field
        label="Video link"
        hint={block.url && !video ? 'That needs to be an http(s) link.' : 'YouTube, Vimeo or Loom. Inboxes can\'t play video, so it goes out as a clickable thumbnail.'}
      >
        <input className="nlc-input" value={block.url || ''} onChange={(e) => set({ url: e.target.value })} placeholder="https://youtu.be/…" />
      </Field>
      <Field label="Caption" hint="The line under the thumbnail. Empty shows “Watch on YouTube”.">
        <input className="nlc-input" value={block.title || ''} onChange={(e) => set({ title: e.target.value })} maxLength={120} placeholder="e.g. My 5-minute walkthrough" />
      </Field>
      <Field
        label="Thumbnail"
        hint={derived && !block.thumbnailUrl
          ? 'Using the video\'s own thumbnail. Upload one to override it.'
          : (!derived && !block.thumbnailUrl ? 'This provider has no public thumbnail — upload a still or the email shows a watch link only.' : null)}
      >
        <button type="button" className="btn btn-gh btn-sm" style={{ width: '100%' }} onClick={onPickFile} disabled={uploading}>
          {uploading ? 'Uploading…' : block.thumbnailUrl ? 'Replace thumbnail' : 'Upload thumbnail'}
        </button>
        {block.thumbnailUrl && (
          <button type="button" className="nlc-linkbtn" onClick={() => set({ thumbnailUrl: '' })}>
            {derived ? 'Use the video\'s own thumbnail' : 'Remove thumbnail'}
          </button>
        )}
      </Field>
      <Field label="Width">
        <SliderField value={block.width} onChange={(v) => set({ width: v })} min={20} max={100} unit="%" fallback={100} />
      </Field>
      <Advanced>
        <Field label="Alignment">
          <AlignField value={block.align || 'center'} onChange={(v) => set({ align: v })} withJustify={false} />
        </Field>
        <Field label="Corner radius">
          <SliderField value={block.radius} onChange={(v) => set({ radius: v })} min={0} max={32} fallback={8} />
        </Field>
        <Field label="Padding (vertical)">
          <SliderField value={block.paddingY} onChange={(v) => set({ paddingY: v })} min={0} max={64} fallback={10} />
        </Field>
      </Advanced>
    </>
  );
}

function DividerSettings({ block, set }) {
  return (
    <>
      <Field label="Color">
        <ColorField value={block.color} onChange={(v) => set({ color: v })} fallback="#E5E7EB" />
      </Field>
      <Field label="Thickness">
        <SliderField value={block.thickness} onChange={(v) => set({ thickness: v })} min={1} max={8} fallback={1} />
      </Field>
      <Field label="Width">
        <SliderField value={block.width} onChange={(v) => set({ width: v })} min={10} max={100} unit="%" fallback={100} />
      </Field>
      <Advanced>
        <Field label="Padding (vertical)">
          <SliderField value={block.paddingY} onChange={(v) => set({ paddingY: v })} min={0} max={64} fallback={12} />
        </Field>
      </Advanced>
    </>
  );
}

function SpacerSettings({ block, set }) {
  return (
    <Field label="Height">
      <SliderField value={block.height} onChange={(v) => set({ height: v })} min={4} max={120} fallback={24} />
    </Field>
  );
}

function EmailSettings({ email, set, variant }) {
  const template = EMAIL_TEMPLATES[email.template] ? email.template : 'plain';
  return (
    <>
      {/* One switch for the chrome. Plain is the default: a mail that looks like
          a person wrote it. Every flag it sets is still individually reachable
          under Advanced, so "plain but with my photo" is a two-click change. */}
      {variant !== 'post' && (
        <Field label="Style" hint={EMAIL_TEMPLATES[template].hint}>
          <div className="nlc-seg">
            {Object.entries(EMAIL_TEMPLATES).map(([key, t]) => (
              <button key={key} type="button" className={template === key ? 'is-active' : ''} onClick={() => set(t.patch)}>
                {t.label}
              </button>
            ))}
          </div>
        </Field>
      )}
      <Field label="Default font">
        <select className="nlc-select" value={email.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
          {Object.entries(FONT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </Field>
      <Field label="Text color">
        <ColorField value={email.textColor} onChange={(v) => set({ textColor: v })} fallback={EMAIL_DEFAULTS.textColor} />
      </Field>
      <Field label="Link color">
        <ColorField value={email.linkColor} onChange={(v) => set({ linkColor: v })} fallback={EMAIL_DEFAULTS.linkColor} />
      </Field>
      <Field label="Accent color" hint="The header bar and the button at the end.">
        <ColorField value={email.accentColor} onChange={(v) => set({ accentColor: v })} fallback={EMAIL_DEFAULTS.accentColor} />
      </Field>
      <Field label="Content width">
        <div className="nlc-seg">
          {CONTENT_WIDTHS.map((w) => (
            <button key={w} type="button" className={email.contentWidth === w ? 'is-active' : ''} onClick={() => set({ contentWidth: w })}>
              {w}
            </button>
          ))}
        </div>
      </Field>
      <Advanced>
        <Field label="Page background">
          <ColorField value={email.pageBackground} onChange={(v) => set({ pageBackground: v })} fallback={EMAIL_DEFAULTS.pageBackground} />
        </Field>
        <Field label="Email background">
          <ColorField value={email.cardBackground} onChange={(v) => set({ cardBackground: v })} fallback={EMAIL_DEFAULTS.cardBackground} />
        </Field>
        <Field label="Corner radius">
          <SliderField value={email.cornerRadius} onChange={(v) => set({ cornerRadius: v })} min={0} max={24} fallback={EMAIL_DEFAULTS.cornerRadius} />
        </Field>
        <div className="nlc-group">
          <div className="nlc-group-title">Sections</div>
          <Toggle label="mindGigs header bar" checked={email.showBrandBar} onChange={(v) => set({ showBrandBar: v })} />
          <Toggle label="Your name and photo" checked={email.showAuthor} onChange={(v) => set({ showAuthor: v })} />
          <Toggle label="Subject as a heading" checked={email.showSubjectHeading} onChange={(v) => set({ showSubjectHeading: v })} />
          <Toggle label="Booking button at the end" checked={email.showCta} onChange={(v) => set({ showCta: v })} />
        </div>
        {email.showCta && (
          <Field label="Booking button label" hint="Leave empty for “Book a Session with …”.">
            <input className="nlc-input" value={email.ctaLabel || ''} onChange={(e) => set({ ctaLabel: e.target.value })} maxLength={60} />
          </Field>
        )}
      </Advanced>
    </>
  );
}

/* ── the panel ─────────────────────────────────────────────────────────────── */

export function SettingsPanel({
  block, email, onBlockChange, onEmailChange, onSelectEmail, onPickImage, uploadingImage,
  // 'Email' is the wrong word for the document-level tab when this composer is
  // editing a blog post — see the `variant` note in BroadcastComposerCore.
  variant = 'email',
}) {
  const set = (patch) => onBlockChange({ ...block, ...patch });
  const label = block ? BLOCK_LABELS[block.type] || 'Section' : null;

  return (
    <aside className="nlc-panel">
      <nav className="nlc-crumbs" aria-label="Settings scope">
        <button
          type="button"
          className={`nlc-crumb${block ? '' : ' is-current'}`}
          onClick={onSelectEmail}
          disabled={!block}
        >
          {variant === 'post' ? 'Post' : 'Email'}
        </button>
        {block && (
          <>
            <ChevronRight size={13} color="#9CA3AF" />
            <span className="nlc-crumb">Section</span>
            <ChevronRight size={13} color="#9CA3AF" />
            <span className="nlc-crumb is-current">{label}</span>
          </>
        )}
      </nav>

      {!block && <EmailSettings email={email} set={onEmailChange} variant={variant} />}
      {block?.type === 'text' && <TextSettings block={block} set={set} email={email} variant={variant} />}
      {block?.type === 'image' && <ImageSettings block={block} set={set} onPickFile={onPickImage} uploading={uploadingImage} />}
      {block?.type === 'button' && <ButtonSettings block={block} set={set} />}
      {block?.type === 'video' && <VideoSettings block={block} set={set} onPickFile={onPickImage} uploading={uploadingImage} />}
      {block?.type === 'divider' && <DividerSettings block={block} set={set} />}
      {block?.type === 'spacer' && <SpacerSettings block={block} set={set} />}
    </aside>
  );
}

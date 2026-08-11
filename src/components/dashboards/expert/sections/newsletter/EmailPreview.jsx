import React, { useMemo, useState } from 'react';
import { Monitor, Smartphone, X } from 'lucide-react';
import { renderNewsletterEmail, applyMergeTags } from '../../../../../utils/newsletterRenderer';

/**
 * What the subscriber gets, rendered by the SAME function the Cloud Function
 * sends with — see utils/newsletterRenderer.js.
 *
 * ── Why an iframe ────────────────────────────────────────────────────────────
 * An email is a full HTML document with its own <body> styling, and pasting it
 * into the dashboard would both inherit the app's stylesheet and let the
 * document's own rules leak out. `srcdoc` with a `sandbox` that grants NOTHING
 * (no allow-scripts, no allow-same-origin) gives it a real document to lay
 * itself out in, with no access to this page, no storage, and no script
 * execution — which matters because the HTML contains an expert's image URLs
 * and link text, and the preview is also how they'd notice something odd in it.
 *
 * Merge tags are filled with the signed-in expert's own details, so the preview
 * reads like a real delivery rather than showing raw {{first_name}} braces.
 */
export function EmailPreview({ newsletter, expert, onClose }) {
  const [device, setDevice] = useState('desktop');

  const html = useMemo(() => renderNewsletterEmail(newsletter, {
    // A placeholder, not a live unsubscribe link: this is the author looking at
    // their own draft, and the real link is per-subscriber and built server-side.
    unsubscribeUrl: 'https://mindgigs.com/unsubscribe-preview',
    profileUrl: expert?.handle ? `https://mindgigs.com/${expert.handle}` : 'https://mindgigs.com',
    merge: {
      firstName: (expert?.name || '').split(' ')[0] || 'Alex',
      name: expert?.name || 'Alex Rivera',
      email: expert?.email || 'subscriber@example.com',
    },
  }), [newsletter, expert]);

  const previewLine = applyMergeTags(newsletter.previewText || '', {
    firstName: (expert?.name || '').split(' ')[0] || 'Alex',
    name: expert?.name || '',
    email: expert?.email || '',
  }, { raw: true });

  const subjectLine = applyMergeTags(newsletter.subject || 'No subject', {
    firstName: (expert?.name || '').split(' ')[0] || 'Alex',
    name: expert?.name || '',
    email: expert?.email || '',
  }, { raw: true });

  return (
    <div className="nlp-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="nlp-bar">
        <span className="nlp-bar-title">Preview</span>
        <button
          type="button"
          className={`nlp-chip${device === 'desktop' ? ' is-active' : ''}`}
          onClick={() => setDevice('desktop')}
        >
          <Monitor size={14} /> Desktop
        </button>
        <button
          type="button"
          className={`nlp-chip${device === 'mobile' ? ' is-active' : ''}`}
          onClick={() => setDevice('mobile')}
        >
          <Smartphone size={14} /> Mobile
        </button>
        <button type="button" className="nlp-chip" onClick={onClose} aria-label="Close preview">
          <X size={14} /> Close
        </button>
      </div>

      {/* The inbox row — subject and preview text are half of whether this gets
          opened at all, and they're invisible inside the email body itself. */}
      <div className="nlp-inbox">
        <div className="nlp-inbox-from">{expert?.name || 'You'} via mindGigs</div>
        <div className="nlp-inbox-subject">
          <strong>{subjectLine}</strong>
          {previewLine ? <span className="nlp-inbox-preview"> — {previewLine}</span> : null}
        </div>
      </div>

      <div className="nlp-stage">
        <iframe
          title="Newsletter preview"
          className={`nlp-frame${device === 'mobile' ? ' is-mobile' : ''}`}
          srcDoc={html}
          sandbox=""
        />
      </div>
    </div>
  );
}

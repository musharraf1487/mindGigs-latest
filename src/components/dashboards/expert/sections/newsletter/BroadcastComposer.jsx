import React, { Suspense, lazy } from 'react';

/**
 * BroadcastComposer — the Kit-style newsletter builder.
 *
 * A loader, not the editor. The composer pulls in TipTap plus its text-style
 * and alignment extensions, and it is only needed once an expert opens the
 * Compose tab — splitting it behind a dynamic import keeps all of that out of
 * the dashboard's own chunk, the same arrangement as common/RichTextEditor.
 *
 * The document it edits is the block model in utils/newsletterBlocks.js, and it
 * is rendered to email by utils/newsletterRenderer.js — the same renderer the
 * Cloud Function sends with.
 */
const BroadcastComposerCore = lazy(() => import('./BroadcastComposerCore'));

// Deliberately shaped like the real thing (header fields, toolbar strip, sheet,
// settings column) so the layout doesn't jump when the chunk lands.
function ComposerSkeleton() {
  const bar = (h, w) => (
    <div style={{ height: h, width: w, borderRadius: 6, background: 'rgba(15,23,42,0.06)' }} />
  );
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: 20, alignItems: 'start' }}>
      <div style={{ border: '1px solid #E5E7EB', borderRadius: 12, background: '#fff', overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px', display: 'grid', gap: 12 }}>
          {bar(14, 90)}
          {bar(40, '100%')}
          {bar(14, 90)}
          {bar(40, '100%')}
        </div>
        <div style={{ borderTop: '1px solid #E5E7EB', borderBottom: '1px solid #E5E7EB', padding: '7px 10px', display: 'flex', gap: 6 }}>
          {Array.from({ length: 12 }).map((_, i) => <span key={i} style={{ width: 30, height: 30, borderRadius: 6, background: 'rgba(15,23,42,0.05)' }} />)}
        </div>
        <div style={{ background: '#F7F8FA', padding: 22, minHeight: 380 }}>
          <div style={{ maxWidth: 600, margin: '0 auto', background: '#fff', border: '1px solid #E5E7EB', borderRadius: 10, height: 300 }} />
        </div>
      </div>
      <div style={{ border: '1px solid #E5E7EB', borderRadius: 12, background: '#fff', padding: 18, display: 'grid', gap: 14 }}>
        {bar(14, 120)}
        {bar(38, '100%')}
        {bar(14, 60)}
        {bar(38, '100%')}
      </div>
    </div>
  );
}

export function BroadcastComposer(props) {
  return (
    <Suspense fallback={<ComposerSkeleton />}>
      <BroadcastComposerCore {...props} />
    </Suspense>
  );
}

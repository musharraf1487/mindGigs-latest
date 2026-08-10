import React, { Suspense, lazy } from 'react';

/**
 * RichTextEditor — the formatted-description field used across the expert
 * dashboard.
 *
 * This file is a loader, not the editor. The editor itself is built on TipTap,
 * which is a substantial dependency, and it is only ever needed once an expert
 * actually opens an offer modal. Splitting it behind a dynamic import keeps it
 * out of the dashboard's own chunk and off the public site entirely — the
 * profile pages render descriptions through utils/richText.jsx and never load a
 * line of editor code.
 *
 * The stored value is the mini-syntax in utils/richTextSyntax.js, unchanged and
 * shared with the public renderer. See RichTextEditorCore.jsx.
 */
const RichTextEditorCore = lazy(() => import('./RichTextEditorCore'));

// Matches the real editor's shell so the field doesn't jump when it swaps in.
function EditorSkeleton({ minHeight }) {
  return (
    <div className="rte-shell">
      <div className="rte-toolbar">
        {Array.from({ length: 11 }).map((_, i) => (
          <span key={i} className="rte-tool rte-tool-ghost" />
        ))}
      </div>
      <div className="rte-surface" style={{ minHeight }} />
    </div>
  );
}

export function RichTextEditor({ value, onChange, placeholder = '', minHeight = 110 }) {
  return (
    <Suspense fallback={<EditorSkeleton minHeight={minHeight} />}>
      <RichTextEditorCore
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        minHeight={minHeight}
      />
    </Suspense>
  );
}

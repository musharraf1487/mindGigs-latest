import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useCaseBySlug } from '../../data/useCases';

/**
 * UseCasePage — placeholder for the per-use-case landing pages.
 *
 * The "Use Cases" nav dropdown is live now and every item routes here with its
 * slug (e.g. /use-cases/authors). The real, bespoke page for each use case is
 * built later; this keeps the links clickable, shareable and reloadable in the
 * meantime instead of dead-ending. When a use case's page is ready it replaces
 * this component's body for that slug.
 */
export function UseCasePage({ nav, slug }) {
  const useCase = useCaseBySlug(slug);
  const label = useCase?.label || 'Use Case';

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '2rem',
        background: 'var(--cr, #0b1120)',
        color: '#fff',
        fontFamily: 'var(--fb, system-ui, sans-serif)',
      }}
    >
      <p
        style={{
          textTransform: 'uppercase',
          letterSpacing: '0.18em',
          fontSize: '0.8rem',
          color: 'var(--teal, #2dd4bf)',
          marginBottom: '0.75rem',
          fontWeight: 700,
        }}
      >
        mindGigs for
      </p>
      <h1 style={{ fontSize: 'clamp(2rem, 6vw, 3.5rem)', fontWeight: 800, margin: 0 }}>
        {label}
      </h1>
      <p style={{ marginTop: '1rem', maxWidth: 480, color: 'rgba(255,255,255,0.7)', lineHeight: 1.6 }}>
        This page is coming soon. We're building a dedicated experience for{' '}
        {label.toLowerCase()}.
      </p>
      <button
        onClick={() => nav('landingboard')}
        style={{
          marginTop: '2rem',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.75rem 1.5rem',
          borderRadius: 999,
          border: '1px solid rgba(255,255,255,0.2)',
          background: 'transparent',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <ArrowLeft style={{ width: 18, height: 18 }} /> Back to home
      </button>
    </div>
  );
}

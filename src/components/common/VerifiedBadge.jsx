import React from 'react';

/**
 * VerifiedBadge — the blue tick shown beside a verified expert's name.
 *
 * Purely presentational: it renders whenever it's rendered. Every call site
 * decides for itself, from `user.verified`, whether the expert has earned it —
 * that flag is written only by an admin (see firestore.rules, which blocks the
 * owner from touching it) so the badge can never be self-awarded.
 *
 * Drawn inline rather than pulled from lucide so the tick keeps its own blue
 * regardless of the surrounding text colour, and stays crisp at 14px next to a
 * name in a card.
 */
export function VerifiedBadge({ size = 16, title = 'Verified expert', style }) {
  return (
    <span
      role="img"
      title={title}
      aria-label={title}
      style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, verticalAlign: 'middle', lineHeight: 0, ...style }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#1d9bf0" />
        <path
          d="M7.2 12.3l3.1 3.1 6.5-6.7"
          stroke="#fff"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

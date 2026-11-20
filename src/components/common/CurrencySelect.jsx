import React from 'react';
import { CURRENCY_OPTIONS } from '../../utils/currency';

/**
 * The per-item currency picker shown beside a PriceInput in every sellable-item
 * editor (sessions, subscriptions, products, books, custom offerings).
 *
 * Each item stores its OWN currency code: it labels the price on the public
 * profile and — resolved server-side from this same stored value, never the
 * request body (see resolveItemCurrency in functions/index.js) — drives the
 * Stripe charge. The editor seeds this from the account currency but the choice
 * is explicit per item.
 *
 * `onChange` receives the selected uppercase code string, not an event, to match
 * PriceInput's contract so the two fields are wired the same way.
 */
export function CurrencySelect({ value, onChange, className = 'input', style, ...rest }) {
  return (
    <select
      className={className}
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: '100%', ...style }}
      {...rest}
    >
      {CURRENCY_OPTIONS.map((c) => (
        <option key={c.code} value={c.code}>{c.symbol} — {c.label} ({c.code})</option>
      ))}
    </select>
  );
}

/**
 * ApproxPrice.jsx
 * The "≈ £148" line under a price quoted in someone else's currency.
 *
 * Renders NOTHING unless it can be honest: no rates loaded, an unsupported
 * currency, the same currency either side, or an unparseable price all produce
 * null. A missing approximation is invisible; a wrong one is a complaint.
 *
 * This is never the amount charged. The seller's price above it is. If the
 * buyer chooses to pay in their own currency, Stripe converts at Stripe's rate
 * at that moment — which will not exactly equal this. Hence "≈", and hence the
 * title tooltip spelling it out.
 */
import React from 'react';
import { approxLabel, currencyOf } from '../../utils/currency';
import { useFxRates } from '../../hooks/useFxRates';
import { useDisplayCurrency } from '../../hooks/useDisplayCurrency';

/**
 * @param {number|string} amount   major units; strings like "199/mo" are parsed
 * @param {*} from                 the seller's currency (a code, or their doc)
 * @param {object} style           merged over the default muted styling
 */
export function ApproxPrice({ amount, from, style }) {
  const rates = useFxRates();
  const { displayCurrency } = useDisplayCurrency();

  if (!displayCurrency) return null;

  // Offer prices are free text ("199/mo", "Contact for pricing"), so pull the
  // number out the same way the checkout parsers do. No digits, no estimate.
  const numeric = typeof amount === 'number'
    ? amount
    : parseFloat(String(amount ?? '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;

  const label = approxLabel(numeric, from, displayCurrency, rates);
  if (!label) return null;

  return (
    <span
      title={`Approximate, at today's rate. You'll be charged ${currencyOf(from).code} — your bank or Stripe converts at their own rate.`}
      style={{
        display: 'block',
        fontSize: '0.72rem',
        fontWeight: 500,
        color: 'var(--mu)',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {label}
    </span>
  );
}

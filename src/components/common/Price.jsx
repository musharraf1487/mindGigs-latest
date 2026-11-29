/**
 * Price.jsx
 * The one component every visitor-facing price renders through.
 *
 * Takes a price stored in the USD base (a number, or free text like "199/mo",
 * "$1,299", "Contact for pricing") and shows it in the visitor's active display
 * currency as the bold main number, with the USD base in a smaller muted
 * bracket beside it:
 *
 *     CA$900 (≈ $650)        Rs 185,000 (≈ $650)        $650
 *
 * When the active currency is USD (or no rate is loaded yet) only the USD
 * number shows, with no bracket — it is the base, so there is nothing to
 * approximate. A value with no number in it (an unpriced "Custom" offering) is
 * passed straight through as text.
 *
 * The main span deliberately carries NO font styling of its own: it inherits
 * the weight/size/colour of whatever price container it sits in (`.offer-card-
 * price`, a modal heading, …), so dropping <Price> in place of the old
 * formatOfferPrice() call changes nothing about how the main number looks. Only
 * the "(≈ …)" bracket is styled, muted and smaller.
 */
import React from 'react';
import { parsePriceParts } from '../../utils/price';
import { useCurrency } from '../../context/CurrencyContext';

/**
 * @param {number|string} amount     stored price, in the USD base
 * @param {string} [suffix]          extra text after the number (e.g. "/mo");
 *                                   usually parsed from `amount`, pass to force it
 * @param {React.ReactNode} [fallback]  rendered when `amount` has no number;
 *                                   defaults to the raw text (so "Custom" shows)
 * @param {string} [className]       extra class on the wrapping span
 * @param {object} [style]           merged onto the wrapping span
 */
export function Price({ amount, suffix, fallback, className = '', style }) {
  const { formatPrice } = useCurrency();

  const parts = parsePriceParts(amount);
  const tail = suffix != null ? suffix : parts.suffix;

  // Not a number — render the raw words (or an explicit fallback) unchanged.
  if (parts.amount == null) {
    const text = fallback != null ? fallback : parts.raw;
    if (text === '' || text == null) return null;
    return <span className={`mg-price ${className}`.trim()} style={style}>{text}</span>;
  }

  const p = formatPrice(parts.amount);
  if (!p) return null;

  return (
    <span className={`mg-price ${className}`.trim()} style={style}>
      <span className="mg-price-main">{p.main}{tail}</span>
      {!p.isBase && p.approxUsd && (
        <span className="mg-price-usd"> (≈ {p.approxUsd}{tail})</span>
      )}
    </span>
  );
}

export default Price;

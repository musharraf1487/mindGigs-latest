import React, { useLayoutEffect, useRef, useState } from 'react';
import { currencyOf } from '../../utils/currency';
import { stripCurrencySymbol } from '../../utils/price';

/**
 * A price field with the expert's currency symbol baked in.
 *
 * The symbol is rendered INSIDE the box as a greyed-out, non-editable prefix
 * rather than being something the expert types. Typing it by hand was the old
 * behaviour and produced inconsistent stored values ("$199", "199", "USD 199")
 * and, after a currency switch, prices still carrying the old symbol.
 *
 * So: what's stored is the bare amount (plus any suffix the field allows, like
 * "/mo"), and the symbol comes from the account's currency at render time —
 * which is exactly what formatOfferPrice already assumes when displaying it.
 * Anything pasted in with a symbol on the front gets stripped on the way in.
 *
 * `onChange` receives the cleaned STRING, not an event.
 */

// .input's own horizontal padding (see utilities.css) — the symbol sits at that
// same inset so it lines up with every other field on the form.
const BASE_PAD = 16;
// Gap between the symbol and the first digit.
const SYMBOL_GAP = 8;

export function PriceInput({
  currency,
  value,
  onChange,
  placeholder,
  className = 'input',
  style,
  ...inputProps
}) {
  const cur = currencyOf(currency);
  const symbolRef = useRef(null);
  // Measured rather than guessed from character count: symbols range from "$"
  // to "AED" and a fixed padding either crowds the digits or strands them.
  const [padLeft, setPadLeft] = useState(BASE_PAD + SYMBOL_GAP + 10);

  useLayoutEffect(() => {
    const el = symbolRef.current;
    if (el) setPadLeft(BASE_PAD + el.offsetWidth + SYMBOL_GAP);
  }, [cur.symbol]);

  return (
    <div style={{ position: 'relative', width: '100%', ...style }}>
      <span
        ref={symbolRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: BASE_PAD,
          top: '50%',
          transform: 'translateY(-50%)',
          fontFamily: 'var(--fb)',
          fontSize: '0.9rem',
          color: 'var(--mu)',
          // The prefix is decoration, not a target: clicks fall through to the
          // input and it can't be selected or dragged into the value.
          pointerEvents: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        {cur.symbol}
      </span>
      <input
        className={className}
        value={stripCurrencySymbol(value)}
        onChange={(e) => onChange(stripCurrencySymbol(e.target.value))}
        placeholder={placeholder}
        {...inputProps}
        style={{ width: '100%', paddingLeft: padLeft }}
      />
    </div>
  );
}

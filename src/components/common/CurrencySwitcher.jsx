/**
 * CurrencySwitcher.jsx
 * The little currency picker in the header and footer that lets a visitor
 * choose which currency they READ prices in.
 *
 * Detection (IP, then locale) only seeds this; the moment a visitor picks here,
 * their choice is saved and wins on every future visit. It changes display
 * only — never what anyone is charged.
 *
 * Native <select> on purpose: it's keyboard- and screen-reader-accessible for
 * free, opens correctly on mobile, and needs no outside-click handling. The
 * `variant` prop switches it between the dark public navbar and light surfaces.
 */
import React from 'react';
import { Globe } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { CURRENCIES, DISPLAY_CURRENCY_CODES } from '../../utils/currency';

export function CurrencySwitcher({ variant = 'light', className = '', style }) {
  const { currency, setCurrency } = useCurrency();

  return (
    <label className={`mg-cur-switch mg-cur-switch--${variant} ${className}`.trim()} style={style}>
      <Globe aria-hidden="true" className="mg-cur-switch-icon" />
      <span className="mg-cur-switch-label">Currency</span>
      <select
        aria-label="Display currency"
        value={DISPLAY_CURRENCY_CODES.includes(currency) ? currency : 'USD'}
        onChange={(e) => setCurrency(e.target.value)}
      >
        {DISPLAY_CURRENCY_CODES.map((code) => (
          <option key={code} value={code}>
            {CURRENCIES[code].symbol} {code}
          </option>
        ))}
      </select>
    </label>
  );
}

export default CurrencySwitcher;

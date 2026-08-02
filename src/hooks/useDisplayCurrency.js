/**
 * useDisplayCurrency.js
 * Which currency to show a browsing visitor an approximation in.
 *
 * DISPLAY ONLY. This never changes what anyone is charged — the charge is
 * always the seller's price in the seller's currency (see the FX note in
 * functions/index.js). All this decides is whether a SR 700 listing also shows
 * "≈ £148" underneath.
 *
 * Precedence, most to least specific:
 *   1. an explicit choice, remembered in localStorage
 *   2. the signed-in account's own currency, if they have one
 *   3. a guess from the browser's locale
 *   4. nothing — show no approximation at all
 *
 * (4) is deliberate. A visitor whose region we can't read is shown the seller's
 * price and nothing else, which is always correct; inventing USD for them would
 * put a wrong-looking second number under every price on the site.
 */
import { useCallback, useEffect, useState } from 'react';
import { CURRENCIES } from '../utils/currency';
import { useAuth } from '../context/AuthContext';

const STORAGE_KEY = 'mg_display_currency';

// Only the regions whose currency this platform actually supports. A visitor
// from anywhere else gets no approximation rather than a currency we can't
// price in.
const REGION_TO_CURRENCY = {
  US: 'USD', GB: 'GBP', SA: 'SAR', AE: 'AED', PK: 'PKR',
  IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR',
  BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR',
};

/** Region from the browser's locale, e.g. "en-GB" → "GB". */
function guessFromLocale() {
  try {
    const locales = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of locales) {
      if (!tag) continue;
      // `region` is only present on modern engines; the split is the fallback.
      const region =
        (typeof Intl?.Locale === 'function' ? new Intl.Locale(tag).region : null) ||
        String(tag).split('-')[1];
      const code = region ? REGION_TO_CURRENCY[String(region).toUpperCase()] : null;
      if (code) return code;
    }
  } catch (_) {}
  return null;
}

function readStored() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v && v in CURRENCIES ? v : null;
  } catch (_) {
    return null;
  }
}

export function useDisplayCurrency() {
  const { userData } = useAuth();
  const [chosen, setChosen] = useState(readStored);

  // An explicit choice always wins; otherwise follow the account, then the
  // locale. Recomputed rather than frozen at mount so signing in picks up the
  // account's currency without a reload.
  const accountCurrency = userData?.currency && userData.currency in CURRENCIES
    ? userData.currency
    : null;
  const currency = chosen || accountCurrency || guessFromLocale();

  const setDisplayCurrency = useCallback((code) => {
    const next = code && code in CURRENCIES ? code : null;
    setChosen(next);
    try {
      if (next) localStorage.setItem(STORAGE_KEY, next);
      else localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }, []);

  // Keep the stored value valid if the supported list ever shrinks.
  useEffect(() => {
    if (chosen && !(chosen in CURRENCIES)) setDisplayCurrency(null);
  }, [chosen, setDisplayCurrency]);

  return { displayCurrency: currency, setDisplayCurrency, isExplicit: Boolean(chosen) };
}

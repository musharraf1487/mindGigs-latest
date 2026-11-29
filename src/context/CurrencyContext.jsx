/**
 * CurrencyContext.jsx
 * The one place that decides which currency a visitor READS prices in.
 *
 * ── The model (USD-base, 2026-11-29) ─────────────────────────────────────────
 * Every price on the platform is stored and charged in USD — the single source
 * of truth. This context converts that USD base into the visitor's own local
 * currency for display only, via the daily-cached rates in `config/fxRates`.
 * The number shown is an APPROXIMATION ("≈"); the charge is always taken in USD
 * (card payments go through Stripe, whose adaptive pricing may settle in the
 * buyer's currency at Stripe's own rate). Nothing here ever moves money.
 *
 * ── How the active currency is chosen ────────────────────────────────────────
 * Most specific wins, exactly as the brief asks:
 *   1. an explicit choice the visitor made, remembered in localStorage — always
 *   2. a fresh IP-country guess, cached so it runs at most once a week
 *   3. the browser's locale
 *   4. USD — the base, always correct, shown with no conversion
 *
 * A guess is only ever a guess: it seeds the switcher, and the moment the
 * visitor picks a currency their choice is saved and detection never overrides
 * it again.
 *
 * ── formatPrice(baseUsd) ─────────────────────────────────────────────────────
 * The single helper every price goes through. Given a USD amount it returns the
 * strings for the dual display — the local main number and the "(≈ $650)"
 * bracket — or, when the active currency IS USD (or no rate is loaded yet),
 * just the USD number with no bracket. See the Price component, which renders
 * what this returns.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  CURRENCIES,
  BASE_CURRENCY,
  COUNTRY_TO_CURRENCY,
  convertAmount,
  roundToPricePoint,
  formatIntl,
} from '../utils/currency';
import { useFxRates } from '../hooks/useFxRates';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

const MANUAL_KEY = 'mg_display_currency';   // the visitor's explicit choice
const DETECT_KEY = 'mg_detected_currency';  // cached { code, at } IP guess
const DETECT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const isSupported = (code) => typeof code === 'string' && code.toUpperCase() in CURRENCIES;

function readManual() {
  try {
    const v = localStorage.getItem(MANUAL_KEY);
    return isSupported(v) ? v.toUpperCase() : null;
  } catch (_) { return null; }
}

function readFreshDetection() {
  try {
    const raw = localStorage.getItem(DETECT_KEY);
    if (!raw) return null;
    const { code, at } = JSON.parse(raw);
    if (!isSupported(code)) return null;
    if (!at || Date.now() - at > DETECT_TTL_MS) return null;
    return code.toUpperCase();
  } catch (_) { return null; }
}

/** Region from the browser's locale, e.g. "en-GB" → "GB" → "GBP". */
function guessFromLocale() {
  try {
    const locales = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of locales) {
      if (!tag) continue;
      const region =
        (typeof Intl?.Locale === 'function' ? new Intl.Locale(tag).region : null) ||
        String(tag).split('-')[1];
      const code = region ? COUNTRY_TO_CURRENCY[String(region).toUpperCase()] : null;
      if (code) return code;
    }
  } catch (_) {}
  return null;
}

/** The currency to open with, before any network call. Never null — USD floor. */
function initialCurrency() {
  return readManual() || readFreshDetection() || guessFromLocale() || BASE_CURRENCY;
}

const CurrencyContext = createContext({
  currency: BASE_CURRENCY,
  setCurrency: () => {},
  isExplicit: false,
  rates: null,
  ratesReady: false,
  formatPrice: () => null,
});

export function CurrencyProvider({ children }) {
  const rates = useFxRates();
  const [currency, setCurrencyState] = useState(initialCurrency);
  const [isExplicit, setIsExplicit] = useState(() => Boolean(readManual()));

  // An explicit choice from the switcher. Saved so it survives reloads and
  // outranks every future guess.
  const setCurrency = useCallback((code) => {
    const next = isSupported(code) ? code.toUpperCase() : BASE_CURRENCY;
    setCurrencyState(next);
    setIsExplicit(true);
    try { localStorage.setItem(MANUAL_KEY, next); } catch (_) {}
  }, []);

  // IP detection — runs once on mount, only when the visitor hasn't already
  // chosen and we don't have a fresh cached guess. Failures are silent: the
  // locale/USD fallback already in state stays, and a wrong guess is one click
  // from fixed. Never overrides an explicit choice (guarded by `cancelled` and
  // the manual re-check).
  useEffect(() => {
    if (readManual()) return;              // visitor already decided
    if (readFreshDetection()) return;       // cached this week already
    if (!FUNCTIONS_URL) return;             // local dev with payments simulated
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${FUNCTIONS_URL}/geoCurrency`, { method: 'GET' });
        if (!res.ok) return;
        const data = await res.json();
        const code = isSupported(data?.currency) ? data.currency.toUpperCase() : BASE_CURRENCY;
        try { localStorage.setItem(DETECT_KEY, JSON.stringify({ code, at: Date.now() })); } catch (_) {}
        // Don't stomp a choice the visitor made while the request was in flight.
        if (!cancelled && !readManual()) setCurrencyState(code);
      } catch (_) { /* keep the fallback already in state */ }
    })();
    return () => { cancelled = true; };
  }, []);

  const ratesReady = Boolean(rates?.rates);

  /**
   * baseUsd: a number in USD major units. Returns the dual-display strings, or
   * null when the amount isn't a finite number (the caller shows raw text).
   */
  const formatPrice = useCallback((baseUsd) => {
    const n = Number(baseUsd);
    if (!Number.isFinite(n)) return null;

    const usdStr = formatIntl(n, BASE_CURRENCY);

    // Active currency is the base, or rates haven't loaded / don't cover it:
    // show the real USD price alone. Always correct, never a wrong second number.
    if (currency === BASE_CURRENCY) {
      return { isBase: true, main: usdStr, approxUsd: null, code: BASE_CURRENCY };
    }
    const converted = convertAmount(n, BASE_CURRENCY, currency, rates);
    if (converted === null) {
      return { isBase: true, main: usdStr, approxUsd: null, code: BASE_CURRENCY };
    }
    const main = formatIntl(roundToPricePoint(converted), currency, { maxDecimals: 0 });
    return { isBase: false, main, approxUsd: usdStr, code: currency };
  }, [currency, rates]);

  const value = useMemo(
    () => ({ currency, setCurrency, isExplicit, rates, ratesReady, formatPrice }),
    [currency, setCurrency, isExplicit, rates, ratesReady, formatPrice],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

/**
 * currency.js
 * The one place that knows what currencies exist and how to render them.
 *
 * ── The model ────────────────────────────────────────────────────────────────
 * An EXPERT picks the currency they price in (users.currency). Everything they
 * sell — sessions, products, subscriptions, books — is quoted and charged in
 * it. There is no platform-wide currency and no conversion on our side.
 *
 * The BUYER may still pay in their own currency: Stripe Adaptive Pricing does
 * that at checkout, on top of whatever we set as the session currency. That's
 * Stripe's conversion, at Stripe's rate, and it never reaches this file.
 *
 * ── Consequences worth knowing ───────────────────────────────────────────────
 * Two amounts from different experts are NOT comparable and must never be
 * summed. Anything aggregating across experts (admin revenue, affiliate
 * earnings) has to bucket by currency — see groupByCurrency() below.
 *
 * Bank transfer is USD-only (us_bank_transfer needs a fixed USD amount, and
 * Stripe drops customer_balance from any session with adaptive pricing on), so
 * a non-USD expert's offers are card-only. See createCheckoutSession.
 */

/**
 * Every currency the platform supports.
 *
 * `stripe` is the lowercased ISO code Stripe wants; `symbol`/`position`/`space`
 * are purely how we render it. SAR and AED use their Latin abbreviations rather
 * than ﷼ and د.إ — the UI is left-to-right and the Arabic glyphs render
 * inconsistently mid-sentence in the fonts this app loads.
 *
 * `minorUnits` is how many minor units make one major unit. All five here are
 * 100 (cents/pence/halalas/fils); the field exists so a zero-decimal currency
 * like JPY can be added later without the cents maths silently going wrong.
 */
export const CURRENCIES = {
  USD: { code: 'USD', stripe: 'usd', symbol: '$',   label: 'US Dollar',      position: 'before', space: false, minorUnits: 100 },
  GBP: { code: 'GBP', stripe: 'gbp', symbol: '£',   label: 'Pound Sterling', position: 'before', space: false, minorUnits: 100 },
  EUR: { code: 'EUR', stripe: 'eur', symbol: '€',   label: 'Euro',           position: 'before', space: false, minorUnits: 100 },
  SAR: { code: 'SAR', stripe: 'sar', symbol: 'SR',  label: 'Saudi Riyal',    position: 'before', space: true,  minorUnits: 100 },
  AED: { code: 'AED', stripe: 'aed', symbol: 'AED', label: 'UAE Dirham',     position: 'before', space: true,  minorUnits: 100 },
};

/** What an account with no `currency` field is treated as — i.e. every existing one. */
export const DEFAULT_CURRENCY = 'USD';

/** Dropdown order. USD first because it's the default and the most common. */
export const CURRENCY_OPTIONS = ['USD', 'GBP', 'SAR', 'EUR', 'AED'].map(c => CURRENCIES[c]);

/**
 * Resolve anything to a currency definition, never throwing.
 *
 * Tolerates a bare code ('gbp', 'GBP'), a user doc, an offer, one of the
 * definitions above, or undefined — callers get a usable currency instead of
 * having to null-check every price. An unknown code falls back to USD rather
 * than rendering a broken symbol.
 *
 * `.currency` is preferred over `.code` so a doc that carries both (an offer
 * inside a user record, say) resolves to the one meant for money.
 */
export function currencyOf(source) {
  if (!source) return CURRENCIES[DEFAULT_CURRENCY];
  const code = typeof source === 'string' ? source : (source.currency || source.code);
  if (!code) return CURRENCIES[DEFAULT_CURRENCY];
  return CURRENCIES[String(code).toUpperCase()] || CURRENCIES[DEFAULT_CURRENCY];
}

/** The Stripe API's lowercase code for a currency, e.g. 'sar'. */
export function stripeCode(source) {
  return currencyOf(source).stripe;
}

/** Just the symbol, for labels and input prefixes — e.g. '£', 'SR'. */
export function currencySymbol(source) {
  return currencyOf(source).symbol;
}

/** Wraps an already-formatted number in the right symbol and spacing. */
function withSymbol(formattedNumber, cur) {
  const gap = cur.space ? ' ' : '';
  return cur.position === 'after'
    ? `${formattedNumber}${gap}${cur.symbol}`
    : `${cur.symbol}${gap}${formattedNumber}`;
}

/** 1234567.5 → "1,234,567.5" (grouping only; decimals passed through as given). */
function groupThousands(intPart) {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Format a major-unit amount: formatMoney(150, 'GBP') → "£150.00".
 *
 * @param {number|string} value
 * @param {string|object} source     currency code, or any object with `.currency`
 * @param {{decimals?: number}} opts  decimals defaults to 2; pass 0 for whole amounts
 */
export function formatMoney(value, source, { decimals = 2 } = {}) {
  const cur = currencyOf(source);
  const n = Number(value);
  if (!Number.isFinite(n)) return withSymbol('0' + (decimals ? '.' + '0'.repeat(decimals) : ''), cur);
  const [intPart, decPart] = Math.abs(n).toFixed(decimals).split('.');
  const body = groupThousands(intPart) + (decPart ? `.${decPart}` : '');
  return (n < 0 ? '-' : '') + withSymbol(body, cur);
}

/**
 * Format a minor-unit amount straight from Stripe or a stored doc:
 * formatCents(70000, 'SAR') → "SR 700.00".
 */
export function formatCents(cents, source, opts) {
  const cur = currencyOf(source);
  return formatMoney((Number(cents) || 0) / cur.minorUnits, cur, opts);
}

/** Major units → minor units for the Stripe API. toMinorUnits(700, 'SAR') → 70000. */
export function toMinorUnits(value, source) {
  const cur = currencyOf(source);
  return Math.round((Number(value) || 0) * cur.minorUnits);
}

/**
 * Bucket mixed-currency rows so incomparable amounts are never added together.
 *
 * Aggregate views (admin revenue, affiliate earnings) draw from many experts at
 * once, and "$500 + SR 500" is not a number. This returns one total per
 * currency, biggest first, ready to render as "$1,200 · £340 · SR 900".
 *
 * @param {Array} rows
 * @param {(row) => number} amountOf    pulls the amount out of a row
 * @param {(row) => string} currencyOfRow  pulls the currency code out of a row
 * @returns {Array<{currency: string, total: number, count: number}>}
 */
export function groupByCurrency(rows, amountOf, currencyOfRow) {
  const buckets = new Map();
  for (const row of rows || []) {
    const code = currencyOf(currencyOfRow(row)).code;
    const prev = buckets.get(code) || { currency: code, total: 0, count: 0 };
    prev.total += Number(amountOf(row)) || 0;
    prev.count += 1;
    buckets.set(code, prev);
  }
  return [...buckets.values()].sort((a, b) => b.total - a.total);
}

/**
 * Render bucketed totals as one string: "$1,200.00 · SR 900.00".
 * Falls back to a zero in `emptyCurrency` so a card never renders blank.
 */
export function formatGrouped(buckets, { decimals = 2, emptyCurrency = DEFAULT_CURRENCY } = {}) {
  if (!buckets || buckets.length === 0) return formatMoney(0, emptyCurrency, { decimals });
  return buckets.map(b => formatMoney(b.total, b.currency, { decimals })).join(' · ');
}

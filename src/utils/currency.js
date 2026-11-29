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
 * `minorUnits` is how many minor units make one major unit. All of these are
 * 100 (cents/pence/halalas/fils); the field exists so a zero-decimal currency
 * like JPY can be added later without the cents maths silently going wrong.
 *
 * CAD renders as `C$`, not `$`, so it is never mistaken for USD in a mixed list.
 */
export const CURRENCIES = {
  USD: { code: 'USD', stripe: 'usd', symbol: '$',   label: 'US Dollar',      position: 'before', space: false, minorUnits: 100 },
  GBP: { code: 'GBP', stripe: 'gbp', symbol: '£',   label: 'Pound Sterling', position: 'before', space: false, minorUnits: 100 },
  EUR: { code: 'EUR', stripe: 'eur', symbol: '€',   label: 'Euro',           position: 'before', space: false, minorUnits: 100 },
  CAD: { code: 'CAD', stripe: 'cad', symbol: 'C$',  label: 'Canadian Dollar', position: 'before', space: false, minorUnits: 100 },
  SAR: { code: 'SAR', stripe: 'sar', symbol: 'SR',  label: 'Saudi Riyal',    position: 'before', space: true,  minorUnits: 100 },
  AED: { code: 'AED', stripe: 'aed', symbol: 'AED', label: 'UAE Dirham',     position: 'before', space: true,  minorUnits: 100 },
  PKR: { code: 'PKR', stripe: 'pkr', symbol: 'Rs',  label: 'Pakistani Rupee', position: 'before', space: true, minorUnits: 100 },
  INR: { code: 'INR', stripe: 'inr', symbol: '₹',   label: 'Indian Rupee',   position: 'before', space: false, minorUnits: 100 },
};

/**
 * USD-base model (2026-11-29): USD is the single source of truth for every
 * price on the platform. Prices are stored and charged in USD; any other
 * currency a visitor sees is a display-layer conversion for guidance only,
 * resolved at render time from `config/fxRates`. See CurrencyContext.
 */
export const DEFAULT_CURRENCY = 'USD';

/** The base all stored prices are quoted in. */
export const BASE_CURRENCY = 'USD';

/** Dropdown order for per-item editors (seller side, USD baked in). */
export const CURRENCY_OPTIONS = ['USD', 'GBP', 'EUR', 'CAD', 'SAR', 'AED', 'PKR', 'INR'].map(c => CURRENCIES[c]);

/**
 * The currencies a BROWSING VISITOR can switch their display into. Deliberately
 * the short, high-traffic set from the spec rather than every sellable currency
 * — a visitor picks how to *read* a USD price, and a wall of options helps
 * nobody. Everything outside this set (and every undetected region) falls back
 * to USD, which is always correct because it is the base.
 */
export const DISPLAY_CURRENCY_CODES = ['USD', 'GBP', 'CAD', 'INR', 'PKR'];

/**
 * Which locale Intl.NumberFormat renders each currency in (symbol + grouping).
 * CAD is rendered in en-US on purpose: in en-CA its narrow symbol is a bare "$"
 * (locally the dollar IS the dollar), which is indistinguishable from USD in a
 * mixed display — en-US narrows it to the disambiguating "CA$".
 */
export const CURRENCY_LOCALE = {
  USD: 'en-US', GBP: 'en-GB', EUR: 'en-IE', CAD: 'en-US',
  INR: 'en-IN', PKR: 'en-PK', SAR: 'en', AED: 'en',
};

/**
 * ISO-3166 alpha-2 country → display currency. Only the regions this platform
 * can price in; anywhere else resolves to USD (the base), so a visitor there
 * is shown the real price and no conversion. Kept in sync with the server's
 * GEO_COUNTRY_TO_CURRENCY in functions/index.js.
 */
export const COUNTRY_TO_CURRENCY = {
  US: 'USD', GB: 'GBP', PK: 'PKR', IN: 'INR', CA: 'CAD', SA: 'SAR', AE: 'AED',
  IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR',
  BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR', LU: 'EUR',
};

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

/**
 * Format an amount with the browser's own Intl.NumberFormat, in the right
 * locale and currency symbol — "CA$900", "£148", "Rs 185,000", "$650".
 *
 * Used by the visitor-facing dual price display (the Price component). Uses the
 * full `symbol` form so "CA$900" stays distinct from "$650", and drops the
 * decimals on whole amounts so a converted, round price reads as "Rs 185,000",
 * not "Rs 185,000.00". Falls back to the hand-rolled formatMoney() on the rare
 * engine that rejects the option, so a price always renders.
 *
 * @param {number} amount          major units
 * @param {string|object} source   currency code or any doc with `.currency`
 * @param {{maxDecimals?: number}} [opts]
 */
export function formatIntl(amount, source, { maxDecimals } = {}) {
  const cur = currencyOf(source);
  const n = Number(amount) || 0;
  const isWhole = Math.abs(n - Math.round(n)) < 1e-9;
  const maximumFractionDigits = maxDecimals != null ? maxDecimals : (isWhole ? 0 : 2);
  // Whole amounts (and anything explicitly rounded to 0 dp) show no decimals;
  // a fractional amount shows a full two ("$49.50", never "$49.5").
  const minimumFractionDigits = Math.min(isWhole ? 0 : 2, maximumFractionDigits);
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALE[cur.code] || 'en-US', {
      style: 'currency',
      currency: cur.code,
      // 'symbol', not 'narrowSymbol': the narrow form collapses CA$ → $, which
      // is indistinguishable from USD in a side-by-side display. The full symbol
      // keeps the disambiguating country prefix (CA$900 vs $650).
      currencyDisplay: 'symbol',
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(n);
  } catch (_) {
    return formatMoney(n, cur.code, { decimals: isWhole ? 0 : 2 });
  }
}

/** Major units → minor units for the Stripe API. toMinorUnits(700, 'SAR') → 70000. */
export function toMinorUnits(value, source) {
  const cur = currencyOf(source);
  return Math.round((Number(value) || 0) * cur.minorUnits);
}

// ─── Conversion ───────────────────────────────────────────────────────────────
//
// Rates come from `config/fxRates`, refreshed daily by the refreshFxRates
// scheduled function. Read the long note above that function before using any
// of this: a converted figure is an APPROXIMATION for the buyer's benefit and
// must never be presented as the amount that will be charged. The charge is
// always the seller's own price in the seller's own currency; if the buyer pays
// in something else, Stripe converts at Stripe's rate, not ours.
//
// The one exception is convertAndRound() below, used when an EXPERT converts
// their own stored prices — there the number stops being an approximation and
// becomes their real price, but only after they've previewed and accepted it.

/**
 * A supported currency code, or null. No USD fallback — see convertAmount.
 * Accepts the same shapes currencyOf() does: a code, a user doc, an offer.
 */
function strictCode(source) {
  if (!source) return null;
  const raw = typeof source === 'string' ? source : (source.currency || source.code);
  if (!raw) return null;
  const upper = String(raw).toUpperCase();
  return upper in CURRENCIES ? upper : null;
}

/**
 * Convert between two currencies using a base-anchored rate table.
 *
 * @param {number} amount
 * @param {string|object} from
 * @param {string|object} to
 * @param {{base: string, rates: Object<string, number>}} table  from config/fxRates
 * @returns {number|null} null when the pair can't be priced — callers must show
 *   nothing rather than a wrong number, so this never guesses or falls back to 1.
 */
export function convertAmount(amount, from, to, table) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;

  // STRICT resolution here, unlike everywhere else in this file. currencyOf()
  // deliberately falls back to USD for anything it doesn't know, which is right
  // for rendering a price but silently wrong for converting one: 'JPY' would
  // resolve to USD, match the source currency, and return the number unchanged
  // as though no conversion were needed. An unknown currency has no rate, so
  // the only honest answer is null.
  const fromCode = strictCode(from);
  const toCode = strictCode(to);
  if (!fromCode || !toCode) return null;
  if (fromCode === toCode) return n;

  const rates = table?.rates;
  if (!rates) return null;

  const fromRate = Number(rates[fromCode]);
  const toRate = Number(rates[toCode]);
  // A zero or missing rate would produce Infinity or NaN and render as a
  // plausible-looking price, which is worse than showing nothing.
  if (!Number.isFinite(fromRate) || fromRate <= 0) return null;
  if (!Number.isFinite(toRate) || toRate <= 0) return null;

  // Both rates are quoted against the table's base, so cross via the base.
  return (n / fromRate) * toRate;
}

/**
 * Round a converted price to something a human would actually charge.
 *
 * A straight conversion gives Rs 55,847.32, which nobody lists. The bucket
 * widens with magnitude so a price always lands on a round number.
 *
 * This trades accuracy for a sellable price on purpose. The error is typically
 * well under 1%, but reaches ~2.5% for a value sitting just above a bucket
 * boundary (147.47 → 145). That is acceptable ONLY because this is never
 * applied silently: the expert sees every before/after pair and confirms, and
 * can edit any of them afterwards. Do not reuse this for a figure nobody
 * reviews.
 *
 * Rounds to NEAREST, not up: this runs on an expert's own prices and silently
 * inflating them would be its own kind of wrong.
 */
export function roundToPricePoint(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const abs = Math.abs(n);
  let step;
  if (abs >= 50000) step = 1000;
  else if (abs >= 10000) step = 500;
  else if (abs >= 1000) step = 50;
  else if (abs >= 100) step = 5;
  else if (abs >= 20) step = 1;
  else step = 0.5;
  const rounded = Math.round(n / step) * step;
  // Never round a real price down to nothing.
  return rounded === 0 ? step : Number(rounded.toFixed(2));
}

/** Convert and round in one step, for the expert-switches-currency flow. */
export function convertAndRound(amount, from, to, table) {
  const converted = convertAmount(amount, from, to, table);
  return converted === null ? null : roundToPricePoint(converted);
}

/**
 * "≈ £148" for a price quoted in someone else's currency, or null when there's
 * nothing worth showing — same currency, no rates loaded, or an unpriceable
 * pair. Callers render nothing on null.
 */
export function approxLabel(amount, from, to, table, opts) {
  if (!amount && amount !== 0) return null;
  const fromCode = currencyOf(from).code;
  const toCode = currencyOf(to).code;
  if (fromCode === toCode) return null;
  const converted = convertAmount(amount, fromCode, toCode, table);
  if (converted === null) return null;
  return `≈ ${formatMoney(roundToPricePoint(converted), toCode, opts)}`;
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

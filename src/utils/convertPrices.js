/**
 * convertPrices.js
 * Rewrite an expert's own stored prices when they change currency.
 *
 * Switching currency normally only RE-LABELS: a price stored as "250" starts
 * rendering as "SR 250" instead of "$250", and the expert has quietly changed
 * what they charge by a factor of the exchange rate. This turns that into a
 * real conversion — but only as something the expert previews and accepts,
 * never automatically. See roundToPricePoint for why review is load-bearing:
 * the rounding trades up to ~2.5% accuracy for a sellable number.
 *
 * Everything here is pure. It reads a user doc and returns the Firestore
 * updates plus a human-readable diff; the caller decides whether to write.
 */
import { convertAndRound, currencyOf, formatMoney } from './currency';

/**
 * The user-doc arrays that carry prices. `sessionPrice` is handled separately
 * below — it's a bare scalar the directory cards read, not a list.
 */
const PRICE_LISTS = [
  { field: 'sessionsList', label: 'Session' },
  { field: 'subscriptionsList', label: 'Subscription' },
  { field: 'productsList', label: 'Product' },
  { field: 'booksList', label: 'Book' },
  { field: 'customOfferingsList', label: 'Custom offering' },
];

/**
 * Split "1,299.50/mo" into its number and everything trailing it.
 * A price with no digits at all ("Contact for pricing") returns null and is
 * left completely alone — there is nothing to convert.
 */
function splitPrice(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const str = String(raw).trim();
  // Strip any leading currency symbol first; formatOfferPrice re-adds one.
  const withoutSymbol = str.replace(/^[^\d.,-]+/, '').trim();
  const match = withoutSymbol.match(/^(\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!match) return null;
  const amount = parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { amount, suffix: match[2] || '' };
}

/**
 * Build the converted prices for one user doc.
 *
 * @param {object} user   the expert's user doc
 * @param {string} from   currency the stored prices are currently in
 * @param {string} to     currency they're switching to
 * @param {object} rates  the config/fxRates table
 * @returns {{updates: object, changes: Array, skipped: Array, ok: boolean}}
 *   `updates` is Firestore-ready. `changes` drives the preview. `skipped` names
 *   anything left alone (non-numeric prices), so the expert is told rather than
 *   discovering it later.
 */
export function buildPriceConversion(user, from, to, rates) {
  const fromCode = currencyOf(from).code;
  const toCode = currencyOf(to).code;
  const updates = {};
  const changes = [];
  const skipped = [];

  // A same-currency "conversion" is a no-op, and an unpriceable pair must not
  // silently produce zeros — convertAndRound returns null and we bail.
  if (fromCode === toCode) return { updates, changes, skipped, ok: false };

  // Per-item currency: each item converts from ITS OWN stored currency, not a
  // single account currency. `itemFrom` is the item's `currency` (legacy items
  // with none fall back to `fromCode`, which is what their bare price meant). An
  // item already in the target currency is left alone.
  const convertOne = (raw, itemFrom) => {
    const parts = splitPrice(raw);
    if (!parts) return null;
    const srcCode = currencyOf(itemFrom || fromCode).code;
    if (srcCode === toCode) return null;
    const converted = convertAndRound(parts.amount, srcCode, toCode, rates);
    if (converted === null) return null;
    // Stored bare, without a symbol — the symbol is resolved at render time
    // from the item's `currency`, so the stored string never carries a stale one.
    return { before: parts.amount, after: converted, from: srcCode, value: `${converted}${parts.suffix}` };
  };

  for (const { field, label } of PRICE_LISTS) {
    const list = user?.[field];
    if (!Array.isArray(list) || list.length === 0) continue;

    let touched = false;
    const next = list.map((item) => {
      const result = convertOne(item?.price, item?.currency);
      if (!result) {
        if (item?.price) skipped.push(`${label}: ${item.title || 'untitled'} (${item.price})`);
        return item;
      }
      touched = true;
      changes.push({
        label: `${label}: ${item?.title || 'untitled'}`,
        before: formatMoney(result.before, result.from),
        after: formatMoney(result.after, toCode),
      });
      return {
        ...item,
        price: result.value,
        // Per-item currency moves with the price — stamp the new code so the
        // converted number is never left labelled by its old currency.
        currency: toCode,
        // priceNum is the numeric mirror the onboarding wizard writes; leave it
        // consistent or the two disagree about what the item costs.
        ...(item?.priceNum !== undefined ? { priceNum: result.after } : {}),
      };
    });

    if (touched) updates[field] = next;
  }

  // The scalar the experts directory and the featured carousel read, plus its
  // per-item currency companion.
  const scalar = convertOne(user?.sessionPrice, user?.sessionPriceCurrency);
  if (scalar) {
    updates.sessionPrice = scalar.value;
    updates.sessionPriceCurrency = toCode;
    changes.push({
      label: 'Directory session price',
      before: formatMoney(scalar.before, scalar.from),
      after: formatMoney(scalar.after, toCode),
    });
  }

  return { updates, changes, skipped, ok: changes.length > 0 };
}

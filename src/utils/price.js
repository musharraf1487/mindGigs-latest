import { currencyOf, CURRENCIES } from './currency';

// Every currency symbol we might find already baked into a stored price, so a
// value saved before the expert switched currency (or typed with a symbol by
// hand) gets re-rendered in their current one rather than doubling up.
const KNOWN_SYMBOLS = Object.values(CURRENCIES).map(c => c.symbol);
const LEADING_SYMBOL = new RegExp(
  `^(?:${KNOWN_SYMBOLS.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s*`
);

// Formats a stored offer price (e.g. "25000", "$25000", "199/mo", "Contact for
// pricing") into the standard "$25,000" web format — thousands separators on
// the integer part, decimals and any trailing suffix (like "/mo") preserved
// exactly, and non-numeric values (e.g. "Contact for pricing") passed through
// unchanged.
//
// `currency` is the EXPERT's currency (a code like 'GBP', or any object with a
// `.currency` field — a user doc or an offer works). Omitting it renders USD,
// which is what every price stored before multi-currency existed is worth.
export function formatOfferPrice(price, currency) {
  if (price === null || price === undefined || price === '') return '';
  const cur = currencyOf(currency);
  // Strip any symbol already in the stored string first — otherwise an expert
  // who switches USD → GBP would see "£$199" on prices saved as "$199".
  const str = String(price).trim().replace(LEADING_SYMBOL, '');
  const match = str.match(/^(\d[\d,]*)(\.\d+)?(.*)$/);
  if (!match) return str;
  const [, intPart, decPart = '', suffix = ''] = match;
  const withCommas = intPart.replace(/,/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = `${withCommas}${decPart}${suffix}`;
  const gap = cur.space ? ' ' : '';
  return cur.position === 'after'
    ? `${body}${gap}${cur.symbol}`
    : `${cur.symbol}${gap}${body}`;
}

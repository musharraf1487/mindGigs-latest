import { currencyOf, CURRENCIES } from './currency';

// Every currency symbol we might find already baked into a stored price, so a
// value saved before the expert switched currency (or typed with a symbol by
// hand) gets re-rendered in their current one rather than doubling up.
const KNOWN_SYMBOLS = Object.values(CURRENCIES).map(c => c.symbol);
const LEADING_SYMBOL = new RegExp(
  `^(?:${KNOWN_SYMBOLS.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s*`
);

// Drops any currency symbol sitting at the front of a price string: "$199" and
// "SR 199" both come back as "199". Used by PriceInput, which renders the
// symbol itself as a fixed, greyed-out prefix — the expert never types it, and
// a value stored with one (typed by hand before, or saved under a currency
// they've since switched away from) must not render as "$ $199" in the box.
// Applied repeatedly so a doubled-up "$$199" still cleans up.
export function stripCurrencySymbol(price) {
  let str = String(price ?? '').trimStart();
  let prev;
  do {
    prev = str;
    str = str.replace(LEADING_SYMBOL, '');
  } while (str !== prev);
  return str;
}

// Formats a stored offer price (e.g. "25000", "$25000", "199/mo", "Contact for
// pricing") into the standard "$25,000" web format — thousands separators on
// the integer part, decimals and any trailing suffix (like "/mo") preserved
// exactly, and non-numeric values (e.g. "Contact for pricing") passed through
// unchanged.
//
// `currency` is the EXPERT's currency (a code like 'GBP', or any object with a
// `.currency` field — a user doc or an offer works). Omitting it renders USD,
// which is what every price stored before multi-currency existed is worth.
// Pulls the chargeable amount, in minor units, out of a stored offer price.
// Offer prices are free text ("25000", "$199", "199/mo", "Contact for pricing"),
// so anything without digits comes back as 0 — callers decide whether that
// means "free" or "unpriced" (see isExplicitlyFree in PublicProfile).
//
// Lives here rather than inside a component because BOTH the profile page and
// the shared OrderSummaryModal need it. It was previously declared inside
// PublicProfile's function body while OrderSummaryModal — a separate top-level
// component in the same file — also called it, which is not in scope: the modal
// threw `parsePriceCents is not defined` on render and took every Buy Now,
// Subscribe and book-detail purchase down with it.
export function parsePriceCents(priceStr) {
  const num = parseFloat(String(priceStr ?? '').replace(/[^0-9.]/g, ''));
  return isNaN(num) ? 0 : Math.round(num * 100);
}

// Split a stored offer price into its numeric amount (in the USD base) and any
// trailing suffix, for the visitor-facing dual display (the Price component).
//
//   "199"               → { amount: 199,   suffix: ''    }
//   "$1,299.50/mo"      → { amount: 1299.5, suffix: '/mo' }
//   "Contact for price" → { amount: null,  suffix: ''    }   (passthrough text)
//   "" / null           → { amount: null,  suffix: ''    }
//
// A null amount means "not a number" — the caller renders the raw text as-is
// (an unpriced "Custom" offering) and shows no conversion. Any leading currency
// symbol is stripped first, mirroring formatOfferPrice, so a legacy "$199"
// parses to 199.
export function parsePriceParts(raw) {
  if (raw === null || raw === undefined) return { amount: null, suffix: '', raw: '' };
  const str = String(raw).trim().replace(LEADING_SYMBOL, '');
  if (str === '') return { amount: null, suffix: '', raw: '' };
  const match = str.match(/^(\d[\d,]*)(\.\d+)?(.*)$/);
  if (!match) return { amount: null, suffix: '', raw: String(raw).trim() };
  const [, intPart, decPart = '', suffix = ''] = match;
  const amount = parseFloat(intPart.replace(/,/g, '') + decPart);
  return { amount: Number.isFinite(amount) ? amount : null, suffix: suffix.trim(), raw: String(raw).trim() };
}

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

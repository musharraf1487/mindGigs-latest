/* eslint-disable */
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Built from src/utils/installments.js by scripts/syncNewsletterRenderer.mjs.
 * Edit the source and run `npm run sync:newsletter`. `npm run test:newsletter`
 * fails while this copy is stale, so a send can never render differently from
 * the preview the expert approved.
 */

/**
 * installments.js
 * The maths and the rules behind "Pay in installments" on a custom offering.
 *
 * ── ONE renderer, two runtimes ───────────────────────────────────────────────
 * `functions/installments.js` is GENERATED from this file by
 * `npm run sync:newsletter` (scripts/syncNewsletterRenderer.mjs), for the same
 * reason the newsletter and blog renderers are: the browser shows the buyer a
 * schedule, and the server charges against it. If the two ever computed a
 * different number the buyer would be shown one figure and billed another.
 *
 * Because of that, this file must stay import-free and use only `export
 * function` / `export const` at the top level.
 *
 * ── The shape of a plan ──────────────────────────────────────────────────────
 * The EXPERT pre-approves the shape when they create the offering; the buyer
 * only ever picks from what the expert allowed. Stored on the offering as:
 *
 *   installments: {
 *     enabled: boolean,
 *     plans: [3, 6],        // payment counts the buyer may choose from
 *     depositPercent: 30,   // share of the total taken today; 0 = even split
 *   }
 *
 * `plans` counts EVERY payment including today's, so "3" means one now and two
 * monthly after it. That is how the buyer reads "3 payments", and quoting it
 * any other way is how people end up surprised by a fourth charge.
 *
 * ── Why the deposit has a floor ──────────────────────────────────────────────
 * The first payment can never be smaller than the ones that follow it. That is
 * not a stylistic rule: the charge is run as a Stripe subscription whose
 * recurring amount is the monthly figure, with the difference added to the
 * FIRST invoice as a one-off line. A deposit below the monthly amount would
 * need a negative line item, which does not exist. minDepositPercent() is that
 * floor, and buildSchedule() clamps to it rather than emitting a schedule the
 * charge side cannot honour.
 */

/** Payment counts an expert may offer. Two is the smallest thing that is a plan. */
const INSTALLMENT_PLAN_OPTIONS = [2, 3, 4, 6, 12];

/**
 * Below this, splitting is not worth the paperwork — and each slice risks
 * falling under Stripe's own minimum charge. Compared against the offering's
 * price in minor units.
 */
const MIN_INSTALLMENT_TOTAL = 5000;

/** No single payment may be smaller than this. Stripe rejects tiny charges. */
const MIN_INSTALLMENT_PAYMENT = 500;

/** A deposit above this stops being a plan and starts being the whole price. */
const MAX_DEPOSIT_PERCENT = 90;

/** How long a buyer's accepted agreement is considered current, in days. */
const AGREEMENT_VERSION = '1.0';

const DEFAULT_INSTALLMENTS = {
  enabled: false,
  plans: [3],
  depositPercent: 0,
};

/**
 * The smallest deposit that still leaves the first payment at least as large as
 * the ones after it. See the header note — this is a hard constraint of how the
 * charge is built, not a preference.
 */
function minDepositPercent(count) {
  const n = Math.round(Number(count) || 0);
  if (n < 2) return 100;
  return Math.ceil(100 / n);
}

/** Reads a stored config tolerantly — an offering written before this existed has none. */
function normalizeInstallments(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const plans = Array.isArray(source.plans)
    ? [...new Set(source.plans.map((n) => Math.round(Number(n) || 0)))]
      .filter((n) => INSTALLMENT_PLAN_OPTIONS.includes(n))
      .sort((a, b) => a - b)
    : [];
  const depositRaw = Math.round(Number(source.depositPercent) || 0);
  return {
    enabled: source.enabled === true,
    plans,
    depositPercent: Math.min(Math.max(depositRaw, 0), MAX_DEPOSIT_PERCENT),
  };
}

/**
 * Is this offering actually buyable in installments right now?
 *
 * Deliberately takes the PRICE too: an expert can switch the toggle on and then
 * drop the price below the floor, and the button must disappear rather than
 * opening a modal that refuses to charge.
 */
function installmentsOffered(config, totalCents) {
  const c = normalizeInstallments(config);
  const total = Math.round(Number(totalCents) || 0);
  return c.enabled && c.plans.length > 0 && total >= MIN_INSTALLMENT_TOTAL;
}

/**
 * Adds whole months, clamping the day so 31 January + 1 month is 28 February
 * rather than rolling into March. Stripe anchors a monthly subscription the same
 * way, so the dates in the agreement match the dates on the card statement.
 */
function addMonths(date, months) {
  const d = new Date(date.getTime());
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const daysInTarget = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, daysInTarget));
  return d;
}

/**
 * The full schedule for one plan, in minor units.
 *
 * Every payment after the first is EXACTLY equal — the rounding remainder is
 * absorbed into the deposit rather than sprinkled across the tail, so the buyer
 * can be told "then 2 × $700" and have it be literally true. The payments always
 * sum to the total; that is the property the whole feature rests on.
 *
 * @returns {{count, depositCents, perPaymentCents, totalCents, payments: Array}|null}
 *   null when the inputs can't produce a chargeable plan — callers must show
 *   nothing rather than a schedule the server would refuse.
 */
function buildSchedule(totalCents, count, depositPercent, startAt) {
  const total = Math.round(Number(totalCents) || 0);
  const n = Math.round(Number(count) || 0);
  if (!Number.isFinite(total) || total < MIN_INSTALLMENT_TOTAL) return null;
  if (!INSTALLMENT_PLAN_OPTIONS.includes(n)) return null;

  // Clamped UP to the floor rather than rejected: a stored config can predate a
  // price change, and refusing to build here would take the button away from a
  // plan the expert believes they are offering.
  const asked = Math.min(Math.max(Math.round(Number(depositPercent) || 0), 0), MAX_DEPOSIT_PERCENT);
  const pct = asked > 0 ? Math.max(asked, minDepositPercent(n)) : 0;

  let perPayment;
  if (pct > 0) {
    const firstGuess = Math.round((total * pct) / 100);
    perPayment = Math.floor((total - firstGuess) / (n - 1));
  } else {
    perPayment = Math.floor(total / n);
  }
  const deposit = total - perPayment * (n - 1);

  if (perPayment < MIN_INSTALLMENT_PAYMENT || deposit < MIN_INSTALLMENT_PAYMENT) return null;
  if (deposit < perPayment) return null; // unreachable via the clamp above; a guard, not a branch

  const start = startAt instanceof Date ? startAt : new Date(startAt || Date.now());
  const payments = [];
  for (let i = 0; i < n; i += 1) {
    payments.push({
      number: i + 1,
      amountCents: i === 0 ? deposit : perPayment,
      dueAt: (i === 0 ? start : addMonths(start, i)).toISOString(),
      // The first is taken at checkout; the rest are charged to the saved card.
      chargedAt: i === 0 ? 'checkout' : 'automatic',
    });
  }

  return {
    count: n,
    depositCents: deposit,
    perPaymentCents: perPayment,
    totalCents: total,
    depositPercent: pct,
    payments,
  };
}

/**
 * Whether the expert's configuration is coherent, and why not if it isn't.
 * Drives the inline warning in the offering editor; the server re-checks by
 * simply refusing to build a schedule it doesn't like.
 */
function validateInstallments(config, totalCents) {
  const c = normalizeInstallments(config);
  if (!c.enabled) return { valid: true, reason: null };

  const total = Math.round(Number(totalCents) || 0);
  if (!total) {
    return { valid: false, reason: 'Set a price before offering installments.' };
  }
  if (total < MIN_INSTALLMENT_TOTAL) {
    return {
      valid: false,
      reason: `Installments need a price of at least ${MIN_INSTALLMENT_TOTAL / 100} — this offering is too small to split.`,
    };
  }
  if (!c.plans.length) {
    return { valid: false, reason: 'Pick at least one plan your buyers can choose from.' };
  }

  if (c.depositPercent > 0) {
    // Checked against the SHORTEST plan on offer, which has the highest floor —
    // a deposit legal for 12 payments can be illegal for 2.
    const worst = Math.max(...c.plans.map(minDepositPercent));
    if (c.depositPercent < worst) {
      return {
        valid: false,
        reason: `With a ${Math.min(...c.plans)}-payment plan the deposit has to be at least ${worst}% — the first payment can never be smaller than the ones after it.`,
      };
    }
  }

  for (const n of c.plans) {
    if (!buildSchedule(total, n, c.depositPercent, new Date())) {
      return {
        valid: false,
        reason: `A ${n}-payment plan would leave payments below the ${MIN_INSTALLMENT_PAYMENT / 100} minimum. Remove that plan or raise the price.`,
      };
    }
  }

  return { valid: true, reason: null };
}

/** "3 payments" / "12 payments" — the label on a plan option. */
function planLabel(count) {
  return `${count} payments`;
}

/** ISO date -> "5 September 2026", for the agreement and the schedule table. */
function formatDueDate(iso) {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

module.exports = {
  AGREEMENT_VERSION,
  DEFAULT_INSTALLMENTS,
  INSTALLMENT_PLAN_OPTIONS,
  MAX_DEPOSIT_PERCENT,
  MIN_INSTALLMENT_PAYMENT,
  MIN_INSTALLMENT_TOTAL,
  addMonths,
  buildSchedule,
  formatDueDate,
  installmentsOffered,
  minDepositPercent,
  normalizeInstallments,
  planLabel,
  validateInstallments,
};

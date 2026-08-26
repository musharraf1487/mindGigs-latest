/* eslint-disable */
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Built from src/utils/installmentAgreement.js by scripts/syncNewsletterRenderer.mjs.
 * Edit the source and run `npm run sync:newsletter`. `npm run test:newsletter`
 * fails while this copy is stale, so a send can never render differently from
 * the preview the expert approved.
 */

/**
 * installmentAgreement.js
 * The installment agreement a buyer accepts before their first payment.
 *
 * ── ONE document, three places ───────────────────────────────────────────────
 * The buyer reads it on screen, both parties are emailed it, and a copy is
 * frozen onto the plan record in Firestore. All three come from this function.
 * A signed agreement whose wording depends on where you read it is not an
 * agreement, so there is exactly one generator and no second copy to drift.
 *
 * `functions/installmentAgreement.js` is GENERATED from this file by
 * `npm run sync:newsletter` — the server is what emails it and what stores it,
 * so it must build the identical text. This file therefore stays import-free
 * apart from its sibling synced module, and uses only top-level
 * `export function` / `export const`.
 *
 * ── Why it is written firmly ─────────────────────────────────────────────────
 * This is the only thing standing between the platform and someone taking a
 * £5,000 programme for a £1,700 deposit and then cancelling their card. It has
 * to say, in terms the buyer cannot claim to have missed: the whole amount is
 * owed, the card will be charged automatically, and stopping paying does not
 * end the debt. Everything worth arguing about later is stated here.
 *
 * `formatAmount` is passed in rather than imported so this module stays
 * dependency-free across both runtimes — see the note where the server builds
 * its copy.
 */

const { formatDueDate, AGREEMENT_VERSION } = require('./installments');

/** Days a failed payment may go unpaid before the plan counts as in default. */
const DEFAULT_GRACE_DAYS = 14;

/** How many times the card is retried before the plan is marked in default. */
const RETRY_ATTEMPTS = 3;

function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Builds the agreement.
 *
 * @param {object} ctx
 * @param {object} ctx.schedule       from buildSchedule() — the authority on every figure
 * @param {function} ctx.formatAmount (minorUnits) => "£1,700.00"
 * @param {object} ctx.offering       { title, type }
 * @param {object} ctx.expert         { name, email }
 * @param {object} ctx.buyer          { name, email }
 * @param {string} ctx.currencyCode   e.g. 'GBP' — named explicitly in the money clause
 * @param {string} ctx.acceptedAt     ISO string, or null while it is still a preview
 * @param {string} ctx.agreementId    the plan's id, or null while it is still a preview
 * @returns {{version, title, sections, plainText, html}}
 */
function buildInstallmentAgreement(ctx) {
  const c = ctx || {};
  const schedule = c.schedule;
  const money = typeof c.formatAmount === 'function' ? c.formatAmount : ((v) => String(v));
  const offeringTitle = String((c.offering && c.offering.title) || 'the offering').trim();
  const offeringType = String((c.offering && c.offering.type) || '').trim();
  const expertName = String((c.expert && c.expert.name) || 'the expert').trim();
  const expertEmail = String((c.expert && c.expert.email) || '').trim();
  const buyerName = String((c.buyer && c.buyer.name) || 'the buyer').trim();
  const buyerEmail = String((c.buyer && c.buyer.email) || '').trim();
  const currency = String(c.currencyCode || '').toUpperCase();
  const accepted = c.acceptedAt || null;

  if (!schedule) {
    return { version: AGREEMENT_VERSION, title: '', sections: [], plainText: '', html: '' };
  }

  const total = money(schedule.totalCents);
  const first = money(schedule.depositCents);
  const each = money(schedule.perPaymentCents);
  const later = schedule.count - 1;
  const finalDue = formatDueDate(schedule.payments[schedule.payments.length - 1].dueAt);

  const scheduleLines = schedule.payments.map((p) => {
    const when = p.number === 1 ? 'Today, on acceptance' : formatDueDate(p.dueAt);
    return `Payment ${p.number} of ${schedule.count} — ${money(p.amountCents)} — ${when}`;
  });

  const sections = [
    {
      heading: '1. What this covers',
      body: [
        `${buyerName}${buyerEmail ? ` (${buyerEmail})` : ''} is purchasing "${offeringTitle}"${offeringType ? ` (${offeringType})` : ''} from ${expertName}${expertEmail ? ` (${expertEmail})` : ''} through mindGigs, and has chosen to pay for it in ${schedule.count} installments instead of in one payment.`,
        'This agreement is between the buyer and the expert. mindGigs collects the payments on the expert’s behalf and is not the seller of what is being bought.',
      ],
    },
    {
      heading: '2. The amount owed',
      body: [
        `The total price is ${total}${currency ? ` ${currency}` : ''}. That full amount is owed from the moment this agreement is accepted. Paying in installments changes WHEN it is paid, not WHETHER it is paid, and not how much.`,
        'There is no interest, no service charge and no fee for paying this way. The installments add up to exactly the price shown on the offering.',
      ],
    },
    {
      heading: '3. The payment schedule',
      body: [
        `${first} is charged today. ${later === 1 ? 'One further payment' : `${later} further payments`} of ${each} ${later === 1 ? 'is' : 'are'} then charged automatically, one month apart, finishing on ${finalDue}.`,
        ...scheduleLines,
      ],
    },
    {
      heading: '4. Authority to charge the card',
      body: [
        'By accepting this agreement the buyer authorises mindGigs to charge the card used today for every remaining payment above, on the dates shown, without asking again each time.',
        'The card details are held by Stripe, the payment processor. mindGigs never sees or stores them. This authority ends once the final payment has been taken, and can be ended earlier only by paying the outstanding balance in full.',
      ],
    },
    {
      heading: '5. If a payment fails',
      body: [
        `A payment that does not go through will be retried up to ${RETRY_ATTEMPTS} times over the following days. The buyer will be emailed each time, and can update the card at any point.`,
        `If a payment is still unpaid ${DEFAULT_GRACE_DAYS} days after its due date, the plan is in default.`,
      ],
    },
    {
      heading: '6. Default',
      body: [
        'If the plan goes into default, the expert may suspend or withdraw access to whatever is being provided, and the entire remaining balance becomes payable immediately.',
        'Amounts already paid are not refunded on default. The buyer remains liable for the balance, and mindGigs may pass the debt to the expert to pursue directly.',
      ],
    },
    {
      heading: '7. Cancellation and refunds',
      body: [
        'This plan cannot be cancelled by stopping payments. Cancelling the card, raising a chargeback, or asking the bank to block the payments does not end the agreement or reduce the amount owed.',
        'Refunds are at the expert’s discretion and are handled between the buyer and the expert. Any statutory right to cancel that applies to the buyer is unaffected by this agreement.',
      ],
    },
    {
      heading: '8. What the expert provides',
      body: [
        `${expertName} is responsible for delivering "${offeringTitle}" as described on their mindGigs profile. Delivery is not conditional on the plan being finished, unless the plan goes into default under clause 6.`,
        'Disputes about what was delivered are between the buyer and the expert. mindGigs can be asked to help but does not decide them.',
      ],
    },
    {
      heading: '9. mindGigs’ role',
      body: [
        'mindGigs operates the platform and collects payment. It is not a lender, and this is not a credit agreement — no interest is charged and no credit is extended beyond the deferral of the price already agreed.',
        'Questions about a payment or this agreement: support@mindgigs.com.',
      ],
    },
    {
      heading: '10. Record of acceptance',
      body: accepted
        ? [
          `Accepted by ${buyerName}${buyerEmail ? ` (${buyerEmail})` : ''} on ${formatDueDate(accepted)}.`,
          c.agreementId ? `Agreement reference: ${c.agreementId}` : null,
          `Agreement version ${AGREEMENT_VERSION}. A copy has been emailed to both parties and is stored against the plan.`,
        ].filter(Boolean)
        : [
          'Ticking the box below and continuing to payment is acceptance of every clause above. A copy will be emailed to the buyer and the expert, and stored against the plan.',
          `Agreement version ${AGREEMENT_VERSION}.`,
        ],
    },
  ];

  const title = `Installment agreement — ${offeringTitle}`;

  const plainText = [title, '']
    .concat(sections.flatMap((s) => [s.heading, ...s.body, '']))
    .join('\n');

  const html = `<h2 style="font-size:16px;font-weight:700;color:#0F172A;margin:0 0 14px;">${escapeHtml(title)}</h2>`
    + sections.map((s) => (
      `<h3 style="font-size:13px;font-weight:700;color:#0F172A;margin:18px 0 6px;">${escapeHtml(s.heading)}</h3>`
      + s.body.map((line) => (
        `<p style="font-size:13px;line-height:1.65;color:#334155;margin:0 0 6px;">${escapeHtml(line)}</p>`
      )).join('')
    )).join('');

  return { version: AGREEMENT_VERSION, title, sections, plainText, html };
}

module.exports = {
  DEFAULT_GRACE_DAYS,
  RETRY_ATTEMPTS,
  buildInstallmentAgreement,
};

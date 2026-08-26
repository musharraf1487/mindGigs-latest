/**
 * Tests for installment plans — the schedule, and the agreement built from it.
 *
 *   npm run test:installments
 *
 * This is money, and the failure is silent in the worst way: a schedule that
 * doesn't add up over-charges or under-charges a buyer who signed for an exact
 * figure, and nobody notices until someone reconciles a card statement against
 * a contract.
 *
 * Four jobs:
 *
 * 1. Every schedule sums to the total EXACTLY, for every plan length and every
 *    deposit. A rounding cent that goes missing is a contract breach.
 * 2. The first payment is never smaller than the ones after it. That is not
 *    cosmetic — the charge is a Stripe subscription at the monthly amount with
 *    the deposit's excess added to the first invoice, and a smaller deposit
 *    would need a negative line item, which does not exist.
 * 3. The ESM source and the generated CommonJS copy agree. The browser quotes
 *    the buyer from one and the Cloud Function bills them from the other.
 * 4. The agreement actually says the things it exists to say. It is the only
 *    thing standing behind a half-paid programme, so the clauses that make it
 *    enforceable are asserted rather than trusted to survive an edit.
 */

import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

import * as esm from '../src/utils/installments.js';
import * as esmAgreement from '../src/utils/installmentAgreement.js';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;

function ok(name, condition, detail) {
  if (condition) {
    passed += 1;
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  console.log(`ok   ${name}`);
}

/* ── 1. the generated copy is current ─────────────────────────────────────── */

try {
  execFileSync('node', [resolve(here, 'syncNewsletterRenderer.mjs'), '--check'], { stdio: 'pipe' });
  ok('functions/ copies are up to date', true);
} catch {
  ok('functions/ copies are up to date', false,
    'run: npm run sync:newsletter — the browser and the biller would disagree');
}

const cjs = require('../functions/installments.js');
const cjsAgreement = require('../functions/installmentAgreement.js');

/* ── 2. every schedule adds up ────────────────────────────────────────────── */

const TOTALS = [5000, 9999, 12345, 50000, 200000, 333333, 1000000];
const DEPOSITS = [0, 10, 25, 30, 34, 50, 60, 90];
const START = new Date('2026-08-26T10:00:00Z');

let sumMismatch = null;
let orderMismatch = null;
let tailUneven = null;
let esmCjsMismatch = null;

for (const total of TOTALS) {
  for (const count of esm.INSTALLMENT_PLAN_OPTIONS) {
    for (const deposit of DEPOSITS) {
      const s = esm.buildSchedule(total, count, deposit, START);
      if (!s) continue;

      const sum = s.payments.reduce((a, p) => a + p.amountCents, 0);
      if (sum !== total && !sumMismatch) {
        sumMismatch = `${total} / ${count} payments / ${deposit}% -> ${sum}`;
      }

      const tail = s.payments.slice(1).map((p) => p.amountCents);
      if (tail.length && new Set(tail).size !== 1 && !tailUneven) {
        tailUneven = `${total} / ${count} / ${deposit}% -> ${tail.join(',')}`;
      }
      if (tail.length && s.payments[0].amountCents < tail[0] && !orderMismatch) {
        orderMismatch = `${total} / ${count} / ${deposit}% -> first ${s.payments[0].amountCents} < ${tail[0]}`;
      }

      const c = cjs.buildSchedule(total, count, deposit, START);
      if (JSON.stringify(c) !== JSON.stringify(s) && !esmCjsMismatch) {
        esmCjsMismatch = `${total} / ${count} / ${deposit}%`;
      }
    }
  }
}

ok('every schedule sums to the exact total', !sumMismatch, sumMismatch);
ok('every payment after the first is equal', !tailUneven, tailUneven);
ok('the first payment is never the smallest', !orderMismatch, orderMismatch);
ok('the browser and the biller compute the same schedule', !esmCjsMismatch, esmCjsMismatch);

/* ── 3. the guard rails ───────────────────────────────────────────────────── */

ok('a price below the floor cannot be split',
  esm.buildSchedule(esm.MIN_INSTALLMENT_TOTAL - 1, 3, 0, START) === null);

ok('a plan length the expert never offered is refused',
  esm.buildSchedule(200000, 5, 0, START) === null);

ok('a deposit below the floor is clamped up, not honoured',
  esm.buildSchedule(200000, 3, 10, START).depositPercent === 34);

ok('an even split needs no deposit percentage',
  esm.buildSchedule(200000, 4, 0, START).payments.every((p) => p.amountCents === 50000));

ok('validation rejects a deposit the shortest plan cannot honour',
  esm.validateInstallments({ enabled: true, plans: [2, 6], depositPercent: 30 }, 200000).valid === false);

ok('validation accepts a deposit every offered plan can honour',
  esm.validateInstallments({ enabled: true, plans: [3, 6], depositPercent: 40 }, 200000).valid === true);

ok('installments are withdrawn when the price drops below the floor',
  esm.installmentsOffered({ enabled: true, plans: [3] }, 100) === false);

ok('month-end rolls back rather than over',
  esm.addMonths(new Date('2026-01-31T00:00:00Z'), 1).getMonth() === 1);

/* ── 4. the agreement says what it has to ─────────────────────────────────── */

const schedule = esm.buildSchedule(200000, 3, 40, START);
const money = (c) => `$${(c / 100).toFixed(2)}`;
const ctx = {
  schedule,
  formatAmount: money,
  currencyCode: 'USD',
  offering: { title: '8-Week Bootcamp', type: 'Workshop' },
  expert: { name: 'Amir Anzur', email: 'amir@example.com' },
  buyer: { name: 'Jane Doe', email: 'jane@example.com' },
  acceptedAt: null,
  agreementId: null,
};

const agreement = esmAgreement.buildInstallmentAgreement(ctx);
const text = agreement.plainText.toLowerCase();

ok('the agreement states the full amount is owed', text.includes('owed from the moment'));
ok('the agreement authorises the future charges', text.includes('authorises mindgigs to charge'));
ok('the agreement lists every payment',
  schedule.payments.every((p) => agreement.plainText.includes(`Payment ${p.number} of ${schedule.count}`)));
ok('the agreement says stopping payment does not end it', text.includes('cannot be cancelled by stopping payments'));
ok('the agreement covers default', text.includes('remaining balance becomes payable'));
ok('the agreement names mindGigs as processor, not seller', text.includes('is not the seller'));
ok('the agreement disclaims being credit', text.includes('not a credit agreement'));

ok('the browser and the mailer produce the same agreement',
  cjsAgreement.buildInstallmentAgreement(ctx).plainText === agreement.plainText);

/* Hostile input stays inert — the offering title is expert-written and the
   agreement is emailed as HTML. */
const nasty = esmAgreement.buildInstallmentAgreement({
  ...ctx,
  offering: { title: '<script>alert(1)</script>', type: '"><img onerror=alert(1)>' },
});
// Checked as "no tag was opened", not "the string doesn't appear": an escaped
// `onerror=` is still the literal characters, sitting harmlessly inside a <p>.
// What matters is that no `<` from the title survived as markup.
ok('markup in an offering title cannot open a tag in the agreement HTML',
  !nasty.html.includes('<script') && !nasty.html.includes('<img')
  && nasty.html.includes('&lt;script&gt;'));

/* An accepted agreement records who accepted it and when. */
const accepted = esmAgreement.buildInstallmentAgreement({
  ...ctx, acceptedAt: '2026-08-26T10:00:00Z', agreementId: 'plan_123',
});
ok('an accepted agreement records the acceptance',
  accepted.plainText.includes('Accepted by Jane Doe') && accepted.plainText.includes('plan_123'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);

import React, { useState, useEffect, useRef } from 'react';
import { Trash2, Sparkles, CalendarClock, Link2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { ReorderArrows } from '../../../common/ReorderArrows';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { PriceInput } from '../../../common/PriceInput';
import { formatOfferPrice } from '../../../../utils/price';
import { offerSlug } from '../../../../utils/slug';
import { toPlainText } from '../../../../utils/richTextSyntax';
import { formatCents, currencyOf } from '../../../../utils/currency';
import { parsePriceCents } from '../../../../utils/price';
import { safeExternalUrl, isBlankOrSafeUrl } from '../../../../utils/externalUrl';
import { OFFERING_CATEGORIES, orderedProfileTabs } from '../../../../data/categories';
import {
  INSTALLMENT_PLAN_OPTIONS, MIN_INSTALLMENT_TOTAL, DEFAULT_INSTALLMENTS,
  normalizeInstallments, buildSchedule, validateInstallments, minDepositPercent,
  installmentsOffered, planLabel,
} from '../../../../utils/installments';
import { sanitizeForFirestore, firestoreErrorMessage } from '../../../../utils/firestoreSafe';

// Small round arrow button used by the horizontal "Category tab order" row.
// Mirrors the teal look of ReorderArrows but left/right rather than up/down.
const catArrowStyle = (disabled) => ({
  width: 26,
  height: 26,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '50%',
  border: '1.5px solid var(--teal)',
  background: disabled ? 'rgba(0,0,0,0.03)' : 'rgba(26,184,160,0.1)',
  color: 'var(--teal)',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.4 : 1,
  padding: 0,
});

const EMPTY_OFFERING = {
  title: '',
  type: '',
  price: '',
  desc: '',
  active: true,
  // Whether the public card shows a free "Book a Call" button (immediate
  // scheduling, no payment). Off by default — most experts sell without a call,
  // and the button used to appear on every offering whether they wanted it or not.
  showBookCall: false,
  // Marks this as a consultation: the paid "Buy Now" sends the buyer to the
  // expert's calendar AFTER payment to schedule the call (see the consult=1
  // return in App.jsx and the prepaid path in BookingFlow). Never set on a
  // subscription — a recurring plan isn't a one-off consultation.
  isConsultation: false,
  // A subscription is now just a custom offering with these set. `price` is the
  // recurring amount for the chosen period. See the public profile's Subscribe
  // flow and the `subscription` saleType in functions/index.js.
  isSubscription: false,
  billingPeriod: 'month', // 'month' | 'year' | 'both'
  // When billingPeriod is 'both', the offering presents BOTH plans side by side
  // on the public card (monthly and yearly, each with its own Subscribe button),
  // and these hold the two recurring amounts. For a single-plan subscription
  // they stay blank and `price` carries the one amount as before.
  monthlyPrice: '',
  yearlyPrice: '',
  // Optional external subscription URL (Substack/Patreon/etc). When set on a
  // subscription offering, the public Subscribe button opens it instead of
  // starting a Stripe checkout — carried over from the old Subscriptions tab.
  link: '',
  // The shape of the payment plans this offering allows, pre-approved by the
  // expert here so the buyer never proposes terms and nobody has to approve a
  // sale after the money has moved. See utils/installments.js. Never offered on
  // a subscription — a recurring plan can't also be paid in installments.
  installments: { ...DEFAULT_INSTALLMENTS },
};

/**
 * The installments block of the offering editor.
 *
 * Everything the buyer can later choose is decided here, which is the whole
 * point of the design: because the expert approved these terms up front, the
 * checkout needs no approval step and no waiting. Nothing the buyer does can
 * produce a plan outside what is set on this screen.
 *
 * The preview is not decoration — it runs the real buildSchedule(), the same
 * function the server charges against, so an expert can see the exact figures
 * their buyer will be shown before they save.
 */
function InstallmentFields({ config, priceCents, currency, onChange }) {
  const c = normalizeInstallments(config);
  const check = validateInstallments(c, priceCents);
  const tooCheap = priceCents > 0 && priceCents < MIN_INSTALLMENT_TOTAL;

  const setField = (key, value) => onChange({ ...c, [key]: value });

  const togglePlan = (n) => {
    const next = c.plans.includes(n) ? c.plans.filter((p) => p !== n) : [...c.plans, n];
    setField('plans', next.sort((a, b) => a - b));
  };

  // The deposit floor is set by the SHORTEST plan on offer — a deposit that
  // works for 12 payments can be impossible for 2.
  const floor = c.plans.length ? Math.max(...c.plans.map(minDepositPercent)) : 0;

  return (
    <div style={{ marginBottom: 24, padding: '16px 18px', borderRadius: 10, background: 'rgba(0,0,0,0.02)', border: '1px solid rgba(0,0,0,0.06)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <CalendarClock size={15} color="var(--teal)" /> Pay in installments
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>
            Let buyers spread this price over monthly payments.
          </div>
        </div>
        <div
          onClick={() => setField('enabled', !c.enabled)}
          role="switch"
          aria-checked={c.enabled}
          style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0, background: c.enabled ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}
        >
          <div style={{ position: 'absolute', top: 3, left: c.enabled ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
        </div>
      </div>

      {c.enabled && (
        <div style={{ marginTop: 16 }}>
          {tooCheap ? (
            <div style={{ fontSize: '0.78rem', color: '#b45309', background: 'rgba(255,155,81,0.1)', border: '1px solid rgba(255,155,81,0.28)', borderRadius: 8, padding: '10px 12px' }}>
              Installments need a price of at least {formatCents(MIN_INSTALLMENT_TOTAL, currency)}. Raise the price, or leave this off.
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
                Plans buyers can choose from
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {INSTALLMENT_PLAN_OPTIONS.map((n) => {
                  const on = c.plans.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => togglePlan(n)}
                      aria-pressed={on}
                      style={{
                        padding: '7px 16px', borderRadius: 20, border: '1.5px solid',
                        borderColor: on ? 'var(--teal)' : 'rgba(0,0,0,0.1)',
                        background: on ? 'rgba(26,184,160,0.08)' : '#fff',
                        color: on ? 'var(--teal)' : 'var(--sl)',
                        fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer', transition: 'all 0.15s',
                      }}
                    >
                      {planLabel(n)}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
                Paid today
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', width: 110 }}>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="90"
                    step="1"
                    value={c.depositPercent || ''}
                    placeholder="Even"
                    onChange={(e) => setField('depositPercent', Math.round(Number(e.target.value) || 0))}
                    style={{ width: '100%', paddingRight: 30 }}
                  />
                  <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', fontWeight: 700, pointerEvents: 'none' }}>%</span>
                </div>
                <span style={{ fontSize: '0.75rem', color: 'var(--mu)', flex: 1, minWidth: 180 }}>
                  {c.depositPercent > 0
                    ? `A bigger first payment${floor ? ` - at least ${floor}% for the shortest plan you offer` : ''}.`
                    : 'Leave blank to split the price evenly across every payment.'}
                </span>
              </div>

              {/* The real schedule, from the same function the server bills
                  against — not an illustration. */}
              {check.valid && c.plans.length > 0 && priceCents > 0 && (
                <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--mu)' }}>
                    What your buyer will see
                  </div>
                  {c.plans.map((n) => {
                    const s = buildSchedule(priceCents, n, c.depositPercent, new Date());
                    if (!s) return null;
                    return (
                      <div key={n} style={{ fontSize: '0.8rem', color: 'var(--sl)', background: '#fff', border: '1px solid rgba(0,0,0,0.06)', borderRadius: 8, padding: '8px 12px' }}>
                        <strong style={{ color: 'var(--gd)' }}>{planLabel(n)}</strong>
                        {' - '}
                        {formatCents(s.depositCents, currency)} today, then {n - 1} × {formatCents(s.perPaymentCents, currency)} monthly
                      </div>
                    );
                  })}
                </div>
              )}

              {!check.valid && (
                <div style={{ marginTop: 14, fontSize: '0.78rem', color: '#e84444', background: 'rgba(232,68,68,0.06)', border: '1px solid rgba(232,68,68,0.18)', borderRadius: 8, padding: '10px 12px' }}>
                  {check.reason}
                </div>
              )}

              <div style={{ marginTop: 14, fontSize: '0.72rem', color: 'var(--mu)', lineHeight: 1.55 }}>
                The buyer accepts a written agreement before their first payment, and the
                rest are charged to the same card automatically. You get your 70% of each
                payment as it clears - not all at the start.
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function OfferingModal({ offering, onSave, onClose, onDelete }) {
  const { currency } = useAuth();
  const isNew = !offering;
  // Merged over the empty shape so records written by the onboarding wizard
  // (which sets only a subset of fields) still open with every input
  // controlled and no undefined in the payload Firestore receives.
  // title/price are forced to strings: the onboarding wizard stores
  // `price: null` when the expert leaves the price blank, and a null reaching
  // .trim() kills the submit handler mid-way — Save then does nothing and says
  // nothing, which reads as the offering being uneditable.
  const [form, setForm] = useState({
    ...EMPTY_OFFERING,
    ...(offering || {}),
    title: String(offering?.title ?? ''),
    price: String(offering?.price ?? ''),
    // Per-item currency, seeded from the account currency for a new offering.
    currency: currencyOf(offering?.currency || currency).code,
    // Coerced so an offering written before these fields existed opens with
    // every input controlled and no undefined in the Firestore payload.
    isSubscription: Boolean(offering?.isSubscription),
    billingPeriod: offering?.billingPeriod === 'year'
      ? 'year'
      : (offering?.billingPeriod === 'both' ? 'both' : 'month'),
    // Coerced so an offering saved before dual plans existed opens with both
    // inputs controlled and empty.
    monthlyPrice: String(offering?.monthlyPrice ?? ''),
    yearlyPrice: String(offering?.yearlyPrice ?? ''),
    // Coerced so an offering written before these toggles existed opens with
    // both controlled and off.
    showBookCall: Boolean(offering?.showBookCall),
    isConsultation: Boolean(offering?.isConsultation),
    link: String(offering?.link ?? ''),
    // normalizeInstallments rather than a spread: an offering saved before this
    // existed has no `installments` key at all, and a half-written one would
    // otherwise reach Firestore with undefined inside it.
    installments: normalizeInstallments(offering?.installments),
  });

  // The Category field is a preset dropdown with an "Other…" escape hatch. An
  // offering whose stored `type` isn't one of the presets opens straight into
  // the custom text input so the expert sees what they'd set.
  const [customType, setCustomType] = useState(() => {
    const t = String(offering?.type || '').trim();
    return !!t && !OFFERING_CATEGORIES.includes(t);
  });

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const priceCents = parsePriceCents(form.price);
  // Installments are never offered on a subscription, so their validity can't
  // block a subscription save even if a stale config lingers on the record.
  const installmentCheck = form.isSubscription
    ? { valid: true }
    : validateInstallments(form.installments, priceCents);

  // Shown inline under the link field. Blank is fine (optional), so only a
  // non-empty value that won't normalize counts as wrong.
  const linkInvalid = form.isSubscription && !isBlankOrSafeUrl(form.link);

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = String(form.title ?? '').trim();
    if (!title) return;
    // Blocked rather than silently saved: an incoherent plan would take the
    // button off the public profile with nothing on this screen saying why.
    if (!installmentCheck.valid) return;
    if (linkInvalid) return;
    const isSub = Boolean(form.isSubscription);
    // 'both' = present a monthly AND a yearly plan on the public card.
    const bothPlans = isSub && form.billingPeriod === 'both';
    const monthlyPrice = bothPlans ? String(form.monthlyPrice ?? '').trim() : '';
    const yearlyPrice = bothPlans ? String(form.yearlyPrice ?? '').trim() : '';
    onSave({
      ...form,
      title,
      // For a dual-plan subscription `price` keeps a single legacy value (the
      // monthly amount, or the yearly if no monthly was set) so anything that
      // reads `price` by title — currency resolution, the dashboard list — still
      // works; the public card reads monthlyPrice/yearlyPrice instead.
      price: bothPlans
        ? (monthlyPrice || yearlyPrice)
        : String(form.price ?? '').trim(),
      isSubscription: isSub,
      // The free call button is independent of the payment type.
      showBookCall: Boolean(form.showBookCall),
      // A subscription is never a one-off consultation — force it off so a stale
      // flag can't route a subscriber into the booking calendar.
      isConsultation: isSub ? false : Boolean(form.isConsultation),
      // Only meaningful for a subscription; normalized to one of the three values.
      billingPeriod: isSub
        ? (form.billingPeriod === 'both'
            ? 'both'
            : (form.billingPeriod === 'year' ? 'year' : 'month'))
        : 'month',
      // Only kept for a dual-plan subscription; cleared otherwise so a single
      // plan (or a one-off) never carries stray amounts.
      monthlyPrice,
      yearlyPrice,
      // Stored normalized ("substack.com/x" -> "https://substack.com/x"); only
      // kept for a subscription, cleared otherwise so a one-time offering never
      // carries a stray link.
      link: isSub ? (safeExternalUrl(form.link) || '') : '',
      // A subscription can't also be paid in installments — force the plan off
      // regardless of what the (hidden) toggle last held.
      installments: isSub
        ? { ...normalizeInstallments(form.installments), enabled: false }
        : normalizeInstallments(form.installments),
    });
  };

  return (
    <div className="mg-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      {/* Wider than the rest: this editor carries the payment-plan panel as
          well as the usual fields, and it was the longest scroll in the
          dashboard once that arrived. */}
      <div className="mg-modal-panel is-wide">
        <div className="mg-modal-head">
          <div>
            <div className="mg-modal-title">{isNew ? 'List a Custom Offering' : 'Edit Offering'}</div>
            <div className="mg-modal-sub">
              {isNew ? "Pitch any idea that doesn't fit sessions, subscriptions, or products." : 'Update your offering details.'}
            </div>
          </div>
          <button type="button" className="mg-modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mg-modal-form">
          <div className="mg-modal-body">
            <div className="mg-form-stack">
              {/* Left: what it is and what it costs. Right: the pitch. */}
              <div className="mg-form-group">
                <div className="mg-field">
                  <label className="mg-field-label">Title <span className="req">*</span></label>
                  <input className="input" type="text" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Custom Workshop for Your Team" required style={{ width: '100%' }} />
                </div>

                <div className="mg-field is-short">
                  <label className="mg-field-label">Payment type <span className="req">*</span></label>
                  <select
                    className="input"
                    value={form.isSubscription ? 'subscription' : 'onetime'}
                    onChange={(e) => set('isSubscription', e.target.value === 'subscription')}
                    style={{ width: '100%' }}
                  >
                    <option value="onetime">One-time payment</option>
                    <option value="subscription">Subscription</option>
                  </select>
                </div>

                {form.isSubscription && (
                  <div className="mg-field is-short">
                    <label className="mg-field-label">Billing period <span className="req">*</span></label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {[['month', 'Monthly'], ['year', 'Yearly'], ['both', 'Both']].map(([val, label]) => {
                        const on = form.billingPeriod === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => set('billingPeriod', val)}
                            aria-pressed={on}
                            style={{
                              flex: 1, padding: '9px 12px', borderRadius: 8, border: '1.5px solid',
                              borderColor: on ? 'var(--teal)' : 'rgba(0,0,0,0.1)',
                              background: on ? 'rgba(26,184,160,0.08)' : '#fff',
                              color: on ? 'var(--teal)' : 'var(--sl)',
                              fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', transition: 'all 0.15s',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mg-field is-short">
                  <label className="mg-field-label">Category <span className="opt">(optional)</span></label>
                  <select
                    className="input"
                    value={customType ? '__custom__' : form.type}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === '__custom__') { setCustomType(true); set('type', ''); }
                      else { setCustomType(false); set('type', v); }
                    }}
                    style={{ width: '100%' }}
                  >
                    <option value="">None</option>
                    {OFFERING_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    <option value="__custom__">Other…</option>
                  </select>
                  {customType && (
                    <input
                      className="input"
                      type="text"
                      value={form.type}
                      onChange={(e) => set('type', e.target.value)}
                      placeholder="e.g. Workshop"
                      style={{ width: '100%', marginTop: 8 }}
                    />
                  )}
                  <div className="mg-field-hint">Groups this offering on your public profile.</div>
                </div>
                {form.isSubscription && form.billingPeriod === 'both' ? (
                  // Both plans: one amount for each period. The buyer picks on the
                  // public card, which shows both with their own Subscribe button.
                  <div className="mg-field is-short">
                    <label className="mg-field-label">
                      Monthly price <span className="req">*</span>
                    </label>
                    <PriceInput currency="USD" value={form.monthlyPrice} onChange={(v) => set('monthlyPrice', v)} placeholder="e.g. 19" />
                    <label className="mg-field-label" style={{ marginTop: 12 }}>
                      Yearly price <span className="req">*</span>
                    </label>
                    <PriceInput currency="USD" value={form.yearlyPrice} onChange={(v) => set('yearlyPrice', v)} placeholder="e.g. 199" />
                    <div className="mg-field-hint">Both appear on your profile - the buyer chooses which to subscribe to.</div>
                  </div>
                ) : (
                  <div className="mg-field is-short">
                    <label className="mg-field-label">
                      {form.isSubscription
                        ? (form.billingPeriod === 'year' ? 'Yearly price ' : 'Monthly price ')
                        : 'Price '}
                      <span className={form.isSubscription ? 'req' : 'opt'}>{form.isSubscription ? '*' : '(optional)'}</span>
                    </label>
                    <PriceInput currency="USD" value={form.price} onChange={(v) => set('price', v)} placeholder={form.isSubscription ? 'e.g. 199' : 'e.g. 500 or leave blank'} />
                  </div>
                )}

                {form.isSubscription && (
                  <div className="mg-field">
                    <label className="mg-field-label">External Subscription Link <span className="opt">(optional)</span></label>
                    <input
                      className="input"
                      type="url"
                      value={form.link || ''}
                      onChange={(e) => set('link', e.target.value)}
                      placeholder="https://yourname.substack.com"
                      style={{ width: '100%' }}
                    />
                    <div className="mg-field-hint" style={{ color: linkInvalid ? '#e84444' : 'var(--mu)' }}>
                      {linkInvalid
                        ? 'That doesn’t look like a valid web address. Use a full https:// link.'
                        : 'Leave blank to sell through mindGigs. With a link, Subscribe sends visitors straight there - no checkout, and no commission.'}
                    </div>
                  </div>
                )}
              </div>

              <div className="mg-form-group">
                <div className="mg-field">
                  <label className="mg-field-label">Description</label>
                  <RichTextEditor
                    value={form.desc}
                    onChange={(v) => set('desc', v)}
                    placeholder="Describe what this offering includes..."
                    minHeight={160}
                  />
                </div>
              </div>

              {/* Full width: the plan preview lists a line per plan, and it
                  reads as a block of terms rather than as a field. Hidden for a
                  subscription — a recurring plan can't also be paid in
                  installments. */}
              {!form.isSubscription && (
                <div className="mg-form-group">
                  <InstallmentFields
                    config={form.installments}
                    priceCents={priceCents}
                    currency="USD"
                    onChange={(next) => set('installments', next)}
                  />
                </div>
              )}

              {/* Consultation — paid, then scheduled. Never offered on a
                  subscription. When on, the public "Buy Now" sends the buyer to
                  the calendar after payment to pick a time. */}
              {!form.isSubscription && (
                <div className="mg-form-group">
                  <div className="mg-switch-row">
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>This is a consultation</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>After paying with “Buy Now”, the buyer picks a time on your calendar to schedule the call.</div>
                    </div>
                    <div onClick={() => set('isConsultation', !form.isConsultation)} role="switch" aria-checked={form.isConsultation} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0, background: form.isConsultation ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
                      <div style={{ position: 'absolute', top: 3, left: form.isConsultation ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
                    </div>
                  </div>
                  <div className="mg-field-hint">
                    They book straight from your availability. If you have no open slots yet, they
                    keep the purchase and can pick a time later from their dashboard.
                  </div>
                </div>
              )}

              {/* Free "Book a Call" button — opt-in, off by default. */}
              <div className="mg-form-group">
                <div className="mg-switch-row">
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Show a free “Book a Call” button</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Lets visitors schedule a free call with you - no payment. Most experts leave this off.</div>
                  </div>
                  <div onClick={() => set('showBookCall', !form.showBookCall)} role="switch" aria-checked={form.showBookCall} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0, background: form.showBookCall ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
                    <div style={{ position: 'absolute', top: 3, left: form.showBookCall ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
                  </div>
                </div>
              </div>

              <div className="mg-form-group">
                <div className="mg-switch-row">
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Active Listing</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Visible on your public profile</div>
                  </div>
                  <div onClick={() => set('active', !form.active)} role="switch" aria-checked={form.active} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0, background: form.active ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
                    <div style={{ position: 'absolute', top: 3, left: form.active ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mg-modal-foot">
            {!isNew && onDelete && (
              <button type="button" className="mg-modal-delete" onClick={onDelete}>
                <Trash2 size={14} /> Delete
              </button>
            )}
            <div className="mg-modal-actions">
              <button type="button" onClick={onClose} className="btn btn-gh">Cancel</button>
              <button type="submit" className="btn btn-gr" disabled={!installmentCheck.valid || linkInvalid}>{isNew ? 'List Offering' : 'Save Changes'}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CustomOfferings({ user, expertData, notify }) {
  const { currentUser, refreshUserData } = useAuth();

  // Position-derived rather than random: a profile refresh landing while the
  // edit modal is open must rebuild the list with the SAME ids, or the open
  // modal's id matches nothing on save and the edit vanishes silently.
  const buildInitial = (list) => (list || []).map((o, i) => ({ ...o, id: o.id || `offering-${i}`, active: o.active ?? true }));

  const [offerings, setOfferings] = useState(() => buildInitial(user?.customOfferingsList || expertData?.customOfferingsList));
  const [showCreate, setShowCreate] = useState(false);
  const [editOffering, setEditOffering] = useState(null);
  // The expert's chosen order for the category tabs on their public profile,
  // saved to `offeringCategoryOrder` on their user doc. Empty = default order.
  const [categoryOrder, setCategoryOrder] = useState(
    () => user?.offeringCategoryOrder || expertData?.offeringCategoryOrder || []
  );

  useEffect(() => {
    setOfferings(buildInitial(user?.customOfferingsList || expertData?.customOfferingsList));
  }, [user, expertData]);

  useEffect(() => {
    setCategoryOrder(user?.offeringCategoryOrder || expertData?.offeringCategoryOrder || []);
  }, [user, expertData]);

  // The profile's section tabs exactly as they appear publicly — 1:1 Sessions,
  // each custom-offering category, Digital Products, Books, Highlights — arranged
  // by the expert's saved order. Mirrors the live tab-bar (shared helper), so a
  // section only shows once it has a listed item, and every tab — Books and the
  // other fixed sections included — can be reordered. The control only matters
  // (and only shows) when there's more than one tab.
  const isListed = (x) => x?.active !== false;
  const pick = (k) => user?.[k] || expertData?.[k] || [];
  const tabs = orderedProfileTabs(
    {
      sessions: pick('sessionsList').filter(isListed),
      customOfferings: offerings.filter(isListed),
      products: pick('productsList').filter(isListed),
      books: pick('booksList').filter(isListed),
      highlights: pick('highlightsList').filter(isListed),
    },
    categoryOrder
  );

  // Returns whether the write landed — callers must await it before claiming
  // success, or a failed save still reports "Offering listed successfully!"
  // and is contradicted a moment later by the error toast.
  const saveToFirestore = async (updated) => {
    if (!currentUser) return true;
    // Sanitized because one undefined anywhere in the array makes the SDK
    // reject the whole write client-side, which surfaces as a save that fails
    // for no visible reason.
    const customOfferingsList = sanitizeForFirestore(updated.map(({ id, ...rest }) => rest));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { customOfferingsList });
      refreshUserData(); // fire-and-forget resync; not part of the save result
      return true;
    } catch (err) {
      console.error('Failed to save custom offerings to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  // Persists the category tab order on the user doc. Separate field from
  // customOfferingsList, so reordering tabs never rewrites the offerings.
  const saveCategoryOrder = async (order) => {
    if (!currentUser) return true;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { offeringCategoryOrder: order });
      refreshUserData();
      return true;
    } catch (err) {
      console.error('Failed to save category order to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  const handleMoveTab = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= tabs.length) return;
    const previous = categoryOrder;
    const reordered = [...tabs];
    [reordered[index], reordered[newIndex]] = [reordered[newIndex], reordered[index]];
    // Persist the full token order (category names + section sentinels like
    // `__books`) so the fixed sections stay put where the expert placed them.
    const order = reordered.map((t) => t.token);
    setCategoryOrder(order);
    if (!await saveCategoryOrder(order)) setCategoryOrder(previous);
  };

  const handleCreate = async (form) => {
    const previous = offerings;
    const newOffering = { ...form, id: Date.now().toString(36) };
    const updated = [newOffering, ...offerings];
    setOfferings(updated);
    setShowCreate(false);
    if (await saveToFirestore(updated)) notify && notify('Offering listed successfully!');
    else setOfferings(previous);
  };

  const handleEdit = async (form) => {
    const previous = offerings;
    const updated = offerings.map((o) => (o.id === editOffering.id ? { ...form, id: o.id } : o));
    setOfferings(updated);
    setEditOffering(null);
    if (await saveToFirestore(updated)) notify && notify('Offering updated!');
    else setOfferings(previous);
  };

  const handleDelete = async () => {
    const previous = offerings;
    const updated = offerings.filter((o) => o.id !== editOffering.id);
    setOfferings(updated);
    setEditOffering(null);
    if (await saveToFirestore(updated)) notify && notify('Offering deleted.');
    else setOfferings(previous);
  };

  // Shareable public link for one offering: mindgigs.com/{handle}/{offer-slug},
  // which lands on the profile scrolled to this offering's card. See Offers.jsx
  // for the identical helper used by sessions/subscriptions/products.
  const offeringLinkFor = (o) =>
    user?.handle ? `${window.location.origin}/${user.handle}/${offerSlug(o.title)}` : null;

  const handleCopyLink = async (o) => {
    const link = offeringLinkFor(o);
    if (!link) {
      notify && notify('Set your profile handle first to get a shareable offer link.', 'error');
      return;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      notify && notify('Offer link copied to clipboard!', 'success');
    } catch {
      notify && notify(`Couldn't copy automatically - your link is ${link}`, 'error');
    }
  };

  const handleMove = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= offerings.length) return;
    const previous = offerings;
    const updated = [...offerings];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    setOfferings(updated);
    if (!await saveToFirestore(updated)) setOfferings(previous);
  };

  return (
    <>
      {showCreate && <OfferingModal offering={null} onSave={handleCreate} onClose={() => setShowCreate(false)} />}
      {editOffering && <OfferingModal offering={editOffering} onSave={handleEdit} onClose={() => setEditOffering(null)} onDelete={handleDelete} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 30 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>Custom Offerings</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>List any idea that doesn't fit sessions, subscriptions, or products - with your own price and call to action.</p>
        </div>
        <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ List an Idea</button>
      </div>

      {/* Profile tab order — a horizontal row of chips mirroring the pill tabs
          on the public profile (1:1 Sessions, each category, Digital Products,
          Books, Highlights), each with left/right arrows to move it along the
          row. Only shown when there's more than one tab (matching when the tabs
          actually appear). */}
      {tabs.length > 1 && (
        <div style={{ marginBottom: 24, padding: '14px 16px', borderRadius: 12, background: 'rgba(0,0,0,0.02)', border: '1px solid rgba(0,0,0,0.06)' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--gd)' }}>Profile tab order</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginBottom: 12 }}>
            Use the arrows to arrange how these tabs appear, left to right, on your public profile.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            {tabs.map((tab, i) => (
              <div
                key={tab.key}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 8px 6px 14px', borderRadius: 999, background: '#fff', border: '1px solid rgba(0,0,0,0.08)', boxShadow: '0 1px 4px rgba(15,23,42,0.05)' }}
              >
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', whiteSpace: 'nowrap' }}>{tab.label}</span>
                <div style={{ display: 'inline-flex', gap: 4 }}>
                  <button type="button" title="Move left" aria-label={`Move ${tab.label} left`} onClick={() => handleMoveTab(i, -1)} disabled={i === 0} style={catArrowStyle(i === 0)}>
                    <ChevronLeft size={15} strokeWidth={2.5} />
                  </button>
                  <button type="button" title="Move right" aria-label={`Move ${tab.label} right`} onClick={() => handleMoveTab(i, 1)} disabled={i === tabs.length - 1} style={catArrowStyle(i === tabs.length - 1)}>
                    <ChevronRight size={15} strokeWidth={2.5} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {offerings.length > 0 ? (
        <div className="offer-grid">
          {offerings.map((o, i) => {
            // Clamped plain text — see the note in Offers.jsx.
            const desc = toPlainText(o.desc);
            const plan = normalizeInstallments(o.installments);
            const splits = installmentsOffered(plan, parsePriceCents(o.price));
            return (
              <div key={o.id} className="offer-card">
                <div className="offer-card-head">
                  <h3 className="offer-card-title">{o.title}</h3>
                  <div className="offer-card-price">
                    {o.isSubscription && o.billingPeriod === 'both' ? (
                      <>
                        {o.monthlyPrice ? <>{formatOfferPrice(o.monthlyPrice, o.currency || user)}<span>/month</span></> : null}
                        {o.monthlyPrice && o.yearlyPrice ? ' · ' : ''}
                        {o.yearlyPrice ? <>{formatOfferPrice(o.yearlyPrice, o.currency || user)}<span>/year</span></> : null}
                        {!o.monthlyPrice && !o.yearlyPrice ? 'Custom' : null}
                      </>
                    ) : (
                      <>
                        {o.price ? formatOfferPrice(o.price, o.currency || user) : 'Custom'}
                        {o.isSubscription && o.price && <span>{o.billingPeriod === 'year' ? '/year' : '/month'}</span>}
                      </>
                    )}
                  </div>
                </div>

                <div className="offer-card-meta">
                  {o.isSubscription && (
                    <span className="offer-card-type">Subscription · {o.billingPeriod === 'both' ? 'Monthly & Yearly' : (o.billingPeriod === 'year' ? 'Yearly' : 'Monthly')}</span>
                  )}
                  {o.type && <span className="offer-card-type">{o.type}</span>}
                  {!o.active && <span className="offer-card-status">Inactive</span>}
                  {/* Which call-to-action(s) this offering shows on the public
                      profile, so the expert can tell at a glance without opening
                      the editor. */}
                  <span className="offer-card-meta-text">
                    {[
                      o.showBookCall ? 'Book a Call' : null,
                      o.isSubscription ? 'Subscribe' : (o.isConsultation ? 'Buy Now · schedule' : 'Buy Now'),
                    ].filter(Boolean).join(' · ')}
                  </span>
                  {/* Only when the plan would actually work — an expert can
                      leave the toggle on and drop the price below the floor,
                      and the chip must not promise what the profile won't
                      show. */}
                  {splits && (
                    <span className="tag tag-tl" style={{ fontSize: '0.65rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CalendarClock size={11} /> {plan.plans.join('/')} payments
                    </span>
                  )}
                </div>

                <div className={`offer-card-desc${desc ? '' : ' is-empty'}`}>
                  {desc || 'No description provided.'}
                </div>

                <div className="offer-card-foot">
                  <ReorderArrows
                    onMoveUp={() => handleMove(i, -1)}
                    onMoveDown={() => handleMove(i, 1)}
                    disableUp={i === 0}
                    disableDown={i === offerings.length - 1}
                  />
                  <div className="offer-card-actions">
                    <button className="offer-btn offer-btn-primary" onClick={() => setEditOffering(o)}>Edit</button>
                    {user?.handle && (
                      <button
                        className="offer-btn offer-btn-outline"
                        onClick={() => handleCopyLink(o)}
                        title={offeringLinkFor(o)}
                      >
                        <Link2 size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} /> Copy link
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="offer-empty">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><Sparkles size={40} color="var(--teal)" /></div>
          <h3 style={{ fontSize: '1.1rem', color: 'var(--gd)', marginBottom: 6 }}>No custom offerings yet</h3>
          <p style={{ maxWidth: 360, margin: '0 auto 20px' }}>Have an idea that doesn't fit a session, subscription, or product? List it here with your own title, price, and call to action.</p>
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ List an Idea</button>
        </div>
      )}
    </>
  );
}

import React, { useMemo, useRef, useState, useEffect } from 'react';
import { CalendarClock, Lock, Check } from 'lucide-react';
import { formatCents, currencyOf } from '../../utils/currency';
import { parsePriceCents } from '../../utils/price';
import {
  normalizeInstallments, buildSchedule, installmentsOffered, planLabel, formatDueDate,
} from '../../utils/installments';
import { buildInstallmentAgreement } from '../../utils/installmentAgreement';

/**
 * The buyer's side of "Pay in installments".
 *
 * The expert already approved the shape of every plan on this screen when they
 * created the offering, which is what lets this be a checkout rather than a
 * negotiation: there is nothing here to submit for approval, nothing to wait
 * for, and no way to reach terms the expert has not already agreed to. The
 * buyer picks one of the expert's plans, reads the agreement, accepts it, and
 * pays — in one sitting.
 *
 * The schedule and the agreement both come from the shared modules that the
 * Cloud Function bills and mails from (see utils/installments.js), so what is
 * on this screen is what gets charged and what lands in both inboxes.
 *
 * `onConfirm` receives the accepted plan; the caller owns the Stripe call, the
 * same way OrderSummaryModal hands its confirmation back to PublicProfile.
 */
export function InstallmentModal({ offering, expert, buyer, onConfirm, onClose, loading }) {
  // The offering's own currency — what the server bills the plan in (it reads
  // the same offering.currency, see resolveItemCurrency / the installment
  // branch). Falls back to the expert's account currency.
  const cur = currencyOf(offering?.currency || expert);
  const totalCents = parsePriceCents(offering?.price);
  const config = normalizeInstallments(offering?.installments);
  const available = installmentsOffered(config, totalCents);

  const [count, setCount] = useState(() => config.plans[0] || null);
  const [accepted, setAccepted] = useState(false);
  // Reading is the point of a strict agreement, so the tick-box stays disabled
  // until the text has actually been scrolled to the end. A short agreement that
  // fits without scrolling counts as read on sight — see the effect below.
  const [readToEnd, setReadToEnd] = useState(false);
  const agreementRef = useRef(null);

  // Anchored once, when the modal opens: every due date in the agreement is
  // relative to it, and recomputing per render would make the dates the buyer
  // accepted drift from the ones stored against the plan.
  const startedAt = useMemo(() => new Date(), []);

  const schedule = useMemo(
    () => (count ? buildSchedule(totalCents, count, config.depositPercent, startedAt) : null),
    [count, totalCents, config.depositPercent, startedAt],
  );

  const agreement = useMemo(() => (schedule ? buildInstallmentAgreement({
    schedule,
    formatAmount: (cents) => formatCents(cents, cur),
    currencyCode: cur.code,
    offering: { title: offering?.title, type: offering?.type },
    expert: { name: expert?.name, email: expert?.email },
    buyer: { name: buyer?.name, email: buyer?.email },
    acceptedAt: null,
    agreementId: null,
  }) : null), [schedule, cur, offering?.title, offering?.type, expert?.name, expert?.email, buyer?.name, buyer?.email]);

  // Switching plan changes the terms, so a tick made against the previous one
  // no longer means anything.
  useEffect(() => {
    setAccepted(false);
    setReadToEnd(false);
  }, [count]);

  // An agreement short enough not to overflow has nothing left to scroll to, so
  // requiring a scroll would deadlock the button.
  useEffect(() => {
    const el = agreementRef.current;
    if (!el) return;
    if (el.scrollHeight <= el.clientHeight + 4) setReadToEnd(true);
  }, [agreement]);

  const onAgreementScroll = (e) => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) setReadToEnd(true);
  };

  if (!offering || !available || !schedule || !agreement) return null;

  const canPay = accepted && readToEnd && !loading;

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(10px, 3vw, 20px)' }}
      onClick={(e) => e.target === e.currentTarget && !loading && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 560, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div style={{ padding: 'clamp(18px, 4vw, 24px) clamp(20px, 5vw, 28px)', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CalendarClock size={19} color="var(--teal)" />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)' }}>Pay in installments</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: 2, overflowWrap: 'anywhere' }}>
              {offering.title} · {formatCents(totalCents, cur)} total
            </div>
          </div>
          <button
            onClick={() => !loading && onClose()}
            aria-label="Close"
            style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sl)', fontWeight: 700, flexShrink: 0 }}
          >×</button>
        </div>

        <div style={{ padding: 'clamp(18px, 5vw, 26px)', overflowY: 'auto' }}>
          {/* ── Pick a plan ── */}
          {config.plans.length > 1 && (
            <>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--mu)', marginBottom: 10 }}>
                Choose your plan
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 22 }}>
                {config.plans.map((n) => {
                  const s = buildSchedule(totalCents, n, config.depositPercent, startedAt);
                  if (!s) return null;
                  const on = n === count;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      aria-pressed={on}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left',
                        padding: '12px 14px', borderRadius: 10, cursor: 'pointer',
                        border: `1.5px solid ${on ? 'var(--teal)' : 'rgba(0,0,0,0.1)'}`,
                        background: on ? 'rgba(26,184,160,0.06)' : '#fff',
                        transition: 'all 0.15s',
                      }}
                    >
                      <span style={{
                        width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
                        border: `2px solid ${on ? 'var(--teal)' : 'rgba(0,0,0,0.2)'}`,
                        background: on ? 'var(--teal)' : 'transparent',
                        boxShadow: on ? 'inset 0 0 0 3px #fff' : 'none',
                      }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.9rem', color: 'var(--gd)' }}>
                          {planLabel(n)}
                        </span>
                        <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--mu)', marginTop: 2 }}>
                          {formatCents(s.depositCents, cur)} today, then {n - 1} × {formatCents(s.perPaymentCents, cur)} monthly
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* ── The exact schedule ── */}
          <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--mu)', marginBottom: 10 }}>
            Your payments
          </div>
          <div style={{ border: '1px solid rgba(0,0,0,0.08)', borderRadius: 10, overflow: 'hidden', marginBottom: 20 }}>
            {schedule.payments.map((p, i) => (
              <div
                key={p.number}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                  padding: '10px 14px', fontSize: '0.82rem',
                  borderBottom: i < schedule.payments.length - 1 ? '1px solid rgba(0,0,0,0.05)' : 'none',
                  background: p.number === 1 ? 'rgba(26,184,160,0.04)' : '#fff',
                }}
              >
                <span style={{ color: 'var(--sl)' }}>
                  <strong style={{ color: 'var(--gd)' }}>Payment {p.number}</strong>
                  {' · '}
                  {p.number === 1 ? 'today' : formatDueDate(p.dueAt)}
                </span>
                <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', whiteSpace: 'nowrap' }}>
                  {formatCents(p.amountCents, cur)}
                </span>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 14px', background: 'rgba(0,0,0,0.02)', borderTop: '1px solid rgba(0,0,0,0.08)', fontSize: '0.82rem' }}>
              <span style={{ fontWeight: 700, color: 'var(--gd)' }}>Total</span>
              <span style={{ fontFamily: 'var(--fu)', fontWeight: 800, color: 'var(--gd)' }}>{formatCents(schedule.totalCents, cur)}</span>
            </div>
          </div>

          {/* ── The agreement ── */}
          <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--mu)', marginBottom: 10 }}>
            Installment agreement
          </div>
          <div
            ref={agreementRef}
            onScroll={onAgreementScroll}
            style={{
              maxHeight: 260, overflowY: 'auto', padding: '14px 16px',
              border: '1px solid rgba(0,0,0,0.12)', borderRadius: 10,
              background: 'rgba(0,0,0,0.015)', marginBottom: 12,
            }}
          >
            {agreement.sections.map((sec) => (
              <div key={sec.heading} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: '0.79rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>{sec.heading}</div>
                {sec.body.map((line, i) => (
                  <p key={i} style={{ fontSize: '0.78rem', lineHeight: 1.6, color: 'var(--sl)', margin: '0 0 4px' }}>{line}</p>
                ))}
              </div>
            ))}
          </div>

          {!readToEnd && (
            <div style={{ fontSize: '0.74rem', color: 'var(--mu)', marginBottom: 12 }}>
              Scroll to the end of the agreement to continue.
            </div>
          )}

          <label
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 10, cursor: readToEnd ? 'pointer' : 'not-allowed',
              opacity: readToEnd ? 1 : 0.55, fontSize: '0.82rem', color: 'var(--gd)', lineHeight: 1.5,
            }}
          >
            <input
              type="checkbox"
              checked={accepted}
              disabled={!readToEnd}
              onChange={(e) => setAccepted(e.target.checked)}
              style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: 'var(--teal)' }}
            />
            <span>
              I have read and accept the installment agreement above, and I authorise
              mindGigs to charge my card {formatCents(schedule.perPaymentCents, cur)} on each
              of the {schedule.count - 1} dates listed.
            </span>
          </label>
        </div>

        {/* Footer */}
        <div style={{ padding: 'clamp(14px, 4vw, 20px) clamp(20px, 5vw, 26px)', borderTop: '1px solid rgba(0,0,0,0.07)' }}>
          <button
            className="btn w-full btn-lg"
            style={{
              background: canPay ? '#635bff' : 'rgba(0,0,0,0.08)',
              color: canPay ? '#fff' : 'var(--mu)',
              fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.98rem',
              cursor: canPay ? 'pointer' : 'not-allowed',
            }}
            disabled={!canPay}
            onClick={() => canPay && onConfirm({ count: schedule.count, schedule, agreement, startedAt })}
          >
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              {loading
                ? 'Processing…'
                : <><Lock size={15} /> Accept &amp; pay {formatCents(schedule.depositCents, cur)} today</>}
            </span>
          </button>
          <p style={{ textAlign: 'center', fontSize: '0.72rem', color: 'var(--mu)', marginTop: 10, lineHeight: 1.5 }}>
            <Check size={11} style={{ verticalAlign: '-1px' }} /> A copy of this agreement is emailed to you and to {expert?.name || 'the expert'}.
            <br />
            Secured by Stripe · your card is stored by Stripe, never by mindGigs.
          </p>
        </div>
      </div>
    </div>
  );
}

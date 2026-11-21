import React, { useState } from 'react';
import { X, Lock } from 'lucide-react';
import { PAYOUT_FIELDS, emptyPayoutDetails, validatePayoutDetails, requestPayout } from '../../services/payoutService';

/**
 * The Stripe-styled bank-details form shown when an expert/affiliate requests a
 * payout. Collects the "International" field set, then submits via the
 * `requestPayout` Cloud Function (which de-dupes, stores admin+owner-only, and
 * emails the admin + the requester). Payouts are paid manually off-platform.
 *
 * Props:
 *   amountLabel   — formatted pending amount, e.g. "$120.00" (display only)
 *   initialDetails— optional prefill (the user's last submitted details)
 *   onSuccess     — called after a successful submit (the live listener also
 *                   refreshes the button state on its own)
 */
export function PayoutRequestModal({ amountLabel, initialDetails, onClose, onSuccess, notify }) {
  const [details, setDetails] = useState(() => ({ ...emptyPayoutDetails(), ...(initialDetails || {}) }));
  const [submitting, setSubmitting] = useState(false);

  const setField = (k, v) => setDetails((d) => ({ ...d, [k]: v }));

  const submit = async () => {
    const err = validatePayoutDetails(details);
    if (err) { notify?.(err, 'warn'); return; }
    setSubmitting(true);
    try {
      await requestPayout(details);
      notify?.('Your payout request is being processed — we’ve emailed you a confirmation.', 'success');
      onSuccess?.();
      onClose?.();
    } catch (e) {
      notify?.(e.message || 'Could not submit your payout request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card"
        style={{ width: '100%', maxWidth: 460, maxHeight: '90vh', overflowY: 'auto', padding: 0 }}
      >
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1.05rem', color: 'var(--gd)' }}>Payout details</div>
            {amountLabel && <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginTop: 2 }}>Withdrawing {amountLabel}</div>}
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mu)', display: 'flex' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {PAYOUT_FIELDS.map((f) => (
            <div key={f.key}>
              <label style={{ display: 'block', fontSize: '.78rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
                {f.label}{f.required && <span style={{ color: '#e84444' }}> *</span>}
              </label>
              <input
                className="input"
                style={{ width: '100%' }}
                placeholder={f.placeholder}
                value={details[f.key]}
                onChange={(e) => setField(f.key, e.target.value)}
              />
            </div>
          ))}

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '.74rem', color: 'var(--mu)', background: 'rgba(0,0,0,0.03)', padding: '10px 12px', borderRadius: 8, lineHeight: 1.5 }}>
            <Lock size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>These details are shared only with the mindGigs payouts team to send your money. Payouts are processed manually, usually within 1&ndash;2 business days.</span>
          </div>

          <button className="btn btn-gr" style={{ width: '100%', padding: '12px' }} disabled={submitting} onClick={submit}>
            {submitting ? 'Submitting…' : 'Submit payout request'}
          </button>
        </div>
      </div>
    </div>
  );
}

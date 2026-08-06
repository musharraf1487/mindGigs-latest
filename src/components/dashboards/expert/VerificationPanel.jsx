import React, { useEffect, useState } from 'react';
import { BadgeCheck, Clock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { VerifiedBadge } from '../../common/VerifiedBadge';
import {
  requestVerification,
  getVerifiedExpertCount,
  verificationState,
  FREE_VERIFICATION_LIMIT,
  VERIFICATION_FEE_LABEL,
} from '../../../services/verificationService';

/**
 * The message the expert sees the moment their application lands. Deliberately
 * a modal rather than a toast: it's the only confirmation they get that the
 * request reached us, and it has to outlive a toast timeout.
 */
function SubmittedModal({ onClose }) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 420, padding: 32, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', textAlign: 'center' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(29,155,240,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
          <VerifiedBadge size={30} title="Verification" />
        </div>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 10 }}>Request received</h3>
        <p style={{ fontSize: '0.88rem', color: 'var(--sl)', lineHeight: 1.6, marginBottom: 24 }}>
          Your request for verification has been processed, we will let you know shortly.
        </p>
        <button className="btn btn-gr" style={{ width: '100%' }} onClick={onClose}>Got it</button>
      </div>
    </div>
  );
}

/**
 * VerificationPanel — the expert's own view of their blue tick.
 *
 * Rendered twice: as a banner at the top of the dashboard Overview and as a
 * card in Settings. Same component, same state, two skins — so the two can
 * never disagree about whether an application is in flight.
 *
 * Applying is one click; there is no payment step. The first
 * FREE_VERIFICATION_LIMIT experts are free, and beyond that the panel quotes
 * the fee and says we'll be in touch — collecting it is handled off-platform,
 * and the badge is still awarded by hand from the Admin Dashboard either way.
 *
 * @param {'banner'|'card'} variant  banner = Overview, card = Settings
 */
export function VerificationPanel({ user, notify, variant = 'card' }) {
  const { refreshUserData } = useAuth();
  const state = verificationState(user);
  const [submitting, setSubmitting] = useState(false);
  const [showSubmitted, setShowSubmitted] = useState(false);
  const [verifiedCount, setVerifiedCount] = useState(null);

  // Only needed while the free/paid line is actually on screen.
  useEffect(() => {
    if (state === 'verified' || state === 'pending') return;
    let alive = true;
    getVerifiedExpertCount().then((count) => { if (alive) setVerifiedCount(count); });
    return () => { alive = false; };
  }, [state]);

  const handleApply = async () => {
    setSubmitting(true);
    try {
      await requestVerification();
      setShowSubmitted(true);
      // Flips the panel to its pending state everywhere it's rendered.
      await refreshUserData();
    } catch (err) {
      notify?.(err.message || 'Could not send your verification request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const spotsLeft = verifiedCount === null ? null : Math.max(0, FREE_VERIFICATION_LIMIT - verifiedCount);
  const isFree = spotsLeft === null || spotsLeft > 0;

  // The confirmation modal is rendered outside the state branches on purpose:
  // refreshUserData() flips this panel to 'pending' the instant the request
  // lands, and a modal owned by the apply branch would vanish with it.
  const shell = (children, accent) => (
    <>
      {showSubmitted && <SubmittedModal onClose={() => setShowSubmitted(false)} />}
      {variant === 'banner' ? (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
          padding: '16px 20px', marginBottom: 24, borderRadius: 12,
          background: accent.bg, border: `1px solid ${accent.border}`,
        }}>
          {children}
        </div>
      ) : (
        <div className="card" style={{ marginBottom: '24px' }}>
          <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={20} color="var(--teal)" />
            <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Verification</h3>
          </div>
          <div style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            {children}
          </div>
        </div>
      )}
    </>
  );

  if (state === 'verified') {
    const since = user?.verifiedAt
      ? new Date(user.verifiedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : null;
    return shell(
      <>
        <VerifiedBadge size={variant === 'banner' ? 26 : 32} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontWeight: 700, color: 'var(--gd)', fontSize: '0.95rem', marginBottom: 2 }}>
            Your profile is verified
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--sl)' }}>
            The blue tick appears next to your name across mindGigs{since ? ` — verified ${since}` : ''}.
          </div>
        </div>
      </>,
      { bg: 'rgba(29,155,240,0.06)', border: 'rgba(29,155,240,0.22)' },
    );
  }

  if (state === 'pending') {
    return shell(
      <>
        <Clock size={variant === 'banner' ? 22 : 28} color="var(--teal)" style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontWeight: 700, color: 'var(--gd)', fontSize: '0.95rem', marginBottom: 2 }}>
            Verification under review
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--sl)' }}>
            We've received your request and will let you know shortly.
          </div>
        </div>
        <span className="tag tag-yl" style={{ fontSize: '0.7rem' }}>Pending</span>
      </>,
      { bg: 'rgba(26,184,160,0.06)', border: 'rgba(26,184,160,0.2)' },
    );
  }

  // 'none' and 'rejected' share the apply pitch; a previously declined
  // application just gets an extra line rather than a dead end.
  return shell(
    <>
      <BadgeCheck size={variant === 'banner' ? 24 : 30} color="#1d9bf0" style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontWeight: 700, color: 'var(--gd)', fontSize: '0.95rem', marginBottom: 2 }}>
          Get the blue tick
        </div>
        <div style={{ fontSize: '0.8rem', color: 'var(--sl)' }}>
          A verified badge next to your name on your profile, in search and on every expert card.
          {isFree
            ? ` Free for the first ${FREE_VERIFICATION_LIMIT} experts${spotsLeft !== null ? ` — ${spotsLeft} spot${spotsLeft === 1 ? '' : 's'} left` : ''}.`
            : ` The free spots are gone — verification is now ${VERIFICATION_FEE_LABEL}, and we'll be in touch about payment.`}
        </div>
        {state === 'rejected' && (
          <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 6 }}>
            Your last request wasn't approved. You're welcome to apply again.
          </div>
        )}
      </div>
      <button
        className="btn btn-gr"
        style={{ padding: '10px 20px', flexShrink: 0 }}
        onClick={handleApply}
        disabled={submitting}
      >
        {submitting ? 'Sending…' : 'Apply for verification'}
      </button>
    </>,
    { bg: 'rgba(29,155,240,0.05)', border: 'rgba(29,155,240,0.18)' },
  );
}

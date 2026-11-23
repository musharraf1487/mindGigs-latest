/**
 * The buying side of the dashboard — the sections shown when an account is in
 * client mode. Extracted out of the old standalone ClientDashboard, whose shell
 * (sidebar, topbar, nav) is now owned by dashboards/Dashboard.jsx so a single
 * account can flip between buying and selling without changing screens.
 *
 * Referrals/Earnings used to live here too; they're now one shared
 * dashboards/sections/Affiliate.jsx rendered in both modes, since a user has
 * exactly one referral identity.
 */
import React, { useState, useEffect } from 'react';

import { User, Star, AlertTriangle, CheckCircle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { getClientPurchases } from '../../../services/purchaseService';
import { getClientBookings } from '../../../services/bookingService';
import { getClientSubscriptions } from '../../../services/subscriptionService';
import { getBuyerInstallmentPlans, nextInstallment, PLAN_STATUS_LABEL } from '../../../services/installmentService';
import { isSessionJoinable } from '../../../services/availabilityService';
import { initiatePayment } from '../../../services/stripeService';
import { describeBookingTime, getUserTimezone } from '../../../utils/timezone';
import { submitReview } from '../../../services/reviewService';
import { formatOfferPrice } from '../../../utils/price';
import { formatCents, formatGrouped } from '../../../utils/currency';
import { formatDueDate } from '../../../utils/installments';
import { ChangeEmailModal } from '../../common/ChangeEmailModal';
import { BookDownloadModal } from '../../common/BookDownloadModal';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../../config/firebase';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';

const STATUS_COLORS = {
    upcoming: { bg: 'rgba(191,201,209,0.1)', color: '#1ab8a0' },
    completed: { bg: 'rgba(255,178,122,0.12)', color: 'var(--gb)' },
    cancelled: { bg: 'rgba(232,68,68,0.08)', color: 'var(--rd)' },
    active: { bg: 'rgba(255,178,122,0.12)', color: 'var(--gb)' },
};

function StatusBadge({ status }) {
    const s = STATUS_COLORS[status] || STATUS_COLORS.completed;
    return (
        <span
            style={{
                background: s.bg,
                color: s.color,
                borderRadius: 20,
                padding: '3px 10px',
                fontSize: '.7rem',
                fontFamily: 'var(--fu)',
                fontWeight: 700,
                textTransform: 'capitalize',
            }}
        >
            {status}
        </span>
    );
}

/**
 * A booking's date+time as the person looking at it reads them.
 *
 * Bookings store the EXPERT's wall clock plus the zone it's written in, so a
 * buyer in another country was reading the expert's clock face unconverted —
 * a London client shown "10:00 AM" for a session that starts at 06:00 for them.
 *
 * Legacy rows carry a freeform date and no zone, so there is no instant to
 * convert; those show what was written rather than an invented time.
 */
function bookingWhen(b, viewerZone) {
    const d = describeBookingTime(b, viewerZone);
    if (!d.converted) return b.date && b.time ? `${b.date}, ${b.time}` : (b.date || '—');
    return `${d.date}, ${d.time} ${d.label}`;
}

function StatCard({ label, val, ch, color }) {
    const chColor =
        color === 'gr' ? 'var(--gl)' : color === 'tl' ? 'var(--teal)' : 'var(--gb)';
    return (
        <div className="stat-card">
            <div className="stat-label">{label}</div>
            <div className="stat-val">{val}</div>
            <div className="stat-change" style={{ color: chColor }}>
                {ch}
            </div>
        </div>
    );
}

import { ProfIcon } from '../../common/ProfIcon';
import { AutoTextarea } from '../../common/AutoTextarea';

/* ── SECTIONS ── */

export function ClientOverview({ nav, realBookings, totalSpent }) {
    const viewerZone = getUserTimezone();
    // A booking whose checkout was abandoned still sits here as `pending`, and
    // counting it as an upcoming session told the buyer they had a seat that
    // was never actually bought. Confirmed (or free) is what "upcoming" means;
    // the unpaid ones are surfaced separately, with the way to fix them.
    const upcoming = realBookings.filter(b => b.status === 'confirmed');
    const awaitingPayment = realBookings.filter(
        b => b.status === 'pending' && b.status !== 'cancelled' &&
            (b.paymentStatus === 'unpaid' || b.paymentStatus === 'failed' || !b.paymentStatus)
    );
    const completed = realBookings.filter(b => b.status === 'completed').length;

    const stats = [
        { label: 'Sessions Booked', val: String(realBookings.length), ch: 'All time', color: 'gr' },
        { label: 'Upcoming Sessions', val: String(upcoming.length), ch: 'Paid & confirmed', color: 'tl' },
        { label: 'Completed Sessions', val: String(completed), ch: 'Successfully done', color: 'gd' },
        { label: 'Total Spent', val: formatGrouped(totalSpent), ch: 'Lifetime value', color: 'gr' },
    ];

    return (
        <div>
            <div className="grid-4" style={{ gap: 16, marginBottom: 28 }}>
                {stats.map((s) => (
                    <StatCard key={s.label} {...s} />
                ))}
            </div>

            {/* Told once, at the top, rather than left for the buyer to infer
                from a status tag further down — an unfinished checkout is the
                one thing on this page they need to act on. */}
            {awaitingPayment.length > 0 && (
                <div
                    className="card"
                    style={{ padding: '16px 20px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.22)' }}
                >
                    <AlertTriangle size={20} color="#f59e0b" style={{ flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '.85rem', color: 'var(--gd)' }}>
                            {awaitingPayment.length === 1
                                ? '1 session is waiting for payment'
                                : `${awaitingPayment.length} sessions are waiting for payment`}
                        </div>
                        <div style={{ fontSize: '.78rem', color: 'var(--mu)', marginTop: 2 }}>
                            These aren’t booked until payment is complete — your slot isn’t held.
                        </div>
                    </div>
                    <button
                        className="btn btn-gr btn-sm"
                        style={{ flexShrink: 0 }}
                        onClick={() => document.getElementById('client-bookings')?.scrollIntoView({ behavior: 'smooth' })}
                    >
                        Review &amp; pay
                    </button>
                </div>
            )}

            <div className="card" style={{ padding: 24 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ProfIcon icon="calendar" size={16} /> Upcoming Sessions
                </div>
                {upcoming.length > 0 ? upcoming.slice(0, 5).map((b, i) => (
                    <div key={b.id || i} style={{ padding: '12px 0', borderBottom: i < upcoming.slice(0,5).length - 1 ? '1px solid rgba(255,155,81,0.06)' : 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div>
                            <div style={{ fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '.85rem', color: 'var(--gd)', marginBottom: 3 }}>{b.expertName || b.expert}</div>
                            <div style={{ fontSize: '.75rem', color: 'var(--mu)' }}>{b.sessionTitle || b.type}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '.75rem', fontFamily: 'var(--fu)', fontWeight: 600, color: 'var(--gb)' }}>{bookingWhen(b, viewerZone)}</div>
                            <StatusBadge status={b.status === 'confirmed' ? 'upcoming' : b.status} />
                        </div>
                    </div>
                )) : (
                    <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mu)', fontSize: '.85rem' }}>
                        <div style={{ fontSize: '2.5rem', marginBottom: 10 }}>📅</div>
                        <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>No upcoming sessions</div>
                        <p style={{ fontSize: '.85rem', marginBottom: 20 }}>Browse experts and book your first session.</p>
                        <button className="btn btn-gr btn-sm" onClick={() => nav('experts')}>Find an Expert →</button>
                    </div>
                )}
                {upcoming.length > 0 && (
                    <button className="btn btn-gh btn-sm" style={{ marginTop: 16, width: '100%' }} onClick={() => nav('experts')}>Book New Session →</button>
                )}
            </div>
        </div>
    );
}

export function ClientBookings({ nav, notify, realBookings, onCancelBooking, currentUser }) {
    const allBookings = realBookings;
    const [cancelTarget, setCancelTarget] = React.useState(null);
    const [now, setNow] = React.useState(Date.now());

    React.useEffect(() => {
        const iv = setInterval(() => setNow(Date.now()), 60_000);
        return () => clearInterval(iv);
    }, []);
    const [reviewTarget, setReviewTarget] = React.useState(null);
    const [reviewRating, setReviewRating] = React.useState(5);
    const [reviewText, setReviewText] = React.useState('');
    const [reviewSubmitting, setReviewSubmitting] = React.useState(false);
    const [reviewedBookings, setReviewedBookings] = React.useState(new Set());

    const handleSubmitReview = async (e) => {
        e.preventDefault();
        if (!reviewText.trim()) return notify('Please write a review.', 'warn');
        setReviewSubmitting(true);
        try {
            await submitReview({
                expertId: reviewTarget.expertId || reviewTarget.expert || '',
                clientId: currentUser?.uid || 'mock',
                clientName: currentUser?.displayName || 'Client',
                bookingId: reviewTarget.id || '',
                rating: reviewRating,
                text: reviewText.trim(),
            });
            setReviewedBookings(prev => new Set([...prev, reviewTarget.id || reviewTarget.expert]));
            notify('Review submitted successfully!', 'success');
            setReviewTarget(null);
            setReviewText('');
            setReviewRating(5);
        } catch (err) {
            console.error(err);
            notify('Failed to submit review. Please try again.', 'error');
        } finally {
            setReviewSubmitting(false);
        }
    };

    const alreadyReviewed = (b) => reviewedBookings.has(b.id || b.expert);

    const getExpert = (b) => b.expertName || b.expert || 'Expert';
    const getType = (b) => b.sessionTitle || b.type || '1:1 Session';

    const viewerZone = getUserTimezone();
    const getWhen = (b) => bookingWhen(b, viewerZone);
    const getStatus = (b) => {
        if (b.status === 'confirmed') return 'upcoming';
        return b.status || 'pending';
    };

    /* ── Payment state ────────────────────────────────────────────────────────
       Read from `paymentStatus` alone. It is written only by stripeWebhook and
       confirmFreeBooking once the money has actually arrived, which is exactly
       what this column is claiming — the old fallback of "status is completed,
       so call it paid" inferred payment from something that isn't payment. */
    const PAYMENT_LABELS = {
        paid: 'Paid',
        free: 'Free session',
        pending_bank_transfer: 'Awaiting bank transfer',
        failed: 'Payment failed',
        unpaid: 'Not paid yet',
    };
    const isPaid = (b) => b.paymentStatus === 'paid' || b.paymentStatus === 'free';
    // A prepaid consultation was charged in the product checkout, then scheduled
    // here free — show it as "Paid", not "Free session".
    const paymentLabel = (b) => (b.prepaid ? 'Paid' : (PAYMENT_LABELS[b.paymentStatus] || PAYMENT_LABELS.unpaid));
    // A booking the buyer can still settle: nothing has been taken, nothing is
    // in flight, and it hasn't been cancelled out from under them.
    const isPayable = (b) =>
        !!b.id &&
        b.status !== 'cancelled' &&
        (b.paymentStatus === 'unpaid' || b.paymentStatus === 'failed' || !b.paymentStatus);

    const [payingId, setPayingId] = React.useState(null);

    const handlePay = async (b) => {
        setPayingId(b.id);
        try {
            // Sends the buyer back to Stripe for the booking they already have.
            // createCheckoutSession re-checks that it isn't already paid and
            // re-takes the slot before charging — the time went back on offer
            // when the first checkout was abandoned.
            await initiatePayment(b.id, b.price ?? 0, b.clientEmail || currentUser?.email || '');
            // On success the browser is redirected to Stripe; nothing to do.
        } catch (err) {
            notify(err?.message || 'Could not start the payment. Please try again.', 'error');
            setPayingId(null);
        }
    };

    return (
        <div>
            {/* Review Modal */}
            {reviewTarget && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
                    onClick={e => e.target === e.currentTarget && setReviewTarget(null)}>
                    <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 460, padding: '32px 28px', boxShadow: '0 24px 60px rgba(0,0,0,0.18)' }}>
                        <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>Leave a Review</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 20 }}>
                            {reviewTarget.expertName || reviewTarget.expert} · {reviewTarget.sessionTitle || reviewTarget.type}
                        </div>
                        <form onSubmit={handleSubmitReview}>
                            <div style={{ marginBottom: 20 }}>
                                <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 10 }}>Your Rating</div>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    {[1, 2, 3, 4, 5].map(star => (
                                        <button key={star} type="button" onClick={() => setReviewRating(star)}
                                            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '2rem', padding: '0 2px', transition: 'transform 0.1s', lineHeight: 1 }}
                                            onMouseOver={e => e.currentTarget.style.transform = 'scale(1.2)'}
                                            onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}>
                                            <span style={{ color: star <= reviewRating ? '#f59e0b' : '#d1d5db' }}>★</span>
                                        </button>
                                    ))}
                                    <span style={{ marginLeft: 8, fontSize: '0.85rem', color: 'var(--mu)' }}>
                                        {['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'][reviewRating]}
                                    </span>
                                </div>
                            </div>
                            <div style={{ marginBottom: 24 }}>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Your Review</label>
                                <AutoTextarea
                                    className="input" rows={4}
                                    value={reviewText} onChange={e => setReviewText(e.target.value)}
                                    placeholder="Share your experience with this expert..."
                                    style={{ width: '100%', resize: 'vertical', minHeight: 100 }}
                                    required
                                />
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <button type="button" className="btn btn-gh" style={{ flex: 1 }} onClick={() => setReviewTarget(null)}>Cancel</button>
                                <button type="submit" className="btn btn-gr" style={{ flex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} disabled={reviewSubmitting}>
                                    {reviewSubmitting ? 'Submitting...' : <><Star size={14} /> Submit Review</>}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Cancel Confirmation Modal */}
            {cancelTarget && (

                <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
                    onClick={e => e.target === e.currentTarget && setCancelTarget(null)}>
                    <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 400, padding: '32px 28px', boxShadow: '0 24px 60px rgba(0,0,0,0.18)', textAlign: 'center' }}>
                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><AlertTriangle size={48} color="#e84444" /></div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 8 }}>Cancel Booking?</div>
                        <p style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 6 }}>You are about to cancel your session with:</p>
                        <div style={{ fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>{getExpert(cancelTarget)}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--sl)', marginBottom: 20 }}>{getWhen(cancelTarget)} · {getType(cancelTarget)}</div>
                        <p style={{ fontSize: '0.8rem', color: 'var(--mu)', marginBottom: 24, padding: '10px 14px', background: 'rgba(232,68,68,0.05)', borderRadius: 8, border: '1px solid rgba(232,68,68,0.12)' }}>
                            This action cannot be undone.
                        </p>
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button className="btn btn-gh" style={{ flex: 1 }} onClick={() => setCancelTarget(null)}>Keep It</button>
                            <button style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.08)', color: '#e84444', fontWeight: 700, cursor: 'pointer' }}
                                onClick={() => { onCancelBooking(cancelTarget); setCancelTarget(null); }}>
                                Yes, Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="table-wrap">
                <div className="table-scroll">
                  <table className="table">
                      <thead>
                          <tr>
                              <th>Expert</th>
                              <th>Session Type</th>
                              <th>Date & Time</th>
                              <th>Status</th>
                              <th>Payment</th>
                              <th>Actions</th>
                          </tr>
                      </thead>
                      <tbody>
                          {allBookings.map((b, i) => (
                              <tr key={b.id || i}>
                                  <td>
                                      <span style={{ fontFamily: 'var(--fu)', fontWeight: 600, color: 'var(--gd)' }}>
                                          {getExpert(b)}
                                      </span>
                                  </td>
                                  <td>{getType(b)}</td>
                                  <td style={{ fontFamily: 'var(--fu)', fontSize: '.82rem' }}>{getWhen(b)}</td>
                                  <td>
                                      <StatusBadge status={getStatus(b)} />
                                  </td>
                                  <td>
                                      <span className={`tag ${isPaid(b) ? 'tag-gr' : b.paymentStatus === 'failed' ? 'tag-rd' : 'tag-yl'}`} style={{ fontSize: '0.65rem' }}>
                                          {paymentLabel(b)}
                                      </span>
                                      {Number(b.discountAmount) > 0 && (
                                          <div style={{ fontSize: '0.64rem', color: 'var(--teal)', marginTop: 4 }}>
                                              −{formatCents(Number(b.discountAmount), b.currency)} off{b.couponCode ? ` · ${b.couponCode}` : ''}
                                          </div>
                                      )}
                                      {isPayable(b) && (
                                          <div style={{ fontSize: '0.68rem', color: 'var(--mu)', marginTop: 4, maxWidth: 190, lineHeight: 1.4 }}>
                                              {b.paymentStatus === 'failed'
                                                  ? 'Your payment didn’t go through. This session isn’t booked until it does.'
                                                  : 'Your payment isn’t complete, so this session isn’t booked yet.'}
                                          </div>
                                      )}
                                  </td>
                                  <td>
                                      {(b.status === 'upcoming' || b.status === 'confirmed' || b.status === 'pending') ? (
                                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                              {/* The buyer's way out of an abandoned checkout. Without
                                                  it the only route back was to find the expert again
                                                  and re-book a slot they already hold a booking for. */}
                                              {isPayable(b) && (
                                                  <button
                                                      className="btn btn-gr btn-sm"
                                                      style={{ fontSize: '.7rem', fontWeight: 700 }}
                                                      onClick={() => handlePay(b)}
                                                      disabled={payingId === b.id}
                                                  >
                                                      {payingId === b.id ? 'Opening…' : b.paymentStatus === 'failed' ? 'Try payment again' : 'Pay now'}
                                                  </button>
                                              )}
                                              {isSessionJoinable(b, now) && b.meetingUrl && (
                                                  <a href={b.meetingUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
                                                      <button
                                                          className="btn btn-sm"
                                                          style={{ fontSize: '.7rem', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: 'var(--rsm)', fontWeight: 700 }}
                                                      >
                                                          Join Google Meet
                                                      </button>
                                                  </a>
                                              )}
                                              <button
                                                  className="btn btn-sm"
                                                  style={{
                                                      fontSize: '.7rem',
                                                      background: 'var(--rd-lt)',
                                                      color: 'var(--rd)',
                                                      borderRadius: 'var(--rsm)',
                                                  }}
                                                  onClick={() => setCancelTarget(b)}
                                              >
                                                  Cancel
                                              </button>
                                          </div>
                                      ) : b.status === 'completed' ? (
                                          alreadyReviewed(b) ? (
                                              <span style={{ fontSize: '.72rem', color: 'var(--teal)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}><CheckCircle size={12} /> Reviewed</span>
                                          ) : (
                                          <button
                                              className="btn btn-gh btn-sm"
                                              style={{ fontSize: '.7rem', display: 'flex', alignItems: 'center', gap: 4 }}
                                              onClick={() => { setReviewTarget(b); setReviewRating(5); setReviewText(''); }}
                                          >
                                              <Star size={12} /> Leave Review
                                          </button>
                                          )
                                      ) : (
                                          <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>—</span>
                                      )}
                                  </td>
                              </tr>
                          ))}
                      </tbody>
                  </table>
                </div>
            </div>
        </div>
    );
}

/* Maps a stored subscription doc (price in cents) to the shape the card renders. */
function mapSubscription(sub) {
    const created = sub.createdAt ? new Date(sub.createdAt) : null;
    const renewal = created ? new Date(created) : null;
    if (renewal) renewal.setMonth(renewal.getMonth() + 1);
    const monthly = (sub.price || 0) / 100;
    return {
        ...sub,
        plan: sub.itemTitle || 'Subscription',
        expert: sub.expertName || 'Expert',
        since: created ? created.toLocaleDateString() : '—',
        renewal: renewal ? renewal.toLocaleDateString() : '—',
        price: `${monthly % 1 === 0 ? monthly : monthly.toFixed(2)}/mo`,
        status: sub.status || 'active',
    };
}

export function ClientPurchases({ notify, nav }) {
    const { currentUser } = useAuth();
    const [purchases, setPurchases] = useState([]);
    // The buyer's own bookings, used only to tell which consultation purchases
    // have already been scheduled (matched on expert + title).
    const [bookings, setBookings] = useState([]);
    const [bookingBusy, setBookingBusy] = useState(null);
    const [subs, setSubs] = React.useState([]);
    // Payment plans on custom offerings. Listed first below, because unlike a
    // finished purchase these carry a date the buyer needs to know about.
    const [plans, setPlans] = useState([]);
    const [loading, setLoading] = useState(true);
    const [cancelTarget, setCancelTarget] = React.useState(null);
    const [bookDownload, setBookDownload] = useState(null);

    useEffect(() => {
        async function fetchOwned() {
            if (!currentUser?.uid) {
                setLoading(false);
                return;
            }
            try {
                const [purchaseData, subData, planData, bookingData] = await Promise.all([
                    getClientPurchases(currentUser.uid),
                    getClientSubscriptions(currentUser.uid),
                    getBuyerInstallmentPlans(currentUser.uid),
                    getClientBookings(currentUser.uid).catch(() => []),
                ]);
                setPurchases(purchaseData);
                setSubs(subData.map(mapSubscription));
                setPlans(planData);
                setBookings(bookingData);
            } catch (err) {
                console.error('Failed to fetch purchases/subscriptions:', err);
            } finally {
                setLoading(false);
            }
        }
        fetchOwned();
    }, [currentUser]);

    const handleConfirmCancel = () => {
        setSubs(prev => prev.filter(s => s !== cancelTarget));
        notify('Subscription cancelled.');
        setCancelTarget(null);
    };

    // A consultation purchase counts as scheduled once a non-cancelled booking
    // with the same expert and title exists. Matching on those two rather than a
    // stored id keeps it working for bookings made before this field existed.
    const consultationScheduled = (p) =>
        bookings.some((b) =>
            b.status !== 'cancelled' &&
            String(b.expertId) === String(p.expertId) &&
            String(b.sessionTitle || '') === String(p.itemTitle || '')
        );

    // Open the calendar to schedule a consultation the buyer already paid for —
    // no second charge (BookingFlow's prepaid path). Fetch the expert so the
    // booking screen has their name/email even if the expert list hasn't loaded.
    const handleBookConsultation = async (p) => {
        setBookingBusy(p.id);
        let expert = null;
        try {
            const snap = await getDoc(doc(db, 'users', p.expertId));
            if (snap.exists()) {
                const d = snap.data();
                expert = { id: snap.id, uid: snap.id, name: d.name || 'Expert', email: d.email || '', handle: d.handle || null };
            }
        } catch (err) {
            console.error('Failed to load expert for consultation booking:', err);
        }
        setBookingBusy(null);
        nav('booking', {
            expertId: p.expertId,
            expert: expert || { id: p.expertId, uid: p.expertId, name: 'Expert' },
            session: { title: p.itemTitle, duration: 'Flexible', prepaid: true, price: p.price || 0, currency: p.currency },
        });
    };

    const isEmpty = purchases.length === 0 && subs.length === 0 && plans.length === 0;

    return (
        <div>
            {bookDownload && (
                <BookDownloadModal
                    bookRef={bookDownload.ref}
                    title={bookDownload.title}
                    nav={nav}
                    onClose={() => setBookDownload(null)}
                />
            )}
            {/* Cancel Confirmation Modal */}
            {cancelTarget && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
                    onClick={e => e.target === e.currentTarget && setCancelTarget(null)}>
                    <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 400, padding: '32px 28px', boxShadow: '0 24px 60px rgba(0,0,0,0.18)', textAlign: 'center' }}>
                        <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>⚠️</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 8 }}>Cancel Subscription?</div>
                        <div style={{ fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>{cancelTarget.plan}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--sl)', marginBottom: 16 }}>by {cancelTarget.expert} · {formatOfferPrice(cancelTarget.price, cancelTarget.currency)}</div>
                        <p style={{ fontSize: '0.8rem', color: 'var(--mu)', marginBottom: 24, padding: '10px 14px', background: 'rgba(232,68,68,0.05)', borderRadius: 8, border: '1px solid rgba(232,68,68,0.12)' }}>
                            You will lose access at the end of your billing period.
                        </p>
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button className="btn btn-gh" style={{ flex: 1 }} onClick={() => setCancelTarget(null)}>Keep It</button>
                            <button style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.08)', color: '#e84444', fontWeight: 700, cursor: 'pointer' }}
                                onClick={handleConfirmCancel}>
                                Yes, Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div style={{ marginBottom: 20 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', fontSize: '1.05rem' }}>My Purchases</div>
                <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginTop: 3 }}>Digital products and subscriptions you own</div>
            </div>

            {!isEmpty ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {/* Payment plans — first, because they're the only rows here
                        with something still to happen. A buyer needs to know what
                        is due and when far more than they need to re-read what
                        they already own. */}
                    {plans.map((plan) => {
                        const due = nextInstallment(plan);
                        const behind = plan.status === 'late' || plan.status === 'defaulted';
                        return (
                            <div key={plan.id} className="card" style={{ padding: 24, borderLeft: `3px solid ${behind ? 'var(--rd)' : 'var(--teal)'}` }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)', marginBottom: 4 }}>{plan.offeringTitle}</div>
                                        <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginBottom: 12 }}>by {plan.expertName || 'Expert'} · payment plan</div>
                                        <div style={{ fontSize: '.78rem', color: 'var(--sl)' }}>
                                            {formatCents(plan.paidCents || 0, plan.currency)} of {formatCents(plan.totalCents || 0, plan.currency)} paid
                                            {' · '}
                                            {plan.paidCount || 0} of {plan.count} payments
                                        </div>
                                        {due && (
                                            <div style={{ fontSize: '.78rem', color: behind ? 'var(--rd)' : 'var(--mu)', marginTop: 6 }}>
                                                Next: {formatCents(due.amountCents, plan.currency)} on {formatDueDate(due.dueAt)}
                                                {behind && ' — this payment did not go through'}
                                            </div>
                                        )}
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.2rem', color: 'var(--gd)', marginBottom: 8 }}>
                                            {formatCents(plan.perPaymentCents || 0, plan.currency)}<span style={{ fontSize: '.72rem', fontWeight: 600, color: 'var(--mu)' }}>/month</span>
                                        </div>
                                        <span className={`tag ${plan.status === 'completed' ? 'tag-gr' : behind ? 'tag-rd' : 'tag-yl'}`} style={{ fontSize: '0.65rem' }}>
                                            {PLAN_STATUS_LABEL[plan.status] || plan.status}
                                        </span>
                                    </div>
                                </div>
                                {/* A progress bar reads faster than the numbers above it. */}
                                <div style={{ height: 6, background: 'rgba(0,0,0,0.06)', borderRadius: 100, overflow: 'hidden', marginTop: 16 }}>
                                    <div style={{
                                        height: '100%', borderRadius: 100,
                                        width: `${Math.min(100, Math.round(((plan.paidCents || 0) / (plan.totalCents || 1)) * 100))}%`,
                                        background: behind ? 'var(--rd)' : 'var(--teal)',
                                    }} />
                                </div>
                                {behind && (
                                    <div style={{ fontSize: '.75rem', color: 'var(--mu)', marginTop: 10, lineHeight: 1.5 }}>
                                        We'll retry automatically over the next few days. Updating your card with your bank usually fixes it — or contact support@mindgigs.com.
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {/* Subscriptions */}
                    {subs.map((s, i) => (
                        <div key={`sub-${i}`} className="card" style={{ padding: 24, borderLeft: '3px solid var(--gb)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
                                <div>
                                    <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)', marginBottom: 4 }}>{s.plan}</div>
                                    <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginBottom: 12 }}>by {s.expert}</div>
                                    <div style={{ display: 'flex', gap: 20, fontSize: '.78rem', color: 'var(--sl)' }}>
                                        <span>📅 Since {s.since}</span>
                                        <span>🔄 Renews {s.renewal}</span>
                                    </div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.3rem', color: 'var(--gd)', marginBottom: 8 }}>{formatOfferPrice(s.price, s.currency)}</div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <StatusBadge status={s.status} />
                                        <button
                                            style={{ padding: '4px 12px', borderRadius: 20, border: '1.5px solid var(--rd)', background: 'transparent', color: 'var(--rd)', fontSize: '.7rem', fontFamily: 'var(--fu)', fontWeight: 600, cursor: 'pointer' }}
                                            onClick={() => setCancelTarget(s)}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}

                    {/* Purchases */}
                    {purchases.map((p) => (
                        <div key={p.id} className="card" style={{ padding: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                            <div>
                                <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', fontSize: '0.92rem' }}>{p.itemTitle}</div>
                                <div style={{ fontSize: '.78rem', color: 'var(--mu)', marginTop: 4 }}>
                                    {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ''} · {formatCents(p.price || 0, p.currency)}
                                </div>
                                {Number(p.discountAmount) > 0 && (
                                    <div style={{ fontSize: '.72rem', color: 'var(--teal)', marginTop: 2 }}>
                                        −{formatCents(Number(p.discountAmount), p.currency)} off{p.couponCode ? ` · ${p.couponCode}` : ''}
                                    </div>
                                )}
                            </div>
                            {p.consultation ? (
                                // A paid consultation — the buyer schedules the call
                                // from here until a matching booking exists.
                                consultationScheduled(p) ? (
                                    <span className="tag tag-gr" style={{ fontSize: '.7rem', padding: '5px 12px' }}>✓ Call scheduled</span>
                                ) : (
                                    <button className="btn btn-gr btn-sm" disabled={bookingBusy === p.id} onClick={() => handleBookConsultation(p)}>
                                        {bookingBusy === p.id ? 'Opening…' : 'Book your call →'}
                                    </button>
                                )
                            ) : p.bookRef ? (
                                // A book hosted here has no link to follow — the
                                // download is minted per request, after the purchase
                                // is re-checked server-side.
                                <button className="btn btn-gr btn-sm" onClick={() => setBookDownload({ ref: p.bookRef, title: p.itemTitle })}>
                                    Download →
                                </button>
                            ) : p.deliveryLink ? (
                                <a href={p.deliveryLink} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
                                    <button className="btn btn-gr btn-sm">Download →</button>
                                </a>
                            ) : (
                                <span style={{ fontSize: '.75rem', color: 'var(--mu)' }}>Check your email for access</span>
                            )}
                        </div>
                    ))}
                </div>
            ) : !loading ? (
                <div className="card" style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--mu)' }}>
                    <div style={{ fontSize: '2.5rem', marginBottom: 10 }}>📦</div>
                    <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>No purchases yet</div>
                    <p style={{ fontSize: '.85rem', marginBottom: 20 }}>Digital products and subscriptions from experts will appear here.</p>
                    <button className="btn btn-gr btn-sm" onClick={() => nav('experts')}>Explore Experts →</button>
                </div>
            ) : null}
        </div>
    );
}

export function ClientSettings({ notify, user }) {
    const { currentUser, refreshUserData } = useAuth();
    const [name, setName] = useState(user?.name || '');
    const [phone, setPhone] = useState(user?.phone || '');
    const [location, setLocation] = useState(user?.location || '');
    const [saving, setSaving] = useState(false);

    const [currPass, setCurrPass] = useState('');
    const [newPass, setNewPass] = useState('');
    const [confirmPass, setConfirmPass] = useState('');
    const [passLoading, setPassLoading] = useState(false);
    const [showEmailModal, setShowEmailModal] = useState(false);

    useEffect(() => {
        setName(user?.name || '');
        setPhone(user?.phone || '');
        setLocation(user?.location || '');
    }, [user]);

    const handleSaveProfile = async () => {
        if (!currentUser) return notify('Not authenticated.', 'error');
        setSaving(true);
        try {
            await updateDoc(doc(db, 'users', currentUser.uid), {
                name: name.trim(),
                phone: phone.trim() || null,
                location: location.trim() || null,
            });
            // Deliberately not awaited inside the try — the write has already
            // succeeded, so a failed context refresh must not be reported as a
            // failed save.
            refreshUserData();
            notify('Profile updated successfully!', 'success');
        } catch (err) {
            notify('Failed to update profile: ' + (err.message || 'Unknown error'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handlePasswordChange = async () => {
        if (!currPass || !newPass || !confirmPass) return notify('Please fill in all password fields.', 'warn');
        if (newPass !== confirmPass) return notify('New passwords do not match.', 'error');
        if (newPass.length < 6) return notify('Password must be at least 6 characters.', 'error');
        setPassLoading(true);
        try {
            const credential = EmailAuthProvider.credential(currentUser.email, currPass);
            await reauthenticateWithCredential(currentUser, credential);
            await updatePassword(currentUser, newPass);
            notify('Password updated successfully!', 'success');
            setCurrPass(''); setNewPass(''); setConfirmPass('');
        } catch (err) {
            notify(err.message?.replace('Firebase: ', '') || 'Failed to update password.', 'error');
        } finally {
            setPassLoading(false);
        }
    };

    return (
        <div style={{ maxWidth: 560 }}>
            {showEmailModal && (
                <ChangeEmailModal onClose={() => setShowEmailModal(false)} notify={notify} />
            )}

            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', fontSize: '1.05rem', marginBottom: 24 }}>
                Account Settings
            </div>

            <div className="card" style={{ padding: 28, marginBottom: 20 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 600, color: 'var(--gd)', marginBottom: 20, fontSize: '.9rem' }}>
                    Profile Information
                </div>
                <div className="field">
                    <label className="label">Full Name</label>
                    <input className="input" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
                </div>
                {/* Read-only here on purpose: the email is an Auth credential,
                    not a profile field, so it can't ride along with Save
                    Changes — it needs reauthentication and a confirmation link
                    to the new address. Same flow the expert Settings uses. */}
                <div className="field">
                    <label className="label">Email Address</label>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input className="input" type="email" value={currentUser?.email || user?.email || ''} disabled style={{ flex: 1, minWidth: 180, opacity: 0.6, cursor: 'not-allowed' }} />
                        <button type="button" className="btn btn-gh" style={{ flexShrink: 0 }} onClick={() => setShowEmailModal(true)}>
                            Change
                        </button>
                    </div>
                </div>
                <div className="field">
                    <label className="label">Phone Number</label>
                    <input className="input" type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 (555) 000-0000" />
                </div>
                <div className="field">
                    <label className="label">Location</label>
                    <input className="input" type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="New York, USA" />
                </div>
                <button className="btn btn-gr" disabled={saving} onClick={handleSaveProfile}>
                    {saving ? 'Saving...' : 'Save Changes'}
                </button>
            </div>

            {/* The referral code used to be repeated here. It has one home now —
                the Referrals & Affiliate section, where the link, the code and
                what they earned all sit together — so Settings stays about the
                account itself. */}

            <div className="card" style={{ padding: 28 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 600, color: 'var(--gd)', marginBottom: 20, fontSize: '.9rem' }}>
                    Change Password
                </div>
                <div className="field">
                    <label className="label">Current Password</label>
                    <input className="input" type="password" value={currPass} onChange={(e) => setCurrPass(e.target.value)} placeholder="••••••••" />
                </div>
                <div className="field">
                    <label className="label">New Password</label>
                    <input className="input" type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="••••••••" />
                </div>
                <div className="field">
                    <label className="label">Confirm New Password</label>
                    <input className="input" type="password" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} placeholder="••••••••" />
                </div>
                <button className="btn btn-gh" disabled={passLoading} onClick={handlePasswordChange}>
                    {passLoading ? 'Updating...' : 'Update Password'}
                </button>
            </div>
        </div>
    );
}

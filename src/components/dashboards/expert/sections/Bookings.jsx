import React, { useState, useEffect } from 'react';
import { ProfIcon } from '../../../common/ProfIcon';
import { useAuth } from '../../../../context/AuthContext';
import { getExpertBookings, cancelBooking } from '../../../../services/bookingService';
import { getExpertPurchases } from '../../../../services/purchaseService';
import { isSessionJoinable } from '../../../../services/availabilityService';
import { describeBookingTime, getUserTimezone } from '../../../../utils/timezone';
import { formatCents } from '../../../../utils/currency';

export function Bookings({ user, expertData, notify }) {
  const { currentUser } = useAuth();
  // Start with empty state — real bookings load from Firestore
  const [bookings, setBookings] = useState([]);
  // Every one-off sale through mindGigs (books, digital products, consultations)
  // so the expert sees a payment log with status and any discount, alongside
  // their session bookings. See the fetch below.
  const [purchases, setPurchases] = useState([]);
  const [filter, setFilter] = useState('all');
  // Top-level view: session bookings vs one-off sales. Split into tabs so each
  // list gets the full height and the expert isn't scrolling past one table to
  // reach the other.
  const [tab, setTab] = useState('bookings');
  const [actionLoading, setActionLoading] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [now, setNow] = useState(Date.now());

  // Refresh "now" every minute so join-session window appears/disappears automatically
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(iv);
  }, []);

  // Fetch real bookings from Firestore
  useEffect(() => {
    if (!currentUser?.uid) return;

    let cancelled = false;
    getExpertBookings(currentUser.uid)
      .then((real) => {
        if (cancelled) return;
        setBookings(real);
      })
      .catch((err) => { console.error('Failed to fetch bookings:', err); });

    return () => { cancelled = true; };
  }, [currentUser?.uid]);

  // All one-off sales from the `purchases` collection (written by stripeWebhook /
  // confirmFreeSale) — books, digital products and consultations alike. Each row
  // is classified for display (see `purchaseType` below) rather than filtered
  // out, so the expert gets a full payment log with status and discount.
  useEffect(() => {
    if (!currentUser?.uid) return;
    let cancelled = false;
    getExpertPurchases(currentUser.uid)
      .then((rows) => {
        if (cancelled) return;
        setPurchases(rows);
      })
      .catch((err) => { console.error('Failed to fetch purchases:', err); });
    return () => { cancelled = true; };
  }, [currentUser?.uid]);

  // Titles of the expert's listed books, so a priced book sold as a product
  // (no bookRef) is still labelled a book in the sales log.
  const bookTitles = React.useMemo(() => new Set(
    (user?.booksList || expertData?.booksList || [])
      .map((b) => String(b?.title || '').trim().toLowerCase())
      .filter(Boolean)
  ), [user, expertData]);
  const purchaseType = (p) =>
    p.consultation ? 'Consultation'
      : (p.bookRef || bookTitles.has(String(p.itemTitle || '').trim().toLowerCase())) ? 'Book'
      : 'Product';
  // A consultation is scheduled once a non-cancelled booking shares its title.
  const consultationScheduled = (p) =>
    bookings.some((b) => b.status !== 'cancelled' && String(b.sessionTitle || '') === String(p.itemTitle || ''));

  const filteredBookings = filter === 'all'
    ? bookings
    : bookings.filter(b => b.status === filter);

  const handleCancel = async (booking) => {
    setActionLoading(booking.id || booking.client || 'cancel');
    try {
      if (booking.id && !booking.client) {
        // Real Firestore booking
        await cancelBooking(booking.id);
        setBookings(prev => prev.map(b =>
          b.id === booking.id ? { ...b, status: 'cancelled' } : b
        ));
        if (notify) notify('Booking cancelled successfully.');
      } else {
        // Mock booking — update locally
        setBookings(prev => prev.map(b =>
          (b === booking || b.client === booking.client) ? { ...b, status: 'cancelled' } : b
        ));
        if (notify) notify('Booking cancelled.');
      }
    } catch (err) {
      if (notify) notify('Failed to cancel booking.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // There is deliberately no "Confirm" action here.
  //
  // This section used to carry one, which wrote status:'confirmed' +
  // paymentStatus:'paid' straight to the booking. A client who abandoned Stripe
  // checkout left a pending booking, the expert pressed Confirm on it, and the
  // booking then read as PAID in both dashboards — feeding the earnings total
  // and the buyer's "Total Spent" with money that never arrived, with no
  // commission split, no Meet link and no slot promotion behind it.
  //
  // Whether a booking is paid is a fact about Stripe, not a decision the expert
  // makes: stripeWebhook sets it when the money lands, and firestore.rules now
  // refuses the write from anyone else. So the expert sees the payment state
  // and can cancel; that is all.

  // Helpers for both real & mock booking shapes
  const getClientName = (b) => b.clientName || b.client || 'Client';

  // The expert's own working clock. Normally that IS their browser zone, so
  // the stored strings display unchanged and only pick up a zone label. When
  // it isn't — an expert travelling, or one who set a booking timezone other
  // than where they physically are — describeBookingTime converts to where
  // they are now and the row names both, so they don't show up an hour out.
  const viewerZone = getUserTimezone();
  const getWhen = (b) => {
    const d = describeBookingTime(b, viewerZone);
    if (!d.converted) {
      // Legacy row: freeform date, no stored zone. Nothing to convert from, so
      // show what was written rather than inventing an instant.
      return { text: b.date && b.time ? `${b.date}, ${b.time}` : (b.date || '—'), note: null };
    }
    return {
      text: `${d.date}, ${d.time} ${d.label}`,
      note: d.matchesSource ? null : `${b.time} ${d.sourceLabel} in ${String(d.sourceZone).replace(/_/g, ' ')}`,
    };
  };
  const getType = (b) => b.sessionTitle || b.type || '1:1 Session';
  // Spelled out rather than echoing the raw field: "unpaid" next to a booking
  // sitting in the list reads as a dispute, where "Not paid yet" reads as what
  // it is — a checkout the client started and hasn't finished.
  const PAYMENT_LABELS = {
    paid: 'Paid',
    free: 'Free session',
    pending_bank_transfer: 'Awaiting bank transfer',
    failed: 'Payment failed',
    unpaid: 'Not paid yet',
  };
  // A prepaid consultation is stored paymentStatus:'free' (no charge happened at
  // booking time — it was taken in the product checkout), so label it "Paid"
  // rather than "Free session", which would read as unpaid.
  const getPaymentStatusLabel = (b) => (b.prepaid ? 'Paid' : (PAYMENT_LABELS[b.paymentStatus] || PAYMENT_LABELS.unpaid));
  const isPaid = (b) => b.paymentStatus === 'paid' || b.paymentStatus === 'free';
  // Discount only shows when a coupon actually reduced the charge.
  const discountOf = (b) => Number(b.discountAmount) > 0 ? Number(b.discountAmount) : 0;
  const getKey = (b, i) => b.id || `${b.client}-${i}`;
  const isActioning = (b) => actionLoading === (b.id || b.client || 'cancel');

  return (
    <>
      {/* ── Cancel Confirmation Modal ── */}
      {cancelTarget && (
        <div className="mg-modal" onClick={e => e.target === e.currentTarget && setCancelTarget(null)}>
          <div className="mg-modal-panel is-narrow" style={{ padding: '32px 28px', textAlign: 'center' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: 16 }}>⚠️</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 8 }}>Cancel Booking?</div>
            <p style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 6 }}>
              You are about to cancel the booking for:
            </p>
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>
              {getClientName(cancelTarget)}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--sl)', marginBottom: 24 }}>
              {getWhen(cancelTarget).text} · {getType(cancelTarget)}
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--mu)', marginBottom: 24, padding: '10px 14px', background: 'rgba(232,68,68,0.05)', borderRadius: 8, border: '1px solid rgba(232,68,68,0.12)' }}>
              This action cannot be undone. The client will need to re-book.
            </p>
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                className="btn btn-gh"
                style={{ flex: 1 }}
                onClick={() => setCancelTarget(null)}
              >Keep Booking</button>
              <button
                style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.08)', color: '#e84444', fontWeight: 700, cursor: 'pointer', transition: 'background 0.15s', fontSize: '0.88rem' }}
                onMouseOver={e => e.currentTarget.style.background = 'rgba(232,68,68,0.18)'}
                onMouseOut={e => e.currentTarget.style.background = 'rgba(232,68,68,0.08)'}
                onClick={() => { handleCancel(cancelTarget); setCancelTarget(null); }}
              >Yes, Cancel It</button>
            </div>
          </div>
        </div>
      )}
      <div style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '4px' }}>History</h2>
        <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Your client session bookings and book purchases.</p>
      </div>

      {/* Top-level view tabs — pick Bookings or Sales so only one list shows at
          a time. Sits above the status filters, which apply to bookings only. */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
        {[
          { key: 'bookings', label: 'Bookings', count: bookings.length },
          { key: 'sales', label: 'Sales', count: purchases.length },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '8px 4px', marginRight: 16, fontSize: '0.95rem',
              fontWeight: tab === t.key ? 700 : 600,
              color: tab === t.key ? 'var(--gd)' : 'var(--mu)',
              borderBottom: tab === t.key ? '2px solid var(--teal)' : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {t.label}
            <span style={{ marginLeft: 6, fontSize: '0.72rem', opacity: 0.7, fontWeight: 600 }}>({t.count})</span>
          </button>
        ))}
      </div>

      {tab === 'bookings' && (
      <>
      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', overflowX: 'auto', paddingBottom: '4px' }}>
        {['all', 'confirmed', 'pending', 'completed', 'cancelled'].map(status => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            className={`btn btn-sm ${filter === status ? 'btn-gr' : 'btn-gh'}`}
            style={{ textTransform: 'capitalize', whiteSpace: 'nowrap' }}
          >
            {status}
            {status !== 'all' && (
              <span style={{ marginLeft: 6, fontSize: '0.65rem', opacity: 0.7 }}>
                ({bookings.filter(b => b.status === status).length})
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        {filteredBookings.length > 0 ? (
          <div className="table-scroll">
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Client</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Contact</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Date & Time</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Type</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Status</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Payment</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBookings.map((booking, i) => (
                  <tr key={getKey(booking, i)} style={{ borderBottom: i === filteredBookings.length - 1 ? 'none' : '1px solid rgba(0,0,0,0.03)', opacity: isActioning(booking) ? 0.6 : 1, transition: 'opacity 0.2s' }}>
                    <td style={{ padding: '16px 20px', fontWeight: 600, color: 'var(--gd)', fontSize: '0.9rem' }}>{getClientName(booking)}</td>
                    <td style={{ padding: '16px 20px', fontSize: '0.82rem', color: 'var(--sl)' }}>
                      {booking.clientEmail && <div>{booking.clientEmail}</div>}
                      {booking.clientPhone && <div>{booking.clientPhone}</div>}
                      {!booking.clientEmail && !booking.clientPhone && '—'}
                    </td>
                    <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>
                      {getWhen(booking).text}
                      {getWhen(booking).note && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 2 }}>
                          {getWhen(booking).note}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>{getType(booking)}</td>
                    <td style={{ padding: '16px 20px' }}>
                      <span className={`tag tag-${booking.status === 'confirmed' ? 'gr' : booking.status === 'completed' ? 'tl' : booking.status === 'cancelled' ? 'rd' : 'yl'}`} style={{ fontSize: '0.7rem' }}>
                        {booking.status}
                      </span>
                    </td>
                    <td style={{ padding: '16px 20px' }}>
                      <span className={`tag ${isPaid(booking) ? 'tag-gr' : booking.paymentStatus === 'failed' ? 'tag-rd' : 'tag-yl'}`} style={{ fontSize: '0.7rem' }}>
                        {getPaymentStatusLabel(booking)}
                      </span>
                      {/* A coupon the buyer used at checkout — platform-funded, so
                          it never reduced the expert's cut, but they asked to see it. */}
                      {discountOf(booking) > 0 && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--teal)', marginTop: 4 }}>
                          −{formatCents(discountOf(booking), booking.currency || user)} off{booking.couponCode ? ` · ${booking.couponCode}` : ''}
                        </div>
                      )}
                      {/* Said plainly on the row that prompts the question, so
                          nobody goes looking for a button to fix it. */}
                      {booking.status === 'pending' && !isPaid(booking) && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--mu)', marginTop: 4, maxWidth: 170, lineHeight: 1.4 }}>
                          Confirms automatically once the client completes payment.
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        {booking.status === 'pending' && (
                          <button
                            className="btn btn-sm"
                            style={{ padding: '5px 14px', fontSize: '.75rem', background: 'rgba(232,68,68,0.08)', color: '#e84444', border: '1px solid rgba(232,68,68,0.2)', borderRadius: 8, cursor: 'pointer', minWidth: 72 }}
                            onClick={() => setCancelTarget(booking)}
                            disabled={isActioning(booking)}
                          >
                            {isActioning(booking) ? '...' : '✕ Cancel'}
                          </button>
                        )}
                        {booking.status === 'confirmed' && (
                          <>
                            {isSessionJoinable(booking, now) && booking.meetingUrl && (
                              <a href={booking.meetingUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
                                <button
                                  className="btn btn-sm"
                                  style={{ padding: '5px 14px', fontSize: '.75rem', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700 }}
                                >
                                  Join Google Meet
                                </button>
                              </a>
                            )}
                            <button
                              className="btn btn-sm"
                              style={{ padding: '5px 14px', fontSize: '.75rem', background: 'rgba(232,68,68,0.08)', color: '#e84444', border: '1px solid rgba(232,68,68,0.2)', borderRadius: 8, cursor: 'pointer' }}
                              onClick={() => setCancelTarget(booking)}
                              disabled={isActioning(booking)}
                            >
                              {isActioning(booking) ? '...' : '✕ Cancel'}
                            </button>
                          </>
                        )}
                        {(booking.status === 'completed' || booking.status === 'cancelled') && (
                          <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '80px 20px', textAlign: 'center', color: 'var(--mu)' }}>
            <ProfIcon icon="calendar" size={56} style={{ margin: '0 auto 20px' }} />
            <h3 style={{ fontSize: '1.1rem', color: 'var(--gd)', marginBottom: '8px' }}>No bookings found</h3>
            <p style={{ fontSize: '0.85rem' }}>
              {filter !== 'all' ? `No ${filter} bookings.` : 'Your scheduled sessions will appear here.'}
            </p>
          </div>
        )}
      </div>
      </>
      )}

      {/* ── Sales ── every one-off payment through mindGigs: books, digital
          products and consultations, with the amount paid, any coupon discount,
          and (for consultations) whether the buyer has booked their call yet.
          External/Amazon book buys never reach the platform, so they can't
          appear. */}
      {tab === 'sales' && (
        purchases.length > 0 ? (
        <div>
          <div style={{ marginBottom: 16, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)' }}>Sales</h3>
            <span style={{ fontSize: '0.85rem', color: 'var(--mu)' }}>
              {purchases.length} {purchases.length === 1 ? 'sale' : 'sales'}
            </span>
          </div>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div className="table-scroll">
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                    <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Buyer</th>
                    <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Item</th>
                    <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Type</th>
                    <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Paid</th>
                    <th style={{ padding: '16px 20px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase' }}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p, i) => {
                    const type = purchaseType(p);
                    const discount = Number(p.discountAmount) > 0 ? Number(p.discountAmount) : 0;
                    return (
                      <tr key={p.id || i} style={{ borderBottom: i === purchases.length - 1 ? 'none' : '1px solid rgba(0,0,0,0.03)' }}>
                        <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>{p.buyerEmail || 'Buyer'}</td>
                        <td style={{ padding: '16px 20px', fontWeight: 600, color: 'var(--gd)', fontSize: '0.9rem' }}>{p.itemTitle || 'Item'}</td>
                        <td style={{ padding: '16px 20px', fontSize: '0.8rem' }}>
                          <span className={`tag tag-${type === 'Consultation' ? 'tl' : 'gh'}`} style={{ fontSize: '0.68rem' }}>{type}</span>
                          {type === 'Consultation' && (
                            <div style={{ fontSize: '0.68rem', color: consultationScheduled(p) ? 'var(--teal)' : 'var(--mu)', marginTop: 4 }}>
                              {consultationScheduled(p) ? '✓ Call booked' : 'Awaiting booking'}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>
                          {Number(p.price) > 0 ? formatCents(p.price, p.currency || user) : 'Free'}
                          {discount > 0 && (
                            <div style={{ fontSize: '0.68rem', color: 'var(--teal)', marginTop: 2 }}>
                              −{formatCents(discount, p.currency || user)} off{p.couponCode ? ` · ${p.couponCode}` : ''}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>
                          {p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        ) : (
          <div className="card" style={{ padding: '80px 20px', textAlign: 'center', color: 'var(--mu)' }}>
            <ProfIcon icon="dollar" size={56} style={{ margin: '0 auto 20px' }} />
            <h3 style={{ fontSize: '1.1rem', color: 'var(--gd)', marginBottom: '8px' }}>No sales yet</h3>
            <p style={{ fontSize: '0.85rem' }}>Books, products and consultation sales will appear here.</p>
          </div>
        )
      )}
    </>
  );
}

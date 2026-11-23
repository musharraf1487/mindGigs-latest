import React, { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, query, orderBy, doc, updateDoc, runTransaction } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { CreditCard, CheckCircle, Clock, DollarSign, Download, Send, XCircle } from 'lucide-react';
import { formatCents, formatGrouped, formatMoney, groupByCurrency } from '../../../../utils/currency';
import { adminResolvePayout } from '../../../../services/adminService';

const PAYOUT_STATUSES = ['pending', 'processing', 'sent', 'confirmed'];
const NEXT_STATUS = { pending: 'processing', processing: 'sent', sent: 'confirmed' };
const NEXT_LABEL = { pending: 'Mark Processing', processing: 'Mark Sent', sent: 'Mark Confirmed' };
const STATUS_COLOR = {
  pending: 'var(--gb)',
  processing: 'var(--gl)',
  sent: 'var(--teal)',
  confirmed: 'var(--gd)',
  cancelled: '#e84444',
};

export function Transactions({ user, notify }) {
  const [commissions, setCommissions] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState('all');
  const [updatingPayoutId, setUpdatingPayoutId] = useState(null);
  const [expandedPayoutId, setExpandedPayoutId] = useState(null);

  // Full commission audit trail — the single source of truth for every sale
  // ever processed, replacing the old booking-price-based transactions view.
  useEffect(() => {
    const q = query(collection(db, 'commissions'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snap) => {
      setCommissions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, (err) => {
      console.error('Commissions listener error:', err);
      setCommissions([]);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'payoutRequests'), orderBy('requestedAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snap) => {
      setPayouts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (err) => console.error('Payout requests listener error:', err));
    return () => unsubscribe();
  }, []);

  // Filters on which commission CHANNEL paid out, replacing the old scenario
  // number — with three independent stacking channels there is no single
  // scenario to filter by, and 'negative' surfaces the sales where the stack
  // cost more than the platform collected.
  const filtered = channelFilter === 'all'
    ? commissions
    : channelFilter === 'negative'
      ? commissions.filter((c) => (c.platformAmount || 0) < 0)
      : channelFilter === 'discounted'
        ? commissions.filter((c) => (c.discountAmount || 0) > 0)
        : commissions.filter((c) => (c[`${channelFilter}Amount`] || 0) > 0);

  // Bucketed per currency, never summed — commissions span every expert on the
  // platform and a London sale and a Riyadh sale are different units.
  // Charged, not listed. `saleAmount`/`listAmount` is the advertised price; on
  // a discounted sale it is money that never arrived, so a headline built from
  // it overstates what the platform actually took. The per-row List and
  // Discount columns below still show the full picture. Falls back for docs
  // written before the discount existed, where the two were identical.
  const totalVolume = groupByCurrency(commissions, c => ((c.chargedAmount ?? c.saleAmount) || 0) / 100, c => c.currency);
  const totalPlatform = groupByCurrency(commissions, c => (c.platformAmount || 0) / 100, c => c.currency);

  const thisMonthPlatformEarnings = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return groupByCurrency(
      commissions.filter((c) => c.createdAt && new Date(c.createdAt) >= monthStart),
      c => (c.platformAmount || 0) / 100,
      c => c.currency,
    );
  }, [commissions]);

  const handleExportCSV = () => {
    if (filtered.length === 0) { notify?.('No transactions to export', 'warn'); return; }
    const rows = [
      ['Date', 'Booking ID', 'Sale Type', 'List Price', 'Discount', 'Charged', 'Seller', 'Seller Referrer', 'Buyer Referrer', 'Coupon Owner', 'mindGigs', 'Status'],
      ...filtered.map((c) => [
        c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '',
        c.bookingId || '',
        c.saleType || '',
        formatCents((c.listAmount ?? c.saleAmount) || 0, c.currency),
        formatCents(c.discountAmount || 0, c.currency),
        formatCents((c.chargedAmount ?? c.saleAmount) || 0, c.currency),
        formatCents(c.sellerAmount || 0, c.currency),
        formatCents(c.sellerReferrerAmount || 0, c.currency),
        formatCents(c.buyerReferrerAmount || 0, c.currency),
        formatCents(c.couponOwnerAmount || 0, c.currency),
        formatCents(c.platformAmount || 0, c.currency),
        c.status || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `commissions_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    notify?.('CSV exported!', 'success');
  };

  // Deduct the recipient's pendingPayout by this payout's amount EXACTLY ONCE
  // (guarded by `balanceSettled`) and floored at 0. This is what makes the whole
  // thing robust to duplicate requests: a second doc for an already-paid balance
  // can no longer drive pendingPayout negative or get wedged at "pending".
  const settlePayoutBalance = async (payout) => {
    const amountCents = Math.max(0, Math.round(
      payout.amountCents != null ? payout.amountCents : (payout.amount || 0) * 100,
    ));
    const payoutRef = doc(db, 'payoutRequests', payout.id);
    const userRef = doc(db, 'users', payout.affiliateId);
    await runTransaction(db, async (tx) => {
      const pSnap = await tx.get(payoutRef);
      if (!pSnap.exists() || pSnap.data().balanceSettled) return; // already deducted
      const uSnap = await tx.get(userRef);
      const current = Math.max(0, Math.round(Number(uSnap.data()?.pendingPayout) || 0));
      tx.update(userRef, { pendingPayout: Math.max(0, current - amountCents) });
      tx.update(payoutRef, { balanceSettled: true });
    });
  };

  const handleAdvancePayoutStatus = async (payout) => {
    const next = NEXT_STATUS[payout.status];
    if (!next) return;
    if (!payout.affiliateId) { notify?.('This request has no user id attached — cannot update.', 'error'); return; }
    setUpdatingPayoutId(payout.id);
    try {
      await updateDoc(doc(db, 'payoutRequests', payout.id), { status: next, [`${next}At`]: new Date().toISOString() });
      // "Sent" is the moment money actually left the platform — settle the
      // balance there (idempotent, so a later "Mark Paid" won't deduct twice).
      if (next === 'sent') await settlePayoutBalance(payout);
      notify?.(`Payout marked ${next}.`, 'success');
    } catch (err) {
      console.error('Failed to advance payout status:', err);
      notify?.('Failed to update payout status.', 'error');
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  // One click straight to "paid" (confirmed). Routed through the Cloud Function
  // (adminResolvePayout) so it settles the balance once AND emails the expert
  // that their money is on the way — the deduction is what lowers their Pending
  // Payout and raises Total Withdrawn in their dashboard.
  const handleMarkPaid = async (payout) => {
    if (!payout.affiliateId) { notify?.('This request has no user id attached — cannot update.', 'error'); return; }
    setUpdatingPayoutId(payout.id);
    try {
      await adminResolvePayout(payout.id, 'paid');
      notify?.('Payout marked paid — the expert has been notified.', 'success');
    } catch (err) {
      console.error('Failed to mark payout paid:', err);
      notify?.(err.message || 'Failed to mark payout paid.', 'error');
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  // Cancel the request WITHOUT touching the balance, so the expert keeps it and
  // can request a payout again. Routed through the function so the expert is
  // emailed that it couldn't be completed.
  const handleCancelPayout = async (payout) => {
    if (!payout.affiliateId) { notify?.('This request has no user id attached — cannot update.', 'error'); return; }
    setUpdatingPayoutId(payout.id);
    try {
      await adminResolvePayout(payout.id, 'cancel');
      notify?.('Payout cancelled — the expert can request again and has been notified.', 'success');
    } catch (err) {
      console.error('Failed to cancel payout:', err);
      notify?.(err.message || 'Failed to cancel payout.', 'error');
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  // Clear a duplicate/erroneous request WITHOUT touching the balance. This is
  // the safe way to resolve the old "stuck pending" rows whose balance was
  // already paid out by another request — marking them paid would deduct twice.
  const handleDismissPayout = async (payout) => {
    setUpdatingPayoutId(payout.id);
    try {
      await updateDoc(doc(db, 'payoutRequests', payout.id), {
        status: 'confirmed',
        dismissed: true,
        balanceSettled: true, // block any future deduction for this doc
        confirmedAt: new Date().toISOString(),
      });
      notify?.('Request dismissed — no balance change.', 'success');
    } catch (err) {
      console.error('Failed to dismiss payout:', err);
      notify?.('Failed to dismiss request.', 'error');
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: '4px' }}>Transactions</h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>Full commission audit trail — every sale, every split, live</p>
        </div>
        <button onClick={handleExportCSV}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', background: '#fff', border: '1.5px solid rgba(0,0,0,0.08)', borderRadius: '8px', fontFamily: 'var(--fu)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', color: 'var(--gd)' }}>
          <Download size={14} /> Export CSV
        </button>
      </div>

      {/* Stats Row — this month's platform earnings is the summary row the spec asks for */}
      <div className="grid-3" style={{ gap: '16px', marginBottom: '24px' }}>
        {[
          { label: 'This Month — mindGigs Earnings', val: formatGrouped(thisMonthPlatformEarnings), sub: 'Platform cut, this calendar month', color: 'var(--teal)', icon: <DollarSign size={18} color="var(--teal)" /> },
          { label: 'Total Volume', val: formatGrouped(totalVolume), sub: 'All-time amount collected', color: 'var(--gd)', icon: <CreditCard size={18} color="var(--gd)" /> },
          { label: 'Total mindGigs Earnings', val: formatGrouped(totalPlatform), sub: 'All-time platform cut', color: 'var(--gb)', icon: <CheckCircle size={18} color="var(--gb)" /> },
        ].map((s, i) => (
          <div key={i} className="stat-card" style={{ position: 'relative', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
              <div className="stat-label">{s.label}</div>
              {s.icon}
            </div>
            <div className="stat-val" style={{ color: s.color }}>{s.val}</div>
            <div style={{ fontSize: '0.75rem', color: s.color, fontWeight: 600, marginTop: 6 }}>{s.sub}</div>
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '3px', background: s.color, opacity: 0.25 }} />
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
        <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}
          style={{ padding: '9px 14px', border: '1.5px solid rgba(0,0,0,0.08)', borderRadius: '8px', background: '#fff', fontSize: '0.875rem', cursor: 'pointer', color: 'var(--ch)' }}>
          <option value="all">All commissions</option>
          <option value="sellerReferrer">Paid a seller's referrer</option>
          <option value="buyerReferrer">Paid a buyer's referrer</option>
          <option value="couponOwner">Paid a coupon owner</option>
          <option value="discounted">Discounted (coupon used)</option>
          <option value="negative">Loss-making (platform negative)</option>
        </select>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', padding: '9px 14px', background: 'rgba(26,184,160,0.06)', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600, color: 'var(--teal)' }}>
          {loading ? 'Syncing...' : `${filtered.length} commission${filtered.length !== 1 ? 's' : ''}`}
        </div>
      </div>

      {/* Commission Table */}
      <div className="table-wrap" style={{ marginBottom: 32 }}>
        {filtered.length > 0 ? (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Booking ID</th>
                  <th>Sale Type</th>
                  <th>List</th>
                  <th>Discount</th>
                  <th>Seller</th>
                  <th>Seller Ref</th>
                  <th>Buyer Ref</th>
                  <th>Coupon</th>
                  <th>mindGigs</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--mu)', background: 'rgba(0,0,0,0.04)', padding: '2px 8px', borderRadius: '4px' }}>
                        {c.bookingId ? c.bookingId.slice(0, 8).toUpperCase() : '—'}
                      </span>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>
                      <span style={{ padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 600, background: 'rgba(26,184,160,0.06)', color: 'var(--teal)' }}>
                        {c.saleType || '—'}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{formatCents((c.listAmount ?? c.saleAmount) || 0, c.currency)}</td>
                    <td style={{ color: c.discountAmount ? 'var(--gl)' : 'var(--mu)', fontWeight: c.discountAmount ? 700 : 400 }}>{c.discountAmount ? `−${formatCents(c.discountAmount, c.currency)}` : '—'}</td>
                    <td style={{ fontWeight: 700, color: 'var(--gb)' }}>{formatCents(c.sellerAmount || 0, c.currency)}</td>
                    <td style={{ color: c.sellerReferrerAmount ? 'var(--gl)' : 'var(--mu)', fontWeight: c.sellerReferrerAmount ? 700 : 400 }}>{c.sellerReferrerAmount ? formatCents(c.sellerReferrerAmount, c.currency) : '—'}</td>
                    <td style={{ color: c.buyerReferrerAmount ? 'var(--gl)' : 'var(--mu)', fontWeight: c.buyerReferrerAmount ? 700 : 400 }}>{c.buyerReferrerAmount ? formatCents(c.buyerReferrerAmount, c.currency) : '—'}</td>
                    <td style={{ color: c.couponOwnerAmount ? 'var(--gl)' : 'var(--mu)', fontWeight: c.couponOwnerAmount ? 700 : 400 }}>{c.couponOwnerAmount ? formatCents(c.couponOwnerAmount, c.currency) : '—'}</td>
                    {/* Red when the stack cost more than was collected — see the
                        margin warning in functions/index.js. */}
                    <td style={{ fontWeight: 800, color: (c.platformAmount || 0) < 0 ? '#e84444' : 'var(--teal)' }}>{formatCents(c.platformAmount || 0, c.currency)}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 600, background: c.status === 'paid' ? 'rgba(26,184,160,0.08)' : 'rgba(255,155,81,0.08)', color: c.status === 'paid' ? 'var(--teal)' : 'var(--gb)' }}>
                        {c.status === 'paid' ? <CheckCircle size={10} /> : <Clock size={10} />} {c.status || 'pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--mu)' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
              <CreditCard size={48} color="rgba(0,0,0,0.1)" />
            </div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 600 }}>No commissions found</div>
            <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>Try a different channel filter, or wait for sales to come in</div>
          </div>
        )}
      </div>

      {/* Payout Requests — Pending → Processing → Sent → Confirmed */}
      <div style={{ marginBottom: '20px' }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)', marginBottom: '4px' }}>Payout Requests</div>
        <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>Open <strong>Details</strong> for the bank details to pay to, then <strong>Mark Paid</strong> once you&rsquo;ve sent it — that deducts the amount from the user&rsquo;s pending balance (once, floored at zero) and emails them. <strong>Cancel</strong> rejects a request without touching the balance, so the expert can request again; they&rsquo;re emailed too.</div>
      </div>
      <div className="table-wrap">
        {payouts.length > 0 ? (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Requested</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => {
                  const d = p.payoutDetails || {};
                  const hasDetails = Object.values(d).some((v) => String(v || '').trim());
                  const expanded = expandedPayoutId === p.id;
                  const busy = updatingPayoutId === p.id;
                  const done = p.status === 'confirmed' || p.status === 'cancelled';
                  return (
                    <React.Fragment key={p.id}>
                      <tr>
                        <td style={{ color: 'var(--mu)', fontSize: '0.82rem' }}>{p.requestedAt ? new Date(p.requestedAt).toLocaleDateString() : '—'}</td>
                        <td style={{ fontWeight: 600 }}>{p.affiliateName || '—'}</td>
                        <td style={{ color: 'var(--sl)', fontSize: '0.85rem' }}>{p.affiliateEmail || '—'}</td>
                        <td style={{ fontWeight: 700, color: 'var(--teal)' }}>{formatMoney(p.amount || 0, p.currency)}</td>
                        <td>
                          <span style={{ padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 700, textTransform: 'capitalize', background: 'rgba(0,0,0,0.04)', color: STATUS_COLOR[p.status] || 'var(--mu)' }}>
                            {p.status || 'pending'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            {hasDetails && (
                              <button
                                onClick={() => setExpandedPayoutId(expanded ? null : p.id)}
                                style={{ padding: '6px 12px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', background: '#fff', color: 'var(--gd)', border: '1px solid rgba(0,0,0,0.12)' }}>
                                {expanded ? 'Hide' : 'Details'}
                              </button>
                            )}
                            {NEXT_STATUS[p.status] && (
                              <button
                                onClick={() => handleAdvancePayoutStatus(p)}
                                disabled={busy}
                                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600, cursor: busy ? 'wait' : 'pointer', background: 'rgba(0,0,0,0.04)', color: 'var(--gd)', border: '1px solid rgba(0,0,0,0.1)' }}>
                                {busy ? 'Updating…' : NEXT_LABEL[p.status]}
                              </button>
                            )}
                            {!done ? (
                              <>
                                <button
                                  onClick={() => handleMarkPaid(p)}
                                  disabled={busy}
                                  title="Mark this payout as paid — settles the balance and emails the expert"
                                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: busy ? 'wait' : 'pointer', background: 'var(--teal)', color: '#fff', border: 'none' }}>
                                  <Send size={12} /> {busy ? 'Saving…' : 'Mark Paid'}
                                </button>
                                <button
                                  onClick={() => handleCancelPayout(p)}
                                  disabled={busy}
                                  title="Cancel this request without changing the balance — the expert can request again and is emailed"
                                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: busy ? 'wait' : 'pointer', background: 'rgba(232,68,68,0.08)', color: '#e84444', border: '1px solid rgba(232,68,68,0.2)' }}>
                                  <XCircle size={12} /> {busy ? '…' : 'Cancel'}
                                </button>
                                <button
                                  onClick={() => handleDismissPayout(p)}
                                  disabled={busy}
                                  title="Clear a duplicate/erroneous request without changing the balance or emailing (for already-paid duplicates)"
                                  style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 600, cursor: busy ? 'wait' : 'pointer', background: 'transparent', color: 'var(--mu)', border: '1px solid rgba(0,0,0,0.1)' }}>
                                  Dismiss
                                </button>
                              </>
                            ) : (
                              <span style={{ fontSize: '0.75rem', color: p.status === 'cancelled' ? '#e84444' : 'var(--mu)' }}>
                                {p.status === 'cancelled' ? 'Cancelled' : p.dismissed ? 'Dismissed' : '✓ Complete'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expanded && hasDetails && (
                        <tr>
                          <td colSpan={6} style={{ background: 'rgba(0,0,0,0.02)' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, padding: '12px 4px' }}>
                              {[
                                ['Account holder', d.accountHolder],
                                ['Country', d.country],
                                ['Bank', d.bankName],
                                ['Account / IBAN', d.accountNumber],
                                ['Routing / SWIFT', d.routingOrSwift],
                                ['Note', d.note],
                              ].map(([label, val]) => (
                                <div key={label}>
                                  <div style={{ fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--mu)', fontWeight: 700 }}>{label}</div>
                                  <div style={{ fontSize: '0.85rem', color: 'var(--gd)', marginTop: 2, wordBreak: 'break-word' }}>{String(val || '').trim() || '—'}</div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--mu)' }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 600 }}>No payout requests yet</div>
          </div>
        )}
      </div>
    </div>
  );
}

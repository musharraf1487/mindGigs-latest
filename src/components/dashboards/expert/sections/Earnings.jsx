import React, { useState, useEffect } from 'react';
import { ProfIcon } from '../../../common/ProfIcon';
import { useAuth } from '../../../../context/AuthContext';
import { db } from '../../../../config/firebase';
import { collection, addDoc } from 'firebase/firestore';
import { getSellerCommissions } from '../../../../services/affiliateService';
import { getExpertInstallmentPlans, nextInstallment, PLAN_STATUS_LABEL } from '../../../../services/installmentService';
import { formatMoney, formatCents, currencyOf } from '../../../../utils/currency';
import { formatDueDate } from '../../../../utils/installments';
import { PayoutRequestModal } from '../../../common/PayoutRequestModal';
import { useOpenPayoutRequest, lastPayoutDetails, PAYOUT_STATUS_LABEL } from '../../../../services/payoutService';

const MIN_PAYOUT = 50;

// Selling earnings ONLY — money made as the seller (sellerAmount on
// commissions where sellerId == this expert). Never reads affiliateEarnings;
// see sections/Affiliate.jsx for that bucket.
export function Earnings({ user, notify }) {
  const { currentUser } = useAuth();
  const [commissions, setCommissions] = useState([]);
  // Custom offerings being paid off over months. Worth its own panel rather
  // than leaving the expert to infer it from a run of small commission rows:
  // a plan is money still owed to them, and a failed one is something to chase.
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  // Live payout status straight from Firestore — replaces the old local
  // `payoutRequested` flag that reset on reload and let duplicate requests slip
  // through (the source of the admin "stuck pending" rows).
  const { openRequest, requests } = useOpenPayoutRequest(currentUser?.uid);

  useEffect(() => {
    if (!currentUser) { setLoading(false); return; }
    Promise.all([
      getSellerCommissions(currentUser.uid),
      getExpertInstallmentPlans(currentUser.uid),
    ])
      .then(([rows, planRows]) => { setCommissions(rows); setPlans(planRows); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [currentUser]);

  const sellingEarnings = (user?.sellingEarnings || 0) / 100;
  const pendingPayout = (user?.pendingPayout || 0) / 100;
  const pendingCount = commissions.filter((c) => c.status === 'pending').length;

  // These running totals are single numbers in the account currency. With
  // per-item currency an expert can sell in several at once, and summing
  // amounts from different currencies into one figure is only indicative — so
  // say so, but only when they actually have items in more than one currency.
  const sellsInMultipleCurrencies = (() => {
    const codes = new Set();
    for (const list of ['sessionsList', 'subscriptionsList', 'productsList', 'booksList', 'customOfferingsList']) {
      for (const item of (user?.[list] || [])) {
        codes.add(currencyOf(item?.currency || user).code);
        if (codes.size > 1) return true;
      }
    }
    return false;
  })();

  const handleExportCSV = () => {
    if (commissions.length === 0) {
      notify('No transactions to export', 'warn');
      return;
    }
    // No commission-channel column here on purpose: a seller's 70% is the same
    // regardless of which referrers or coupons paid out on the sale, so listing
    // them would only invite questions about money that was never theirs.
    const headers = ['Date', 'Sale Type', 'Sale Price', 'Paid Price', 'Your Cut'];
    const rows = commissions.map((c) => {
      const listCents = c.listAmount ?? c.saleAmount ?? 0;
      return [
        c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '',
        c.saleType || '',
        formatCents(listCents, c.currency),
        formatCents(c.chargedAmount ?? c.saleAmount ?? listCents, c.currency),
        formatCents(c.sellerAmount || 0, c.currency),
      ].map((v) => `"${v}"`).join(',');
    });
    const csvContent = [headers.join(','), ...rows].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `selling_earnings_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    notify('CSV exported successfully');
  };

  const handleRequestPayout = () => {
    if (pendingPayout < MIN_PAYOUT) {
      notify(`Minimum payout is ${formatMoney(MIN_PAYOUT, user)}. You have ${formatMoney(pendingPayout, user)} pending.`, 'warn');
      return;
    }
    if (openRequest || !currentUser) return;
    // Opens the bank-details form; the actual request is created server-side on
    // submit (see PayoutRequestModal → requestPayout).
    setPayoutModalOpen(true);
  };

  const formatCurrency = (val) => formatMoney(val, user);

  const displayStats = [
    { label: 'Selling Earnings', val: formatCurrency(sellingEarnings), icon: 'dollar', color: 'gr' },
    { label: 'Pending Commissions', val: pendingCount, icon: 'clock', color: 'yl' },
    { label: 'Pending Payout', val: formatCurrency(pendingPayout), icon: 'check', color: 'tl' },
  ];

  if (loading) {
    return <div style={{ padding: '60px', textAlign: 'center', color: 'var(--mu)' }}>Loading financial data...</div>;
  }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '4px' }}>Selling Earnings</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Money you earned as the seller — affiliate/referral bonuses live in the Affiliate tab.</p>
        </div>
      </div>

      <div className="grid-3" style={{ gap: '24px', marginBottom: '32px' }}>
        {displayStats.map((s, i) => (
          <div key={i} className="stat-card" style={{ padding: '24px' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>{s.label}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div style={{ fontSize: '2rem', fontWeight: '800', color: 'var(--gd)' }}>{s.val}</div>
              <ProfIcon icon={s.icon} size={20} />
            </div>
          </div>
        ))}
      </div>

      {sellsInMultipleCurrencies && (
        <div style={{ marginTop: '-18px', marginBottom: '28px', fontSize: '0.78rem', color: 'var(--mu)' }}>
          You sell in more than one currency. These totals are shown in {currencyOf(user).code} and are
          indicative — the per-transaction amounts below each carry their own currency.
        </div>
      )}

      {plans.length > 0 && (
        <div className="card" style={{ marginBottom: '30px', overflow: 'hidden' }}>
          <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Payment Plans</h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 3 }}>
              Custom offerings being paid in installments. Your 70% is credited as each payment clears.
            </div>
          </div>
          <div className="table-scroll">
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                  <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Buyer</th>
                  <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Offering</th>
                  <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Collected</th>
                  <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Next Due</th>
                  <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan) => {
                  const due = nextInstallment(plan);
                  const behind = plan.status === 'late' || plan.status === 'defaulted';
                  return (
                    <tr key={plan.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.02)' }}>
                      <td style={{ padding: '16px 24px', fontWeight: 600, color: 'var(--gd)', fontSize: '0.9rem' }}>{plan.buyerName || plan.buyerEmail || 'Buyer'}</td>
                      <td style={{ padding: '16px 24px', fontSize: '0.85rem', color: 'var(--sl)' }}>{plan.offeringTitle}</td>
                      <td style={{ padding: '16px 24px', fontSize: '0.85rem', color: 'var(--sl)' }}>
                        {formatCents(plan.paidCents || 0, plan.currency)} of {formatCents(plan.totalCents || 0, plan.currency)}
                        <span style={{ color: 'var(--mu)' }}> · {plan.paidCount || 0}/{plan.count}</span>
                      </td>
                      <td style={{ padding: '16px 24px', fontSize: '0.85rem', color: behind ? '#e84444' : 'var(--sl)' }}>
                        {due ? `${formatCents(due.amountCents, plan.currency)} · ${formatDueDate(due.dueAt)}` : '—'}
                      </td>
                      <td style={{ padding: '16px 24px' }}>
                        <span className={`tag tag-${plan.status === 'completed' ? 'gr' : behind ? 'rd' : 'yl'}`} style={{ fontSize: '0.7rem' }}>
                          {PLAN_STATUS_LABEL[plan.status] || plan.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {plans.some((p) => p.status === 'defaulted') && (
            <div style={{ padding: '14px 24px', borderTop: '1px solid rgba(0,0,0,0.05)', fontSize: '0.78rem', color: 'var(--sl)', background: 'rgba(232,68,68,0.04)' }}>
              A plan in default means a payment has gone unpaid past the grace period in the
              agreement. Under clause 6 you may suspend access, and the whole remaining balance
              becomes payable. Contact the buyer, or ask support@mindgigs.com to.
            </div>
          )}
        </div>
      )}

      <div className="card" style={{ marginBottom: '30px', overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Selling History</h3>
          <button className="btn btn-gh btn-sm" onClick={handleExportCSV}>Export CSV</button>
        </div>
        <div className="table-scroll">
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Date</th>
                <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Sale Type</th>
                <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Sale Price</th>
                <th style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase', textAlign: 'right' }}>Your Cut</th>
              </tr>
            </thead>
            <tbody>
              {commissions.length > 0 ? (
                commissions.slice(0, 20).map((c, i) => {
                  // Sale price = what the item was listed at; Paid = what the
                  // buyer actually handed over after any coupon (chargedAmount).
                  // Older docs predate chargedAmount, so fall back to the list.
                  const listCents = c.listAmount ?? c.saleAmount ?? 0;
                  const paidCents = c.chargedAmount ?? c.saleAmount ?? listCents;
                  const discounted = paidCents < listCents;
                  return (
                  <tr key={c.id} style={{ borderBottom: i === commissions.length - 1 ? 'none' : '1px solid rgba(0,0,0,0.02)' }}>
                    <td style={{ padding: '16px 24px', fontSize: '0.85rem', color: 'var(--sl)' }}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}</td>
                    <td style={{ padding: '16px 24px', fontWeight: 600, color: 'var(--gd)', fontSize: '0.9rem', textTransform: 'capitalize' }}>{c.saleType || '—'}</td>
                    <td style={{ padding: '16px 24px', fontSize: '0.82rem', color: 'var(--sl)' }}>
                      {formatCents(listCents, c.currency)}
                      <span style={{ marginLeft: 8, fontSize: '0.78rem', color: discounted ? 'var(--teal)' : 'var(--mu)' }}>
                        · Paid {formatCents(paidCents, c.currency)}
                        {discounted && c.couponCode ? ` (${c.couponCode})` : ''}
                      </span>
                    </td>
                    <td style={{ padding: '16px 24px', textAlign: 'right', fontWeight: 700, color: 'var(--gb)', fontSize: '0.95rem' }}>+{formatCents(c.sellerAmount || 0, c.currency)}</td>
                  </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="4" style={{ padding: '60px 24px', textAlign: 'center', color: 'var(--mu)' }}>No sales yet</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ textAlign: 'center' }}>
        <button
          className={`btn ${openRequest ? 'btn-gh' : 'btn-gr'}`}
          style={{ padding: '12px 32px' }}
          onClick={handleRequestPayout}
          disabled={!!openRequest || pendingPayout < MIN_PAYOUT}
        >
          {openRequest ? `Payout ${PAYOUT_STATUS_LABEL[openRequest.status] || 'Processing'}…` : 'Request Payout'}
        </button>
        {openRequest ? (
          <div style={{ marginTop: '12px', fontSize: '0.85rem', color: 'var(--mu)' }}>Your payout request is being processed — we&rsquo;ve emailed you, and the status updates here.</div>
        ) : (
          <div style={{ marginTop: '12px', fontSize: '0.85rem', color: 'var(--mu)' }}>Minimum payout is ${MIN_PAYOUT} — this requests your full pending balance (selling + affiliate combined).</div>
        )}
      </div>

      {payoutModalOpen && (
        <PayoutRequestModal
          amountLabel={formatMoney(pendingPayout, user)}
          initialDetails={lastPayoutDetails(requests)}
          onClose={() => setPayoutModalOpen(false)}
          notify={notify}
        />
      )}
    </>
  );
}

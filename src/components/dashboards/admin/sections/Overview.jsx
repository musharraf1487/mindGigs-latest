import React from 'react';
import { Users, Brain, CreditCard, CheckCircle, Clock } from 'lucide-react';
import { formatGrouped, formatCents } from '../../../../utils/currency';
import { useAdminMetrics } from '../../../../hooks/useAdminMetrics';

export function Overview({ user, notify }) {
  // Every figure below is live from Firestore. `adminData` is no longer read —
  // AdminDashboard passes `{}` to every section, so the panels that depended on
  // it (revenue chart, Key Metrics, Platform Health) rendered permanently empty.
  const metrics = useAdminMetrics();
  const { counts, money, chart, recentTransactions } = metrics;

  // Every total is summed from the `commissions` ledger rather than read off
  // the platformStats/earnings aggregate. The aggregate is only maintained
  // going forward by the webhook, so on an install where it was never written
  // — or was written before multi-currency added byCurrency — this whole row
  // rendered as zeros. The ledger has one doc per sale and is always complete.
  //
  // Amounts stay bucketed per currency: "$500 + SR 500" is not a number.
  const line = (key) => formatGrouped(money[key]);

  // Counted off the ledger itself rather than platformStats.totalTransactions:
  // the aggregate doc only started being maintained when the webhook began
  // writing it, so it under-reports every sale made before that.
  const totalCommissionTxns = counts.sales;
  const takeRate = money.takeRate;

  const revenueStats = [
    { label: 'Total Revenue', val: line('revenue'), ch: 'All money through the platform', color: 'var(--gd)' },
    { label: 'mindGigs Earnings', val: line('platform'), ch: `${takeRate.toFixed(1)}% avg platform cut`, color: 'var(--teal)', prominent: true },
    { label: 'Paid to Experts', val: line('seller'), ch: 'Seller earnings', color: 'var(--gb)' },
    { label: 'Paid to Affiliates', val: line('affiliate'), ch: 'Referral & coupon earnings', color: 'var(--gl)' },
    { label: 'Total Transactions', val: totalCommissionTxns, ch: 'Commission events', color: 'var(--mu)' },
  ];

  const stats = [
    {
      label: 'Total Users',
      val: counts.totalUsers,
      ch: 'Registered accounts',
      color: 'var(--gd)',
      icon: <Users size={18} color="var(--gd)" />,
    },
    {
      // Was counting `role === 'expert'`, which under-reports every seller who
      // signed up as a buyer and opened a seller profile later — they keep
      // role:'client' for life. `isExpert` is what the rest of the app uses.
      label: 'Active Experts',
      val: counts.liveExperts,
      ch: counts.experts === counts.liveExperts
        ? 'Publicly visible profiles'
        : `${counts.experts - counts.liveExperts} hidden by admin`,
      color: 'var(--teal)',
      icon: <Brain size={18} color="var(--teal)" />,
    },
    {
      label: 'Total Bookings',
      val: counts.bookings,
      ch: 'Session bookings',
      color: 'var(--gb)',
      icon: <CreditCard size={18} color="var(--gb)" />,
    },
  ];

  // Key Metrics / Platform Health used to read `adminData`, which is always
  // `{}` — both panels rendered as empty boxes. These are computed from the
  // ledger and the user collection instead.
  const keyMetrics = [
    { label: 'Sales this month', value: counts.salesThisMonth },
    { label: 'Avg sale value', value: formatGrouped(money.avgSale) },
    { label: 'Platform take rate', value: `${takeRate.toFixed(1)}%` },
    { label: 'MRR', value: formatGrouped(money.mrr) },
  ];

  const platformHealth = [
    { label: 'Selling experts', value: counts.sellingExperts, trend: `of ${counts.experts}` },
    { label: 'Sales (30 days)', value: counts.sales30d, trend: '' },
    { label: 'Pending payouts', value: formatGrouped(money.pendingPayouts), trend: '' },
    { label: 'Loss-making sales', value: counts.lossMaking, trend: counts.lossMaking > 0 ? 'review' : 'none' },
  ];

  const recentTxns = recentTransactions;
  const bars = chart.chartBars;
  // Real trailing-12-month labels ending on the current month. The old array
  // was a fixed Mar→Feb list that never matched the data underneath it.
  const months = chart.months.map((m) => m.label);

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '28px' }}>
        <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: '4px' }}>Platform Overview</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>Real-time platform metrics and insights</p>
      </div>

      {/* Platform Revenue — summed live from the commission ledger */}
      <div style={{ marginBottom: '28px' }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)', marginBottom: '4px' }}>Platform Revenue</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginBottom: '16px' }}>Live from the commission ledger — this is mindGigs' actual financial position.</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' }}>
          {revenueStats.map((s, i) => (
            <div key={i} className="stat-card" style={{ position: 'relative', overflow: 'hidden', ...(s.prominent ? { border: '1.5px solid rgba(26,184,160,0.3)' } : {}) }}>
              <div className="stat-label" style={{ marginBottom: '10px' }}>{s.label}</div>
              <div className="stat-val" style={{ color: s.color, fontSize: s.prominent ? '1.9rem' : undefined }}>{s.val}</div>
              <div style={{ fontSize: '0.72rem', color: s.color, fontWeight: 600, marginTop: '6px' }}>{s.ch}</div>
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '3px', background: s.color, opacity: s.prominent ? 0.5 : 0.25 }} />
            </div>
          ))}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid-3" style={{ gap: '16px', marginBottom: '28px' }}>
        {stats.map((s, i) => (
          <div key={i} className="stat-card" style={{ position: 'relative', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
              <div className="stat-label">{s.label}</div>
              {s.icon}
            </div>
            <div className="stat-val" style={{ color: s.color }}>{s.val}</div>
            <div style={{ fontSize: '0.75rem', color: s.color, fontWeight: 600, marginTop: '6px' }}>{s.ch}</div>
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '3px', background: s.color, opacity: 0.25 }} />
          </div>
        ))}
      </div>

      {/* Chart + Key Metrics */}
      <div className="grid-main-side" style={{ gap: '20px', marginBottom: '24px' }}>
        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Revenue Over Time</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: '2px' }}>
                Last 12 months · {chart.primaryCurrency}
                {chart.otherCurrencies.length > 0 && (
                  // Bars need one number each, and amounts in different
                  // currencies are never summed — so the chart plots the
                  // biggest currency and names the ones it leaves out.
                  <span> · excludes {chart.otherCurrencies.join(', ')}</span>
                )}
              </div>
            </div>
            <span style={{ fontSize: '1.2rem', fontFamily: 'var(--fu)', fontWeight: 800, color: 'var(--teal)' }}>
              {formatGrouped(money.revenue, { decimals: 0 })}
            </span>
          </div>
          <div className="chart-bars" style={{ height: '140px' }}>
            {bars.map((h, i) => (
              <div
                key={chart.months[i].key}
                className={`cbar ${h === 100 ? 'cbar-high' : 'cbar-main'}`}
                style={{ height: `${h}%` }}
                title={`${months[i]} ${chart.months[i].year}: ${formatGrouped(chart.months[i].revenue, { decimals: 0 })} · ${chart.months[i].count} sale${chart.months[i].count === 1 ? '' : 's'}`}
              />
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px' }}>
            {months.map((m, i) => (
              <div key={i} style={{ fontSize: '0.6rem', color: 'var(--mu)', fontFamily: 'var(--fu)', flex: 1, textAlign: 'center' }}>{m}</div>
            ))}
          </div>
        </div>

        <div className="stat-card">
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)', marginBottom: '16px' }}>Key Metrics</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {keyMetrics.map((m, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(26,184,160,0.04)', borderRadius: '8px', border: '1px solid rgba(26,184,160,0.08)' }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--mu)', fontFamily: 'var(--fu)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{m.label}</div>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.05rem', color: 'var(--gd)' }}>{m.value}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid rgba(0,0,0,0.05)' }}>
            <div style={{ fontSize: '0.72rem', fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--mu)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '10px' }}>Platform Health</div>
            {platformHealth.map((m, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '8px' }}>
                <span style={{ color: 'var(--mu)' }}>{m.label}</span>
                <span style={{ fontWeight: 600, color: 'var(--gd)' }}>{m.value} <span style={{ color: 'var(--teal)', fontWeight: 500, fontSize: '0.75rem' }}>{m.trend}</span></span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Recent Transactions</div>
          {/* Sourced from the commission ledger, not `bookings` — a booking doc
              only exists for session sales, so book, product and subscription
              purchases never showed up in this table at all. */}
          <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>Last 5 · all sale types</span>
        </div>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th><th>User</th><th>Type</th><th>Date</th><th>Amount</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentTxns.slice(0, 5).map((txn, i) => (
                <tr key={i}>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--mu)' }}>{txn.id}</td>
                  <td style={{ fontWeight: 500 }}>{txn.user}</td>
                  <td>{txn.type}</td>
                  <td style={{ color: 'var(--mu)' }}>{txn.date}</td>
                  <td style={{ fontWeight: 700, color: 'var(--teal)' }}>+{formatCents(txn.amountCents, txn.currency)}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 600, background: txn.status === 'completed' ? 'rgba(26,184,160,0.08)' : 'rgba(255,155,81,0.08)', color: txn.status === 'completed' ? 'var(--teal)' : 'var(--gb)' }}>
                      {txn.status === 'completed' ? <CheckCircle size={10} /> : <Clock size={10} />} {txn.status}
                    </span>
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

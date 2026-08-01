import React, { useState, useEffect, useMemo } from 'react';
import { collection, doc, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { Users, Brain, CreditCard, CheckCircle, Clock } from 'lucide-react';
import { formatGrouped, formatCents, DEFAULT_CURRENCY } from '../../../../utils/currency';

export function Overview({ user, adminData, notify }) {
  const [liveStats, setLiveStats] = useState(null);
  const [liveTxns, setLiveTxns] = useState([]);
  const [platformStats, setPlatformStats] = useState(null);

  // Real-time user count
  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const users = snap.docs.map(d => d.data());
      const experts = users.filter(u => u.role === 'expert').length;
      setLiveStats(prev => ({ ...prev, totalUsers: snap.size, experts }));
    }, () => {});

    const q = query(collection(db, 'bookings'), orderBy('createdAt', 'desc'));
    const unsubTxns = onSnapshot(q, (snap) => {
      const txns = snap.docs.slice(0, 5).map(d => {
        const data = d.data();
        return {
          id: d.id.slice(0, 8).toUpperCase(),
          user: data.clientName || 'Client',
          type: data.sessionTitle ? 'Session' : 'Booking',
          date: data.createdAt ? new Date(data.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—',
          amount: formatCents(data.price || 0, data.currency),
          status: data.paymentStatus === 'paid' ? 'completed' : 'pending',
        };
      });
      setLiveTxns(txns);
      setLiveStats(prev => ({ ...prev, totalTxns: snap.size }));
    }, () => {});

    // Single-doc aggregate the webhook keeps updated on every commission —
    // this is mindGigs' real financial position, not a re-sum of raw booking prices.
    const unsubPlatform = onSnapshot(doc(db, 'platformStats', 'earnings'), (snap) => {
      setPlatformStats(snap.exists() ? snap.data() : null);
    }, () => {});

    return () => { unsubUsers(); unsubTxns(); unsubPlatform(); };
  }, []);

  // processCommissionSplit mirrors every total under byCurrency.<code>. Read
  // that, not the flat fields beside it — those add USD and SAR into one
  // integer and only agree with reality while the platform is single-currency.
  //
  // An install with no byCurrency yet (nothing sold since this shipped) falls
  // back to the flat totals as a single USD bucket, which is exactly what they
  // were.
  const buckets = useMemo(() => {
    const byCurrency = platformStats?.byCurrency;
    const entries = byCurrency && Object.keys(byCurrency).length > 0
      ? Object.entries(byCurrency)
      : [[DEFAULT_CURRENCY, platformStats || {}]];
    return entries.map(([code, s]) => ({
      currency: code,
      revenue: (s.totalRevenue || 0) / 100,
      platform: (s.totalPlatformEarnings || 0) / 100,
      seller: (s.totalSellerPayouts || 0) / 100,
      affiliate: (s.totalAffiliatePayouts || 0) / 100,
    })).sort((a, b) => b.revenue - a.revenue);
  }, [platformStats]);

  const line = (key) => formatGrouped(buckets.map(b => ({ currency: b.currency, total: b[key] })));

  const totalCommissionTxns = platformStats?.totalTransactions || 0;
  // A ratio of like-for-like amounts is currency-free, so this one figure is
  // still meaningful across a mixed book — each currency's cut over its own
  // revenue, weighted by that currency's share. Guarded against a zero bucket.
  const takeRate = (() => {
    const rev = buckets.reduce((s, b) => s + b.revenue, 0);
    const plat = buckets.reduce((s, b) => s + b.platform, 0);
    return rev > 0 ? (plat / rev) * 100 : 0;
  })();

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
      val: liveStats?.totalUsers ?? (adminData?.stats?.[0]?.val || '0'),
      ch: 'Registered accounts',
      color: 'var(--gd)',
      icon: <Users size={18} color="var(--gd)" />,
    },
    {
      label: 'Active Experts',
      val: liveStats?.experts ?? (adminData?.stats?.[2]?.val || '0'),
      ch: 'Published profiles',
      color: 'var(--teal)',
      icon: <Brain size={18} color="var(--teal)" />,
    },
    {
      label: 'Total Bookings',
      val: liveStats?.totalTxns ?? (adminData?.stats?.[3]?.val || '0'),
      ch: 'Session bookings',
      color: 'var(--gb)',
      icon: <CreditCard size={18} color="var(--gb)" />,
    },
  ];

  const recentTxns = liveTxns.length > 0 ? liveTxns : (adminData?.recentTransactions || []);
  const bars = adminData?.chartBars || [];
  const months = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb'];

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '28px' }}>
        <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: '4px' }}>Platform Overview</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>Real-time platform metrics and insights</p>
      </div>

      {/* Platform Revenue — real financial position, live from platformStats/earnings */}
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
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: '2px' }}>Last 12 months</div>
            </div>
            <span style={{ fontSize: '1.2rem', fontFamily: 'var(--fu)', fontWeight: 800, color: 'var(--teal)' }}>
              {platformStats ? formatGrouped(buckets.map(b => ({ currency: b.currency, total: b.revenue })), { decimals: 0 }) : adminData?.stats?.[1]?.val}
            </span>
          </div>
          <div className="chart-bars" style={{ height: '140px' }}>
            {bars.map((h, i) => (
              <div key={i} className={`cbar ${h === 100 ? 'cbar-high' : 'cbar-main'}`} style={{ height: `${h}%` }} title={`${months[i]}: ${h}%`} />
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
            {adminData?.keyMetrics?.map((m, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(26,184,160,0.04)', borderRadius: '8px', border: '1px solid rgba(26,184,160,0.08)' }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--mu)', fontFamily: 'var(--fu)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{m.label}</div>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.05rem', color: 'var(--gd)' }}>{m.value}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid rgba(0,0,0,0.05)' }}>
            <div style={{ fontSize: '0.72rem', fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--mu)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '10px' }}>Platform Health</div>
            {adminData?.platformMetrics?.map((m, i) => (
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
          <span style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>Last 5</span>
        </div>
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
                <td style={{ fontWeight: 700, color: 'var(--teal)' }}>+{txn.amount}</td>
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
  );
}

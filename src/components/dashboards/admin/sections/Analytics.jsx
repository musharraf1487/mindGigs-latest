import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { formatGrouped, formatCents, groupByCurrency } from '../../../../utils/currency';

export function Analytics({ user, adminData }) {
  const bars = adminData?.chartBars || [];
  const months = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb'];

  // What the commission channels actually cost, and how often a sale ends up
  // unprofitable. The old version grouped platform earnings by scenario number;
  // with three independent stacking channels there is no scenario, and the
  // number that actually matters is how much each channel pays out — plus the
  // count of sales where the stack pushed the platform's margin negative.
  const [channelCost, setChannelCost] = useState([]);
  const [marginStats, setMarginStats] = useState({ total: 0, negative: 0, platform: [], discount: [], platformNegative: false });
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'commissions'), (snap) => {
      const sums = { sellerReferrer: 0, buyerReferrer: 0, couponOwner: 0 };
      let total = 0, negative = 0, platform = 0, discount = 0;
      snap.docs.forEach((d) => {
        const c = d.data();
        sums.sellerReferrer += c.sellerReferrerAmount || 0;
        sums.buyerReferrer += c.buyerReferrerAmount || 0;
        sums.couponOwner += c.couponOwnerAmount || 0;
        platform += c.platformAmount || 0;
        discount += c.discountAmount || 0;
        total += 1;
        if ((c.platformAmount || 0) < 0) negative += 1;
      });
      const paid = sums.sellerReferrer + sums.buyerReferrer + sums.couponOwner;
      const rows = snap.docs.map((d) => d.data());
      // The PERCENTAGES stay whole-book: a share-of-total is a ratio, and while
      // the numerator and denominator are mixed the same way it still answers
      // "which channel costs us most". The AMOUNTS can't be — those bucket.
      setChannelCost([
        { key: 'sellerReferrer', label: 'Lifetime — referred seller sold', amount: groupByCurrency(rows, c => (c.sellerReferrerAmount || 0) / 100, c => c.currency), sortBy: sums.sellerReferrer, pct: paid > 0 ? (sums.sellerReferrer / paid) * 100 : 0 },
        { key: 'buyerReferrer', label: 'Lifetime — referred buyer bought', amount: groupByCurrency(rows, c => (c.buyerReferrerAmount || 0) / 100, c => c.currency), sortBy: sums.buyerReferrer, pct: paid > 0 ? (sums.buyerReferrer / paid) * 100 : 0 },
        { key: 'couponOwner', label: 'Coupon used at checkout', amount: groupByCurrency(rows, c => (c.couponOwnerAmount || 0) / 100, c => c.currency), sortBy: sums.couponOwner, pct: paid > 0 ? (sums.couponOwner / paid) * 100 : 0 },
      ].sort((a, b) => b.sortBy - a.sortBy));
      setMarginStats({
        total,
        negative,
        platform: groupByCurrency(rows, c => (c.platformAmount || 0) / 100, c => c.currency),
        discount: groupByCurrency(rows, c => (c.discountAmount || 0) / 100, c => c.currency),
        // Whether the platform is underwater overall is a sign question, and
        // a negative bucket in any currency means yes.
        platformNegative: groupByCurrency(rows, c => (c.platformAmount || 0) / 100, c => c.currency).some(b => b.total < 0),
      });
    }, (err) => console.error('Channel breakdown listener error:', err));
    return () => unsubscribe();
  }, []);

  // Top 10 referral performers (experts + clients), by affiliate-role earnings.
  // Reads `client`, not `affiliate` — the affiliate role was merged into client,
  // so every referral earner outside the expert side now lives under `client`.
  const [topAffiliates, setTopAffiliates] = useState([]);
  useEffect(() => {
    const q = query(
      collection(db, 'users'),
      where('role', 'in', ['expert', 'client']),
      orderBy('affiliateEarnings', 'desc'),
      limit(10)
    );
    const unsubscribe = onSnapshot(q, (snap) => {
      setTopAffiliates(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (err) => console.error('Top affiliates listener error:', err));
    return () => unsubscribe();
  }, []);

  const userGrowth = [
    { label: 'Experts', val: '1,840', pct: 74, color: 'var(--gl)' },
    { label: 'Affiliates', val: '450', pct: 18, color: 'var(--teal)' },
    { label: 'Visitors', val: '1,958', pct: 8, color: 'var(--mu)' },
  ];

  const revMix = [
    { label: 'Session Bookings', pct: 46, color: 'var(--gl)' },
    { label: 'Subscriptions', pct: 35, color: 'var(--teal)' },
    { label: 'Digital Products', pct: 19, color: 'var(--gold)' },
  ];

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '28px' }}>
        <h2 style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--gd)', marginBottom: '4px' }}>
          Platform Analytics
        </h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>Detailed performance insights</p>
      </div>

      {/* Platform Metrics */}
      <div className="grid-4" style={{ gap: '16px', marginBottom: '24px' }}>
        {adminData?.platformMetrics?.map((m, i) => (
          <div key={i} className="stat-card">
            <div className="stat-label">{m.label}</div>
            <div className="stat-val">{m.value}</div>
            <div className="stat-change stat-change-gr">{m.trend}</div>
          </div>
        ))}
      </div>

      {/* Revenue Chart */}
      <div className="stat-card" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Monthly Revenue Trend</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: '2px' }}>Last 12 months — MRR</div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.72rem', color: 'var(--mu)' }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: 'rgba(255,178,122,0.25)' }} /> Normal
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.72rem', color: 'var(--mu)' }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--gl)' }} /> Peak
            </div>
          </div>
        </div>
        <div className="chart-bars" style={{ height: '160px' }}>
          {bars.map((h, i) => (
            <div
              key={i}
              className={`cbar ${h === 100 ? 'cbar-high' : 'cbar-main'}`}
              style={{ height: `${h}%` }}
              title={`${months[i]}: ${h}%`}
            />
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px' }}>
          {months.map((m, i) => (
            <div key={i} style={{ fontSize: '0.6rem', color: 'var(--mu)', fontFamily: 'var(--fu)', flex: 1, textAlign: 'center' }}>{m}</div>
          ))}
        </div>
      </div>

      {/* Two-column: User Growth + Revenue Mix */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px' }}>
        {/* User Growth */}
        <div className="stat-card">
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)', marginBottom: '20px' }}>
            User Breakdown
          </div>
          {userGrowth.map((u, i) => (
            <div key={i} style={{ marginBottom: i < userGrowth.length - 1 ? '18px' : 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--sl)' }}>{u.label}</span>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: u.color }}>{u.val} ({u.pct}%)</span>
              </div>
              <div style={{ height: '8px', background: 'var(--gmt)', borderRadius: '100px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${u.pct}%`, background: u.color, borderRadius: '100px', transition: 'width 0.6s ease' }} />
              </div>
            </div>
          ))}
        </div>

        {/* Revenue Mix */}
        <div className="stat-card">
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)', marginBottom: '20px' }}>
            Revenue Breakdown
          </div>
          {revMix.map((r, i) => (
            <div key={i} style={{ marginBottom: i < revMix.length - 1 ? '18px' : 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--sl)' }}>{r.label}</span>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: r.color }}>{r.pct}%</span>
              </div>
              <div style={{ height: '8px', background: 'var(--gmt)', borderRadius: '100px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${r.pct}%`, background: r.color, borderRadius: '100px', transition: 'width 0.6s ease' }} />
              </div>
            </div>
          ))}

          {/* MRR Highlight */}
          <div style={{
            marginTop: '24px', padding: '12px 16px',
            background: 'linear-gradient(135deg, rgba(255,178,122,0.08), rgba(191,201,209,0.05))',
            borderRadius: '10px', border: '1px solid rgba(255,178,122,0.12)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--mu)', fontFamily: 'var(--fu)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>MRR</span>
            <span style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.15rem', color: 'var(--gl)' }}>{adminData?.keyMetrics?.[3]?.value}</span>
          </div>
        </div>
      </div>

      {/* Margin health — the number to watch. Commission channels stack with no
          floor, so a sale carrying both lifetime referrers AND a coupon leaves
          the platform ~2.5% gross, which is less than Stripe's cut. This panel
          exists to show how often that actually happens. */}
      <div className="stat-card" style={{ marginBottom: '24px' }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)', marginBottom: '4px' }}>
          Margin Health
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginBottom: '18px' }}>
          Live from the commissions collection
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Platform Earnings</div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.2rem', color: marginStats.platformNegative ? '#e84444' : 'var(--teal)' }}>
              {formatGrouped(marginStats.platform)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Discounts Given</div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.2rem', color: 'var(--gl)' }}>
              {formatGrouped(marginStats.discount)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Loss-Making Sales</div>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.2rem', color: marginStats.negative > 0 ? '#e84444' : 'var(--gd)' }}>
              {marginStats.negative}
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--mu)' }}> / {marginStats.total}</span>
            </div>
          </div>
        </div>

        {marginStats.negative > 0 && (
          <div style={{
            marginBottom: 18, padding: '10px 14px', borderRadius: 8,
            background: 'rgba(232,68,68,0.06)', border: '1px solid rgba(232,68,68,0.18)',
            fontSize: '0.78rem', color: 'var(--sl)',
          }}>
            <strong style={{ color: '#e84444' }}>{marginStats.negative}</strong> sale
            {marginStats.negative === 1 ? '' : 's'} paid out more than the platform collected —
            both lifetime referrers plus a coupon on the same sale. Consider a payout floor if this grows.
          </div>
        )}

        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 12 }}>Affiliate cost by channel</div>
        {channelCost.some((c) => c.amount > 0) ? channelCost.map((s) => (
          <div key={s.key} style={{ marginBottom: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--sl)' }}>{s.label}</span>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--teal)' }}>{formatGrouped(s.amount)} ({s.pct.toFixed(1)}%)</span>
            </div>
            <div style={{ height: '8px', background: 'var(--gmt)', borderRadius: '100px', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${s.pct}%`, background: 'var(--teal)', borderRadius: '100px', transition: 'width 0.6s ease' }} />
            </div>
          </div>
        )) : (
          <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--mu)', fontSize: '0.85rem' }}>No commissions yet</div>
        )}
      </div>

      {/* Top 10 affiliate performers */}
      <div className="table-wrap" style={{ marginBottom: '24px' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Top Affiliate Performers</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: '2px' }}>Experts and clients ranked by referral earnings (referrals + coupons)</div>
        </div>
        {topAffiliates.length > 0 ? (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Role</th>
                <th>Affiliate Earnings</th>
                <th>Pending Payout</th>
              </tr>
            </thead>
            <tbody>
              {topAffiliates.map((u, i) => (
                <tr key={u.id}>
                  <td style={{ color: 'var(--mu)', fontFamily: 'var(--fu)', fontWeight: 700 }}>#{i + 1}</td>
                  <td style={{ fontWeight: 600 }}>{u.name || '—'}</td>
                  {/* isExpert, not role — since the single-login merge `role`
                      only records what they picked at signup, so a buyer who
                      later set up a seller profile still reads 'client'. */}
                  <td>
                    <span style={{
                      padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 700, fontFamily: 'var(--fu)', textTransform: 'capitalize',
                      background: u.isExpert ? 'rgba(255,178,122,0.1)' : 'rgba(191,201,209,0.1)',
                      color: u.isExpert ? 'var(--gl)' : 'var(--teal)',
                    }}>{u.isExpert ? 'expert' : 'client'}</span>
                  </td>
                  <td style={{ fontWeight: 700, color: 'var(--teal)' }}>{formatCents(u.affiliateEarnings || 0, u.currency)}</td>
                  <td style={{ color: 'var(--sl)' }}>{formatCents(u.pendingPayout || 0, u.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--mu)', fontSize: '0.85rem' }}>No affiliate earnings yet</div>
        )}
      </div>

      {/* Top Users Table */}
      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,155,81,0.07)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Top Active Users</div>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Role</th>
              <th>Joined</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {adminData?.users?.slice(0, 5).map((u, i) => (
              <tr key={i}>
                <td style={{ color: 'var(--mu)', fontFamily: 'var(--fu)', fontWeight: 700 }}>#{i + 1}</td>
                <td style={{ fontWeight: 600 }}>{u.name}</td>
                <td>
                  <span style={{
                    padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 700, fontFamily: 'var(--fu)', textTransform: 'capitalize',
                    background: u.role === 'expert' ? 'rgba(255,178,122,0.1)' : u.role === 'affiliate' ? 'rgba(191,201,209,0.1)' : 'rgba(138,145,153,0.1)',
                    color: u.role === 'expert' ? 'var(--gl)' : u.role === 'affiliate' ? 'var(--teal)' : 'var(--mu)',
                  }}>{u.role}</span>
                </td>
                <td style={{ color: 'var(--mu)' }}>{u.joined}</td>
                <td>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                    padding: '3px 10px', borderRadius: '100px', fontSize: '0.72rem', fontWeight: 600,
                    background: u.status === 'active' ? 'rgba(255,178,122,0.1)' : 'rgba(232,68,68,0.1)',
                    color: u.status === 'active' ? 'var(--gl)' : 'var(--rd)',
                  }}>
                    {u.status === 'active' ? '●' : '○'} {u.status}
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

import React, { useMemo } from 'react';
import { formatGrouped, formatCents, groupByCurrency } from '../../../../utils/currency';
import { useAdminMetrics } from '../../../../hooks/useAdminMetrics';

export function Analytics({ user }) {
  // Live platform figures. This page previously read `adminData`, which
  // AdminDashboard always passes as `{}` — the metrics grid, the revenue chart
  // and the users table rendered empty, and the two breakdown panels below
  // showed sample numbers hardcoded in this file (1,840 experts, 46% sessions)
  // that had no connection to the database.
  const { counts, money, chart, userBreakdown, revenueMix, topActiveUsers, commissions, users } = useAdminMetrics();
  const bars = chart.chartBars;
  const months = chart.months.map((m) => m.label);

  const platformMetrics = [
    { label: 'Total Sales', value: counts.sales, trend: `${counts.sales30d} in last 30d` },
    { label: 'Avg Sale Value', value: formatGrouped(money.avgSale), trend: 'per transaction' },
    { label: 'Platform Take Rate', value: `${money.takeRate.toFixed(1)}%`, trend: 'of charged revenue' },
    { label: 'Selling Experts', value: counts.sellingExperts, trend: `of ${counts.experts} experts` },
  ];

  // Channel cost + margin health, derived from the same `commissions` snapshot
  // the hook already holds. This used to open its own listener on the whole
  // collection, doubling the Firestore reads for identical data.
  const { channelCost, marginStats } = useMemo(() => {
    const sums = { sellerReferrer: 0, buyerReferrer: 0, couponOwner: 0 };
    let total = 0, negative = 0;
    commissions.forEach((c) => {
      sums.sellerReferrer += c.sellerReferrerAmount || 0;
      sums.buyerReferrer += c.buyerReferrerAmount || 0;
      sums.couponOwner += c.couponOwnerAmount || 0;
      total += 1;
      if ((c.platformAmount || 0) < 0) negative += 1;
    });
    const paid = sums.sellerReferrer + sums.buyerReferrer + sums.couponOwner;
    const platform = groupByCurrency(commissions, (c) => (c.platformAmount || 0) / 100, (c) => c.currency);
    // The PERCENTAGES stay whole-book: a share-of-total is a ratio, and while
    // the numerator and denominator are mixed the same way it still answers
    // "which channel costs us most". The AMOUNTS can't be — those bucket.
    return {
      channelCost: [
        { key: 'sellerReferrer', label: 'Lifetime — referred seller sold', amount: groupByCurrency(commissions, (c) => (c.sellerReferrerAmount || 0) / 100, (c) => c.currency), sortBy: sums.sellerReferrer, pct: paid > 0 ? (sums.sellerReferrer / paid) * 100 : 0 },
        { key: 'buyerReferrer', label: 'Lifetime — referred buyer bought', amount: groupByCurrency(commissions, (c) => (c.buyerReferrerAmount || 0) / 100, (c) => c.currency), sortBy: sums.buyerReferrer, pct: paid > 0 ? (sums.buyerReferrer / paid) * 100 : 0 },
        { key: 'couponOwner', label: 'Coupon used at checkout', amount: groupByCurrency(commissions, (c) => (c.couponOwnerAmount || 0) / 100, (c) => c.currency), sortBy: sums.couponOwner, pct: paid > 0 ? (sums.couponOwner / paid) * 100 : 0 },
      ].sort((a, b) => b.sortBy - a.sortBy),
      marginStats: {
        total,
        negative,
        platform,
        discount: groupByCurrency(commissions, (c) => (c.discountAmount || 0) / 100, (c) => c.currency),
        // Whether the platform is underwater overall is a sign question, and
        // a negative bucket in any currency means yes.
        platformNegative: platform.some((b) => b.total < 0),
      },
    };
  }, [commissions]);

  // Top 10 referral performers, ranked off the users the hook already loaded.
  // The old version ran `where('role','in',[...]) + orderBy('affiliateEarnings')`,
  // which needs a composite index — without one Firestore rejects the query and
  // the listener's error path just logged, leaving this table permanently empty.
  // Ranking in memory has no index dependency and no extra reads.
  const topAffiliates = useMemo(() => users
    .filter((u) => u.role !== 'admin' && (u.affiliateEarnings || 0) > 0)
    .sort((a, b) => (b.affiliateEarnings || 0) - (a.affiliateEarnings || 0))
    .slice(0, 10), [users]);

  // Both breakdowns come from the hook now. They were hardcoded sample data —
  // "Affiliates" isn't even a user type any more (that role was merged into
  // client), and the revenue split was three invented percentages.
  const userGrowth = userBreakdown.map((u) => ({
    label: u.label,
    val: u.count.toLocaleString(),
    pct: u.pct,
    color: u.color,
  }));
  const revMix = revenueMix;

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
        {platformMetrics.map((m, i) => (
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
            <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: '2px' }}>Last 12 months · {chart.primaryCurrency}{chart.otherCurrencies.length > 0 ? ` · excludes ${chart.otherCurrencies.join(', ')}` : ''}</div>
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
              title={`${months[i]} ${chart.months[i].year}: ${formatGrouped(chart.months[i].revenue, { decimals: 0 })} · ${chart.months[i].count} sale${chart.months[i].count === 1 ? '' : 's'}`}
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
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: u.color }}>{u.val} ({u.pct.toFixed(0)}%)</span>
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
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: r.color }}>{formatGrouped(r.amount, { decimals: 0 })} ({r.pct.toFixed(0)}%)</span>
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
            <span style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.15rem', color: 'var(--gl)' }}>{formatGrouped(money.mrr)}</span>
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
        {/* `amount` is an array of per-currency buckets, so the old
            `c.amount > 0` coerced it to NaN and was never true — this panel
            showed "No commissions yet" no matter how much had been paid out. */}
        {channelCost.some((c) => c.amount.some((b) => b.total > 0)) ? channelCost.map((s) => (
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
          <div className="table-scroll">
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
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--mu)', fontSize: '0.85rem' }}>No affiliate earnings yet</div>
        )}
      </div>

      {/* Top Users Table */}
      <div className="table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,155,81,0.07)' }}>
          <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>Top Active Users</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: '2px' }}>
            Ranked by sales they took part in, on either side of the transaction
          </div>
        </div>
        {topActiveUsers.length > 0 ? (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Role</th>
                <th>Sales</th>
                <th>Joined</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {topActiveUsers.map((u, i) => (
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
                  <td style={{ fontWeight: 700, color: 'var(--gd)' }}>
                    {u.total}
                    <span style={{ fontSize: '0.72rem', fontWeight: 500, color: 'var(--mu)' }}>
                      {' '}({u.sold} sold · {u.bought} bought)
                    </span>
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
        ) : (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--mu)', fontSize: '0.85rem' }}>No sales yet</div>
        )}
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import { formatMoney } from '../../../../utils/currency';
import { getExpertBookings } from '../../../../services/bookingService';
import { getSellerCommissions } from '../../../../services/affiliateService';
import { ProfIcon } from '../../../common/ProfIcon';
import { VerificationPanel } from '../VerificationPanel';
import { VerifiedBadge } from '../../../common/VerifiedBadge';

export function Overview({ user, notify, nav, setActive }) {
  const { currentUser } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState({ monthlyRevenue: 0, upcoming: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) { setLoading(false); return; }
    Promise.all([
      getExpertBookings(currentUser.uid),
      getSellerCommissions(currentUser.uid),
    ])
      .then(([data, commissions]) => {
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

        // Revenue comes from the commission ledger, the same source the
        // Earnings section reads, so the two screens can never disagree.
        //
        // It used to be summed off the bookings' `price`, which was wrong twice
        // over: `price` is the LIST price, so a coupon sale was reported at
        // full value, and the expert never receives the whole charge anyway —
        // `sellerAmount` is their 70% of what Stripe actually collected. It
        // also only ever saw bookings, missing every product and subscription
        // sale. A commission doc exists only after money has moved.
        const monthly = commissions
          .filter(c => new Date(c.createdAt) >= monthStart)
          .reduce((sum, c) => sum + (c.sellerAmount || 0), 0) / 100;

        // Confirmed only. A `pending` booking is one whose checkout was never
        // completed, and counting it here told the expert to expect a session
        // nobody had paid for.
        const upcoming = data.filter(b => b.status === 'confirmed').length;

        setStats({ monthlyRevenue: monthly, upcoming });
        setBookings(data.slice(0, 4));
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [currentUser]);

  // These are running totals on the user doc, not per-sale rows, so they can
  // only be shown in the expert's CURRENT currency. Switching currency
  // re-labels them; it doesn't convert what was already earned.
  const fmt = v => formatMoney(v, user);

  const displayStats = [
    { label: 'Selling Earnings', val: fmt((user?.sellingEarnings || 0) / 100), ch: 'All-time', color: 'gr' },
    { label: 'Monthly Revenue', val: fmt(stats.monthlyRevenue), ch: 'Your share, this month', color: 'gr' },
    { label: 'Upcoming Sessions', val: stats.upcoming, ch: 'Paid & confirmed', color: 'tl' },
    { label: 'Affiliate Earnings', val: fmt((user?.affiliateEarnings || 0) / 100), ch: 'From referrals & coupons', color: 'gd' },
  ];

  if (loading) return <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>Loading dashboard...</div>;

  return (
    <>
      {/* Verification sits above everything else — it's the one thing on this
          page an expert can act on that changes how they're seen. Same panel
          as the Settings one, so both always show the same state. */}
      <VerificationPanel user={user} notify={notify} variant="banner" />

      <div style={{ marginBottom: 30 }}>
        <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 8 }}>Dashboard Overview</h2>
        <p style={{ color: 'var(--sl)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
          Welcome back, {user?.name || 'Expert'}!
          {user?.verified && <VerifiedBadge size={15} />}
        </p>
      </div>

      <div className="grid-4" style={{ marginBottom: 40, gap: 20 }}>
        {displayStats.map((s, i) => (
          <div key={i} className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <div className={`stat-badge bg-${s.color}`} style={{ padding: '4px 8px', borderRadius: 4, fontSize: '0.7rem', fontWeight: 700, color: '#fff' }}>{s.ch}</div>
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--gd)', marginBottom: 4 }}>{s.val}</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--sl)', fontWeight: 500 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ gap: 30 }}>
        <div className="card">
          <div style={{ padding: '20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>Recent Bookings</h3>
            <button className="btn btn-gh btn-sm" onClick={() => setActive?.('bookings')}>View All</button>
          </div>
          <div style={{ padding: 20 }}>
            {bookings.length > 0 ? bookings.map((b, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: i < bookings.length - 1 ? '1px solid rgba(0,0,0,0.03)' : 'none' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--gd)' }}>{b.clientName || 'Client'}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--mu)' }}>{b.sessionTitle} · {b.date}</div>
                </div>
                <span className={`tag ${b.status === 'confirmed' ? 'tag-gr' : 'tag-yl'}`} style={{ fontSize: '0.65rem' }}>{b.status}</span>
              </div>
            )) : (
              <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--mu)', fontSize: '0.85rem' }}>No bookings yet</div>
            )}
          </div>
        </div>

        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 20 }}>Quick Actions</h3>
          <div className="grid-2" style={{ gap: 12 }}>
            <button className="btn btn-gr" style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }} onClick={() => setActive?.('offers')}>
              <ProfIcon icon="package" size={24} color="#fff" style={{ background: 'transparent', border: 'none' }} />
              <span style={{ fontSize: '0.8rem' }}>New Offer</span>
            </button>
            <button className="btn btn-gh" style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }} onClick={() => nav('public-profile', { expertId: user?.uid, expert: user })}>
              <ProfIcon icon="users" size={24} />
              <span style={{ fontSize: '0.8rem' }}>My Profile</span>
            </button>
            <button className="btn btn-gh" style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }} onClick={() => setActive?.('affiliate')}>
              <ProfIcon icon="link" size={24} />
              <span style={{ fontSize: '0.8rem' }}>Affiliate</span>
            </button>
            <button className="btn btn-gh" style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }} onClick={() => setActive?.('earnings')}>
              <ProfIcon icon="dollar" size={24} />
              <span style={{ fontSize: '0.8rem' }}>Payouts</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

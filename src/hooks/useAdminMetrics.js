import { useState, useEffect, useMemo } from 'react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { groupByCurrency, currencyOf, DEFAULT_CURRENCY } from '../utils/currency';

/**
 * useAdminMetrics — every figure the admin dashboard shows, live from Firestore.
 *
 * The admin sections used to render `adminData?.something`, but AdminDashboard
 * passes `adminData={{}}` to all of them, so those panels drew blank (empty
 * charts, empty metric grids, empty tables) or fell back to hardcoded sample
 * numbers baked into the components. This hook replaces both with real data.
 *
 * ── Source of truth ──────────────────────────────────────────────────────────
 * `commissions` is the money ledger: one doc per completed sale of any type,
 * written by processCommissionSplit in the Stripe webhook. It carries the
 * charged amount, the split, the currency and the sale type, so every revenue
 * figure here is derived from it rather than re-summed from booking prices
 * (which miss product and subscription sales entirely).
 *
 * ── Currency ─────────────────────────────────────────────────────────────────
 * An expert prices in their own currency and nothing is converted, so amounts
 * from different experts must never be added — see utils/currency.js. Money
 * totals are therefore bucketed per currency via groupByCurrency. Two
 * deliberate exceptions, both ratios: take-rate and the revenue-mix
 * percentages divide mixed sums by mixed sums, so the mixing cancels and the
 * answer ("which sale type earns most") still holds. The bar chart needs one
 * scalar per bar, so it plots the PRIMARY currency alone and says so.
 */

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Tolerates ISO strings (what everything writes today) and Firestore Timestamps. */
function toDate(value) {
  if (!value) return null;
  if (typeof value?.toDate === 'function') return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/** Charged is what the buyer actually paid; saleAmount is the pre-discount alias. */
const chargedOf = (c) => ((c.chargedAmount ?? c.saleAmount) || 0) / 100;
const platformOf = (c) => (c.platformAmount || 0) / 100;

export function useAdminMetrics() {
  const [users, setUsers] = useState([]);
  const [commissions, setCommissions] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [platformStats, setPlatformStats] = useState(null);
  const [loaded, setLoaded] = useState({ users: false, commissions: false, bookings: false });

  useEffect(() => {
    const done = (key) => setLoaded((p) => (p[key] ? p : { ...p, [key]: true }));

    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      done('users');
    }, (err) => { console.error('[adminMetrics] users:', err); done('users'); });

    const unsubCommissions = onSnapshot(collection(db, 'commissions'), (snap) => {
      setCommissions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      done('commissions');
    }, (err) => { console.error('[adminMetrics] commissions:', err); done('commissions'); });

    const unsubBookings = onSnapshot(collection(db, 'bookings'), (snap) => {
      setBookings(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      done('bookings');
    }, (err) => { console.error('[adminMetrics] bookings:', err); done('bookings'); });

    // Aggregate the webhook maintains — mindGigs' own running total, kept as a
    // cross-check against the ledger rather than as the only figure.
    const unsubPlatform = onSnapshot(doc(db, 'platformStats', 'earnings'), (snap) => {
      setPlatformStats(snap.exists() ? snap.data() : null);
    }, (err) => console.error('[adminMetrics] platformStats:', err));

    return () => { unsubUsers(); unsubCommissions(); unsubBookings(); unsubPlatform(); };
  }, []);

  return useMemo(
    () => computeAdminMetrics({ users, commissions, bookings, platformStats, loading: !loaded.users || !loaded.commissions || !loaded.bookings }),
    [users, commissions, bookings, platformStats, loaded],
  );
}

/**
 * The arithmetic, as a pure function — same inputs always give the same
 * figures, which is what makes it testable without a browser or Firestore.
 * `now` is injectable so month-boundary behaviour can be exercised directly.
 */
export function computeAdminMetrics({ users = [], commissions = [], bookings = [], platformStats = null, loading = false, now = new Date() }) {
    // ── People ───────────────────────────────────────────────────────────────
    // `isExpert`, not `role`: since the single-login merge `role` only records
    // what an account picked at signup, so a buyer who later opened a seller
    // profile still reads 'client'. Counting on `role` under-reports experts.
    const isExpert = (u) => u.isExpert === true || u.role === 'expert';
    const experts = users.filter((u) => u.role !== 'admin' && isExpert(u));
    const clients = users.filter((u) => u.role !== 'admin' && !isExpert(u));
    const admins = users.filter((u) => u.role === 'admin');
    const liveExperts = experts.filter((u) => u.profileActive !== false);

    const userBreakdown = [
      { label: 'Experts', count: experts.length, color: 'var(--gl)' },
      { label: 'Clients', count: clients.length, color: 'var(--teal)' },
      { label: 'Admins', count: admins.length, color: 'var(--mu)' },
    ].map((row) => ({
      ...row,
      pct: users.length > 0 ? (row.count / users.length) * 100 : 0,
    }));

    // ── Time windows ─────────────────────────────────────────────────────────
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const dated = commissions
      .map((c) => ({ ...c, date: toDate(c.createdAt) }))
      .filter((c) => c.date);

    const inMonth = dated.filter((c) => c.date >= monthStart);
    const last30 = dated.filter((c) => c.date >= thirtyDaysAgo);

    // ── Currency ─────────────────────────────────────────────────────────────
    const revenueBuckets = groupByCurrency(commissions, chargedOf, (c) => c.currency);
    const platformBuckets = groupByCurrency(commissions, platformOf, (c) => c.currency);
    const sellerBuckets = groupByCurrency(commissions, (c) => (c.sellerAmount || 0) / 100, (c) => c.currency);
    // All three referral channels together — what the platform pays out for
    // introductions, on top of the seller's own cut.
    const affiliateBuckets = groupByCurrency(
      commissions,
      (c) => ((c.sellerReferrerAmount || 0) + (c.buyerReferrerAmount || 0) + (c.couponOwnerAmount || 0)) / 100,
      (c) => c.currency,
    );
    const primaryCurrency = revenueBuckets[0]?.currency || DEFAULT_CURRENCY;
    const otherCurrencies = revenueBuckets.slice(1).map((b) => b.currency);

    // ── Monthly series (last 12 months, oldest first) ────────────────────────
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      const rows = dated.filter((c) => c.date >= start && c.date < end);
      const primaryRows = rows.filter((c) => currencyOf(c.currency).code === primaryCurrency);
      months.push({
        key: `${start.getFullYear()}-${start.getMonth()}`,
        label: MONTH_LABELS[start.getMonth()],
        year: start.getFullYear(),
        count: rows.length,
        // Plotted value: primary currency only, so no two currencies are added.
        primaryRevenue: primaryRows.reduce((s, c) => s + chargedOf(c), 0),
        revenue: groupByCurrency(rows, chargedOf, (c) => c.currency),
        platform: groupByCurrency(rows, platformOf, (c) => c.currency),
      });
    }
    const peak = Math.max(...months.map((m) => m.primaryRevenue), 0);
    // Heights are a percentage of the best month; a flat zero series stays flat
    // rather than dividing by zero and rendering NaN-height bars.
    const chartBars = months.map((m) => (peak > 0 ? Math.round((m.primaryRevenue / peak) * 100) : 0));

    // ── Headline money ───────────────────────────────────────────────────────
    const totalCharged = commissions.reduce((s, c) => s + chargedOf(c), 0);
    const totalPlatform = commissions.reduce((s, c) => s + platformOf(c), 0);
    // A ratio of like-for-like amounts survives the currency mix — each
    // currency's cut over its own revenue, weighted by that currency's share.
    const takeRate = totalCharged > 0 ? (totalPlatform / totalCharged) * 100 : 0;

    const avgSale = groupByCurrency(commissions, chargedOf, (c) => c.currency)
      .map((b) => ({ currency: b.currency, total: b.count > 0 ? b.total / b.count : 0 }));

    // MRR: subscription sales in the last 30 days. Subscriptions are charged
    // per period, so a rolling 30-day window is the closest honest reading.
    const mrr = groupByCurrency(
      last30.filter((c) => c.saleType === 'subscription'),
      chargedOf,
      (c) => c.currency,
    );

    // ── Revenue mix by sale type ─────────────────────────────────────────────
    const MIX = [
      { key: 'booking', label: 'Session Bookings', color: 'var(--gl)' },
      { key: 'subscription', label: 'Subscriptions', color: 'var(--teal)' },
      { key: 'product', label: 'Products & Books', color: 'var(--gold)' },
    ];
    const revenueMix = MIX.map((m) => {
      // Sale type defaults to 'booking' — the value the webhook falls back to.
      const rows = commissions.filter((c) => (c.saleType || 'booking') === m.key);
      const total = rows.reduce((s, c) => s + chargedOf(c), 0);
      return {
        ...m,
        count: rows.length,
        amount: groupByCurrency(rows, chargedOf, (c) => c.currency),
        pct: totalCharged > 0 ? (total / totalCharged) * 100 : 0,
      };
    }).sort((a, b) => b.pct - a.pct);

    // ── Platform health ──────────────────────────────────────────────────────
    const sellingExperts = new Set(commissions.map((c) => c.sellerId).filter(Boolean)).size;
    const lossMaking = commissions.filter((c) => (c.platformAmount || 0) < 0).length;
    const pendingPayouts = groupByCurrency(
      users.filter((u) => (u.pendingPayout || 0) > 0),
      (u) => (u.pendingPayout || 0) / 100,
      (u) => u.currency,
    );

    // ── Most active accounts ─────────────────────────────────────────────────
    // Ranked by how many sales an account appears in, either side of the
    // transaction — the honest reading of "active" on a two-sided platform.
    const activity = new Map();
    const bump = (uid, side) => {
      if (!uid) return;
      const row = activity.get(uid) || { uid, bought: 0, sold: 0 };
      row[side] += 1;
      activity.set(uid, row);
    };
    commissions.forEach((c) => { bump(c.buyerId, 'bought'); bump(c.sellerId, 'sold'); });
    const usersById = new Map(users.map((u) => [u.id, u]));
    const topActiveUsers = [...activity.values()]
      .map((row) => {
        const u = usersById.get(row.uid);
        return {
          ...row,
          name: u?.name || 'Unknown',
          role: u?.role === 'admin' ? 'admin' : (u && isExpert(u) ? 'expert' : 'client'),
          status: u?.status || 'active',
          joined: toDate(u?.createdAt)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) || '—',
          total: row.bought + row.sold,
        };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    // ── Recent transactions ──────────────────────────────────────────────────
    // From the ledger, not from `bookings`: a booking doc only exists for
    // session sales, so a books or subscription purchase never appeared here.
    const recentTransactions = [...dated]
      .sort((a, b) => b.date - a.date)
      .slice(0, 5)
      .map((c) => ({
        id: (c.bookingId || c.id || '').slice(0, 8).toUpperCase() || '—',
        user: c.buyerName || 'Client',
        type: c.saleType === 'subscription' ? 'Subscription'
          : c.saleType === 'product' ? 'Product'
            : 'Session',
        date: c.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        amountCents: (c.chargedAmount ?? c.saleAmount) || 0,
        currency: c.currency,
        status: c.status === 'paid' || c.status === 'confirmed' ? 'completed' : (c.status || 'pending'),
      }));

    return {
      loading,
      users,
      commissions,
      bookings,
      platformStats,

      counts: {
        totalUsers: users.length,
        experts: experts.length,
        liveExperts: liveExperts.length,
        clients: clients.length,
        bookings: bookings.length,
        sales: commissions.length,
        salesThisMonth: inMonth.length,
        sales30d: last30.length,
        sellingExperts,
        lossMaking,
      },

      money: {
        revenue: revenueBuckets,
        platform: platformBuckets,
        seller: sellerBuckets,
        affiliate: affiliateBuckets,
        platformThisMonth: groupByCurrency(inMonth, platformOf, (c) => c.currency),
        avgSale,
        mrr,
        pendingPayouts,
        takeRate,
      },

      chart: { months, chartBars, primaryCurrency, otherCurrencies, peak },
      userBreakdown,
      revenueMix,
      topActiveUsers,
      recentTransactions,
  };
}

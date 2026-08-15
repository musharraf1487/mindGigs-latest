import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import { formatMoney } from '../../../../utils/currency';
import { getExpertBookings } from '../../../../services/bookingService';
import { getSellerCommissions } from '../../../../services/affiliateService';
import { getExpertPurchases } from '../../../../services/purchaseService';
import { getExpertSubscriptions } from '../../../../services/subscriptionService';
import { formatCents } from '../../../../utils/currency';
import { ProfIcon } from '../../../common/ProfIcon';
import { VerificationPanel } from '../VerificationPanel';
import { VerifiedBadge } from '../../../common/VerifiedBadge';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { PenSquare, X, ArrowRight } from 'lucide-react';

/**
 * "Do you want your own blog?" — the one prompt on this page for something the
 * expert doesn't have yet.
 *
 * Creating a blog is a single flag on the user doc rather than a document to
 * write: posts live in their own collection, so `blogEnabled` is what decides
 * whether /{handle}/blog is a page at all. Without it every expert would have a
 * blog URL and most would be empty, which is worse for them and for the site's
 * crawl budget than not having one.
 *
 * Only shown to verified experts, matching the nav gate and firestore.rules.
 * Dismissal is remembered per browser, not on the account: this is an
 * invitation, and someone who isn't interested today shouldn't have to keep
 * closing it, but neither should "no thanks" on a phone mean the prompt is
 * gone forever on their laptop.
 */
const BLOG_PROMPT_DISMISSED = 'mg.blogPromptDismissed';

function CreateBlogBanner({ user, notify, setActive }) {
  const { currentUser } = useAuth();
  const [creating, setCreating] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(BLOG_PROMPT_DISMISSED) === '1'; } catch { return false; }
  });

  if (!user?.verified || user?.blogEnabled || dismissed) return null;

  const dismiss = () => {
    try { localStorage.setItem(BLOG_PROMPT_DISMISSED, '1'); } catch { /* private mode */ }
    setDismissed(true);
  };

  const create = async () => {
    if (!currentUser?.uid) return;
    if (!user?.handle) {
      notify?.('Set your public profile URL in Settings first — your blog lives at that address.', 'warn');
      return;
    }
    setCreating(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { blogEnabled: true });
      notify?.('Your blog is ready. Write your first post!');
      // Straight into the editor's home rather than just closing the banner —
      // the click said "yes I want this", and an empty Overview would leave
      // them hunting the sidebar for where it went.
      setActive?.('blog');
    } catch (err) {
      console.error('Failed to enable blog:', err);
      notify?.('Could not create your blog. Please try again.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={{
      position: 'relative', marginBottom: 24, padding: '18px 20px', borderRadius: 14,
      background: 'linear-gradient(135deg, rgba(26,184,160,0.10), rgba(26,184,160,0.03))',
      border: '1px solid rgba(26,184,160,0.28)',
      display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
    }}>
      <div style={{
        width: 42, height: 42, borderRadius: 12, flexShrink: 0,
        background: 'rgba(26,184,160,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <PenSquare size={20} color="var(--teal)" />
      </div>
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', fontSize: '0.95rem' }}>
          Do you want to have your own blog?
        </div>
        <div style={{ fontSize: '0.82rem', color: 'var(--mu)', marginTop: 3 }}>
          Publish articles at <strong>mindgigs.com/{user?.handle || 'your-handle'}/blog</strong> — found on Google, and linked from your profile.
        </div>
      </div>
      <button className="btn btn-gr" onClick={create} disabled={creating} style={{ flexShrink: 0 }}>
        {creating ? 'Creating…' : <>Create <ArrowRight size={15} /></>}
      </button>
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        title="Not now"
        style={{
          position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 7,
          border: 'none', background: 'transparent', color: 'var(--mu)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function Overview({ user, notify, nav, setActive }) {
  const { currentUser } = useAuth();
  const [bookings, setBookings] = useState([]);
  // Product, book and custom-offering sales plus subscription sign-ups. These
  // never appeared anywhere on the selling side — getExpertPurchases existed
  // but nothing called it — so an expert who sold a book had no record of it
  // outside the buyer's own dashboard. Free ($0) sales are included: they are
  // still someone taking the expert's work, and they are the ONLY kind that
  // shows up nowhere else, since a £0 sale produces no commission row and
  // moves no earnings total.
  const [sales, setSales] = useState([]);
  const [stats, setStats] = useState({ monthlyRevenue: 0, upcoming: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) { setLoading(false); return; }
    Promise.all([
      getExpertBookings(currentUser.uid),
      getSellerCommissions(currentUser.uid),
      getExpertPurchases(currentUser.uid),
      getExpertSubscriptions(currentUser.uid),
    ])
      .then(([data, commissions, purchases, subscriptions]) => {
        setSales(
          [
            ...purchases.map((p) => ({
              id: p.id,
              title: p.itemTitle || 'Digital item',
              buyer: p.buyerEmail || 'Buyer',
              price: p.price,
              currency: p.currency,
              createdAt: p.createdAt,
              kind: 'one-off',
            })),
            ...subscriptions.map((s) => ({
              id: s.id,
              title: s.itemTitle || 'Subscription',
              buyer: s.buyerEmail || 'Subscriber',
              price: s.price,
              currency: s.currency,
              createdAt: s.createdAt,
              kind: s.status === 'cancelled' ? 'cancelled' : 'subscription',
            })),
          ]
            // ISO timestamps, so a string compare is a date compare.
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        );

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

      {/* Below verification on purpose — the blog is gated on being verified,
          so an unverified expert should read the panel that gets them there
          before an invitation they can't accept yet. */}
      <CreateBlogBanner user={user} notify={notify} setActive={setActive} />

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

        {/* Sales of everything that isn't a booking: products, books, custom
            offerings and subscriptions. Nothing on the selling side showed
            these before, so a book going out — free ones especially — left no
            trace anywhere the expert could see. */}
        <div className="card">
          <div style={{ padding: '20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>Recent Sales</h3>
            <button className="btn btn-gh btn-sm" onClick={() => setActive?.('earnings')}>View All</button>
          </div>
          <div style={{ padding: 20 }}>
            {sales.length > 0 ? sales.slice(0, 4).map((s, i, shown) => (
              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: i < shown.length - 1 ? '1px solid rgba(0,0,0,0.03)' : 'none' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--gd)', overflowWrap: 'anywhere' }}>{s.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--mu)', overflowWrap: 'anywhere' }}>
                    {s.buyer}{s.createdAt ? ` · ${new Date(s.createdAt).toLocaleDateString()}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--gd)' }}>
                    {/* A free download still gets a row — it is the only kind
                        of sale that appears in no earnings figure anywhere. */}
                    {s.price ? formatCents(s.price, s.currency) : 'Free'}
                  </div>
                  {s.kind !== 'one-off' && (
                    <span className={`tag ${s.kind === 'cancelled' ? 'tag-rd' : 'tag-gr'}`} style={{ fontSize: '0.62rem' }}>
                      {s.kind === 'cancelled' ? 'cancelled' : 'subscription'}
                    </span>
                  )}
                </div>
              </div>
            )) : (
              <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--mu)', fontSize: '0.85rem' }}>No product or book sales yet</div>
            )}
          </div>
        </div>
      </div>

      {/* Full width now that Recent Sales has taken the other half of the row
          above — in a grid-2 on its own it would sit as a stranded half-card. */}
      <div style={{ marginTop: 30 }}>
        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 20 }}>Quick Actions</h3>
          <div className="grid-4" style={{ gap: 12 }}>
            <button className="btn btn-gr" style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }} onClick={() => setActive?.('offers')}>
              <ProfIcon icon="package" size={24} color="#fff" style={{ background: 'transparent', border: 'none' }} />
              <span style={{ fontSize: '0.8rem' }}>New Offer</span>
            </button>
            <button className="btn btn-gh" style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }} onClick={() => nav('public-profile', { expertId: user?.uid, expert: user })}>
              <ProfIcon icon="users" size={24} />
              <span style={{ fontSize: '0.8rem' }}>My Profile</span>
            </button>
            {/* Opens the Blog SECTION, not the public page. My Profile next to
                it goes to the public profile, so the asymmetry is deliberate:
                there is nothing to *do* on a public profile, whereas writing
                and editing posts is the whole point of having a blog. The
                section carries its own "View blog" link out to the public page. */}
            {user?.blogEnabled && (
              <button
                className="btn btn-gh"
                style={{ padding: 16, height: 'auto', flexDirection: 'column', gap: 10 }}
                onClick={() => setActive?.('blog')}
              >
                <PenSquare size={24} color="var(--gd)" />
                <span style={{ fontSize: '0.8rem' }}>My Blog</span>
              </button>
            )}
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

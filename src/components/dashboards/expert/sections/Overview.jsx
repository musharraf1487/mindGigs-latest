import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import { formatMoney } from '../../../../utils/currency';
import { getExpertBookings } from '../../../../services/bookingService';
import { getSellerCommissions } from '../../../../services/affiliateService';
import { getExpertPurchases } from '../../../../services/purchaseService';
import { getExpertSubscriptions } from '../../../../services/subscriptionService';
import { formatCents } from '../../../../utils/currency';
import { VerificationPanel } from '../VerificationPanel';
import { VerifiedBadge } from '../../../common/VerifiedBadge';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { PenSquare, X, ArrowRight, Calendar, ShoppingBag, RefreshCw, Package, UserRound, Link2, DollarSign } from 'lucide-react';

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

  // Three, not four: Monthly Revenue came off. It was a second money figure
  // sitting beside all-time earnings, and on a page that also has an Earnings
  // section it read as clutter rather than signal — the Earnings section is
  // where the month-by-month view belongs.
  const displayStats = [
    { label: 'Selling earnings', val: fmt((user?.sellingEarnings || 0) / 100), ch: 'All-time', color: 'gr' },
    { label: 'Upcoming sessions', val: stats.upcoming, ch: 'Paid & confirmed', color: 'tl' },
    { label: 'Affiliate earnings', val: fmt((user?.affiliateEarnings || 0) / 100), ch: 'Referrals & coupons', color: 'gd' },
  ];

  // Bookings and non-booking sales in ONE recent-activity feed rather than two
  // side-by-side cards. Two cards was most of what made this page feel busy:
  // each carried its own header, its own "View all", its own empty state, and
  // between them they pushed the actions below the fold. One list with a small
  // icon telling the two kinds apart says the same thing in a third of the
  // space. Newest first, capped, and each row deep-links to its section.
  const activity = [
    ...bookings.map((b) => ({
      id: `b-${b.id || b.date}-${b.clientName}`,
      kind: 'booking',
      title: b.clientName || 'Client',
      meta: [b.sessionTitle, b.date].filter(Boolean).join(' · '),
      right: b.status,
      tag: b.status === 'confirmed' ? 'tag-gr' : 'tag-yl',
      when: b.createdAt || b.date || '',
      go: 'incoming-bookings',
    })),
    ...sales.map((x) => ({
      id: `s-${x.id}`,
      kind: x.kind === 'subscription' || x.kind === 'cancelled' ? 'subscription' : 'sale',
      title: x.title,
      meta: [x.buyer, x.createdAt ? new Date(x.createdAt).toLocaleDateString() : ''].filter(Boolean).join(' · '),
      // A free download still gets a row — it is the only kind of sale that
      // appears in no earnings figure anywhere.
      right: x.price ? formatCents(x.price, x.currency) : 'Free',
      tag: x.kind === 'cancelled' ? 'tag-rd' : null,
      when: x.createdAt || '',
      go: 'earnings',
    })),
  ]
    .sort((a, b) => String(b.when).localeCompare(String(a.when)))
    .slice(0, 6);

  const KIND_ICON = {
    booking: <Calendar size={14} color="var(--teal)" />,
    sale: <ShoppingBag size={14} color="var(--gb)" />,
    subscription: <RefreshCw size={14} color="var(--gl)" />,
  };

  if (loading) return <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>Loading dashboard...</div>;

  // Quick actions live in a narrow right-hand rail as small, uniform, icon-led
  // buttons. Vertical because a rail reads as "things you can do from here"
  // without competing with the numbers; small because none of these is the
  // page's main event — they are shortcuts.
  const actions = [
    { key: 'custom-offerings', label: 'New offer', icon: <Package size={15} />, primary: true, run: () => setActive?.('custom-offerings') },
    { key: 'profile', label: 'My profile', icon: <UserRound size={15} />, run: () => nav('public-profile', { expertId: user?.uid, expert: user }) },
    // Opens the Blog SECTION, not the public page: there is nothing to *do* on
    // a public page, whereas writing is the point of having a blog.
    ...(user?.blogEnabled ? [{ key: 'blog', label: 'My blog', icon: <PenSquare size={15} />, run: () => setActive?.('blog') }] : []),
    { key: 'affiliate', label: 'Affiliate', icon: <Link2 size={15} />, run: () => setActive?.('affiliate') },
    { key: 'earnings', label: 'Payouts', icon: <DollarSign size={15} />, run: () => setActive?.('earnings') },
    { key: 'bookings', label: 'Incoming bookings', icon: <Calendar size={15} />, run: () => setActive?.('incoming-bookings') },
  ];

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

      <div style={{ marginBottom: 20, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, fontFamily: 'var(--fu)' }}>Selling overview</h2>
        <span style={{ color: 'var(--mu)', fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          Welcome back, {user?.name || 'Expert'}
          {user?.verified && <VerifiedBadge size={13} />}
        </span>
      </div>

      <div className="ov-grid">
        {/* ── main column ── */}
        <div style={{ minWidth: 0 }}>
          <div className="ov-stats">
            {displayStats.map((st, i) => (
              <div key={i} className="stat-card ov-stat">
                {/* `.stat-badge`/`.bg-*` never existed in the stylesheet, so this
                    used to render white-on-white and vanish. A quiet caption
                    beats a coloured chip here anyway — the number is the point. */}
                <div style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--mu)', marginBottom: 8 }}>{st.ch}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--gd)', lineHeight: 1.15, marginBottom: 2 }}>{st.val}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--sl)', fontWeight: 500 }}>{st.label}</div>
              </div>
            ))}
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gd)', margin: 0 }}>Recent activity</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-gh btn-sm" style={{ padding: '4px 10px', fontSize: '0.74rem' }} onClick={() => setActive?.('incoming-bookings')}>Bookings</button>
                <button className="btn btn-gh btn-sm" style={{ padding: '4px 10px', fontSize: '0.74rem' }} onClick={() => setActive?.('earnings')}>Sales</button>
              </div>
            </div>
            <div style={{ padding: '4px 16px' }}>
              {activity.length ? activity.map((a, i) => (
                <div
                  key={a.id}
                  onClick={() => setActive?.(a.go)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', cursor: 'pointer',
                    borderBottom: i < activity.length - 1 ? '1px solid rgba(0,0,0,0.04)' : 'none',
                  }}
                >
                  <div style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, background: 'rgba(0,0,0,0.035)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {KIND_ICON[a.kind]}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--gd)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--mu)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.meta}</div>
                  </div>
                  {a.tag
                    ? <span className={`tag ${a.tag}`} style={{ fontSize: '0.62rem', flexShrink: 0 }}>{a.right}</span>
                    : <span style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--gd)', flexShrink: 0 }}>{a.right}</span>}
                </div>
              )) : (
                <div style={{ textAlign: 'center', padding: '26px 0', color: 'var(--mu)', fontSize: '0.82rem' }}>
                  No bookings or sales yet — your first ones will show up here.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── actions rail ── */}
        <aside className="ov-rail">
          <div className="card" style={{ padding: 12 }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--mu)', padding: '2px 4px 8px' }}>Quick actions</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {actions.map((a) => (
                <button
                  key={a.key}
                  className={`btn btn-sm ${a.primary ? 'btn-gr' : 'btn-gh'}`}
                  onClick={a.run}
                  style={{ justifyContent: 'flex-start', gap: 9, padding: '8px 10px', fontSize: '0.8rem', width: '100%' }}
                >
                  {a.icon}
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}

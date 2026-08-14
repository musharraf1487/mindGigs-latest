import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard, Briefcase, Calendar, RefreshCw, Package, BookOpen, Award,
  Sparkles, Rocket, DollarSign, Settings as SettingsIcon, LogOut, Search,
  Home, ShoppingBag, ArrowLeftRight, Mail, PenSquare,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext';
import { DashShell, SidebarCollapseButton, useSidebar } from '../common/DashShell';
import { ProfileMenu } from '../common/ProfileMenu';

// Shared — one referral identity, one screen, both modes.
import { Affiliate } from './sections/Affiliate';

// Selling side
import { Overview as ExpertOverview } from './expert/sections/Overview';
import { Offers } from './expert/sections/Offers';
import { Bookings as ExpertBookings } from './expert/sections/Bookings';
import { Sessions } from './expert/sections/Sessions';
import { Subscriptions } from './expert/sections/Subscriptions';
import { Products } from './expert/sections/Products';
import { Books } from './expert/sections/Books';
import { Highlights } from './expert/sections/Highlights';
import { CustomOfferings } from './expert/sections/CustomOfferings';
import { Newsletter } from './expert/sections/Newsletter';
import { Blog } from './expert/sections/Blog';
import { Earnings as SellingEarnings } from './expert/sections/Earnings';
import { Settings as ExpertSettings } from './expert/sections/Settings';

// Buying side
import {
  ClientOverview, ClientBookings, ClientPurchases, ClientSettings,
} from './client/ClientSections';

import { getClientBookings, cancelBooking } from '../../services/bookingService';
import { getClientPurchases } from '../../services/purchaseService';
import { groupByCurrency } from '../../utils/currency';

/**
 * The one dashboard.
 *
 * Before the single-login merge this was two components behind two routes,
 * reachable only by logging into two different accounts. Now one account holds
 * both sides and `activeMode` decides which nav and which sections render —
 * the Fiverr model, where switching to selling is a toggle, not a login.
 *
 * The section components themselves are untouched on both sides; all that
 * changed is who owns the shell around them. Affiliate is deliberately present
 * in BOTH navs and is literally the same component, because a user's referral
 * code doesn't belong to one hat or the other.
 */

const CLIENT_NAV = [
  { key: 'overview', label: 'Overview', icon: <Home size={18} color="var(--teal)" />, group: 'MAIN' },
  { key: 'purchases', label: 'Purchases', icon: <Package size={18} color="var(--teal)" />, group: 'MAIN' },
  { key: 'affiliate', label: 'Affiliate', icon: <Rocket size={18} color="var(--teal)" />, group: 'EARNINGS' },
  { key: 'settings', label: 'Settings', icon: <SettingsIcon size={18} color="var(--teal)" />, group: 'ACCOUNT' },
];
const CLIENT_GROUPS = ['MAIN', 'EARNINGS', 'ACCOUNT'];

const EXPERT_NAV = [
  { key: 'overview', label: 'Overview', icon: <LayoutDashboard size={18} color="var(--teal)" />, group: 'MAIN' },
  { key: 'offers', label: 'My Offers', icon: <Briefcase size={18} color="var(--teal)" />, group: 'MANAGEMENT' },
  { key: 'bookings', label: 'Bookings', icon: <Calendar size={18} color="var(--teal)" />, group: 'MANAGEMENT' },
  { key: 'sessions', label: '1:1 Sessions', icon: <Calendar size={18} color="var(--teal)" />, group: 'OFFERINGS' },
  { key: 'subscriptions', label: 'Subscriptions', icon: <RefreshCw size={18} color="var(--teal)" />, group: 'OFFERINGS' },
  { key: 'products', label: 'Digital Products', icon: <Package size={18} color="var(--teal)" />, group: 'OFFERINGS' },
  { key: 'books', label: 'Books', icon: <BookOpen size={18} color="var(--teal)" />, group: 'OFFERINGS' },
  { key: 'highlights', label: 'Highlights', icon: <Award size={18} color="var(--teal)" />, group: 'OFFERINGS' },
  { key: 'custom-offerings', label: 'Custom Offerings', icon: <Sparkles size={18} color="var(--teal)" />, group: 'OFFERINGS' },
  { key: 'affiliate', label: 'Affiliate', icon: <Rocket size={18} color="var(--teal)" />, group: 'NETWORK' },
  // Verified experts only — see `verifiedOnly` handling in Dashboard below and
  // the matching gate in firestore.rules. A blog is a public, indexable page
  // published under the mindgigs.com domain, so it is tied to a vetted account.
  { key: 'blog', label: 'Blog', icon: <PenSquare size={18} color="var(--teal)" />, group: 'NETWORK', verifiedOnly: true },
  { key: 'newsletter', label: 'Newsletter', icon: <Mail size={18} color="var(--teal)" />, group: 'NETWORK' },
  { key: 'earnings', label: 'Earnings', icon: <DollarSign size={18} color="var(--teal)" />, group: 'NETWORK' },
  { key: 'settings', label: 'Settings', icon: <SettingsIcon size={18} color="var(--teal)" />, group: 'ACCOUNT' },
];
const EXPERT_GROUPS = ['MAIN', 'MANAGEMENT', 'OFFERINGS', 'NETWORK', 'ACCOUNT'];

/* ── Sidebar mode toggle ── */

function ModeSwitch({ mode, isExpert, profileComplete, onSwitch, collapsed }) {
  const toExpert = mode === 'client';
  const label = !toExpert
    ? 'Switch to Buying'
    : profileComplete ? 'Switch to Selling'
    : isExpert ? 'Finish Your Profile'
    : 'Become an Expert';
  const sub = !toExpert
    ? 'Book and buy from experts'
    : profileComplete ? 'Manage your offers'
    : isExpert ? 'A few steps left before you can sell'
    : 'Set up a profile first';

  const Icon = toExpert ? Briefcase : ShoppingBag;

  // Collapsed, the two lines of copy have nowhere to go — the switch becomes a
  // single square that says the same thing on hover.
  if (collapsed) {
    return (
      <div style={{ padding: '12px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <button
          onClick={onSwitch}
          className="rail-btn"
          title={`${label} — ${sub}`}
          aria-label={label}
          style={{ background: 'rgba(26,184,160,0.12)', border: '1px solid rgba(26,184,160,0.28)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(26,184,160,0.2)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(26,184,160,0.12)'}
        >
          <Icon size={17} color="var(--teal)" />
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
      <button
        onClick={onSwitch}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
          borderRadius: 10, cursor: 'pointer', textAlign: 'left', transition: 'all 0.18s',
          background: 'rgba(26,184,160,0.12)', border: '1px solid rgba(26,184,160,0.28)',
        }}
        onMouseEnter={e => e.currentTarget.style.background = 'rgba(26,184,160,0.2)'}
        onMouseLeave={e => e.currentTarget.style.background = 'rgba(26,184,160,0.12)'}
      >
        <div style={{
          width: 30, height: 30, borderRadius: '50%', background: 'rgba(26,184,160,0.2)', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={15} color="var(--teal)" />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fff' }}>{label}</div>
          <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.5)' }}>{sub}</div>
        </div>
        <ArrowLeftRight size={14} color="rgba(255,255,255,0.45)" style={{ flexShrink: 0 }} />
      </button>
    </div>
  );
}

/* ── Sidebar ── */

function Sidebar({ mode, isExpert, profileComplete, navItems, groups, active, setActive, nav, logout, onSwitchMode, user }) {
  const { collapsed } = useSidebar();
  const roleLine = mode === 'expert' ? 'Selling' : 'Buying';

  return (
    <div className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-main" onClick={() => nav('landingboard')}>
          <div className="sidebar-logo-dot" />
          <span className="sidebar-logo-mark">mind<span style={{ color: 'var(--teal)' }}>G</span>igs</span>
          <span className={`sidebar-role-badge role-${mode}`}>{mode === 'expert' ? 'Expert' : 'Client'}</span>
        </div>
        <SidebarCollapseButton />
      </div>

      <ModeSwitch mode={mode} isExpert={isExpert} profileComplete={profileComplete} onSwitch={onSwitchMode} collapsed={collapsed} />

      <nav className="sidebar-nav">
        {groups.map((group, gi) => (
          <div key={group}>
            {collapsed
              // The group heading is the one thing a 76px rail can't show, so a
              // rule stands in for it and the sections still read as grouped
              // rather than as one undifferentiated stack.
              ? (gi > 0 && <div className="nav-group-sep" />)
              : <div className="nav-group-label">{group}</div>}
            {navItems.filter(i => i.group === group).map(item => (
              <button
                key={item.key}
                className={`nav-item ${active === item.key ? 'active' : ''}`}
                onClick={() => setActive(item.key)}
                title={collapsed ? item.label : undefined}
              >
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        {mode === 'client' && (
          collapsed ? (
            <button
              onClick={() => nav('experts')}
              className="rail-btn"
              title="Find Experts"
              aria-label="Find Experts"
              style={{ background: 'rgba(26,184,160,0.12)', border: '1px solid rgba(26,184,160,0.28)', color: 'var(--teal)', marginBottom: 10 }}
            >
              <Search size={17} />
            </button>
          ) : (
            <button className="btn btn-gr w-full btn-sm" onClick={() => nav('experts')} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Search size={16} /> Find Experts
              </div>
            </button>
          )
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, justifyContent: collapsed ? 'center' : 'flex-start' }}>
          <div
            title={collapsed ? `${user?.name} — ${roleLine}` : undefined}
            style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', border: '1px solid rgba(26,184,160,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            <Briefcase size={15} color="var(--teal)" />
          </div>
          {!collapsed && (
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.name}</div>
              <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)' }}>{roleLine}</div>
            </div>
          )}
        </div>
        <button onClick={() => { logout(); nav('home'); }}
          title={collapsed ? 'Logout' : undefined}
          style={{ width: '100%', padding: 8, borderRadius: 6, background: 'rgba(232,68,68,0.12)', color: '#e84444', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', border: '1px solid rgba(232,68,68,0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <LogOut size={16} />{!collapsed && ' Logout'}
          </div>
        </button>
      </div>
    </div>
  );
}

/* ── Main ── */

export function Dashboard({ user, nav, logout, notify, initialSection }) {
  const { currentUser, activeMode, isExpert, expertProfileComplete, switchMode } = useAuth();
  const mode = activeMode === 'expert' ? 'expert' : 'client';

  // An expert-mode session with an unfinished profile has nothing to show —
  // no offers, no bookings, nothing to manage — so it goes to the wizard
  // instead of rendering an empty dashboard. Covers a signup that never
  // finished, a converted buyer who abandoned the wizard, and a stale
  // activeMode left on the doc.
  useEffect(() => {
    if (mode === 'expert' && !expertProfileComplete) nav('onboarding');
    // `nav` is a fresh closure every App render, so it's deliberately not a
    // dependency — including it would re-fire this on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, expertProfileComplete]);

  // `verifiedOnly` items drop out of the nav for an unverified expert. The
  // section is unreachable rather than merely hidden: the fallback effect below
  // bounces `active` to overview when it isn't in this list, and firestore.rules
  // refuses the writes regardless of what the client renders.
  const navItems = useMemo(
    () => (mode === 'expert' ? EXPERT_NAV : CLIENT_NAV).filter(i => !i.verifiedOnly || user?.verified),
    [mode, user?.verified],
  );
  const groups = mode === 'expert' ? EXPERT_GROUPS : CLIENT_GROUPS;

  const [active, setActive] = useState(initialSection || 'overview');

  // A deep link from the profile menu ("Affiliate", "Settings") arrives as a
  // nav ctx rather than a route, so react to it after mount too.
  useEffect(() => {
    if (initialSection) setActive(initialSection);
  }, [initialSection]);

  // Both navs share 'overview', 'settings' and 'affiliate'; everything else is
  // mode-specific, so a section that doesn't exist on this side falls back to
  // overview rather than rendering nothing.
  useEffect(() => {
    if (!navItems.some(i => i.key === active)) setActive('overview');
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Buying-side data. Loaded here (not in the sections) because Overview
        and Bookings render off the same list, and cancelling from one has to
        update the other. ── */
  const [realBookings, setRealBookings] = useState([]);
  // Per-currency buckets, not a single number — see the note where it's built.
  const [totalSpent, setTotalSpent] = useState([]);

  useEffect(() => {
    if (mode !== 'client' || !currentUser?.uid) return;
    let cancelled = false;

    Promise.all([
      getClientBookings(currentUser.uid),
      getClientPurchases(currentUser.uid),
    ])
      .then(([bookings, purchases]) => {
        if (cancelled) return;
        setRealBookings(bookings);
        // Total spent = paid bookings + product purchases. Both are only ever
        // marked paid / created by stripeWebhook after Stripe confirms payment
        // — never by the "Book Now"/"Buy" click itself, so an abandoned
        // checkout never counts here.
        //
        // `chargedAmount` over `price` because a coupon makes them differ:
        // `price` is what the session was listed at, `chargedAmount` is what
        // actually left the buyer's card. Falls back for bookings paid before
        // the discount existed, where the two were identical.
        //
        // Bucketed by currency rather than summed. A buyer can buy from a
        // London expert and a Riyadh expert in the same week, and
        // "£120 + SR 700 = 820" is not a number anyone should be shown. Each
        // row carries the currency its seller charged in (stamped by
        // stripeWebhook); rows written before multi-currency carry none and
        // resolve to USD, which is what they were.
        const spendRows = [
          ...bookings
            .filter(b => b.paymentStatus === 'paid')
            .map(b => ({ amount: (b.chargedAmount ?? b.price ?? 0) / 100, currency: b.currency })),
          ...purchases.map(p => ({ amount: (p.price || 0) / 100, currency: p.currency })),
        ];
        setTotalSpent(groupByCurrency(spendRows, r => r.amount, r => r.currency));
      })
      .catch(err => console.error('Failed to fetch bookings:', err));

    return () => { cancelled = true; };
  }, [mode, currentUser?.uid]);

  const handleCancelBooking = async (booking) => {
    if (!booking.id) return notify('Cannot cancel this booking.', 'warn');
    try {
      await cancelBooking(booking.id);
      setRealBookings(prev => prev.map(b => b.id === booking.id ? { ...b, status: 'cancelled' } : b));
      notify('Booking cancelled successfully');
    } catch {
      notify('Failed to cancel booking', 'error');
    }
  };

  const handleSwitchMode = async () => {
    const next = mode === 'expert' ? 'client' : 'expert';
    if (next === 'expert' && !expertProfileComplete) {
      // Two cases, one destination. A buyer who has never sold (`!isExpert`)
      // is becoming an expert; a seller whose wizard was never finished is
      // just resuming it — same flow, different wording.
      nav('onboarding', { becomingExpert: !isExpert });
      return;
    }
    await switchMode(next);
    notify(next === 'expert' ? 'Switched to selling.' : 'Switched to buying.');
  };

  const renderSection = () => {
    if (mode === 'expert') {
      switch (active) {
        case 'overview': return <ExpertOverview user={user} notify={notify} nav={nav} setActive={setActive} />;
        case 'offers': return <Offers user={user} notify={notify} />;
        case 'bookings': return <ExpertBookings user={user} notify={notify} />;
        case 'sessions': return <Sessions user={user} notify={notify} />;
        case 'subscriptions': return <Subscriptions user={user} notify={notify} />;
        case 'products': return <Products user={user} notify={notify} />;
        case 'books': return <Books user={user} notify={notify} />;
        case 'highlights': return <Highlights user={user} notify={notify} />;
        case 'custom-offerings': return <CustomOfferings user={user} notify={notify} />;
        case 'affiliate': return <Affiliate user={user} notify={notify} />;
        case 'blog': return <Blog user={user} notify={notify} />;
      case 'newsletter': return <Newsletter user={user} notify={notify} />;
        case 'earnings': return <SellingEarnings user={user} notify={notify} />;
        case 'settings': return <ExpertSettings user={user} notify={notify} logout={logout} nav={nav} />;
        default: return <ExpertOverview user={user} notify={notify} nav={nav} setActive={setActive} />;
      }
    }

    switch (active) {
      case 'overview': return (
        <>
          <ClientOverview nav={nav} realBookings={realBookings} totalSpent={totalSpent} />
          {/* Anchored so the overview's "waiting for payment" banner can send
              the buyer straight here — clients have no separate Bookings nav
              item, the table lives on this same page. */}
          <div id="client-bookings" style={{ marginTop: 28, scrollMarginTop: 20 }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 16, fontSize: '1.05rem' }}>My Bookings</div>
            <ClientBookings nav={nav} notify={notify} realBookings={realBookings} onCancelBooking={handleCancelBooking} currentUser={currentUser} />
          </div>
        </>
      );
      case 'purchases': return <ClientPurchases notify={notify} nav={nav} />;
      case 'affiliate': return <Affiliate user={user} notify={notify} />;
      case 'settings': return <ClientSettings notify={notify} user={user} />;
      default: return <ClientOverview nav={nav} realBookings={realBookings} totalSpent={totalSpent} />;
    }
  };

  return (
    <DashShell
      sidebar={
        <Sidebar
          mode={mode}
          isExpert={isExpert}
          profileComplete={expertProfileComplete}
          navItems={navItems}
          groups={groups}
          active={active}
          setActive={setActive}
          nav={nav}
          logout={logout}
          onSwitchMode={handleSwitchMode}
          user={user}
        />
      }
      topbarTitle={navItems.find(i => i.key === active)?.label || 'Dashboard'}
      topbarRight={
        <div className="topbar-user">
          <div style={{ fontSize: '0.82rem', color: '#666' }}>
            {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
          </div>
          <ProfileMenu nav={nav} notify={notify} />
        </div>
      }
    >
      {renderSection()}
    </DashShell>
  );
}

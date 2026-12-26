import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard, LayoutGrid, Briefcase, Calendar, Package, BookOpen, Award,
  Sparkles, DollarSign, LogOut, Search, User as UserIcon, Bell, CreditCard,
  Mail, PenSquare, ShoppingBag, ArrowRight, TrendingUp, ChevronDown, Link2, History,
  UserRound, ExternalLink, MessageSquare,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext';
import { DashShell, SidebarCollapseButton, useSidebar } from '../common/DashShell';
import { ProfileMenu } from '../common/ProfileMenu';
import { OnboardingPage } from '../pages/OnboardingPage';
import { peekPendingIntent, clearPendingIntent } from '../../services/pendingIntentService';
import { subscribeToUnreadTotal } from '../../services/messagingService';

// Shared — one referral identity, one screen, for everyone.
import { Affiliate } from './sections/Affiliate';
import { Messaging } from './sections/Messaging';

// Selling side. (The seller Overview screen is deliberately not imported: the
// seller nav no longer carries an Overview entry — see GROUPS.)
import { Bookings as ExpertBookings } from './expert/sections/Bookings';
import { Sessions } from './expert/sections/Sessions';
import { Products } from './expert/sections/Products';
import { Books } from './expert/sections/Books';
import { Highlights } from './expert/sections/Highlights';
import { CustomOfferings } from './expert/sections/CustomOfferings';
import { Newsletter } from './expert/sections/Newsletter';
import { Blog } from './expert/sections/Blog';
import { Earnings as SellingEarnings } from './expert/sections/Earnings';
import { Insights } from './expert/sections/Insights';

// Buying side
import {
  ClientOverview, ClientBookings, ClientPurchases,
} from './client/ClientSections';

// One settings page for the whole account
import { Settings } from './Settings';

import { getClientBookings, cancelBooking } from '../../services/bookingService';
import { getClientPurchases } from '../../services/purchaseService';
import { groupByCurrency } from '../../utils/currency';

/**
 * The one dashboard — and now genuinely one.
 *
 * History, because it explains the shape:
 *   • Before 2026-07-31 there were two dashboards behind two logins.
 *   • The single-login merge collapsed them into this file, but kept a TOGGLE:
 *     `activeMode` picked a buying nav OR a selling nav, and you switched
 *     between them from a button at the top of the sidebar.
 *   • This version drops the toggle. There is one nav. Everyone gets the buying
 *     sections; an account with a seller profile ALSO gets the selling sections,
 *     side by side, in their own groups. Nothing is switched — it's either
 *     there or it isn't.
 *
 * "Is there a seller profile" is `isExpert` (see isSellerAccount in
 * AuthContext), NOT `onboardingComplete`. Plenty of long-standing experts skipped
 * the wizard and built their profile from the dashboard, and gating on the
 * wizard flag would silently take their selling tools away — the exact trap the
 * backfill notes warn about. New accounts only get `isExpert` when they finish
 * activation, so "no half-activated state" still holds for everyone new.
 *
 * The section components are the same ones the two old dashboards used. All
 * that changed is the shell around them and, for Settings, the merge of the
 * expert and buyer variants into one tabbed page.
 */

// See GROUPS below for how the seller half is gated and marked — the same
// shell, subtly labelled, rather than two visually different dashboards.
//
// Icons carry no colour of their own: they inherit the nav item's colour, so
// the active section's icon lights up teal and the rest stay muted. Painting
// every icon teal (which is what this used to do) meant fifteen equally loud
// rows and no way to see which one you were standing in.
const NAV = [
  // Buyer-only home. A seller's dashboard opens straight into Buy/Sell — see
  // the MAIN group note below.
  { key: 'overview', label: 'Overview', icon: <LayoutDashboard size={18} />, group: 'MAIN' },
  // Every account, buyer or seller — its own group because MAIN is buyer-only,
  // and a seller is exactly who gets messaged from their public profile.
  { key: 'messages', label: 'Messages', icon: <MessageSquare size={18} />, group: 'INBOX' },

  { key: 'my-bookings', label: 'My Bookings', icon: <Calendar size={18} />, group: 'BUY' },
  { key: 'purchases', label: 'My Purchases', icon: <ShoppingBag size={18} />, group: 'BUY' },

  // One referral identity — see Affiliate.jsx `view`. History is folded into the
  // Earnings view, so there's no separate History row.
  { key: 'affiliate', label: 'Links & Codes', icon: <Link2 size={18} />, group: 'AFFILIATE' },
  { key: 'affiliate-earnings', label: 'Earnings & History', icon: <DollarSign size={18} />, group: 'AFFILIATE' },

  // The storefront itself, first: it's the thing every row under it feeds. It
  // opens Settings on its `expert` tab — same page as the Account rows, filed
  // under Sell because editing your seller profile is selling work, not
  // account admin.
  { key: 'account-expert', label: 'Expert Profile', icon: <UserIcon size={18} />, group: 'SELL', tab: 'expert' },
  { key: 'insights', label: 'Insights', icon: <TrendingUp size={18} />, group: 'SELL' },
  { key: 'incoming-bookings', label: 'History', icon: <History size={18} />, group: 'SELL' },
  { key: 'earnings', label: 'Earnings', icon: <DollarSign size={18} />, group: 'SELL' },
  { key: 'sessions', label: '1:1 Sessions', icon: <Calendar size={18} />, group: 'SELL' },
  { key: 'products', label: 'Digital Products', icon: <Package size={18} />, group: 'SELL' },
  { key: 'books', label: 'Books', icon: <BookOpen size={18} />, group: 'SELL' },
  { key: 'highlights', label: 'Highlights', icon: <Award size={18} />, group: 'SELL' },
  { key: 'custom-offerings', label: 'Custom Offerings', icon: <Sparkles size={18} />, group: 'SELL' },
  { key: 'newsletter', label: 'Newsletter', icon: <Mail size={18} />, group: 'SELL' },
  // Verified experts only — see firestore.rules for the matching gate.
  { key: 'blog', label: 'Blog', icon: <PenSquare size={18} />, group: 'SELL', verifiedOnly: true },

  // Account is a dropdown over the Settings page's own tabs rather than one
  // "Settings" row, so the sidebar names where you are instead of hiding it
  // behind a second row of tabs. `tab` is the Settings tab each row opens; the
  // page is rendered controlled so the strip and the sidebar always agree.
  // Labels deliberately mirror Settings' TABS — two names for the same pane is
  // exactly the confusion this is meant to remove. (Its `expert` tab is the
  // exception: that row lives under Sell, above.)
  { key: 'account-general', label: 'General', icon: <UserIcon size={18} />, group: 'ACCOUNT', tab: 'general' },
  { key: 'account-notifications', label: 'Notifications', icon: <Bell size={18} />, group: 'ACCOUNT', tab: 'notifications' },
  { key: 'account-billing', label: 'Billing', icon: <CreditCard size={18} />, group: 'ACCOUNT', tab: 'billing' },
];

// Four groups for a seller — Buy, Affiliate, Sell, Account — each one a
// dropdown that folds behind its heading. Every selling tool now lives under
// Sell (the old SELLING/OFFERINGS split put two headings in a row and read as
// one long stripe), and Overview is gone from the seller's nav entirely.
//
// MAIN survives for accounts that don't sell yet: for a buyer the overview IS
// the dashboard — spend, upcoming bookings, and the invitation to start
// selling — so it stays as a single flat row above the groups.
//
// Three flags, on purpose:
//   sellerOnly — exists only once the account sells (honoured on a NAV item too,
//                for a single row that needs it inside a shared group)
//   buyerOnly  — disappears once the account sells
//   selling    — the heading gets the briefcase (styling only)
const GROUPS = [
  // No heading: its one row already says "Overview", and a caption over a
  // single item of the same name is exactly the kind of noise this nav had.
  { key: 'MAIN', buyerOnly: true },
  // No heading either — one row, same reasoning. NOT buyerOnly (see NAV).
  { key: 'INBOX' },
  { key: 'BUY', label: 'Buy', collapsible: true },
  { key: 'AFFILIATE', label: 'Affiliate', collapsible: true },
  { key: 'SELL', label: 'Sell', sellerOnly: true, selling: true, collapsible: true },
  { key: 'ACCOUNT', label: 'Account', collapsible: true },
];

// Where the dashboard opens, and where it lands when the current section isn't
// available on this account (a stale deep link, or the seller half vanishing).
// A seller lands on Insights (2026-12-26): it's the "check my progress" page
// they open the dashboard for each day, so it goes first. (Custom Offerings
// remains the primary place offerings are MANAGED — reached in one click from
// the Sell group — it just isn't the landing screen anymore.)
const HOME_KEY = { seller: 'insights', buyer: 'overview' };

// The profile menu and older links still say `settings`; keep them working.
// `offers` is the retired "My Offers" tab — any stale deep link to it now lands
// on Custom Offerings, which absorbed it.
const SECTION_ALIASES = { settings: 'account-general', offers: 'custom-offerings' };

const OPEN_GROUPS_KEY = 'mg.sidebarOpenGroups';

// Not a nav item — reached from the "Start selling" card, the profile menu, a
// parked `sell` intent, or the retired /onboarding route. Renders the expert
// wizard INSIDE the dashboard.
const ACTIVATION_KEY = 'become-expert';

/* ── "Start selling" card ─────────────────────────────────────────────────── */

function StartSellingCard({ onStart }) {
  return (
    <div style={{
      marginBottom: 28, padding: '22px 24px', borderRadius: 16,
      background: 'linear-gradient(135deg, rgba(26,184,160,0.12), rgba(26,184,160,0.03))',
      border: '1px solid rgba(26,184,160,0.3)',
      display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap',
    }}>
      <div style={{
        width: 48, height: 48, borderRadius: 14, flexShrink: 0,
        background: 'rgba(26,184,160,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <TrendingUp size={22} color="var(--teal)" />
      </div>
      <div style={{ flex: 1, minWidth: 240 }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 800, color: 'var(--gd)', fontSize: '1.05rem' }}>
          Start Selling on mindGigs
        </div>
        <div style={{ fontSize: '0.86rem', color: 'var(--sl)', marginTop: 4 }}>
          Share your expertise and earn 70% of every sale. Same account - nothing to switch, nothing to re-create.
        </div>
      </div>
      <button className="btn btn-gr" onClick={onStart} style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        Become an Expert <ArrowRight size={16} />
      </button>
    </div>
  );
}

/* ── Sidebar ── */

function Sidebar({ navItems, groups, active, setActive, nav, logout, user, isExpert, onStartSelling, badges = {} }) {
  const { collapsed } = useSidebar();
  const roleLine = isExpert ? 'Expert' : 'Member';

  // Which collapsible groups are open. Remembered per browser; the group that
  // holds the active section is always forced open, so navigating into a
  // folded group (deep link, quick action) never leaves the highlight hidden.
  const [openGroups, setOpenGroups] = useState(() => {
    try { return JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) || '{}') || {}; } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(openGroups)); } catch { /* private mode */ }
  }, [openGroups]);

  const activeGroup = navItems.find(i => i.key === active)?.group;
  useEffect(() => {
    if (activeGroup && !openGroups[activeGroup]) setOpenGroups(prev => ({ ...prev, [activeGroup]: true }));
    // Only when the active section moves — not on every openGroups change, or
    // the user could never fold the group they're standing in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup]);

  const toggleGroup = (key) => setOpenGroups(prev => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-main" onClick={() => nav('landingboard')}>
          <div className="sidebar-logo-dot" />
          <span className="sidebar-logo-mark">mind<span style={{ color: 'var(--teal)' }}>G</span>igs</span>
          <span className={`sidebar-role-badge ${isExpert ? 'role-expert' : 'role-client'}`}>{roleLine}</span>
        </div>
        <SidebarCollapseButton />
      </div>

      <nav className="sidebar-nav">
        {/* Deliberately inert — a div, not a button, with no hover state and no
            handler. It titles the rail rather than navigating it: every real
            destination is a .nav-item inside a group below, and a row that
            lights up under the cursor but goes nowhere is worse than one that
            plainly doesn't. Hidden in the collapsed rail, where a lone
            non-interactive icon among nine buttons would read as a broken one. */}
        {!collapsed && (
          <div className="nav-dash-label">
            <LayoutGrid size={15} className="nav-dash-icon" />
            <span>Dashboard</span>
          </div>
        )}

        {/* Index over the groups that actually have items on this account, not
            over GROUPS — otherwise the collapsed rail draws its separator
            above the first group whenever an earlier one was filtered out. */}
        {groups.filter(g => navItems.some(i => i.group === g.key)).map((group, gi) => {
          const items = navItems.filter(i => i.group === group.key);
          // The icon rail can't fold — there is no heading to fold under — so
          // every group is open there and a rule stands in for the heading.
          const foldable = group.collapsible && !collapsed;
          const isOpen = !foldable || !!openGroups[group.key];
          // Which group you're standing in stays legible even folded shut —
          // the heading goes teal and grows a dot. Without it, folding the
          // group you're in erased the only "you are here" mark on screen.
          const holdsActive = activeGroup === group.key;
          const label = (
            <span className="nav-group-name">
              {group.selling && <Briefcase size={11} style={{ marginRight: 6, verticalAlign: '-1px' }} />}
              {group.label || group.key}
            </span>
          );
          const list = items.map(item => (
            <button
              key={item.key}
              className={`nav-item ${active === item.key ? 'active' : ''}`}
              onClick={() => setActive(item.key)}
              title={collapsed ? item.label : undefined}
              aria-current={active === item.key ? 'page' : undefined}
              // A folded group's items are still in the DOM for the height
              // animation; keep them out of the tab order while hidden.
              tabIndex={isOpen ? 0 : -1}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
              {badges[item.key] > 0 && (
                <span className="nav-badge" aria-label={`${badges[item.key]} unread`}>
                  {badges[item.key] > 99 ? '99+' : badges[item.key]}
                </span>
              )}
            </button>
          ));
          return (
            <div className="nav-group" key={group.key}>
              {collapsed
                ? (gi > 0 && <div className="nav-group-sep" />)
                : foldable ? (
                  <button
                    type="button"
                    className={`nav-group-toggle${isOpen ? ' is-open' : ''}${holdsActive ? ' has-active' : ''}`}
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={isOpen}
                  >
                    {label}
                    {holdsActive && !isOpen && <span className="nav-group-dot" />}
                    <ChevronDown size={14} className="nav-group-chevron" style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
                  </button>
                ) : group.label ? (
                  <div className={`nav-group-label${group.selling ? ' is-selling' : ''}`}>{label}</div>
                ) : null}
              {foldable
                ? (
                  <div className={`nav-group-body${isOpen ? ' is-open' : ''}`} aria-hidden={!isOpen}>
                    <div className="nav-group-items">{list}</div>
                  </div>
                )
                : list}
            </div>
          );
        })}

        {/* The selling invitation, in the nav rather than only on the Overview
            page: an account that doesn't sell yet has a four-row menu and a
            gap where the Sell group sits on everyone else's, so this both
            fills it and says what's missing. Sits under Account, last, so it
            reads as an offer rather than another section of the dashboard.
            Same destination as the Overview card's button. */}
        {!isExpert && onStartSelling && (
          collapsed ? (
            <button
              type="button"
              onClick={onStartSelling}
              className={`rail-btn sell-cta-rail${active === ACTIVATION_KEY ? ' is-active' : ''}`}
              title="Start selling - become an Expert"
              aria-label="Start selling - become an Expert"
            >
              <TrendingUp size={17} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartSelling}
              className={`sell-cta${active === ACTIVATION_KEY ? ' is-active' : ''}`}
            >
              <TrendingUp size={16} className="sell-cta-icon" />
              <span className="sell-cta-text">
                <span className="sell-cta-title">Start Selling</span>
                <span className="sell-cta-sub">Become an Expert</span>
              </span>
              <ArrowRight size={15} className="sell-cta-arrow" />
            </button>
          )
        )}
      </nav>

      <div className="sidebar-footer">
        {collapsed ? (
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
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, justifyContent: collapsed ? 'center' : 'flex-start' }}>
          <div
            title={collapsed ? `${user?.name} - ${roleLine}` : undefined}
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

export function Dashboard({ user, nav, logout, notify, initialSection, targetUser = null }) {
  const { currentUser, isExpert } = useAuth();

  const home = isExpert ? HOME_KEY.seller : HOME_KEY.buyer;

  const navItems = useMemo(
    () => NAV.filter(i => {
      const group = GROUPS.find(g => g.key === i.group);
      if ((group?.sellerOnly || i.sellerOnly) && !isExpert) return false;
      if (group?.buyerOnly && isExpert) return false;
      if (i.verifiedOnly && !user?.verified) return false;
      return true;
    }),
    [isExpert, user?.verified],
  );

  const [active, setActive] = useState(() => SECTION_ALIASES[initialSection] || initialSection || home);

  // A deep link (profile menu, a parked "sell" intent, the old /onboarding
  // route) arrives as a nav ctx rather than a route, so react to it after
  // mount too.
  useEffect(() => {
    if (initialSection) setActive(SECTION_ALIASES[initialSection] || initialSection);
  }, [initialSection]);

  // A section that isn't available on this account falls back home rather than
  // rendering nothing — e.g. a stale history entry pointing at a selling
  // section on an account that hasn't activated, or at Overview on one that has.
  useEffect(() => {
    if (active === ACTIVATION_KEY) return;
    if (!navItems.some(i => i.key === active)) setActive(home);
  }, [navItems, active, home]);

  // A parked "start selling" intent has done its job the moment activation is
  // on screen — clear it so it can't re-fire on a later visit. And an account
  // that already sells has nothing to activate: send it to overview instead of
  // an empty wizard (a stale deep link, or the wizard just finished).
  useEffect(() => {
    if (active !== ACTIVATION_KEY) return;
    if (peekPendingIntent('sell')) clearPendingIntent();
    if (isExpert) setActive(HOME_KEY.seller);
  }, [active, isExpert]);

  // A parked "message this expert" intent (Message button pressed while signed
  // out) is done once the inbox is on screen — clear it so it can't re-fire.
  useEffect(() => {
    if (active === 'messages' && peekPendingIntent('message')) clearPendingIntent();
  }, [active]);

  // Unread total for the Messages nav badge. Live, so a message that arrives
  // while you're elsewhere in the dashboard shows up without a reload.
  const [unreadMessages, setUnreadMessages] = useState(0);
  useEffect(() => {
    if (!currentUser?.uid) return;
    return subscribeToUnreadTotal(currentUser.uid, setUnreadMessages);
  }, [currentUser?.uid]);

  /* ── Buying-side data. Loaded here (not in the sections) because Overview
        and My Bookings render off the same list, and cancelling from one has to
        update the other. Loaded for EVERY account now — every account buys. ── */
  const [realBookings, setRealBookings] = useState([]);
  // Per-currency buckets, not a single number — see the note where it's built.
  const [totalSpent, setTotalSpent] = useState([]);

  useEffect(() => {
    if (!currentUser?.uid) return;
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
        // "£120 + SR 700 = 820" is not a number anyone should be shown.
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
  }, [currentUser?.uid]);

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

  const startActivation = () => setActive(ACTIVATION_KEY);

  const renderSection = () => {
    // Expert activation, inline. An account that already sells has nothing to
    // activate, so it goes to overview instead of an empty wizard.
    if (active === ACTIVATION_KEY) {
      if (isExpert) return null; // the effect above is already redirecting
      return (
        <OnboardingPage
          embedded
          becomingExpert
          nav={nav}
          notify={notify}
          onDone={() => setActive(HOME_KEY.seller)}
        />
      );
    }

    switch (active) {
      // Buyer-only now — a seller's nav has no Overview, so this never renders
      // for one. A buyer's overview IS their buying activity, plus the
      // invitation to start selling.
      case 'overview': return (
        <>
          <StartSellingCard onStart={startActivation} />
          <ClientOverview nav={nav} realBookings={realBookings} totalSpent={totalSpent} />
          {/* Anchored so the overview's "waiting for payment" banner can send
              the buyer straight here. */}
          <div id="client-bookings" style={{ marginTop: 28, scrollMarginTop: 20 }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 16, fontSize: '1.05rem' }}>My Bookings</div>
            <ClientBookings nav={nav} notify={notify} realBookings={realBookings} onCancelBooking={handleCancelBooking} currentUser={currentUser} />
          </div>
        </>
      );
      case 'messages': return <Messaging currentUser={currentUser} user={user} initialTargetUser={targetUser} notify={notify} nav={nav} />;
      case 'affiliate': return <Affiliate user={user} notify={notify} view="links" />;
      case 'affiliate-earnings': return <Affiliate user={user} notify={notify} view="earnings" />;
      // History was merged into the Earnings view; keep the case so any lingering
      // deep link still lands on the combined page.
      case 'affiliate-history': return <Affiliate user={user} notify={notify} view="earnings" />;

      // Buying
      case 'my-bookings': return (
        <ClientBookings nav={nav} notify={notify} realBookings={realBookings} onCancelBooking={handleCancelBooking} currentUser={currentUser} />
      );
      case 'purchases': return <ClientPurchases notify={notify} nav={nav} />;

      // Selling
      case 'incoming-bookings': return <ExpertBookings user={user} notify={notify} />;
      case 'sessions': return <Sessions user={user} notify={notify} />;
      case 'products': return <Products user={user} notify={notify} />;
      case 'books': return <Books user={user} notify={notify} />;
      case 'highlights': return <Highlights user={user} notify={notify} />;
      case 'custom-offerings': return <CustomOfferings user={user} notify={notify} />;
      case 'blog': return <Blog user={user} notify={notify} />;
      case 'newsletter': return <Newsletter user={user} notify={notify} />;
      case 'earnings': return <SellingEarnings user={user} notify={notify} />;
      case 'insights': return <Insights user={user} notify={notify} />;

      default: {
        // Any row carrying a `tab` is the same Settings page opened on a
        // different tab — the Account group, plus Sell → Expert Profile. Driven
        // from here so the sidebar highlight and the page's own tab strip can
        // never point at different tabs.
        const settingsItem = navItems.find(i => i.key === active && i.tab);
        if (settingsItem) {
          return (
            <Settings
              user={user} notify={notify} logout={logout} nav={nav}
              onStartSelling={startActivation}
              tab={settingsItem.tab}
              onTabChange={(next) => {
                const row = NAV.find(i => i.tab === next);
                if (row) setActive(row.key);
              }}
            />
          );
        }
        return <ClientOverview nav={nav} realBookings={realBookings} totalSpent={totalSpent} />;
      }
    }
  };

  const activeItem = navItems.find(i => i.key === active);
  const activeGroupLabel = GROUPS.find(g => g.key === activeItem?.group && g.collapsible)?.label;
  const title = active === ACTIVATION_KEY
    ? 'Become an Expert'
    : (activeItem?.label || 'Dashboard');

  // Breadcrumbed, so the group you're in is named at the top of the page as
  // well as in the rail — folding a sidebar group shouldn't cost you the
  // answer to "where am I".
  const crumbs = (
    <span className="dash-crumbs">
      {activeGroupLabel && (
        <>
          <span className="dash-crumb-group">{activeGroupLabel}</span>
          <span className="dash-crumb-sep">/</span>
        </>
      )}
      <span>{title}</span>
    </span>
  );

  return (
    <DashShell
      sidebar={
        <Sidebar
          navItems={navItems}
          groups={GROUPS}
          active={active}
          setActive={setActive}
          nav={nav}
          logout={logout}
          user={user}
          isExpert={isExpert}
          onStartSelling={startActivation}
          badges={{ messages: unreadMessages }}
        />
      }
      topbarTitle={crumbs}
      topbarRight={
        <div className="topbar-user">
          {/* Sellers only — a buyer has no public page. This is the seller's
              own storefront as a visitor sees it, which used to be reachable
              only from the (now removed) Overview quick actions. Same nav
              contract every other link to a profile uses. */}
          {isExpert && currentUser?.uid && (
            <button
              type="button"
              className="topbar-profile-btn"
              onClick={() => nav('public-profile', { expertId: currentUser.uid, expert: user })}
              title="See your public profile as visitors do"
            >
              <UserRound size={15} />
              <span>Your Profile</span>
              <ExternalLink size={13} className="topbar-profile-btn-icon" />
            </button>
          )}
          <div className="topbar-date">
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

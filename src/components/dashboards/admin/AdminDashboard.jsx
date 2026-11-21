import React, { useState } from 'react';
import { DashShell, SidebarCollapseButton, useSidebar } from '../../common/DashShell';

import { Overview } from './sections/Overview';
import { Users } from './sections/Users';
import { Transactions } from './sections/Transactions';
import { Analytics } from './sections/Analytics';
import { Settings } from './sections/Settings';
import { AccountSwitcher } from '../../common/AccountSwitcher';
import { LayoutDashboard, Users as UsersIcon, CreditCard, LineChart, Settings as SettingsIcon, Shield, LogOut } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={18} color="var(--teal)" />, group: 'MAIN' },
  { id: 'users', label: 'Users', icon: <UsersIcon size={18} color="var(--teal)" />, group: 'MAIN' },
  { id: 'transactions', label: 'Transactions', icon: <CreditCard size={18} color="var(--teal)" />, group: 'MAIN' },
  { id: 'analytics', label: 'Analytics', icon: <LineChart size={18} color="var(--teal)" />, group: 'REPORTS' },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon size={18} color="var(--teal)" />, group: 'SYSTEM' },
];

const GROUPS = ['MAIN', 'REPORTS', 'SYSTEM'];

/* Module scope, not an arrow declared inside AdminDashboard. As a nested
   component its type is a brand-new function on every parent render, so React
   tears the whole panel down and rebuilds it each time — which would restart
   the collapse width transition from scratch and lose the nav scroll
   position. Hoisted, it is a stable type that simply re-renders. */
function Sidebar({ user, nav, logout, active, setActive }) {
  const { collapsed } = useSidebar();

  return (
    <div className="sidebar sidebar-admin">
      {/* Logo — collapses to just the expand button */}
      <div className="sidebar-logo">
        <div className="sidebar-logo-main" onClick={() => nav('landingboard')}>
          <div className="sidebar-logo-dot" style={{ background: 'var(--gb)' }} />
          <span className="sidebar-logo-mark">mindGigs</span>
          <span className="sidebar-role-badge role-admin">Admin</span>
        </div>
        <SidebarCollapseButton />
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">
        {GROUPS.map((group, gi) => {
          const items = NAV_ITEMS.filter(i => i.group === group);
          return (
            <div key={group}>
              {collapsed
                // The group heading is the one thing a 76px rail can't show,
                // so a rule stands in for it and the sections still read as
                // grouped rather than as one undifferentiated stack.
                ? (gi > 0 && <div className="nav-group-sep" />)
                : <div className="nav-group-label">{group}</div>}
              {items.map(item => (
                <button
                  key={item.id}
                  className={`nav-item nav-item-admin ${active === item.id ? 'active' : ''}`}
                  onClick={() => setActive(item.id)}
                  title={collapsed ? item.label : undefined}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                </button>
              ))}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        <div style={{
          display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px',
          justifyContent: collapsed ? 'center' : 'flex-start',
        }}>
          <div
            title={collapsed ? `${user.name} — Platform Admin` : undefined}
            style={{
              width: 36, height: 36, borderRadius: '50%',
              background: 'rgba(26, 184, 160, 0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}
          ><Shield size={18} color="var(--teal)" /></div>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.name}</div>
              <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)' }}>Platform Admin</div>
            </div>
          )}
        </div>
        <button
          onClick={() => { logout(); nav('home'); }}
          title={collapsed ? 'Logout' : undefined}
          style={{
            width: '100%', padding: '8px', borderRadius: '6px',
            background: 'rgba(232,68,68,0.12)', color: '#e84444',
            fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer',
            border: '1px solid rgba(232,68,68,0.2)', transition: 'all 0.2s',
          }}
          onMouseOver={e => e.currentTarget.style.background = 'rgba(232,68,68,0.22)'}
          onMouseOut={e => e.currentTarget.style.background = 'rgba(232,68,68,0.12)'}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            <LogOut size={16} />{!collapsed && ' Logout'}
          </div>
        </button>
      </div>
    </div>
  );
}

export function AdminDashboard({ user, nav, logout, notify }) {
  const [active, setActive] = useState('overview');

  const renderPage = () => {
    switch (active) {
      case 'overview': return <Overview user={user} notify={notify} />;
      case 'users': return <Users user={user} notify={notify} />;
      case 'transactions': return <Transactions user={user} notify={notify} />;
      case 'analytics': return <Analytics user={user} />;
      case 'settings': return <Settings user={user} notify={notify} logout={logout} nav={nav} />;
      default: return <Overview user={user} notify={notify} />;
    }
  };

  const topbarRight = (
    <div className="topbar-user">
      <div style={{ fontSize: '0.82rem', color: '#666' }}>
        {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
      </div>
      <AccountSwitcher user={user} role="admin" logout={logout} nav={nav} />
    </div>
  );

  return (
    <DashShell
      sidebar={<Sidebar user={user} nav={nav} logout={logout} active={active} setActive={setActive} />}
      topbarTitle={NAV_ITEMS.find(i => i.id === active)?.label || 'Dashboard'}
      topbarRight={topbarRight}
    >
      {renderPage()}
    </DashShell>
  );
}

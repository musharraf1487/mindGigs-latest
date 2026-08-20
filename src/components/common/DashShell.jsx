import React, { createContext, useContext, useState, useEffect } from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

const COLLAPSE_KEY = 'mg.sidebarCollapsed';

/* The collapse state lives here rather than in each dashboard because the
   sidebar *contents* belong to the dashboards but the *chrome* belongs to the
   shell — expert, client and admin all read the same flag so the rail can't
   drift between them. */
const SidebarContext = createContext({ collapsed: false, toggleCollapsed: () => {} });

export const useSidebar = () => useContext(SidebarContext);

/**
 * The expand/collapse control. Each dashboard drops this into its own logo row
 * so the button sits at the top of the panel, which is the only thing left
 * visible there once the rail is collapsed.
 */
export function SidebarCollapseButton() {
  const { collapsed, toggleCollapsed } = useSidebar();
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  return (
    <button
      type="button"
      className="sidebar-collapse-btn"
      onClick={toggleCollapsed}
      title={label}
      aria-label={label}
      aria-expanded={!collapsed}
    >
      {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
    </button>
  );
}

export function DashShell({
  sidebar,
  topbarTitle,
  topbarRight,
  children,
  dark = false,
}) {
  // The sidebar is a fixed 260px panel on desktop; below 900px it becomes an
  // off-canvas drawer opened from the topbar, because at phone widths it
  // otherwise covered the content with no way to dismiss it.
  const [menuOpen, setMenuOpen] = useState(false);

  // Desktop-only preference: how the user left the rail last time.
  const [collapsePref, setCollapsePref] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
  });

  // Below the breakpoint the panel is already an off-canvas drawer, and a
  // drawer you have to expand before you can read it is just a worse drawer —
  // so the preference is ignored there rather than rendering an icon rail
  // inside a full-width drawer.
  const [isNarrow, setIsNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const sync = (e) => setIsNarrow(e.matches);
    sync(mq);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const collapsed = collapsePref && !isNarrow;

  const toggleCollapsed = () => setCollapsePref((prev) => {
    const next = !prev;
    try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0'); } catch { /* private mode */ }
    return next;
  });

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    // Stop the page behind the drawer from scrolling under the user's finger.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  // The sidebar's contents belong to each dashboard, so rather than thread a
  // close callback through every nav item, any click that lands on something
  // interactive inside the drawer dismisses it — which is what tapping a
  // section, the logo or Logout should do on a phone anyway.
  const handleSidebarClick = (e) => {
    if (!menuOpen) return;
    // …except a group heading, which only folds the group open or shut. Tapping
    // "Sell" to see what's under it and having the drawer vanish is the one
    // gesture in here that never means "I'm done".
    if (e.target.closest('.nav-group-toggle')) return;
    if (e.target.closest('button, a, .nav-item, .sidebar-logo')) setMenuOpen(false);
  };

  return (
    <SidebarContext.Provider value={{ collapsed, toggleCollapsed }}>
      <div className={`dash-layout${collapsed ? ' is-collapsed' : ''}`}>
        <div
          className={`dash-sidebar-slot${menuOpen ? ' is-open' : ''}`}
          onClick={handleSidebarClick}
        >
          {sidebar}
        </div>
        {menuOpen && <div className="dash-scrim" onClick={() => setMenuOpen(false)} />}
        <div className={`dash-main ${dark ? 'dash-main-dark' : ''}`}>
          <div className={`dash-topbar ${dark ? 'dash-topbar-dark' : ''}`}>
            <button
              type="button"
              className="dash-menu-toggle"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="dash-topbar-title">{topbarTitle}</div>
            <div className="dash-topbar-right">
              {topbarRight}
            </div>
          </div>
          <div className="dash-content">{children}</div>
        </div>
      </div>
    </SidebarContext.Provider>
  );
}

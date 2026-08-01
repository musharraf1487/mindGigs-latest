import React, { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';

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
    if (e.target.closest('button, a, .nav-item, .sidebar-logo')) setMenuOpen(false);
  };

  return (
    <div className="dash-layout">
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
  );
}

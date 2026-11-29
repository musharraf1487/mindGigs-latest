import React from 'react';
import { ChevronDown, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ProfileMenu } from './ProfileMenu';
import { CurrencySwitcher } from './CurrencySwitcher';
import { USE_CASES } from '../../data/useCases';

/**
 * SiteNavbar — the public navbar for standalone pages (the Use Cases pages).
 *
 * Reuses the homepage's exact `lb-nav` markup and CSS so it looks identical,
 * but its links are wired for a page that is NOT the homepage: the in-page
 * section anchors (Who, How, Affiliates, Experts, FAQs) are real hrefs to
 * `/#lb-...`, so clicking one does a full navigation to the homepage and its
 * on-arrival hash handler scrolls to the section. Real routes (Make Money,
 * Help) and the Use Cases items go through nav() for SPA transitions.
 *
 * The homepage keeps its own inline nav (LandingBoard) — that one owns
 * same-page smooth-scroll and the hero state — so this component is deliberately
 * not shared with it; the shared surface is the CSS and the USE_CASES data.
 */
export function SiteNavbar({ nav, onLogin }) {
  const { currentUser, userData } = useAuth();
  const isLoggedIn = !!currentUser && !!userData?.role;
  const dashboardRoute = userData?.role === 'admin' ? 'admin-dashboard' : 'dashboard';
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [navHidden, setNavHidden] = React.useState(false);

  React.useEffect(() => {
    let lastScroll = window.scrollY;
    const onScroll = () => {
      const cur = window.scrollY;
      if (cur > lastScroll && cur > 80) setNavHidden(true);
      else setNavHidden(false);
      lastScroll = cur;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const goJoin = () => {
    setIsMenuOpen(false);
    if (currentUser) { nav('dashboard', { section: 'become-expert' }); return; }
    nav('signup');
  };

  return (
    <nav className={`lb-nav${navHidden && !isMenuOpen ? ' lb-nav-hidden' : ''}`}>
      <div className="lb-nav-inner">
        <button
          onClick={() => nav('landingboard')}
          className="lb-brand"
          style={{ color: '#ffffffff', fontWeight: 800 }}
        >
          mind<span style={{ color: 'var(--teal)' }}>G</span>igs
        </button>

        <div className="lb-nav-links">
          {/* Section anchors → full navigation home; the homepage scrolls on
              arrival (its hash handler). Real hrefs so they also work
              middle-clicked or copied. */}
          <a href="/#lb-services" className="lb-nav-link">Who</a>
          <a href="/#lb-how" className="lb-nav-link">How</a>
          <a href="/#lb-affiliate" className="lb-nav-link">Affiliates</a>
          <a href="/#lb-experts" className="lb-nav-link">Experts</a>
          <div className="lb-nav-dropdown">
            <button type="button" className="lb-nav-link lb-nav-dropdown-trigger">
              Use Cases
              <ChevronDown style={{ width: 15, height: 15 }} className="lb-nav-dropdown-caret" />
            </button>
            <div className="lb-nav-dropdown-menu">
              {USE_CASES.map((uc) => (
                <a
                  key={uc.slug}
                  href={`/use-cases/${uc.slug}`}
                  onClick={(e) => { e.preventDefault(); nav('use-case', { useCase: uc.slug }); }}
                  className="lb-nav-dropdown-item"
                >
                  {uc.label}
                </a>
              ))}
            </div>
          </div>
          <a href="/makemoney" onClick={(e) => { e.preventDefault(); nav('makemoney'); }} className="lb-nav-link">Make Money</a>
          <a href="/info" onClick={(e) => { e.preventDefault(); nav('info'); }} className="lb-nav-link">Help</a>
          <a href="/#lb-faqs" className="lb-nav-link">FAQs</a>
        </div>

        <div className="lb-nav-actions">
          <CurrencySwitcher variant="dark" className="lb-hidden-sm" />
          {isLoggedIn ? (
            <ProfileMenu nav={nav} dark />
          ) : (
            <>
              <button className="lb-btn-join lb-hidden-sm" onClick={goJoin}>
                Join as an Expert
              </button>
              <button onClick={onLogin} className="lb-btn-login">
                Login
              </button>
            </>
          )}
          <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="lb-menu-toggle">
            {isMenuOpen ? <X style={{ width: 24, height: 24 }} /> : <Menu style={{ width: 24, height: 24 }} />}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div className="lb-mobile-menu">
          <div className="lb-mobile-menu-inner">
            <a href="/#lb-services" className="lb-mobile-link">Who</a>
            <a href="/#lb-how" className="lb-mobile-link">How</a>
            <a href="/#lb-affiliate" className="lb-mobile-link">Affiliates</a>
            <a href="/#lb-experts" className="lb-mobile-link">Experts</a>
            <div className="lb-mobile-usecases-label">Use Cases</div>
            {USE_CASES.map((uc) => (
              <a
                key={uc.slug}
                href={`/use-cases/${uc.slug}`}
                onClick={(e) => { e.preventDefault(); setIsMenuOpen(false); nav('use-case', { useCase: uc.slug }); }}
                className="lb-mobile-link lb-mobile-sublink"
              >
                {uc.label}
              </a>
            ))}
            <a href="/makemoney" onClick={(e) => { e.preventDefault(); setIsMenuOpen(false); nav('makemoney'); }} className="lb-mobile-link">Make Money</a>
            <a href="/info" onClick={(e) => { e.preventDefault(); setIsMenuOpen(false); nav('info'); }} className="lb-mobile-link">Help</a>
            <a href="/#lb-faqs" className="lb-mobile-link">FAQs</a>
            <hr className="lb-divider" />
            {isLoggedIn ? (
              <button className="lb-btn-join-full" onClick={() => { setIsMenuOpen(false); nav(dashboardRoute); }}>
                Profile
              </button>
            ) : (
              <button className="lb-btn-join-full" onClick={goJoin}>
                Join as an Expert
              </button>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}

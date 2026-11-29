import React from 'react';
import { CurrencySwitcher } from './CurrencySwitcher';

/**
 * SiteFooter — the public footer for standalone pages (the Use Cases pages).
 *
 * Reuses the homepage's `lb-footer` markup and CSS so it matches exactly. As in
 * SiteNavbar, the in-page section links are real hrefs to `/#lb-...` (full
 * navigation home, which then scrolls on arrival) while real routes go through
 * nav(). The homepage keeps its own inline footer.
 */
export function SiteFooter({ nav }) {
  return (
    <footer className="lb-footer">
      <div className="lb-footer-overlay" />
      <div className="lb-container lb-rel">
        <div className="lb-footer-grid">
          <div className="lb-footer-brand">
            <div className="lb-footer-logo">mind<span style={{ color: 'var(--teal)' }}>G</span>igs</div>
            <p className="lb-footer-tagline">
              Connecting ambitious professionals with world-class expertise to accelerate growth and decision-making.
            </p>
          </div>
          <div>
            <h4 className="lb-footer-heading">Platform</h4>
            <ul className="lb-footer-links">
              <li><a href="/#lb-how">How it Works</a></li>
              <li><a href="/#lb-experts">Browse Experts</a></li>
              <li><a href="/#lb-services">Services</a></li>
            </ul>
          </div>
          <div>
            <h4 className="lb-footer-heading">Company</h4>
            <ul className="lb-footer-links">
              <li><a href="/#lb-services">About Us</a></li>
              <li><a href="/makemoney" onClick={(e) => { e.preventDefault(); nav('makemoney'); }}>Make Money</a></li>
              <li><a href="/info" onClick={(e) => { e.preventDefault(); nav('info'); }}>Help</a></li>
              <li><a href="/#lb-affiliate">Affiliate Program</a></li>
              <li><a href="/#lb-faqs">FAQs</a></li>
              <li><a href="mailto:support@mindgigs.com">Contact</a></li>
            </ul>
          </div>
          <div>
            <h4 className="lb-footer-heading">Legal</h4>
            <ul className="lb-footer-links">
              <li><a href="/privacy" onClick={(e) => { e.preventDefault(); nav('privacy'); }}>Privacy Policy</a></li>
              <li><a href="/privacy#cookies-and-local-storage" onClick={(e) => { e.preventDefault(); nav('privacy', { hash: 'cookies-and-local-storage' }); }}>Cookie Policy</a></li>
            </ul>
          </div>
        </div>
        <div className="lb-footer-bottom">
          <div className="lb-footer-copy">© 2026 mindGigs.  All rights reserved.</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <CurrencySwitcher variant="footer" />
            <div className="lb-footer-socials">
              <div className="lb-social-dot" />
              <div className="lb-social-dot" />
              <div className="lb-social-dot" />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

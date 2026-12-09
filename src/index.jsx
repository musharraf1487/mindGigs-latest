import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { PlatformConfigProvider } from './context/PlatformConfigContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { LanguageProvider } from './context/LanguageContext';
import { SiteTranslator } from './components/common/SiteTranslator';

// Render-failure watchdog: if the app hasn't painted anything into #root
// within a few seconds, surface whatever error caused it directly on the
// page instead of leaving visitors staring at a blank white screen with no
// way to tell us what happened.
let bootError = null;
window.addEventListener('error', (e) => {
  bootError = e.error?.stack || e.message || String(e);
  console.error('[boot] Uncaught error:', bootError);
});
window.addEventListener('unhandledrejection', (e) => {
  bootError = e.reason?.stack || e.reason?.message || String(e.reason);
  console.error('[boot] Unhandled promise rejection:', bootError);
});

const rootEl = document.getElementById('root');

// First-paint splash (index.html) covers the plain server pre-render until the
// real app shows. Fade it out and remove it; called the moment React paints
// real content, and again from the watchdog so it never hides the error screen.
function dismissSplash() {
  const s = document.getElementById('app-splash');
  if (!s) return;
  s.classList.add('is-hidden');
  setTimeout(() => s.remove(), 400);
}

// "Real content painted" means a #root child React added, i.e. one WITHOUT the
// data-ssr marker the pre-render puts on its fragment. Poll briefly for it and
// drop the splash as soon as it appears, so the branded splash hands straight
// off to the app with no flash of the plain SSR page in between.
const hasReactPaint = () =>
  !!rootEl && Array.from(rootEl.children).some((el) => !el.hasAttribute('data-ssr'));
const splashPoll = setInterval(() => {
  if (hasReactPaint()) { clearInterval(splashPoll); dismissSplash(); }
}, 50);

// "Nothing painted" means nothing but the server-rendered placeholder:
// public/api/page.php pre-fills #root with the page's content ([data-ssr]) so
// crawlers and first paint have something to show, and React's first commit
// replaces it. Counting children alone would read that placeholder as a
// successful mount and never show the error.
setTimeout(() => {
  const mounted = hasReactPaint();
  clearInterval(splashPoll);
  dismissSplash();
  if (rootEl && !mounted) {
    rootEl.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
        <div style="max-width:520px;text-align:center;">
          <h1 style="font-size:1.3rem;margin-bottom:12px;">Something went wrong loading this page</h1>
          <p style="color:#64748B;font-size:.9rem;margin-bottom:16px;">Please refresh, or contact support if this keeps happening.</p>
          ${bootError ? `<pre style="text-align:left;white-space:pre-wrap;background:#f4f6f9;border-radius:8px;padding:12px;font-size:.75rem;color:#e84444;overflow:auto;max-height:240px;">${bootError.replace(/</g, '&lt;')}</pre>` : ''}
        </div>
      </div>`;
  }
}, 6000);

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <PlatformConfigProvider>
          <CurrencyProvider>
            <LanguageProvider>
              <SiteTranslator />
              <App />
            </LanguageProvider>
          </CurrencyProvider>
        </PlatformConfigProvider>
      </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>
);

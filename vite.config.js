import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Vite config.
 *
 * There was no config file at all before this, so the whole app built as one
 * 1.44 MB chunk. Every visitor — including Googlebot rendering an expert
 * profile — downloaded, parsed and executed the admin dashboard, the rich-text
 * editor, the onboarding wizard, Swiper and Framer Motion before anything
 * appeared. See src/App.jsx for the route-level React.lazy split that does the
 * heavy lifting; this file only handles vendor chunking.
 *
 * ── Why manualChunks names ONLY react and firebase ──────────────────────────
 *
 * The obvious move — routing every node_modules id to a single 'vendor' chunk —
 * would have silently undone the lazy routes. The entry chunk needs React, so
 * it would depend on 'vendor', and 'vendor' would contain Swiper and Framer
 * Motion too: the browser would fetch all of it up front and the code-splitting
 * would buy nothing.
 *
 * So only the two packages that genuinely ARE on every page get named chunks.
 * Everything else is left to Rollup, which places a module in the entry chunk
 * or a lazy chunk based on who actually imports it — which is the behaviour we
 * want for Swiper (LandingBoard only), Framer Motion (the two marketing pages)
 * and qrcode (dashboard only).
 *
 * Naming these two also makes them cacheable across deploys: an app-code change
 * rehashes the entry chunk but leaves the ~490 KB firebase chunk untouched, so
 * returning visitors re-download only what changed.
 */
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;

          // Storage is excluded from the firebase chunk on purpose, and this
          // exclusion has to come first. Naming a chunk OVERRIDES Rollup's
          // import-graph placement, so sweeping every @firebase/* in here
          // silently undid the config/storage.js split and put the ~33 KB
          // Storage SDK back on every public page. Left unnamed, it follows
          // its only importers — the expert dashboard and the onboarding
          // wizard — into their lazy chunks.
          if (
            id.includes('node_modules/@firebase/storage') ||
            id.includes('node_modules/firebase/storage')
          ) {
            return;
          }

          // The '/' suffixes matter: 'node_modules/react/' must not also match
          // react-dom, and 'node_modules/firebase/' must not match
          // firebase-admin (which is a scripts/ dependency and should never
          // reach the browser at all).
          if (id.includes('node_modules/@firebase/') || id.includes('node_modules/firebase/')) {
            return 'firebase';
          }
          if (
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'react';
          }
        },
      },
    },
    // The default 500 kB warning fires on the firebase chunk, which is as small
    // as it gets while the app still talks to Firestore. Raised so the warning
    // stays meaningful — if it fires again, something genuinely regressed.
    chunkSizeWarningLimit: 600,
  },
});

import { defineConfig } from 'vite';

/**
 * Bundles src/ssr/prerender.js into functions/generated/prerender.js.
 *
 *   npm run build:prerender
 *
 * functions/ has its own package.json and cannot import from the Vite app, but
 * the prerender has to use the app's OWN seo builders, category taxonomy, price
 * formatter and blog renderer — a hand-kept copy of any of them is how the
 * pre-rendered title and the in-app title would drift apart. So the module is
 * bundled with everything it imports into one CommonJS file the prerender
 * Cloud Function requires. The output is committed; rerun this whenever
 * anything under src/ssr, src/utils or src/data changes, then deploy functions.
 *
 * `ssr: true` targets Node and bundles every import (none of them are packages).
 */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'src/ssr/prerender.js',
    outDir: 'functions/generated',
    emptyOutDir: true,
    minify: false,
    target: 'node20',
    rollupOptions: {
      output: { format: 'cjs', entryFileNames: 'prerender.js' },
    },
  },
});

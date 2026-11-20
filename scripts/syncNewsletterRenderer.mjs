/**
 * syncNewsletterRenderer.mjs
 * Generates functions/newsletterRenderer.js from src/utils/newsletterRenderer.js.
 *
 * The dashboard preview and the mail that actually goes out MUST come from the
 * same renderer, and functions/ has its own package.json and cannot import from
 * the Vite app (the same constraint that had SUPPORTED_STRIPE_CURRENCIES
 * duplicated). The previous answer to that was a hand-maintained copy under a
 * KEEP IN SYNC comment; this is the same idea with the copying automated, so
 * "the preview is what ships" is a fact rather than a hope.
 *
 *   npm run sync:newsletter          — write the copy
 *   npm run sync:newsletter -- --check — exit 1 if it is stale (used by the test)
 *
 * The transform is deliberately dumb: the source is import-free and uses only
 * top-level `export function` / `export const`, so stripping the keyword and
 * appending a module.exports block is the whole job.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Every module functions/ needs a copy of. blogRenderer joined newsletter-
 * Renderer when blog posts started reusing the newsletter composer's blocks:
 * ogProxy server-renders a post for crawlers, so the same
 * "what shipped is what was previewed" guarantee now has to hold for the web
 * output too, not just the email.
 *
 * installments and installmentAgreement joined for the same reason with money
 * attached: the browser shows a buyer a payment schedule and an agreement, and
 * the server is what charges against them and emails them. A schedule computed
 * differently on the two sides means quoting one figure and billing another.
 */
const MODULES = ['names', 'newsletterRenderer', 'blogRenderer', 'installments', 'installmentAgreement'];
const sourcePath = (name) => resolve(here, `../src/utils/${name}.js`);
const targetPath = (name) => resolve(here, `../functions/${name}.js`);

const BANNER = `/* eslint-disable */
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Built from src/utils/__NAME__.js by scripts/syncNewsletterRenderer.mjs.
 * Edit the source and run \`npm run sync:newsletter\`. \`npm run test:newsletter\`
 * fails while this copy is stale, so a send can never render differently from
 * the preview the expert approved.
 */

`;

const bannerFor = (name) => BANNER.replace('__NAME__', name);

export function toCommonJs(source, name = 'newsletterRenderer') {
  const names = [];
  let body = source.replace(
    /^export\s+(async\s+)?(function|const|let|class)\s+([A-Za-z0-9_$]+)/gm,
    (_match, asyncKeyword, kind, ident) => {
      names.push(ident);
      return `${asyncKeyword || ''}${kind} ${ident}`;
    },
  );

  // The only import allowed is a named one from a SIBLING synced module, which
  // becomes a plain require of the generated copy next to it. Anything else
  // (a default import, a node_modules package, a path outside src/utils) would
  // not exist inside functions/, so it is rejected here rather than at deploy.
  body = body.replace(
    /^import\s+\{([^}]+)\}\s+from\s+'\.\/([A-Za-z0-9_$]+)(?:\.js)?';?$/gm,
    (match, bindings, from) => {
      if (!MODULES.includes(from)) {
        throw new Error(`${name}.js imports './${from}', which is not a synced module (see MODULES).`);
      }
      return `const {${bindings}} = require('./${from}');`;
    },
  );

  if (/^\s*import\s/m.test(body)) {
    throw new Error(
      `${name}.js has an import the sync cannot rewrite — only \`import { a, b } from './siblingModule'\` is handled.`,
    );
  }
  if (/^export\s/m.test(body)) {
    throw new Error(`Unsupported export form in ${name}.js (only \`export function|const|let|class\` is handled).`);
  }
  const unique = [...new Set(names)].sort();
  return `${bannerFor(name)}${body.trimEnd()}\n\nmodule.exports = {\n${unique.map((n) => `  ${n},`).join('\n')}\n};\n`;
}

const check = process.argv.includes('--check');
let stale = false;

for (const name of MODULES) {
  const source = await readFile(sourcePath(name), 'utf8');
  const generated = toCommonJs(source, name);
  const existing = await readFile(targetPath(name), 'utf8').catch(() => null);

  if (existing === generated) {
    console.log(`${name}: functions copy is up to date${check ? '' : ' (nothing to write)'}`);
    continue;
  }

  if (check) {
    console.error(
      `${name}: functions/${name}.js is STALE.\n`
      + 'What ships would render differently from the preview. Run: npm run sync:newsletter',
    );
    stale = true;
    continue;
  }

  await writeFile(targetPath(name), generated, 'utf8');
  console.log(`${name}: wrote ${targetPath(name)}`);
}

process.exit(stale ? 1 : 0);

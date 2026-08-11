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
const SOURCE = resolve(here, '../src/utils/newsletterRenderer.js');
const TARGET = resolve(here, '../functions/newsletterRenderer.js');

const BANNER = `/* eslint-disable */
/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Built from src/utils/newsletterRenderer.js by scripts/syncNewsletterRenderer.mjs.
 * Edit the source and run \`npm run sync:newsletter\`. \`npm run test:newsletter\`
 * fails while this copy is stale, so a send can never render differently from
 * the preview the expert approved.
 */

`;

export function toCommonJs(source) {
  const names = [];
  const body = source.replace(
    /^export\s+(async\s+)?(function|const|let|class)\s+([A-Za-z0-9_$]+)/gm,
    (_match, asyncKeyword, kind, name) => {
      names.push(name);
      return `${asyncKeyword || ''}${kind} ${name}`;
    },
  );
  if (source.includes('\nimport ') || source.startsWith('import ')) {
    throw new Error('newsletterRenderer.js must stay import-free — see the header note.');
  }
  if (/^export\s/m.test(body)) {
    throw new Error('Unsupported export form in newsletterRenderer.js (only `export function|const|let|class` is handled).');
  }
  const unique = [...new Set(names)].sort();
  return `${BANNER}${body.trimEnd()}\n\nmodule.exports = {\n${unique.map((n) => `  ${n},`).join('\n')}\n};\n`;
}

const source = await readFile(SOURCE, 'utf8');
const generated = toCommonJs(source);
const existing = await readFile(TARGET, 'utf8').catch(() => null);
const check = process.argv.includes('--check');

if (existing === generated) {
  console.log(`newsletterRenderer: functions copy is up to date${check ? '' : ' (nothing to write)'}`);
  process.exit(0);
}

if (check) {
  console.error(
    'newsletterRenderer: functions/newsletterRenderer.js is STALE.\n'
    + 'The preview and the send would render differently. Run: npm run sync:newsletter',
  );
  process.exit(1);
}

await writeFile(TARGET, generated, 'utf8');
console.log(`newsletterRenderer: wrote ${TARGET}`);

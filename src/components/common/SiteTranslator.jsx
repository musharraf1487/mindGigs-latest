/**
 * SiteTranslator.jsx
 * Turns the whole rendered page into Roman Urdu when that language is active.
 *
 * The app has no i18n layer and its text is hardcoded English across hundreds
 * of components, so rather than wrap every string this walks the live DOM and
 * swaps any English phrase it recognises (see i18n/romanUrdu.js) for its
 * Roman-Urdu equivalent. A MutationObserver keeps doing it as React renders new
 * content, so navigation, modals and async data all get translated too.
 *
 * Deliberate limits (so nothing breaks):
 *   - Only whole text nodes and a few text-bearing attributes are touched.
 *   - Inputs, textareas, code/pre, scripts/styles and anything marked
 *     translate="no" / data-no-translate are skipped.
 *   - A phrase not in the dictionary is left in English — never mangled.
 *   - User-written content (bios, offerings, posts) is left alone because it
 *     won't match the UI dictionary.
 *
 * Switching back to English is handled by a full reload (see LanguageContext),
 * so this file never has to reverse a translation.
 */
import { useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { ROMAN_URDU, normalizePhrase } from '../../i18n/romanUrdu';

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
  'CODE', 'PRE', 'SVG', 'PATH',
]);
const ATTR_TARGETS = ['placeholder', 'aria-label', 'title', 'alt'];

function lookup(raw) {
  const key = normalizePhrase(raw);
  if (!key) return null;
  const hit = ROMAN_URDU[key];
  return hit && hit !== key ? hit : null;
}

function skip(node) {
  let el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  while (el) {
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute && (el.getAttribute('translate') === 'no' || el.hasAttribute('data-no-translate'))) return true;
    el = el.parentElement;
  }
  return false;
}

function translateTextNode(node) {
  const raw = node.nodeValue;
  if (!raw || !raw.trim()) return;
  const tr = lookup(raw);
  if (!tr) return;
  // Preserve the original leading/trailing whitespace so layout/spacing holds.
  const lead = raw.match(/^\s*/)[0];
  const trail = raw.match(/\s*$/)[0];
  node.nodeValue = lead + tr + trail;
}

function translateElementAttrs(el) {
  if (!el.getAttribute) return;
  for (const attr of ATTR_TARGETS) {
    if (!el.hasAttribute(attr)) continue;
    const tr = lookup(el.getAttribute(attr));
    if (tr) el.setAttribute(attr, tr);
  }
}

function translateTree(root) {
  if (!root) return;
  // Attributes on the root and its descendants.
  if (root.nodeType === Node.ELEMENT_NODE && !skip(root)) {
    translateElementAttrs(root);
    root.querySelectorAll?.('[placeholder],[aria-label],[title],[alt]').forEach((el) => {
      if (!skip(el)) translateElementAttrs(el);
    });
  }
  // Text nodes.
  const start = root.nodeType === Node.TEXT_NODE ? root.parentNode || root : root;
  const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  if (root.nodeType === Node.TEXT_NODE) {
    if (!skip(root)) translateTextNode(root);
    return;
  }
  let n;
  while ((n = walker.nextNode())) translateTextNode(n);
}

export function SiteTranslator() {
  const { language } = useLanguage();

  useEffect(() => {
    if (language !== 'ur-RO') return undefined;

    let scheduled = false;
    const pending = [];

    const flush = () => {
      scheduled = false;
      if (!pending.length) {
        translateTree(document.body);
      } else {
        const roots = pending.splice(0, pending.length);
        roots.forEach(translateTree);
      }
    };

    const schedule = (roots) => {
      if (roots) pending.push(...roots);
      if (scheduled) return;
      scheduled = true;
      // Let React finish its commit, then translate in one batch.
      requestAnimationFrame(() => {
        observer.disconnect();
        flush();
        observe();
      });
    };

    const observer = new MutationObserver((mutations) => {
      const roots = [];
      for (const m of mutations) {
        if (m.type === 'characterData') roots.push(m.target);
        else if (m.type === 'attributes' && m.target) roots.push(m.target);
        else m.addedNodes.forEach((node) => roots.push(node));
      }
      if (roots.length) schedule(roots);
    });

    const observe = () =>
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ATTR_TARGETS,
      });

    // Initial full pass, then keep up with React.
    observer.disconnect();
    translateTree(document.body);
    observe();

    return () => observer.disconnect();
  }, [language]);

  return null;
}

export default SiteTranslator;

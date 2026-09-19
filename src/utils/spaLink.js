/**
 * spaLink.js — a real <a href> that still navigates inside the SPA.
 *
 * Expert cards, book cards and category pills used to be <button onClick>.
 * Google follows <a href> and nothing else, so none of those pages were
 * reachable by crawling — they were known only from the sitemap, which is a
 * large part of why Search Console left them "Discovered – currently not
 * indexed". A link also gets middle-click, cmd-click and "copy link" for free.
 *
 * Usage:  <a href={profilePath(expert)} onClick={spaClick(() => nav(...))}>
 *
 * A plain left click is intercepted and handed to the app's nav(); anything a
 * person does to open a NEW tab (cmd/ctrl/shift/alt, middle button) is left to
 * the browser, which loads the href — a real URL the app resolves on its own.
 */

export function spaClick(navigate) {
  return (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    navigate(e);
  };
}

/** /{handle}, or undefined when the expert has no claimed handle (no URL). */
export function profilePath(expert) {
  const handle = String(expert?.handle || '').toLowerCase();
  return /^[a-z0-9-]+$/.test(handle) ? `/${handle}` : undefined;
}

import { parseVideoUrl } from './newsletterRenderer';

// Sites whose links open on a video but that parseVideoUrl can't embed.
const VIDEO_PAGES = [
  [/(^|\.)ted\.com$/, /^\/talks\//],
  [/(^|\.)tiktok\.com$/, /\/video\//],
  [/(^|\.)facebook\.com$/, /^\/(watch|reel)\b|\/videos\//],
  [/^fb\.watch$/, /./],
  [/(^|\.)instagram\.com$/, /^\/(reel|reels|tv)\//],
  [/(^|\.)dailymotion\.com$/, /^\/video\//],
];

/** Whether a highlight's link opens a video (so it earns a play button). */
export function isVideoLink(link) {
  const raw = String(link || '').trim();
  if (!raw) return false;
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  // parseVideoUrl also returns a bare watch link for sites it doesn't know.
  if (parseVideoUrl(url)?.embedUrl) return true;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return true;
  const host = u.hostname.toLowerCase();
  return VIDEO_PAGES.some(([h, p]) => h.test(host) && p.test(u.pathname));
}

/**
 * analyticsService.js
 * The client half of the self-hosted expert analytics (no Google Analytics).
 *
 * Two jobs:
 *   • trackProfileView — ping the Cloud Function when someone opens a public
 *     profile, with a per-session guard so one visitor reloading the page a
 *     dozen times still counts as one look.
 *   • getExpertStats — read an expert's own counters back for the Insights
 *     dashboard: lifetime totals plus a day-by-day series for the chart.
 *
 * The write path is server-authoritative (the function validates the target and
 * skips bots and the owner). Nothing here can be trusted to inflate a number —
 * firestore.rules makes users/{uid}/stats read-only to the owner and unwritable
 * from any client.
 */
import { auth, db } from '../config/firebase';
import { collection, getDocs } from 'firebase/firestore';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

const SEEN_KEY = 'mg_viewed_profiles';   // { [expertId]: 'YYYY-MM-DD' } for today

/** Today's UTC date key — must match the server's statsDayKey so the per-day guard lines up. */
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Has this browser already counted a view of this profile today? Kept in
 * sessionStorage so it resets per tab/session rather than silencing a visitor
 * forever, and keyed by day so a genuine return visit on another day counts.
 * Any storage failure (private mode, quota) falls through to "not seen", which
 * at worst over-counts by one — the safe direction for a vanity metric.
 */
function alreadyViewedToday(expertId) {
  try {
    const map = JSON.parse(sessionStorage.getItem(SEEN_KEY) || '{}');
    return map[expertId] === todayKey();
  } catch (_) { return false; }
}

function markViewedToday(expertId) {
  try {
    const map = JSON.parse(sessionStorage.getItem(SEEN_KEY) || '{}');
    map[expertId] = todayKey();
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(map));
  } catch (_) { /* no-op: see alreadyViewedToday */ }
}

/**
 * Count one visit to an expert's public profile. Fire-and-forget: never awaited
 * by the page, never throws, never blocks render. `keepalive` lets the request
 * survive a navigation away immediately after load. A logged-in visitor sends
 * their token so the function can recognise (and skip) an expert viewing their
 * own profile.
 */
export async function trackProfileView(expertId) {
  if (!expertId || !FUNCTIONS_URL) return;
  if (alreadyViewedToday(expertId)) return;
  markViewedToday(expertId);   // mark first, so a double-mount doesn't double-send

  let headers = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch (_) { /* anonymous visitor — no token, still counts */ }

  try {
    await fetch(`${FUNCTIONS_URL}/trackProfileView`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ expertId }),
      keepalive: true,
    });
  } catch (_) { /* a missed count must never surface on the page */ }
}

/**
 * Read an expert's own analytics for the dashboard. Returns lifetime totals and
 * a continuous day-by-day series for the last `days` days (gaps filled with
 * zeros, so the chart has one column per day whether or not anything happened).
 *
 * Only the owner can read these docs (firestore.rules), so this is always
 * called with the signed-in expert's own uid.
 */
export async function getExpertStats(uid, days = 30) {
  const empty = { totals: { views: 0, downloads: 0, downloadsByBook: {} }, daily: fillDays({}, days) };
  if (!uid) return empty;

  let snap;
  try {
    snap = await getDocs(collection(db, 'users', uid, 'stats'));
  } catch (err) {
    console.warn('[analyticsService] stats read failed:', err?.message);
    return empty;
  }

  let totals = { views: 0, downloads: 0, downloadsByBook: {} };
  const byDay = {};
  snap.forEach((d) => {
    if (d.id === '_totals') {
      const t = d.data() || {};
      totals = {
        views: Number(t.views) || 0,
        downloads: Number(t.downloads) || 0,
        downloadsByBook: t.downloadsByBook || {},
      };
    } else {
      const v = d.data() || {};
      byDay[d.id] = { views: Number(v.views) || 0, downloads: Number(v.downloads) || 0 };
    }
  });

  return { totals, daily: fillDays(byDay, days) };
}

/** A zero-filled array of the last `days` UTC days, newest last, merged with real buckets. */
function fillDays(byDay, days) {
  const out = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    out.push({ date: key, views: byDay[key]?.views || 0, downloads: byDay[key]?.downloads || 0 });
  }
  return out;
}

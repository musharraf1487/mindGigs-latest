/**
 * timezone.js
 * Turning a booking's stored wall-clock into the time the person looking at it
 * actually lives in.
 *
 * A booking stores the moment as the EXPERT's wall clock — "2026-08-20" +
 * "14:30" plus the zone those strings are written in. That is deliberate and
 * does not change here: the expert's availability window, the slot grid and
 * every stored hold are expressed in their working day, and rewriting the
 * stored value per viewer would make two people disagree about which slot is
 * taken. What was missing is the last step — converting that stored moment into
 * the VIEWER's zone before showing it. A London client was reading Karachi's
 * clock face with no conversion at all.
 *
 * So: stored in the expert's zone + the zone name (which is a lossless encoding
 * of a UTC instant), displayed in whoever is looking.
 *
 * The conversion mirrors zonedWallClockToUtc in functions/index.js — same
 * two-pass algorithm, deliberately, so the backend's calendar invites and the
 * frontend's slot grid can never land on different instants.
 */

/** The viewer's own IANA zone, e.g. "Europe/London". */
export function getUserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * A zone we can actually format in. An expert carrying a junk or legacy zone
 * must degrade to UTC rather than throwing inside a render.
 */
export function safeZone(timeZone) {
  if (!timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/** Offset of `timeZone` from UTC, in ms, at the instant `utcMs`. */
function tzOffsetMs(utcMs, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));

  const m = {};
  for (const p of parts) m[p.type] = p.value;
  // Intl can emit hour '24' for midnight in some locales/zones.
  const hour = m.hour === '24' ? 0 : Number(m.hour);
  const asIfUtc = Date.UTC(
    Number(m.year), Number(m.month) - 1, Number(m.day),
    hour, Number(m.minute), Number(m.second)
  );
  return asIfUtc - utcMs;
}

/**
 * "2026-08-20" + "14:30" read in `timeZone` → the real UTC instant.
 *
 * Two passes so a slot sitting on a DST transition resolves to the offset that
 * actually applies at that moment rather than the one before the jump. This is
 * the whole reason the naive `new Date("2026-08-20T14:30:00")` approach is not
 * used anywhere here: that parses as the VIEWER's zone, which silently makes
 * every conversion wrong by the difference between the two.
 */
export function zonedWallClockToUtc(dateStr, timeStr, timeZone) {
  const [y, mo, d] = String(dateStr ?? '').split('-').map(Number);
  const [h, mi] = String(timeStr ?? '').split(':').map(Number);
  if (![y, mo, d, h, mi].every(Number.isFinite)) return null;

  const zone = safeZone(timeZone);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  let ts = naive - tzOffsetMs(naive, zone);
  const settled = tzOffsetMs(ts, zone);
  const recomputed = naive - settled;
  if (recomputed !== ts) ts = recomputed;
  return new Date(ts);
}

/** The wall-clock `instant` reads as in `timeZone`: { date, time }. */
export function utcToZonedWallClock(instant, timeZone) {
  const zone = safeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(instant);

  const m = {};
  for (const p of parts) m[p.type] = p.value;
  const hour = m.hour === '24' ? '00' : m.hour;
  return { date: `${m.year}-${m.month}-${m.day}`, time: `${hour}:${m.minute}` };
}

/**
 * Move a wall-clock reading from one zone to another.
 *
 * Returns { date, time, dateObj, utcTimestamp } — `date` can differ from the
 * input by a day in either direction, which is the entire point: an 09:00
 * Karachi slot is the previous evening in Los Angeles.
 *
 * Returns null when the input can't be parsed, so callers can fall back to
 * showing the stored strings rather than rendering "NaN:NaN".
 */
export function convertTimezone(dateStr, timeStr, fromTimezone, toTimezone) {
  const instant = zonedWallClockToUtc(dateStr, timeStr, fromTimezone);
  if (!instant) return null;
  const { date, time } = utcToZonedWallClock(instant, toTimezone);
  return { date, time, dateObj: instant, utcTimestamp: instant.getTime() };
}

/** True when both names resolve to the same offset right now and in 6 months. */
export function sameZone(a, b) {
  const za = safeZone(a);
  const zb = safeZone(b);
  if (za === zb) return true;
  // Two samples half a year apart, so zones that agree today but split over DST
  // (Europe/London vs Africa/Abidjan in winter) are still reported as different.
  const now = Date.now();
  const halfYear = now + 182 * 86400000;
  return tzOffsetMs(now, za) === tzOffsetMs(now, zb) &&
    tzOffsetMs(halfYear, za) === tzOffsetMs(halfYear, zb);
}

/** Short zone name for a label — "PKT", "BST", "GMT+5". */
export function getTimezoneLabel(timeZone) {
  const zone = safeZone(timeZone || getUserTimezone());
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value || zone;
  } catch {
    return zone;
  }
}

/* ── Display helpers ─────────────────────────────────────────────────────────
   These take an instant (Date, ms, or ISO string) and render it wherever the
   caller asks — `timeZone` defaults to the viewer's own. */

function toDate(instant) {
  if (instant instanceof Date) return instant;
  if (typeof instant === 'number') return new Date(instant);
  return new Date(String(instant));
}

export function formatToLocalTime(instant, options = {}) {
  const { timeZone, ...rest } = options;
  return toDate(instant).toLocaleTimeString('en-US', {
    timeZone: safeZone(timeZone || getUserTimezone()),
    hour: 'numeric', minute: '2-digit', hour12: true,
    ...rest,
  });
}

export function formatToLocalDate(instant, options = {}) {
  const { timeZone, ...rest } = options;
  return toDate(instant).toLocaleDateString('en-US', {
    timeZone: safeZone(timeZone || getUserTimezone()),
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    ...rest,
  });
}

export function formatToLocalDateTime(instant, options = {}) {
  return `${formatToLocalDate(instant, options)} at ${formatToLocalTime(instant, options)}`;
}

/**
 * The one helper the dashboards actually reach for: a stored booking →
 * everything needed to show it in the viewer's zone.
 *
 * Legacy bookings stored freeform strings ("Jul 15" / "10:00 AM") and carry no
 * zone at all. Those can't be converted — there is no instant to convert — so
 * `converted` comes back false and the caller shows the stored strings
 * untouched rather than inventing a time that was never agreed.
 */
export function describeBookingTime(booking, viewerTimezone = getUserTimezone()) {
  const stored = { date: booking?.date || '', time: booking?.time || '' };
  const sourceZone = booking?.expertTimezone || booking?.timezone || null;
  const isIso = /^\d{4}-\d{2}-\d{2}$/.test(stored.date);

  if (!isIso || !sourceZone) {
    return { converted: false, date: stored.date, time: stored.time, label: '', instant: null };
  }

  const instant = zonedWallClockToUtc(stored.date, stored.time, sourceZone);
  if (!instant) {
    return { converted: false, date: stored.date, time: stored.time, label: '', instant: null };
  }

  const viewer = safeZone(viewerTimezone);
  const local = utcToZonedWallClock(instant, viewer);
  return {
    converted: true,
    instant,
    date: local.date,
    time: local.time,
    label: getTimezoneLabel(viewer),
    // Whether the viewer is effectively standing in the expert's zone, so the
    // UI can skip a redundant "(also 2:00 PM PKT)" note.
    matchesSource: sameZone(viewer, sourceZone),
    sourceZone,
    sourceLabel: getTimezoneLabel(sourceZone),
  };
}

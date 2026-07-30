/**
 * availabilityService.js
 * Session timing helpers shared by both dashboards.
 *
 * Availability itself is no longer modelled here. Slot generation moved
 * server-side to the getAvailableSlots Cloud Function, which is the only place
 * that can see the expert's connected Google Calendar and the live slot holds —
 * the old client-side `availability.weeklySlots` walk had access to neither, so
 * it could only ever offer slots it couldn't verify were free.
 *
 * The expert's schedule now lives in `users/{uid}.bookingConfig`
 * (see utils/bookingConfig.js for the shape).
 */

/**
 * Parses a booking's stored date + time into a JS Date.
 *
 * Handles BOTH formats on purpose:
 *   • current  — date "2026-08-20", time "14:30"
 *   • legacy   — date "Aug 20",     time "10:00 AM"  (pre-bookingConfig bookings)
 * Existing confirmed bookings still render in both dashboards, so dropping the
 * legacy branch would break the Join button on every session booked before the
 * Google Meet migration.
 *
 * Returns null if unparseable.
 */
export function parseSessionDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;

  // Current format — an unambiguous local-time parse.
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const [h, mi] = String(timeStr).split(':').map(Number);
    if (![y, mo, d, h, mi].every(Number.isFinite)) return null;
    // Rendered in the viewer's own timezone, which is what a "join now?" check
    // wants — the stored wall clock is the expert's, but the absolute instant is
    // what matters here and the browser resolves it consistently.
    return new Date(y, mo - 1, d, h, mi);
  }

  // Legacy freeform: no year was stored, so assume the current one.
  const year = new Date().getFullYear();
  const dt = new Date(`${dateStr}, ${year} ${timeStr}`);
  if (isNaN(dt.getTime())) return null;
  // Handle year-end: if the session is >30 days in the past, assume next year.
  if (Date.now() - dt.getTime() > 30 * 24 * 60 * 60 * 1000) {
    return new Date(`${dateStr}, ${year + 1} ${timeStr}`);
  }
  return dt;
}

/**
 * Returns true if the "Join Session" button should be shown.
 * Window: 15 minutes before start → 90 minutes after start.
 */
export function isSessionJoinable(booking, currentTime = Date.now()) {
  if (booking.status !== 'confirmed' || !booking.meetingUrl) return false;
  const sessionTime = parseSessionDateTime(booking.date, booking.time);
  if (!sessionTime) return false;
  const openAt  = sessionTime.getTime() - 15 * 60 * 1000;
  const closeAt = sessionTime.getTime() + 90 * 60 * 1000;
  return currentTime >= openAt && currentTime <= closeAt;
}

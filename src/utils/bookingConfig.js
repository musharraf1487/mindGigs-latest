/**
 * bookingConfig.js
 * Shared shape + option lists for an expert's `bookingConfig`, written by both
 * the onboarding wizard and Settings and read server-side by getAvailableSlots.
 *
 * Stored on users/{uid}:
 * {
 *   availableDays   : { monday: bool, ... sunday: bool }
 *   startTime       : "09:00"   (24h, expert's own timezone)
 *   endTime         : "17:00"
 *   sessionDuration : 60        (minutes)
 *   sessionGap      : 15        (minutes between sessions)
 *   timezone        : "Asia/Karachi"  (IANA — every slot time above is
 *                     wall-clock time IN this zone, never UTC)
 * }
 *
 * The timezone is load-bearing, not decorative: the Cloud Function runs in UTC,
 * so without it a 09:00 start would be generated as 09:00 UTC and a Karachi
 * expert would find their calendar opening at 2pm local.
 */

export const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export const DAY_LABELS = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
  sunday: 'Sun',
};

/** Mon–Fri on, weekend off — what most experts want before touching anything. */
export const DEFAULT_AVAILABLE_DAYS = {
  monday: true,
  tuesday: true,
  wednesday: true,
  thursday: true,
  friday: true,
  saturday: false,
  sunday: false,
};

export const SESSION_DURATIONS = [15, 30, 45, 60, 90];

export const SESSION_GAPS = [
  { value: 0, label: 'No buffer' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
];

/** Every half hour, 00:00 → 23:30, as { value: '09:30', label: '9:30 AM' }. */
export const TIME_OPTIONS = (() => {
  const out = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      out.push({ value, label: formatTime12hr(value) });
    }
  }
  return out;
})();

/**
 * Common IANA zones grouped by region. Deliberately a short curated list rather
 * than the full ~600-entry tz database — the browser pre-fills the expert's own
 * zone, so this only has to cover "that guess was wrong, pick the right one".
 */
export const TIMEZONE_GROUPS = [
  {
    region: 'Americas',
    zones: [
      'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York',
      'America/Toronto', 'America/Mexico_City', 'America/Bogota', 'America/Sao_Paulo',
      'America/Argentina/Buenos_Aires',
    ],
  },
  {
    region: 'Europe & Africa',
    zones: [
      'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Paris',
      'Europe/Berlin', 'Europe/Amsterdam', 'Europe/Stockholm', 'Europe/Warsaw',
      'Europe/Athens', 'Europe/Istanbul', 'Europe/Moscow',
      'Africa/Casablanca', 'Africa/Lagos', 'Africa/Cairo', 'Africa/Johannesburg', 'Africa/Nairobi',
    ],
  },
  {
    region: 'Middle East & Asia',
    zones: [
      'Asia/Jerusalem', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Tehran', 'Asia/Karachi',
      'Asia/Kolkata', 'Asia/Colombo', 'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Jakarta',
      'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Shanghai', 'Asia/Manila',
      'Asia/Seoul', 'Asia/Tokyo',
    ],
  },
  {
    region: 'Oceania',
    zones: ['Australia/Perth', 'Australia/Brisbane', 'Australia/Sydney', 'Pacific/Auckland'],
  },
  { region: 'Other', zones: ['UTC'] },
];

/** The browser's own zone, falling back to UTC where Intl is unavailable. */
export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function defaultBookingConfig() {
  return {
    availableDays: { ...DEFAULT_AVAILABLE_DAYS },
    startTime: '09:00',
    endTime: '17:00',
    sessionDuration: 60,
    sessionGap: 15,
    timezone: detectTimezone(),
  };
}

/**
 * Fills in anything missing from a stored config so the form is always fully
 * controlled — an expert who onboarded before booking config existed has no
 * `bookingConfig` at all, and a half-written one shouldn't render blank selects.
 */
export function normalizeBookingConfig(stored) {
  const base = defaultBookingConfig();
  if (!stored) return base;
  return {
    availableDays: { ...base.availableDays, ...(stored.availableDays || {}) },
    startTime: stored.startTime || base.startTime,
    endTime: stored.endTime || base.endTime,
    sessionDuration: Number(stored.sessionDuration) || base.sessionDuration,
    // Not `|| base` — 0 ("No buffer") is a real, deliberate choice.
    sessionGap: Number.isFinite(Number(stored.sessionGap)) ? Number(stored.sessionGap) : base.sessionGap,
    timezone: stored.timezone || base.timezone,
  };
}

/** "14:30" → "2:30 PM". Shared by the config UI and the booking flow. */
export function formatTime12hr(time24) {
  const [h, m] = String(time24 || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time24 || '';
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/** Rejects an end time at or before the start — an empty booking window. */
export function validateBookingConfig(config) {
  const [sh, sm] = config.startTime.split(':').map(Number);
  const [eh, em] = config.endTime.split(':').map(Number);
  if (eh * 60 + em <= sh * 60 + sm) {
    return { valid: false, reason: 'Your booking window must end after it starts.' };
  }
  if (eh * 60 + em - (sh * 60 + sm) < config.sessionDuration) {
    return { valid: false, reason: `Your booking window is shorter than one ${config.sessionDuration}-minute session.` };
  }
  if (!DAY_KEYS.some((d) => config.availableDays[d])) {
    return { valid: false, reason: 'Pick at least one day you can take bookings.' };
  }
  return { valid: true };
}

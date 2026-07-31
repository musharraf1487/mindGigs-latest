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
 * The IANA id is what's stored and what the server reads. It is NOT what the
 * expert sees — see TIMEZONE_GROUPS / formatTimezoneLabel below.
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
 * Selectable timezones, grouped by region.
 *
 * `id` is an IANA identifier and stays the stored value — it's load-bearing
 * (see the header note), so nothing here may change what gets written to
 * users.bookingConfig.timezone. `cities` is display only.
 *
 * The dropdown used to render these raw IDs, which put Dubai, Riyadh,
 * Jerusalem and Istanbul under "Asia/" — correct as a tz database path,
 * meaningless as a label, and wrong-looking to anyone in those places. IANA
 * prefixes are continent buckets in a filesystem, not the regions people
 * recognise, so they're never shown now: formatTimezoneLabel() renders
 * "(GMT+04:00) Gulf Standard Time — Dubai, Abu Dhabi" instead, matching how
 * Google Calendar and Windows present the same choice.
 *
 * Still a curated list rather than all ~600 zones — the browser pre-fills the
 * expert's own zone, so this only has to cover "that guess was wrong". Coverage
 * is one entry per distinct offset per region, with the alternates folded into
 * `cities` so searching for a city still finds the right row.
 */
export const TIMEZONE_GROUPS = [
  {
    region: 'North America',
    zones: [
      { id: 'Pacific/Honolulu', cities: 'Honolulu' },
      { id: 'America/Anchorage', cities: 'Anchorage' },
      { id: 'America/Los_Angeles', cities: 'Los Angeles, Vancouver, Seattle' },
      { id: 'America/Phoenix', cities: 'Phoenix' },
      { id: 'America/Denver', cities: 'Denver, Calgary' },
      { id: 'America/Chicago', cities: 'Chicago, Dallas, Winnipeg' },
      { id: 'America/Mexico_City', cities: 'Mexico City, Guatemala City' },
      { id: 'America/New_York', cities: 'New York, Toronto, Miami' },
      { id: 'America/Halifax', cities: 'Halifax' },
      { id: 'America/St_Johns', cities: "St John's" },
    ],
  },
  {
    region: 'South America & Caribbean',
    zones: [
      { id: 'America/Bogota', cities: 'Bogotá, Lima, Panama City' },
      { id: 'America/Caracas', cities: 'Caracas' },
      { id: 'America/La_Paz', cities: 'La Paz' },
      { id: 'America/Santiago', cities: 'Santiago' },
      { id: 'America/Sao_Paulo', cities: 'São Paulo, Rio de Janeiro' },
      { id: 'America/Argentina/Buenos_Aires', cities: 'Buenos Aires, Montevideo' },
    ],
  },
  {
    region: 'Europe',
    zones: [
      { id: 'Atlantic/Reykjavik', cities: 'Reykjavík' },
      { id: 'Europe/London', cities: 'London, Edinburgh' },
      { id: 'Europe/Dublin', cities: 'Dublin' },
      { id: 'Europe/Lisbon', cities: 'Lisbon' },
      { id: 'Europe/Madrid', cities: 'Madrid, Barcelona' },
      { id: 'Europe/Paris', cities: 'Paris, Brussels' },
      { id: 'Europe/Amsterdam', cities: 'Amsterdam' },
      { id: 'Europe/Berlin', cities: 'Berlin, Frankfurt, Munich' },
      { id: 'Europe/Zurich', cities: 'Zurich, Geneva' },
      { id: 'Europe/Rome', cities: 'Rome, Milan' },
      { id: 'Europe/Vienna', cities: 'Vienna' },
      { id: 'Europe/Prague', cities: 'Prague' },
      { id: 'Europe/Stockholm', cities: 'Stockholm, Oslo, Copenhagen' },
      { id: 'Europe/Warsaw', cities: 'Warsaw' },
      { id: 'Europe/Budapest', cities: 'Budapest' },
      { id: 'Europe/Athens', cities: 'Athens' },
      { id: 'Europe/Helsinki', cities: 'Helsinki' },
      { id: 'Europe/Bucharest', cities: 'Bucharest' },
      { id: 'Europe/Kyiv', cities: 'Kyiv' },
      { id: 'Europe/Istanbul', cities: 'Istanbul, Ankara' },
      { id: 'Europe/Moscow', cities: 'Moscow' },
    ],
  },
  {
    region: 'Africa',
    zones: [
      { id: 'Africa/Casablanca', cities: 'Casablanca' },
      { id: 'Africa/Accra', cities: 'Accra' },
      { id: 'Africa/Lagos', cities: 'Lagos, Kinshasa' },
      { id: 'Africa/Algiers', cities: 'Algiers, Tunis' },
      { id: 'Africa/Cairo', cities: 'Cairo' },
      { id: 'Africa/Johannesburg', cities: 'Johannesburg, Cape Town' },
      { id: 'Africa/Nairobi', cities: 'Nairobi, Addis Ababa' },
    ],
  },
  {
    // Split out of the old "Middle East & Asia" bucket. These are the zones the
    // raw IANA "Asia/" prefix mislabelled most visibly.
    region: 'Middle East',
    zones: [
      { id: 'Asia/Jerusalem', cities: 'Jerusalem, Tel Aviv' },
      { id: 'Asia/Beirut', cities: 'Beirut' },
      { id: 'Asia/Amman', cities: 'Amman' },
      { id: 'Asia/Baghdad', cities: 'Baghdad' },
      { id: 'Asia/Riyadh', cities: 'Riyadh, Kuwait City, Doha' },
      { id: 'Asia/Dubai', cities: 'Dubai, Abu Dhabi, Muscat' },
      { id: 'Asia/Tehran', cities: 'Tehran' },
    ],
  },
  {
    region: 'Asia',
    zones: [
      { id: 'Asia/Kabul', cities: 'Kabul' },
      { id: 'Asia/Karachi', cities: 'Karachi, Lahore, Islamabad' },
      { id: 'Asia/Tashkent', cities: 'Tashkent' },
      { id: 'Asia/Kolkata', cities: 'Mumbai, Delhi, Bengaluru' },
      { id: 'Asia/Kathmandu', cities: 'Kathmandu' },
      { id: 'Asia/Colombo', cities: 'Colombo' },
      { id: 'Asia/Dhaka', cities: 'Dhaka' },
      { id: 'Asia/Yangon', cities: 'Yangon' },
      { id: 'Asia/Bangkok', cities: 'Bangkok, Hanoi' },
      { id: 'Asia/Jakarta', cities: 'Jakarta' },
      { id: 'Asia/Singapore', cities: 'Singapore, Kuala Lumpur' },
      { id: 'Asia/Hong_Kong', cities: 'Hong Kong' },
      { id: 'Asia/Shanghai', cities: 'Shanghai, Beijing' },
      { id: 'Asia/Taipei', cities: 'Taipei' },
      { id: 'Asia/Manila', cities: 'Manila' },
      { id: 'Asia/Seoul', cities: 'Seoul' },
      { id: 'Asia/Tokyo', cities: 'Tokyo, Osaka' },
    ],
  },
  {
    region: 'Oceania',
    zones: [
      { id: 'Australia/Perth', cities: 'Perth' },
      { id: 'Australia/Adelaide', cities: 'Adelaide' },
      { id: 'Australia/Brisbane', cities: 'Brisbane' },
      { id: 'Australia/Sydney', cities: 'Sydney, Melbourne, Canberra' },
      { id: 'Pacific/Auckland', cities: 'Auckland, Wellington' },
      { id: 'Pacific/Fiji', cities: 'Suva' },
    ],
  },
  {
    region: 'Universal',
    zones: [{ id: 'UTC', cities: 'Coordinated Universal Time' }], // name === cities, printed once
  },
];

/**
 * Zones where ICU's own name is misleading, because it names the zone after a
 * larger country sharing the same offset. Kept deliberately tiny — everything
 * else comes from Intl so it stays correct across DST and tzdata updates.
 */
const ZONE_NAME_OVERRIDES = {
  'Asia/Colombo': 'Sri Lanka Standard Time',
  'Africa/Casablanca': 'Morocco Time',
  'Asia/Amman': 'Jordan Time',
  UTC: 'Coordinated Universal Time',
};

/** Flat id -> cities map, for labelling a zone that isn't in a group. */
const ZONE_CITIES = Object.fromEntries(
  TIMEZONE_GROUPS.flatMap((g) => g.zones.map((z) => [z.id, z.cities]))
);

/**
 * One Intl part for a zone, e.g. ('Asia/Dubai', 'longOffset') -> 'GMT+04:00'.
 * Returns '' for anything Intl won't accept, so a bad or unsupported zone
 * degrades to a plainer label instead of throwing inside a render.
 */
function zonePart(zone, style, at) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: style })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value || '';
  } catch {
    return '';
  }
}

/**
 * Human label for a zone: "(GMT+05:00) Pakistan Standard Time — Karachi, Lahore".
 *
 * Both the offset and the standard-time name come from Intl at call time rather
 * than being written down here, because both move: half the world shifts an
 * hour twice a year, and a hardcoded table is wrong for weeks at a stretch
 * after each transition. `at` is injectable so the label can be checked for a
 * specific date in tests.
 */
export function formatTimezoneLabel(zone, cities = ZONE_CITIES[zone], at = new Date()) {
  const offset = zonePart(zone, 'longOffset', at);
  const place = cities || String(zone).split('/').pop().replace(/_/g, ' ');
  // ICU names some zones after a bigger neighbour that shares their offset —
  // Colombo comes back as "India Standard Time", which reads as an error to a
  // Sri Lankan. An explicit override wins where that happens.
  const name = ZONE_NAME_OVERRIDES[zone] ?? zonePart(zone, 'long', at);

  // Intl returns the offset again as the "long" name for zones it has no
  // localized name for (Casablanca, Amman) — treat that as "no name" rather
  // than printing "(GMT+01:00) GMT+01:00" or leaving a dangling dash.
  const named = name && name !== offset;
  const body = !named ? place : (place === name ? name : `${name} — ${place}`);
  return offset ? `(${offset}) ${body}` : body;
}

/** Sort key: eastward from UTC-12, so a region's list reads in offset order. */
export function timezoneOffsetMinutes(zone, at = new Date()) {
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(zonePart(zone, 'longOffset', at));
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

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

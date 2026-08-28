/**
 * bookingConfig.js
 * Shared shape + option lists for an expert's `bookingConfig`, written by both
 * the onboarding wizard and Settings and read server-side by getAvailableSlots.
 *
 * Stored on users/{uid}:
 * {
 *   availableDays   : { monday: bool, ... sunday: bool }
 *   dayHours        : { monday: { start: "09:00", end: "17:00" }, ... }
 *   startTime       : "09:00"   (legacy mirror — see below)
 *   endTime         : "17:00"
 *   sessionDuration : 60        (minutes)
 *   sessionGap      : 15        (minutes between sessions)
 *   timezone        : "Asia/Karachi"  (IANA — every slot time above is
 *                     wall-clock time IN this zone, never UTC)
 * }
 *
 * `dayHours` is the real booking window and is per-day: a Saturday that only
 * runs 10:00–13:00 was impossible under the single startTime/endTime pair, so
 * experts either published weekend hours they didn't keep or switched the day
 * off entirely. Every day carries its own pair, whether or not it's currently
 * switched on, so turning Sunday back on restores the hours it had rather than
 * silently inheriting Monday's.
 *
 * `startTime`/`endTime` are kept in sync as a mirror of the first available
 * day's window. Nothing here reads them any more, but a Cloud Function that
 * hasn't been redeployed still does — see `toStoredBookingConfig`.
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

/** The window a day starts life with, and the fallback for anything unparseable. */
export const DEFAULT_DAY_START = '09:00';
export const DEFAULT_DAY_END = '17:00';

export const DAY_FULL_LABELS = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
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

/* ── Full timezone list ─────────────────────────────────────────────────────
 *
 * Every zone the platform knows about, not the curated subset above. The
 * curated groups are still the source of nicer city labels and of the Middle
 * East regrouping, but they no longer decide what's *selectable* — an expert in
 * Almaty, Reunion or Newfoundland was previously stuck with whatever the
 * browser detected, or with a neighbouring zone that happened to share an
 * offset today and won't after the next rule change.
 */

/** IANA continent prefix -> the region people would actually look under. */
const REGION_BY_PREFIX = {
  Africa: 'Africa',
  America: 'Americas',
  Asia: 'Asia',
  Europe: 'Europe',
  Australia: 'Oceania',
  Pacific: 'Oceania',
  Atlantic: 'Atlantic',
  Indian: 'Indian Ocean',
  Antarctica: 'Antarctica',
  Arctic: 'Arctic',
};

/**
 * Zones the IANA "Asia/" prefix files under the wrong heading for a human.
 * This is the original complaint: Dubai and Riyadh are not somewhere you look
 * for under Asia.
 */
const MIDDLE_EAST_ZONES = new Set([
  'Asia/Amman', 'Asia/Baghdad', 'Asia/Bahrain', 'Asia/Beirut', 'Asia/Damascus',
  'Asia/Dubai', 'Asia/Gaza', 'Asia/Hebron', 'Asia/Jerusalem', 'Asia/Kuwait',
  'Asia/Muscat', 'Asia/Nicosia', 'Asia/Qatar', 'Asia/Riyadh', 'Asia/Tehran',
  'Asia/Aden', 'Asia/Tel_Aviv', 'Asia/Istanbul',
]);

const REGION_ORDER = [
  'Americas', 'Europe', 'Africa', 'Middle East', 'Asia', 'Oceania',
  'Atlantic', 'Indian Ocean', 'Antarctica', 'Arctic', 'Other', 'Universal',
];

function regionForZone(id) {
  if (id === 'UTC' || id === 'GMT') return 'Universal';
  if (MIDDLE_EAST_ZONES.has(id)) return 'Middle East';
  return REGION_BY_PREFIX[String(id).split('/')[0]] || 'Other';
}

/**
 * "America/Argentina/Buenos_Aires" -> "Buenos Aires, Argentina".
 * Curated labels win where we have them — they list the alternate cities that
 * share the zone, which is what people actually search for.
 */
function citiesForZone(id) {
  if (ZONE_CITIES[id]) return ZONE_CITIES[id];
  const parts = String(id).split('/').map((p) => p.replace(/_/g, ' '));
  if (parts.length >= 3) return `${parts[2]}, ${parts[1]}`;
  return parts[parts.length - 1] || id;
}

/**
 * Every selectable zone, decorated for display and search.
 *
 * Built once and cached: labelling all ~420 zones costs ~80ms of Intl work,
 * which is fine on first open of the picker but not on every render. The cache
 * means a tab left open across a DST transition shows the old offset until
 * reload — an acceptable trade against re-deriving 840 formatters repeatedly.
 */
let _timezoneCache = null;

export function listTimezones() {
  if (_timezoneCache) return _timezoneCache;

  let ids;
  try {
    // The authoritative list, straight from the platform's own tz database —
    // so it stays current as browsers ship tzdata updates, with no list here
    // to go stale.
    ids = Intl.supportedValuesOf('timeZone');
  } catch {
    // Pre-2022 browsers have no supportedValuesOf. Fall back to the curated
    // groups rather than rendering an empty picker.
    ids = TIMEZONE_GROUPS.flatMap((g) => g.zones.map((z) => z.id));
  }

  // Merge in the curated ids and collapse aliases.
  //
  // Which spelling of a zone counts as "canonical" depends on how old the
  // running engine's ICU data is: some return Asia/Kolkata, others still
  // return the legacy Asia/Calcutta for the same zone. That split matters
  // because the stored value in Firestore is the modern name — on an engine
  // that lists only the legacy one, an Indian expert's saved zone would be
  // absent from its own picker, and re-picking would silently rewrite their
  // config to the legacy id. Grouping by each engine's own canonical form and
  // then preferring OUR spelling makes the list identical everywhere.
  const canonical = (id) => {
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: id }).resolvedOptions().timeZone;
    } catch {
      return null;
    }
  };

  const preferred = new Map(); // canonical zone -> id we'll actually show
  for (const id of ['UTC', ...ids, ...Object.keys(ZONE_CITIES)]) {
    const key = canonical(id);
    if (!key) continue; // engine doesn't know this zone at all
    const held = preferred.get(key);
    // Curated ids win: they carry the better city label and match what's stored.
    if (!held || (ZONE_CITIES[id] && !ZONE_CITIES[held])) preferred.set(key, id);
  }

  _timezoneCache = [...preferred.values()]
    .map((id) => {
      const cities = citiesForZone(id);
      const label = formatTimezoneLabel(id, cities);
      return {
        id,
        label,
        cities,
        region: regionForZone(id),
        offset: timezoneOffsetMinutes(id),
        // Everything a query can match on, lowercased once up front: the
        // rendered label (carries the country via "Pakistan Standard Time"),
        // the raw IANA id, and the id with separators flattened so "new york"
        // finds America/New_York.
        haystack: `${label} ${id} ${String(id).replace(/[_/]/g, ' ')}`.toLowerCase(),
      };
    })
    .sort((a, b) => {
      const ra = REGION_ORDER.indexOf(a.region);
      const rb = REGION_ORDER.indexOf(b.region);
      if (ra !== rb) return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
      if (a.offset !== b.offset) return a.offset - b.offset;
      return a.cities.localeCompare(b.cities);
    });

  return _timezoneCache;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * How well one zone answers one search term.
 *
 * Plain substring matching ranked "Knox, Indiana" above "India Standard Time"
 * for the query "india", which is the opposite of what anyone means. A whole
 * word beats a word-prefix beats a bare substring, so India outranks Indiana
 * while both stay findable.
 */
function termScore(zone, term) {
  const t = escapeRe(term);
  if (new RegExp(`\\b${t}\\b`).test(zone.haystack)) return 100;
  if (new RegExp(`\\b${t}`).test(zone.haystack)) return 40;
  return zone.haystack.includes(term) ? 10 : 0;
}

/**
 * Filters and ranks the full list. An empty query returns everything with the
 * region grouping intact; a query returns a flat list, best match first.
 */
export function searchTimezones(query) {
  const all = listTimezones();
  const q = String(query || '').trim().toLowerCase();
  if (!q) return all;

  // Every whitespace-separated term must hit, so "australian sydney" narrows
  // rather than widening the way a plain OR would.
  const terms = q.split(/\s+/);
  const scored = [];
  for (const z of all) {
    let total = 0;
    for (const term of terms) {
      const s = termScore(z, term);
      if (!s) { total = 0; break; }
      total += s;
    }
    if (total) scored.push({ z, total });
  }
  // Stable within a score band: preserves the region/offset ordering built above.
  return scored.sort((a, b) => b.total - a.total).map((s) => s.z);
}

/** The browser's own zone, falling back to UTC where Intl is unavailable. */
export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** "09:00" if the value isn't one of the half-hour options this UI can render. */
function safeTime(value, fallback) {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(value || '')) ? value : fallback;
}

/** Minutes since midnight, for comparing two wall-clock strings. */
export function minutesOfDay(time24) {
  const [h, m] = String(time24 || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
}

/** Every day at the same 9–5, which is where a new expert starts. */
function defaultDayHours(start = DEFAULT_DAY_START, end = DEFAULT_DAY_END) {
  return Object.fromEntries(DAY_KEYS.map((d) => [d, { start, end }]));
}

/**
 * The window one day is bookable in. Never returns undefined — a day with no
 * stored hours falls back to the config's own legacy pair, so an expert who
 * saved their schedule before per-day hours existed sees exactly what they had.
 */
export function dayWindow(config, day) {
  const stored = config?.dayHours?.[day];
  return {
    start: safeTime(stored?.start, safeTime(config?.startTime, DEFAULT_DAY_START)),
    end: safeTime(stored?.end, safeTime(config?.endTime, DEFAULT_DAY_END)),
  };
}

export function defaultBookingConfig() {
  return {
    availableDays: { ...DEFAULT_AVAILABLE_DAYS },
    dayHours: defaultDayHours(),
    startTime: DEFAULT_DAY_START,
    endTime: DEFAULT_DAY_END,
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
  const merged = {
    availableDays: { ...base.availableDays, ...(stored.availableDays || {}) },
    startTime: safeTime(stored.startTime, base.startTime),
    endTime: safeTime(stored.endTime, base.endTime),
    sessionDuration: Number(stored.sessionDuration) || base.sessionDuration,
    // Not `|| base` — 0 ("No buffer") is a real, deliberate choice.
    sessionGap: Number.isFinite(Number(stored.sessionGap)) ? Number(stored.sessionGap) : base.sessionGap,
    timezone: stored.timezone || base.timezone,
  };
  // Per-day hours come last so each day can fall back to the legacy pair above,
  // which is what every config written before this field existed carries.
  merged.dayHours = Object.fromEntries(
    DAY_KEYS.map((d) => [d, dayWindow({ ...merged, dayHours: stored.dayHours }, d)])
  );
  return merged;
}

/**
 * The exact object written to users/{uid}.bookingConfig, shared by onboarding
 * and Settings so the two can't drift on which fields get persisted.
 *
 * startTime/endTime are written as a mirror of the first available day. They
 * are dead weight for anything reading `dayHours`, but a Cloud Function running
 * from an older deploy reads only that pair — mirroring keeps such an instance
 * generating a sane single-window calendar instead of falling back to 9–5 for
 * an expert who works evenings.
 */
export function toStoredBookingConfig(config) {
  const firstOn = DAY_KEYS.find((d) => config.availableDays[d]);
  const mirror = dayWindow(config, firstOn || 'monday');
  return {
    availableDays: config.availableDays,
    dayHours: Object.fromEntries(DAY_KEYS.map((d) => [d, dayWindow(config, d)])),
    startTime: mirror.start,
    endTime: mirror.end,
    sessionDuration: Number(config.sessionDuration),
    sessionGap: Number(config.sessionGap),
    timezone: config.timezone,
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

/** Rejects a day whose window is empty or too short for one session. */
export function validateBookingConfig(config) {
  const on = DAY_KEYS.filter((d) => config.availableDays[d]);
  if (on.length === 0) {
    return { valid: false, reason: 'Pick at least one day you can take bookings.' };
  }
  for (const day of on) {
    const { start, end } = dayWindow(config, day);
    const span = minutesOfDay(end) - minutesOfDay(start);
    if (span <= 0) {
      return { valid: false, reason: `${DAY_FULL_LABELS[day]} must end after it starts.` };
    }
    if (span < config.sessionDuration) {
      return {
        valid: false,
        reason: `${DAY_FULL_LABELS[day]} is shorter than one ${config.sessionDuration}-minute session.`,
      };
    }
  }
  return { valid: true };
}

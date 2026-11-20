// Helpers for turning a full name into a short, friendly display name.

// Leading tokens that are honorifics / professional titles rather than a usable
// first name on their own. Stored lowercased, with and without the trailing dot.
const HONORIFICS = new Set([
  'dr', 'dr.', 'prof', 'prof.', 'professor',
  'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'miss', 'mx', 'mx.',
  'sir', 'dame', 'rev', 'rev.', 'reverend', 'fr', 'fr.',
  'hon', 'hon.', 'honorable', 'honourable',
  'capt', 'capt.', 'captain', 'col', 'col.', 'colonel',
  'lt', 'lt.', 'sgt', 'sgt.', 'maj', 'maj.', 'gen', 'gen.',
  'eng', 'eng.', 'engr', 'engr.', 'adv', 'adv.',
]);

/**
 * A short, friendly name for someone that always carries an actual name, not a
 * bare title. When the leading token is an honorific ("Dr.", "Prof.", "Mr."),
 * the following word is kept so the name reads as "Dr. Manzoor" rather than
 * just "Dr.". Otherwise the first word is returned as-is.
 *
 *   displayFirstName('Dr. Manzoor Ahmed')  -> 'Dr. Manzoor'
 *   displayFirstName('Prof Jane Doe')      -> 'Prof Jane'
 *   displayFirstName('Jane Doe')           -> 'Jane'
 *   displayFirstName('')                   -> fallback
 */
export function displayFirstName(fullName, fallback = 'this expert') {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return fallback;

  const first = parts[0];
  if (HONORIFICS.has(first.toLowerCase()) && parts.length > 1) {
    return `${first} ${parts[1]}`;
  }
  return first;
}

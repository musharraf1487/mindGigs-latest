/**
 * mindGigs — Firebase Cloud Functions
 *
 * Functions:
 *   createCheckoutSession  — called by frontend, creates a Stripe Checkout session
 *   stripeWebhook          — called by Stripe after payment, source of truth for all money logic
 *   confirmFreeBooking     — called by frontend, confirms a free "Book a Call" booking (no payment)
 *   getAvailableSlots      — called by the booking calendar, returns genuinely free slots
 *   googleCalendarAuth     — starts an expert's (optional) Google Calendar connection
 *   googleCalendarCallback — OAuth redirect target, stores the expert's tokens
 *   changeUserEmail        — moves an account onto a new email (Auth + Firestore, immediately)
 *   adminDeleteUser        — called by the Admin Dashboard, permanently removes a user profile
 *   adminImpersonateUser   — called by the Admin Dashboard, mints a "log in as this user" token
 *   endImpersonation       — hands a borrowed session back to the admin who started it
 *   ogProxy                — serves Open Graph tags to social crawlers (see public/.htaccess)
 *   prerender              — server-rendered head + body for every public page (see public/api/page.php)
 *   sitemap                — live sitemap.xml (see public/api/sitemap.php)
 *   getBookDownload        — hands a verified buyer their book PDF (see below)
 *   trackProfileView       — public, counts one visit to an expert's public profile
 *   subscribeToNewsletter  — public signup for an expert's newsletter (no login)
 *   sendNewsletter         — starts mailing a saved newsletter to that expert's list via Gmail
 *   sendNewsletterTest     — mails a draft to its author for a look before it goes out
 *   dispatchNewsletters    — every minute: queues due schedules, resumes unfinished sends
 *   unsubscribe            — one-click opt-out target carried in every newsletter
 *
 * Environment variables / secrets (set via Firebase CLI):
 *   STRIPE_SECRET_KEY           — your Stripe secret key (sk_live_...)
 *   STRIPE_WEBHOOK_SECRET       — from Stripe Dashboard > Webhooks > signing secret
 *   CLIENT_URL                  — your frontend URL e.g. https://mindgigs.com
 *   RESEND_API_KEY              — transactional email
 *   GOOGLE_SERVICE_ACCOUNT_KEY  — service account JSON, creates the session
 *                                 events + Meet links on the shared calendar
 *   GOOGLE_CALENDAR_ID          — the shared "mindGigs Sessions" calendar
 *   CALENDAR_IMPERSONATE_USER   — Workspace user the service account acts as
 *                                 when creating session events (Domain-Wide
 *                                 Delegation); required for Meet links and for
 *                                 attendee invites to send. MUST be a user who
 *                                 can write the shared calendar above.
 *   GMAIL_IMPERSONATE_USER      — Workspace user the service account acts as
 *                                 when sending newsletters. A DIFFERENT account
 *                                 from the calendar one: it is the newsletter
 *                                 mailbox, and it has no business owning
 *                                 session events.
 *   GOOGLE_IMPERSONATE_USER     — legacy fallback for BOTH of the above. Kept
 *                                 only so an unset new-style secret doesn't
 *                                 take a live function down; set the two
 *                                 specific ones and leave this alone.
 *
 *                                 These are separate because they were once one
 *                                 variable, and pointing it at the newsletter
 *                                 mailbox for Gmail silently broke every Meet
 *                                 link for four days — the calendar user and
 *                                 the sending mailbox are different accounts in
 *                                 different domains and cannot be one value.
 *   GOOGLE_OAUTH_CLIENT_ID      — expert-side calendar connection (busy check)
 *   GOOGLE_OAUTH_CLIENT_SECRET  — ditto
 *   GMAIL_NEWSLETTER_SENDER     — the mailbox newsletters are sent from
 *                                 (newsletter@mindgigs.com); same service
 *                                 account, gmail.send scope, same DWD grant
 *
 * Meetings are Google Meet links carried on Google Calendar events. Two distinct
 * Google identities are involved, deliberately:
 *   • the SERVICE ACCOUNT writes session events (and their Meet links) to the
 *     shared mindGigs calendar — see createGoogleMeetSession for the Workspace /
 *     Domain-Wide Delegation requirement that Meet-link creation depends on;
 *   • each EXPERT may connect their own calendar read-only, purely so their real
 *     commitments remove slots before clients ever see them.
 */

const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onObjectFinalized } = require('firebase-functions/v2/storage');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, FieldPath } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');
const crypto = require('crypto');
const sharp = require('sharp');
const Stripe = require('stripe');
const { Resend } = require('resend');

initializeApp();
const db = getFirestore();

setGlobalOptions({ region: 'us-central1' });

// ─── Commission model ─────────────────────────────────────────────────────────
//
// Every account has TWO distinct referral instruments, and they do different
// jobs. Keeping them separate is the whole point of this model:
//
//   REFERRAL LINK  — an identity. Used at SIGNUP. Whoever's link brought you in
//                    is written to users.referredById once, for life. They earn
//                    7.5% of everything you ever buy OR sell. EVERY account has
//                    one, buyer or seller.
//
//   COUPON CODES   — discounts, and EXPERTS ONLY. Used at CHECKOUT, and only
//                    against that expert's OWN items. An expert holds a LIST of
//                    them (users.discountCodes), each with its own percentage,
//                    end date and usage cap, so a summer promo and a
//                    friends-and-family rate can run side by side. The expert
//                    chooses each percentage and funds it out of their own cut.
//
// ── Why a coupon only works on its owner's items ─────────────────────────────
// The discount now comes off the price BEFORE the split, so whoever sells the
// item pays for it. Letting expert A's code discount expert B's product would
// make B fund a markdown A chose. So the code must belong to the seller
// of the thing being bought, or the code simply doesn't apply.
//
// This also retires the old third channel. The coupon owner used to earn 7.5%
// on any sale their code touched; now the owner IS the seller, and paying them
// a commission on their own sale is money moving between their own pockets.
//
// ── The split ────────────────────────────────────────────────────────────────
// Everything is a percentage of the CHARGED amount (list minus the expert's
// discount), not of the list price. The expert set the discount, so the expert
// shares its cost:
//
//   charged     = list × (1 − expert's discount%)
//   seller      = 70% of charged
//   platform    = 30% of charged  ← and the referrers are paid OUT OF this
//     − seller's referrer  7.5% of charged
//     − buyer's referrer   7.5% of charged
//
//   List 100 · expert set 10% off · both referrers firing
//     buyer charged           90.00
//     seller (70%)            63.00
//     seller's referrer        6.75   ┐ out of the
//     buyer's referrer         6.75   ┘ platform's 27.00
//     ─────────────────────────────
//     platform NET            13.50   ← 15% of charged
//
// The platform can no longer go negative: the two referral channels total 15%
// of charged against a 30% cut, and platformAmount is floored at 0 regardless
// (see processCommissionSplit) so a future rate change can't silently invert
// it. `platformNegative` and negativeMarginSales are kept on the ledger, now as
// a tripwire for exactly that rather than an expected outcome.
//
// Experts don't need a separate generated coupon code — their `handle` doubles
// as one. Everyone also gets a system-generated 6-char code in the
// `affiliateCodes` collection; for a buyer that code is purely the token in
// their referral link, and is never valid as a discount at checkout.
const SELLER_RATE = 0.70;           // seller's cut of the CHARGED amount
const REFERRAL_RATE = 0.075;        // each lifetime referrer's cut of the CHARGED amount
const DEFAULT_DISCOUNT_PERCENT = 0; // an expert who has never set one gives no discount
const MAX_DISCOUNT_PERCENT = 100;   // ceiling; 100% is a deliberate free giveaway (see createCheckoutSession's $0 path)

// A discount code lives 15 days and is then reissued, with its redemption
// counter reset. Enforced HERE, at validation, rather than by a rotation job:
// an expert who never opens their dashboard would otherwise keep a live code
// forever. The dashboard reissues lazily; this is what actually kills the old
// one, on the dot, whether or not anything has run.
const DISCOUNT_CODE_LIFETIME_DAYS = 15;
const DISCOUNT_CODE_LIFETIME_MS = DISCOUNT_CODE_LIFETIME_DAYS * 24 * 60 * 60 * 1000;

// ─── FX rates ─────────────────────────────────────────────────────────────────
/**
 * Daily exchange rates, cached in `config/fxRates` for the whole platform.
 *
 * ── What these are, and are NOT, allowed to do ───────────────────────────────
 * These rates NEVER decide a charge. Every Stripe session is created in the
 * SELLER's currency at their stated price; if a buyer pays in something else,
 * Stripe converts it at Stripe's rate, not this one. These exist for two jobs:
 *
 *   1. "≈ £148" next to a SR 700 listing, so a browsing buyer has a sense of
 *      the price. Always shown as an approximation, never as the total.
 *   2. A one-off conversion of an expert's own stored prices when they switch
 *      currency — which the expert previews and confirms, and which becomes
 *      their real price only once they've accepted it.
 *
 * ── Why a scheduled job and a Firestore doc ──────────────────────────────────
 * `config/*` is public-read and admin-write (firestore.rules), so every visitor
 * can read the cached rates with no auth and no function call, and only this
 * job — via the Admin SDK — can write them. Fetching per page view would be one
 * outbound HTTP call per browse, which is both slow and rate-limited.
 *
 * ── Providers ────────────────────────────────────────────────────────────────
 * Two, tried in order, both keyless and both covering all six currencies.
 *
 * The ECB's free feed is NOT an option: it doesn't publish PKR, SAR or AED.
 * exchangerate.host isn't either any more — it moved behind an access key, and
 * now answers `{"success":false,"error":{"code":101}}` to an unkeyed request,
 * which is exactly the shape of failure that would leave this silently never
 * working. Hence a fallback, and hence the explicit success checks below rather
 * than trusting an HTTP 200.
 *
 * If BOTH are unreachable the previous rates stay in place untouched — a
 * day-old rate on an approximation is harmless, and nothing that moves money
 * depends on any of this.
 */
const FX_BASE = 'USD';
const FX_DOC = 'fxRates';
const FX_TIMEOUT_MS = 15000;

/** Only sane, positive, finite rates for currencies we actually sell in. */
function pickSupportedRates(raw, { lowercase = false } = {}) {
  const rates = { [FX_BASE]: 1 };
  for (const code of SUPPORTED_STRIPE_CURRENCIES) {
    const key = lowercase ? code.toLowerCase() : code.toUpperCase();
    const value = Number(raw?.[key]);
    // A null or 0 rate would divide into Infinity downstream and render as a
    // plausible-looking price, so it's dropped rather than stored.
    if (Number.isFinite(value) && value > 0) rates[code.toUpperCase()] = value;
  }
  return rates;
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FX_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

const FX_PROVIDERS = [
  {
    name: 'open.er-api.com',
    async fetch() {
      const body = await getJson(`https://open.er-api.com/v6/latest/${FX_BASE}`);
      if (body?.result !== 'success' || !body?.rates) throw new Error('unsuccessful response');
      return pickSupportedRates(body.rates);
    },
  },
  {
    name: 'currency-api',
    async fetch() {
      const body = await getJson(
        `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${FX_BASE.toLowerCase()}.json`
      );
      const table = body?.[FX_BASE.toLowerCase()];
      if (!table) throw new Error('unsuccessful response');
      return pickSupportedRates(table, { lowercase: true });
    },
  },
];

async function fetchFxRates() {
  const failures = [];

  for (const provider of FX_PROVIDERS) {
    try {
      const rates = await provider.fetch();
      // A provider that answers but only knows the base currency is useless —
      // treat it as a failure so the next one gets a turn.
      if (Object.keys(rates).length < 2) throw new Error('no usable rates');

      const missing = [...SUPPORTED_STRIPE_CURRENCIES]
        .map(c => c.toUpperCase())
        .filter(c => !(c in rates));
      if (missing.length) {
        // Partial data is still worth storing: the currencies we got work, and
        // the ones we didn't simply show no approximation.
        console.warn(`[fxRates] ${provider.name} omitted: ${missing.join(', ')}`);
      }

      return {
        base: FX_BASE,
        rates,
        fetchedAt: new Date().toISOString(),
        source: provider.name,
      };
    } catch (err) {
      failures.push(`${provider.name}: ${err.message}`);
    }
  }

  throw new Error(`All rate providers failed — ${failures.join('; ')}`);
}

async function storeFxRates() {
  const payload = await fetchFxRates();
  await db.collection('config').doc(FX_DOC).set(payload, { merge: true });
  console.log(`[fxRates] Stored ${Object.keys(payload.rates).length} rates`);
  return payload;
}

// NOTE: there is no server-side resolveCouponCode any more. A discount code is
// only ever checked against the seller of the item being bought (see
// validateCheckoutCoupon), so it needs no registry lookup and no global
// uniqueness. The affiliateCodes / handle resolution that used to live here is
// now purely a SIGNUP-attribution concern and lives only in
// src/services/affiliateService.js, which is where signup runs.

// ─── Helpers: timezone-correct instants ───────────────────────────────────────
// Bookings store wall-clock strings ("2026-08-20" + "14:30") that mean a time in
// the EXPERT's timezone, not in this container's. Cloud Functions run in UTC, so
// `new Date('2026-08-20T14:30')` here would silently be 14:30 UTC — a Karachi
// expert's 2:30pm session would land on the calendar at 7:30pm their time, and
// every freebusy comparison would be off by their whole UTC offset.
//
// Node 20 ships full ICU, so Intl is the tz database — no extra dependency.

/** Offset (ms) between the given instant's wall-clock in `timeZone` and UTC. */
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
  const asIfUtc = Date.UTC(Number(m.year), Number(m.month) - 1, Number(m.day), hour, Number(m.minute), Number(m.second));
  return asIfUtc - utcMs;
}

/**
 * "2026-08-20" + "14:30" in `timeZone` → the real UTC instant.
 * Two passes so a slot sitting on a DST transition resolves to the offset that
 * actually applies at that moment rather than the one before the jump.
 */
function zonedWallClockToUtc(dateStr, timeStr, timeZone) {
  const [y, mo, d] = String(dateStr).split('-').map(Number);
  const [h, mi] = String(timeStr).split(':').map(Number);
  if (![y, mo, d, h, mi].every(Number.isFinite)) return null;

  const naive = Date.UTC(y, mo - 1, d, h, mi);
  let ts = naive - tzOffsetMs(naive, timeZone);
  const settled = tzOffsetMs(ts, timeZone);
  const recomputed = naive - settled;
  if (recomputed !== ts) ts = recomputed;
  return new Date(ts);
}

/** Safe wrapper — an expert with a junk/legacy timezone must not 500 a booking. */
function safeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0));
    return timeZone;
  } catch {
    console.warn(`[timezone] Unusable timezone "${timeZone}" — falling back to UTC`);
    return 'UTC';
  }
}

/** Session duration comes through as 60, "60", or "60 min" depending on origin. */
function parseDurationMinutes(value, fallback = 60) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const n = parseInt(String(value ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Legacy bookings stored "Aug 20" / "10:00 AM"; new ones store ISO + 24h. */
function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

// ─── Helper: Google Meet session via Google Calendar ─────────────────────────
/**
 * Creates the calendar event that carries the Google Meet link, on the shared
 * "mindGigs Sessions" calendar (GOOGLE_CALENDAR_ID) using the service account.
 * Both parties are added as attendees, but Google's own invitation email is
 * suppressed (sendUpdates: 'none') — the client's single confirmation comes from
 * bookings@mindgigs.com via Resend. See the sendUpdates note below.
 *
 * IMPORTANT OPERATIONAL NOTE — Google only mints a Meet link when the event's
 * organizer is a real Google *user*. A bare service account acting on a shared
 * calendar gets the event created but `conferenceData` comes back empty, and
 * inviting attendees is refused outright. Both need Google Workspace with
 * Domain-Wide Delegation enabled for this service account. If the link comes
 * back null the booking is still confirmed and still emailed — it just has no
 * Join button — and the error below says exactly which half failed.
 *
 * @returns {{meetingUrl, meetingPlatform, calendarEventId, calendarLink}|null}
 */
async function createGoogleMeetSession(booking) {
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  // Trimmed because these arrive from Secret Manager exactly as they were
  // entered, and a stray trailing newline on an id is invisible in the console
  // but makes every Calendar API call 404.
  const calendarId = (process.env.GOOGLE_CALENDAR_ID || '').trim();
  if (!rawKey || !calendarId) {
    console.warn('[GoogleMeet] GOOGLE_SERVICE_ACCOUNT_KEY or GOOGLE_CALENDAR_ID not set — skipping meeting creation');
    return null;
  }

  let credentials;
  try {
    credentials = JSON.parse(rawKey);
  } catch (err) {
    // Overwhelmingly the cause: `functions:secrets:set` was answered by pasting
    // the key file at the interactive prompt, which reads ONE line — so only the
    // opening "{" gets stored. Re-set it from the file instead:
    //   firebase functions:secrets:set GOOGLE_SERVICE_ACCOUNT_KEY --data-file key.json
    console.error(
      '[GoogleMeet] GOOGLE_SERVICE_ACCOUNT_KEY is not valid JSON (%d bytes stored): %s — '
      + 're-set it with --data-file, not by pasting at the prompt.',
      rawKey.length, err.message
    );
    return null;
  }
  if (!credentials.private_key || !credentials.client_email) {
    console.error('[GoogleMeet] GOOGLE_SERVICE_ACCOUNT_KEY parsed but has no private_key/client_email — wrong file?');
    return null;
  }

  const timeZone = safeZone(booking.timezone || 'UTC');
  const startDate = isIsoDate(booking.date)
    ? zonedWallClockToUtc(booking.date, booking.time, timeZone)
    // Legacy freeform "Aug 20" / "10:00 AM" booking — best-effort parse so an
    // old pending booking that settles late still gets a meeting.
    : (() => {
        const parsed = new Date(`${booking.date}, ${new Date().getFullYear()} ${booking.time}`);
        return isNaN(parsed.getTime()) ? null : parsed;
      })();

  if (!startDate) {
    console.error(`[GoogleMeet] Could not parse booking date/time ("${booking.date}" / "${booking.time}") — skipping meeting creation`);
    return null;
  }

  const duration = parseDurationMinutes(booking.sessionDuration);
  const endDate = new Date(startDate.getTime() + duration * 60 * 1000);

  try {
    const { google } = require('googleapis');

    // Domain-Wide Delegation: act AS a real Workspace user rather than as the
    // bare service account. Two things depend on this and neither works without
    // it — Google only mints a Meet link when the organizer is a real user, and
    // it refuses to send attendee invites on behalf of a bare service account.
    // It also sidesteps Workspace's external-sharing policy, which caps what a
    // service account outside the domain may be granted on a calendar.
    // Requires the SA's numeric client ID + the calendar scope to be authorized
    // in Admin console > Security > API controls > Domain-wide delegation.
    // CALENDAR_-specific first. This used to read the shared
    // GOOGLE_IMPERSONATE_USER, which sendNewsletter also reads — so pointing
    // that at the newsletter mailbox (a different account, in a domain the
    // calendar DWD grant doesn't cover) turned every booking's Meet link null
    // while looking like a calendar problem. The fallback keeps a deploy that
    // predates the new secret working.
    const impersonate = (
      process.env.CALENDAR_IMPERSONATE_USER
      || process.env.GOOGLE_IMPERSONATE_USER
      || ''
    ).trim();
    if (!impersonate) {
      console.warn('[GoogleMeet] CALENDAR_IMPERSONATE_USER not set — running as the bare service account. Expect no Meet link.');
    }

    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/calendar'],
      ...(impersonate ? { clientOptions: { subject: impersonate } } : {}),
    });
    const calendar = google.calendar({ version: 'v3', auth: await auth.getClient() });

    const attendees = [
      { email: booking.clientEmail },
      { email: booking.expertEmail },
    ].filter((a) => a.email);

    const event = await calendar.events.insert({
      calendarId,
      conferenceDataVersion: 1,
      // 'none', not 'all'. Google mails calendar invitations FROM the organizer,
      // and the organizer is the impersonated Workspace user — so 'all' sent
      // every client a second email from a personal @aartec.com address on top
      // of our own branded confirmation from bookings@mindgigs.com.
      //
      // This suppresses the notification EMAIL only. Attendees are still on the
      // event below, so anyone booking with a Google account still gets the
      // session (and its Meet link) on their calendar automatically, and the
      // htmlLink in our confirmation email still resolves for them.
      sendUpdates: 'none',
      requestBody: {
        summary: `mindGigs: ${booking.sessionTitle || 'Expert Session'}`,
        description:
          `Session with ${booking.expertName || 'Expert'}\n`
          + `Booked on mindGigs\n`
          + `Booking ID: ${booking.bookingId}`,
        // An absolute instant plus timeZone: 'UTC' is unambiguous — the wall
        // clock was already resolved against the expert's zone above.
        start: { dateTime: startDate.toISOString(), timeZone: 'UTC' },
        end: { dateTime: endDate.toISOString(), timeZone: 'UTC' },
        attendees,
        conferenceData: {
          createRequest: {
            requestId: `mg-${booking.bookingId}-${Date.now()}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      },
    });

    const meetLink = event.data.conferenceData
      ?.entryPoints
      ?.find((e) => e.entryPointType === 'video')
      ?.uri || null;

    if (!meetLink) {
      // The event exists but has no Meet link. Surfaced loudly because the
      // symptom downstream (a booking with no Join button) otherwise looks like
      // an email bug rather than a Google configuration one.
      console.error(
        '[GoogleMeet] Calendar event %s created but Google returned NO Meet link '
        + '(impersonating: %s, conference status: %s). Check that Domain-Wide '
        + 'Delegation is authorized for this service account with the calendar scope.',
        event.data.id,
        impersonate || '(none — bare service account)',
        event.data.conferenceData?.createRequest?.status?.statusCode || 'none'
      );
    }

    return {
      meetingUrl: meetLink,
      meetingPlatform: 'google-meet',
      calendarEventId: event.data.id || null,
      calendarLink: event.data.htmlLink || null,
    };
  } catch (err) {
    console.error('[GoogleMeet] Failed to create calendar event / Meet link:', err?.message || err);
    if (err?.errors) console.error('[GoogleMeet] Google API errors:', JSON.stringify(err.errors));
    return null;
  }
}

/** How long a slot is held while the buyer is inside Stripe checkout. Mirrors
 *  HOLD_MINUTES in src/services/bookingService.js — keep the two in step. */
const CHECKOUT_HOLD_MINUTES = 10;

/**
 * Takes (or re-takes) the slot for a booking that is about to enter checkout.
 *
 * The booking flow holds the slot itself before the first checkout, but an
 * abandoned payment lets that hold lapse and the time goes back on offer. When
 * the buyer later pays from their dashboard the slot has to be re-taken, and —
 * more importantly — re-CHECKED: in the meantime someone else may have booked
 * it, and confirmSlotHold's fallback would happily accept both bookings.
 *
 * Returns { ok: false, error } when the time is gone, so the caller can refuse
 * to open a checkout session the buyer would pay into for nothing.
 */
async function reserveSlotForCheckout(bookingId, booking) {
  if (!booking?.expertId || !booking?.date || !booking?.time) return { ok: true };

  const slots = db.collection('users').doc(booking.expertId).collection('bookedSlots');
  const nowMs = Date.now();

  let snap;
  try {
    snap = await slots.where('date', '==', booking.date).where('time', '==', booking.time).get();
  } catch (err) {
    // Never sell a slot we couldn't verify as free — double-booking is worse
    // than an error the buyer can retry. Same stance as getAvailableSlots.
    console.error('[reserveSlotForCheckout] Failed to read bookedSlots:', err);
    return { ok: false, error: 'Could not verify that this time is still free. Please try again.' };
  }

  // This booking's own hold, however it is identified. Anything else at the
  // same date+time belongs to somebody else.
  const isOwn = (d) => d.id === booking.slotHoldId || d.data().bookingId === bookingId;

  const own = snap.docs.find(isOwn);
  if (own?.data().status === 'confirmed') {
    return { ok: false, error: 'This booking has already been paid for.' };
  }

  const takenByOther = snap.docs.some((d) => {
    if (isOwn(d)) return false;
    const data = d.data();
    return data.status === 'confirmed' || (data.status === 'held' && Number(data.expiresAt) > nowMs);
  });
  if (takenByOther) {
    return {
      ok: false,
      error: 'That time has just been booked by someone else. Please pick another slot.',
    };
  }

  const hold = {
    date: booking.date,
    time: booking.time,
    status: 'held',
    heldBy: booking.clientId || null,
    heldAt: nowMs,
    expiresAt: nowMs + CHECKOUT_HOLD_MINUTES * 60 * 1000,
    bookingId,
  };

  try {
    if (own) {
      await own.ref.set(hold, { merge: true });
      return { ok: true, slotHoldId: own.id };
    }
    const ref = await slots.add(hold);
    return { ok: true, slotHoldId: ref.id };
  } catch (err) {
    console.error('[reserveSlotForCheckout] Failed to write hold:', err);
    return { ok: false, error: 'Could not reserve this time. Please try again.' };
  }
}

/**
 * Flips this booking's temporary slot hold to 'confirmed' so the slot stops
 * being re-offered once the 10-minute hold would have lapsed. Keyed on the hold
 * doc id written at checkout, with a date+time query as the fallback for a
 * booking created before slotHoldId existed.
 */
async function confirmSlotHold(booking, bookingId) {
  if (!booking?.expertId || !booking?.date || !booking?.time) return;
  const slots = db.collection('users').doc(booking.expertId).collection('bookedSlots');

  try {
    if (booking.slotHoldId) {
      await slots.doc(booking.slotHoldId).set(
        { status: 'confirmed', bookingId, date: booking.date, time: booking.time },
        { merge: true }
      );
      return;
    }
    const held = await slots.where('date', '==', booking.date).where('time', '==', booking.time).get();
    if (held.empty) {
      // No hold at all (legacy booking, or hold already expired and swept) —
      // write one so the slot is blocked from here on.
      await slots.add({ date: booking.date, time: booking.time, status: 'confirmed', bookingId });
      return;
    }
    await Promise.all(held.docs.map((d) => d.ref.update({ status: 'confirmed', bookingId })));
  } catch (err) {
    console.error('[confirmSlotHold] Failed to confirm slot hold:', err);
  }
}

// ─── Helper: Google Calendar link generation ──────────────────────────────────
// `titleOverride` lets the expert's version of the link show the client's name
// instead of the expert's own name (which is what the client's link shows).
// Now only a FALLBACK: a real Google Calendar event (with its own htmlLink) is
// created alongside the Meet link, so this is what the email's "Add to Calendar"
// button falls back to when event creation didn't happen or returned no link.
function generateCalendarLink(booking, titleOverride) {
  if (!booking || !booking.date || !booking.time) return null;

  const start = isIsoDate(booking.date)
    ? zonedWallClockToUtc(booking.date, booking.time, safeZone(booking.timezone || 'UTC'))
    // Legacy freeform "Aug 20" / "10:00 AM" (no year stored, so assume current).
    : new Date(`${booking.date}, ${new Date().getFullYear()} ${booking.time}`);
  if (!start || isNaN(start.getTime())) return null;

  const end = new Date(start.getTime() + parseDurationMinutes(booking.sessionDuration) * 60 * 1000);

  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'; // YYYYMMDDTHHmmssZ

  const meetingUrl = booking.meetingUrl || '';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: titleOverride || `Session with ${booking.expertName || 'Expert'}`,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: meetingUrl ? `Join your session: ${meetingUrl}` : 'Your Google Meet link will be sent shortly.',
    location: meetingUrl || 'Online (Google Meet)',
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ─── Helper: human-readable date/time for emails ─────────────────────────────
// Bookings now store machine formats ("2026-08-20" / "14:30"); an email saying
// "14:30" with no zone reads worse than the freeform strings bookings used to
// carry, so both
// are rendered in the expert's timezone with the zone named explicitly.
function formatBookingWhen(booking) {
  const fallback = { date: booking.date || '', time: booking.time || '' };
  if (!isIsoDate(booking.date)) return fallback;

  const timeZone = safeZone(booking.expertTimezone || booking.timezone || 'UTC');
  const instant = zonedWallClockToUtc(booking.date, booking.time, timeZone);
  if (!instant) return fallback;

  const renderTime = (zone) => new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  }).format(instant);

  try {
    const date = new Intl.DateTimeFormat('en-US', {
      timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    }).format(instant);

    // Both sides of the call, when they aren't in the same zone. One line
    // saying "10:00 AM GMT+5 / 6:00 AM GMT+1" is the difference between a
    // client showing up and a client missing the session — this email is the
    // artefact they'll actually go back and read.
    // Guarded before safeZone so a booking with no client zone (every one made
    // before this field existed) doesn't log an "unusable timezone" warning on
    // every email we send.
    const clientZone = booking.clientTimezone ? safeZone(booking.clientTimezone) : null;
    const showBoth = !!clientZone &&
      clientZone !== timeZone &&
      renderTime(clientZone) !== renderTime(timeZone);

    const time = showBoth
      ? `${renderTime(timeZone)} / ${renderTime(clientZone)}`
      : renderTime(timeZone);

    // The date can differ too — an evening slot in Karachi is the previous day
    // in Los Angeles — so name the client's date when it does.
    const clientDate = showBoth
      ? new Intl.DateTimeFormat('en-US', {
        timeZone: clientZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
      }).format(instant)
      : date;

    return { date: clientDate === date ? date : `${date} / ${clientDate}`, time };
  } catch {
    return fallback;
  }
}

/**
 * Renders the label/value rows inside an email's grey details box.
 *
 * A <table> rather than the flex rows this used to use: Gmail (and most other
 * mail clients) strip `display:flex`, which collapsed each row's two spans into
 * one unbroken run of text — "ClientSajuu Mirza", "Time4:00 PM GMT+5". Tables
 * are the one layout primitive every client still honours, so the label stays
 * left and the value stays right no matter where it's opened.
 *
 * `rows` is [{ label, value }]; entries with an empty value are dropped, and
 * the divider is omitted on whichever row ends up last.
 */
function emailDetailRows(rows) {
  const visible = (rows || []).filter((r) => r && r.value);
  if (!visible.length) return '';

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
${visible
  .map(({ label, value }, i) => {
    const divider = i < visible.length - 1 ? 'border-bottom:1px solid #e5e7eb;' : '';
    return `          <tr>
            <td style="font-size:13px;color:#6b7280;padding:10px 12px 10px 0;${divider}white-space:nowrap;vertical-align:top;">${label}:</td>
            <td align="right" style="font-size:13px;font-weight:600;color:#111827;padding:10px 0;${divider}text-align:right;vertical-align:top;">${value}</td>
          </tr>`;
  })
  .join('\n')}
        </table>`;
}

// ─── Helper: Resend confirmation email ────────────────────────────────────────
async function sendConfirmationEmail(booking) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not set — skipping confirmation email');
    return;
  }
  if (!booking || !booking.clientEmail) {
    console.warn('[Resend] Booking has no clientEmail — skipping confirmation email');
    return;
  }
  // Deliberately NOT skipped when there's no meeting link. Under the previous
  // video provider a missing room meant a broken Join button, so the whole email
  // was suppressed —
  // but a Meet link can legitimately be absent (see createGoogleMeetSession's
  // Workspace/DWD note), and silently sending a paying client nothing at all is
  // far worse than sending them confirmed session details with no Join button.
  // The button is dropped instead of the email.
  const resend = new Resend(apiKey);
  const expertName = booking.expertName || 'Expert';
  const sessionTitle = booking.sessionTitle || 'Session';
  const { date, time } = formatBookingWhen(booking);
  const meetingUrl = booking.meetingUrl || null;
  const calendarLink = booking.calendarLink || null;
  if (!meetingUrl) {
    console.warn(`[sendConfirmationEmail] No meetingUrl on booking — sending confirmation without a Join button.`);
  }

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

    <!-- Header -->
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Expert Sessions</div>
    </div>

    <!-- Body -->
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">Your session is confirmed</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 32px;">Here are your session details. Keep this email handy.</p>

      <!-- Session details box -->
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:32px;">
        ${emailDetailRows([
          { label: 'Expert', value: expertName },
          { label: 'Session', value: sessionTitle },
          { label: 'Date', value: date },
          { label: 'Time', value: time },
        ])}
      </div>

      <!-- Join button (omitted when Google returned no Meet link) -->
      ${meetingUrl ? `<div style="text-align:center;margin-bottom:16px;">
        <a href="${meetingUrl}"
           style="display:inline-block;background:#1ab8a0;color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">
          Join on Google Meet
        </a>
      </div>
      <p style="text-align:center;font-size:12px;color:#9ca3af;margin:0 0 32px;">
        Join from this link, your calendar invite, or your mindGigs dashboard
      </p>` : `<p style="text-align:center;font-size:13px;color:#6b7280;margin:0 0 32px;padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">
        Your Google Meet link is being set up and will arrive in your calendar invite shortly.
      </p>`}

      <!-- Calendar button -->
      ${calendarLink ? `<div style="text-align:center;margin-bottom:40px;">
        <a href="${calendarLink}"
           style="display:inline-block;background:#ffffff;color:#1ab8a0;font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;text-decoration:none;border:2px solid #1ab8a0;">
          Add to Google Calendar
        </a>
      </div>` : ''}

      <!-- Footer note -->
      <div style="border-top:1px solid #e5e7eb;padding-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          If you need to reschedule or have questions, contact us at
          <a href="mailto:support@mindgigs.com" style="color:#1ab8a0;">support@mindgigs.com</a>
        </p>
      </div>
    </div>

  </div>
</body>
</html>`;

  await resend.emails.send({
    from: 'bookings@mindgigs.com',
    to: booking.clientEmail,
    // The date is in the subject to keep each booking in its OWN Gmail thread.
    // Without it every confirmation for the same expert shares a subject, Gmail
    // threads them, and it collapses the repeated branding behind a "Show
    // trimmed content" ellipsis that reads like a broken email.
    subject: `Your session with ${expertName} is confirmed — ${date}`,
    html,
  });

  console.log(`[Resend] Confirmation email sent to ${booking.clientEmail}`);
}

// ─── Helper: Resend new-booking notification email (to the expert) ───────────
async function sendExpertNotificationEmail(booking, expertEmail, expertCalendarLink) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not set — skipping expert notification email');
    return;
  }
  if (!expertEmail) {
    console.warn('[sendExpertNotificationEmail] No expertEmail — skipping expert notification email');
    return;
  }
  // Same reasoning as sendConfirmationEmail: a missing Meet link drops the Join
  // button, never the notification. An expert not being told they have a paid
  // booking is the worst possible failure here.
  const resend = new Resend(apiKey);
  const clientName = booking.clientName || 'A client';
  const sessionTitle = booking.sessionTitle || 'Session';
  const { date, time } = formatBookingWhen(booking);
  const meetingUrl = booking.meetingUrl || null;
  const calendarLink = expertCalendarLink || null;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

    <!-- Header -->
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Expert Sessions</div>
    </div>

    <!-- Body -->
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">You have a new booking!</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 32px;">${clientName} just booked a session with you. Here are the details.</p>

      <!-- Session details box -->
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:32px;">
        ${emailDetailRows([
          { label: 'Client', value: clientName },
          { label: 'Session', value: sessionTitle },
          { label: 'Date', value: date },
          { label: 'Time', value: time },
        ])}
      </div>

      <!-- Join button (omitted when Google returned no Meet link) -->
      ${meetingUrl ? `<div style="text-align:center;margin-bottom:16px;">
        <a href="${meetingUrl}"
           style="display:inline-block;background:#1ab8a0;color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">
          Join on Google Meet
        </a>
      </div>
      <p style="text-align:center;font-size:12px;color:#9ca3af;margin:0 0 32px;">
        Join from this link, your calendar invite, or your mindGigs dashboard
      </p>` : `<p style="text-align:center;font-size:13px;color:#6b7280;margin:0 0 32px;padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">
        The Google Meet link is being set up and will arrive in your calendar invite shortly.
      </p>`}

      <!-- Calendar button -->
      ${calendarLink ? `<div style="text-align:center;margin-bottom:40px;">
        <a href="${calendarLink}"
           style="display:inline-block;background:#ffffff;color:#1ab8a0;font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;text-decoration:none;border:2px solid #1ab8a0;">
          Add to Google Calendar
        </a>
      </div>` : ''}

      <!-- Footer note -->
      <div style="border-top:1px solid #e5e7eb;padding-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Manage this booking any time from your
          <a href="https://mindgigs.com" style="color:#1ab8a0;">mindGigs dashboard</a>.
        </p>
      </div>
    </div>

  </div>
</body>
</html>`;

  await resend.emails.send({
    from: 'bookings@mindgigs.com',
    to: expertEmail,
    subject: `New booking: ${clientName} booked ${sessionTitle} — ${date}`,
    html,
  });

  console.log(`[Resend] Expert notification email sent to ${expertEmail}`);
}

// ─── Helper: Resend purchase confirmation email (books / digital products) ───
async function sendPurchaseConfirmationEmail({ buyerEmail, itemTitle, deliveryLink, expertId, price }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not set — skipping purchase confirmation email');
    return;
  }
  if (!buyerEmail) {
    console.warn('[sendPurchaseConfirmationEmail] No buyerEmail on purchase — skipping confirmation email');
    return;
  }
  if (!deliveryLink) {
    console.warn('[sendPurchaseConfirmationEmail] No deliveryLink on purchase — skipping email to avoid a broken download link');
    return;
  }

  let expertName = 'the expert';
  try {
    if (expertId) {
      const expertSnap = await db.collection('users').doc(expertId).get();
      if (expertSnap.exists && expertSnap.data().name) expertName = expertSnap.data().name;
    }
  } catch (err) {
    console.error('[sendPurchaseConfirmationEmail] Failed to look up expert name:', err);
  }

  const resend = new Resend(apiKey);
  const title = itemTitle || 'Your purchase';
  const priceLabel = typeof price === 'number' ? `$${(price / 100).toFixed(2)}` : null;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

    <!-- Header -->
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Expert Sessions</div>
    </div>

    <!-- Body -->
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">Your purchase is confirmed</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 32px;">Thanks for your purchase. Your download is ready below.</p>

      <!-- Purchase details box -->
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:32px;">
        ${emailDetailRows([
          { label: 'Item', value: title },
          { label: 'Seller', value: expertName },
          // Dropped for a free item — emailDetailRows moves the divider onto
          // whichever row is last, so no dangling border is left behind.
          { label: 'Price', value: priceLabel },
        ])}
      </div>

      <!-- Download button -->
      <div style="text-align:center;margin-bottom:16px;">
        <a href="${deliveryLink}"
           style="display:inline-block;background:#1ab8a0;color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">
          Download Now
        </a>
      </div>
      <p style="text-align:center;font-size:12px;color:#9ca3af;margin:0 0 32px;">
        Save this email — this link is your permanent access to your purchase.
      </p>

      <!-- Footer note -->
      <div style="border-top:1px solid #e5e7eb;padding-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          If your download link isn't working, contact us at
          <a href="mailto:support@mindgigs.com" style="color:#1ab8a0;">support@mindgigs.com</a>
        </p>
      </div>
    </div>

  </div>
</body>
</html>`;

  await resend.emails.send({
    from: 'bookings@mindgigs.com',
    to: buyerEmail,
    subject: `Your purchase: ${title} is ready`,
    html,
  });

  console.log(`[Resend] Purchase confirmation email sent to ${buyerEmail}`);
}

/**
 * Emails the EXPERT that they made a product / consultation sale.
 *
 * Bookings and subscriptions already notify the seller; one-off product and
 * consultation sales didn't, so the expert could sell a consultation and hear
 * nothing until the buyer turned up on their calendar. Shows the amount the
 * buyer was charged and, when a coupon was used, the discount — matching what
 * the dashboard history now displays. Best-effort: a missing key or address
 * just skips the send, and it never throws into the webhook.
 */
async function sendSaleNotificationEmail({ expertEmail, expertName, itemTitle, buyerEmail, chargedCents, discountCents, couponCode, currency, isConsultation }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not set — skipping sale notification email');
    return;
  }
  if (!expertEmail) {
    console.warn('[sendSaleNotificationEmail] No expert email — skipping');
    return;
  }

  const resend = new Resend(apiKey);
  const title = itemTitle || 'Your offering';
  const money = (v) => formatMinorUnits(v, currency);
  const hasDiscount = Number(discountCents) > 0;

  const rows = [
    { label: 'Item', value: title },
    { label: 'Buyer', value: buyerEmail || '—' },
    // What the buyer actually paid. When a coupon applied, the discount is
    // platform-funded — the expert's own cut is unaffected — but they asked to
    // see it, so it's named.
    hasDiscount ? { label: 'List price', value: money(Number(chargedCents) + Number(discountCents)) } : null,
    hasDiscount ? { label: `Discount${couponCode ? ` (${couponCode})` : ''}`, value: `−${money(discountCents)}` } : null,
    { label: hasDiscount ? 'Buyer paid' : 'Amount', value: money(chargedCents) },
  ].filter(Boolean);

  const intro = isConsultation
    ? `${buyerEmail || 'A buyer'} bought your consultation “${title}”. They'll pick a time from your calendar — you'll get the booking confirmation once they do.`
    : `${buyerEmail || 'A buyer'} bought “${title}”.`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">New sale</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">You made a sale${expertName ? `, ${expertName}` : ''}</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 28px;">${intro}</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:28px;">
        ${emailDetailRows(rows)}
      </div>
      <div style="border-top:1px solid #e5e7eb;padding-top:22px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Your earnings update in your dashboard. Questions:
          <a href="mailto:support@mindgigs.com" style="color:#1ab8a0;">support@mindgigs.com</a>
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

  await resend.emails.send({
    from: 'bookings@mindgigs.com',
    to: expertEmail,
    subject: isConsultation ? `New consultation sale: ${title}` : `You sold ${title}`,
    html,
  });

  console.log(`[Resend] Sale notification email sent to ${expertEmail}`);
}

/**
 * Emails the EXPERT the details of a new subscriber — name, email, and the
 * contact number collected at checkout — so they can reach out and set up
 * access. Best-effort: a missing key or address just skips the send.
 */
async function sendSubscriberDetailsEmail({ expertEmail, expertName, itemTitle, buyerEmail, buyerName, contactNumber, billingPeriod, price, currency }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not set — skipping subscriber details email');
    return;
  }
  if (!expertEmail) {
    console.warn('[sendSubscriberDetailsEmail] No expert email — skipping');
    return;
  }

  const resend = new Resend(apiKey);
  const title = itemTitle || 'Subscription';
  const period = billingPeriod === 'year' ? 'Yearly' : 'Monthly';
  const code = String(currency || 'usd').toUpperCase();
  const priceLabel = typeof price === 'number' ? `${code} ${(price / 100).toFixed(2)}/${billingPeriod === 'year' ? 'yr' : 'mo'}` : null;
  const firstName = (expertName || '').trim().split(/\s+/)[0];

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">New subscriber</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">
        ${firstName ? `${escapeEmailHtml(firstName)}, you` : 'You'} have a new subscriber
      </h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 32px;">Someone just subscribed to <strong>${escapeEmailHtml(title)}</strong>. Reach out to welcome them and set up their access.</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:32px;">
        ${emailDetailRows([
          { label: 'Plan', value: title },
          { label: 'Billing', value: period },
          { label: 'Price', value: priceLabel },
          { label: 'Subscriber', value: buyerName || null },
          { label: 'Email', value: buyerEmail || null },
          { label: 'Contact number', value: contactNumber || null },
        ])}
      </div>
      <div style="border-top:1px solid #e5e7eb;padding-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          You're also seeing this subscriber's details in your mindGigs Messages.
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

  await resend.emails.send({
    from: 'bookings@mindgigs.com',
    to: expertEmail,
    subject: `New subscriber to ${title}`,
    html,
  });
  console.log(`[Resend] Subscriber details email sent to ${expertEmail}`);
}

/**
 * Drops the new subscriber's details into the expert's mindGigs inbox as a
 * message from the buyer, so the expert can see — and reply to — them in one
 * place. Written with the admin SDK (bypasses the client messaging rules) but
 * shaped exactly like src/services/messagingService.js sendMessage so the live
 * inbox, unread badge, and notifyNewMessage email all pick it up unchanged.
 */
async function postSubscriberMessageToExpert({ expertId, expert, buyerId, buyerEmail, buyerName, contactNumber, itemTitle, billingPeriod }) {
  if (!buyerId || !expertId || buyerId === expertId) return;

  let buyer = null;
  try {
    const buyerSnap = await db.collection('users').doc(buyerId).get();
    buyer = buyerSnap.exists ? buyerSnap.data() : null;
  } catch (err) {
    console.error('[postSubscriberMessageToExpert] Failed to load buyer:', err);
  }

  const httpUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '');
  const buyerDisplay = buyer?.name || buyerName || buyerEmail || 'A new subscriber';
  const period = billingPeriod === 'year' ? 'yearly' : 'monthly';

  const text =
    `New ${period} subscriber via mindGigs — ${itemTitle || 'Subscription'}.\n` +
    `Name: ${buyerDisplay}\n` +
    (buyerEmail ? `Email: ${buyerEmail}\n` : '') +
    (contactNumber ? `Contact number: ${contactNumber}\n` : '') +
    `\nReach out to welcome them and set up their access.`;

  const conversationId = [buyerId, expertId].sort().join('_');
  const batch = db.batch();

  const messageRef = db.collection(`conversations/${conversationId}/messages`).doc();
  batch.set(messageRef, {
    senderId: buyerId,
    receiverId: expertId,
    text,
    createdAt: FieldValue.serverTimestamp(),
  });

  const conversationRef = db.collection('conversations').doc(conversationId);
  batch.set(conversationRef, {
    participants: [buyerId, expertId].sort(),
    participantDetails: {
      [buyerId]: {
        name: buyer?.name || buyerName || '',
        image: httpUrl(buyer?.profileImage || buyer?.image || buyer?.photoURL),
        handle: buyer?.handle || '',
      },
      [expertId]: {
        name: expert?.name || '',
        image: httpUrl(expert?.profileImage || expert?.image || expert?.photoURL),
        handle: expert?.handle || '',
      },
    },
    lastMessage: {
      text: text.slice(0, 200),
      senderId: buyerId,
      createdAt: FieldValue.serverTimestamp(),
    },
    unreadCount: {
      [expertId]: FieldValue.increment(1),
      [buyerId]: 0,
    },
    lastReadAt: {
      [buyerId]: FieldValue.serverTimestamp(),
    },
    updatedAt: FieldValue.serverTimestamp(),
    status: 'active',
  }, { merge: true });

  await batch.commit();
  console.log(`[Subscriptions] Posted subscriber message to expert ${expertId} (conversation ${conversationId})`);
}

// ─── Helper: CORS headers ─────────────────────────────────────────────────────
// The apex domain and `www.` are both served live (no canonical redirect
// between them at the host), so hardcoding a single Access-Control-Allow-Origin
// silently CORS-blocks every fetch from whichever one isn't configured —
// showing up client-side as a bare "Failed to fetch" with no useful detail.
// Reflect the request's actual origin when it's a recognized mindgigs.com
// variant, otherwise fall back to the configured CLIENT_URL.
function setCors(res, req) {
  const configured = process.env.CLIENT_URL || 'https://mindgigs.com';
  const apex = configured.replace(/^https:\/\/www\./, 'https://');
  const allowedOrigins = new Set([apex, apex.replace('https://', 'https://www.')]);
  const requestOrigin = req?.headers?.origin;
  const allowOrigin = requestOrigin && allowedOrigins.has(requestOrigin) ? requestOrigin : configured;
  res.set('Access-Control-Allow-Origin', allowOrigin);
  res.set('Vary', 'Origin');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

// ─── Helper: admin-only endpoint gate ─────────────────────────────────────────
/**
 * Verifies the caller holds a valid Firebase ID token AND that their own user
 * doc carries role == 'admin'. Sends the failure response itself and returns
 * null, so handlers read `const caller = await requireAdmin(req, res); if
 * (!caller) return;`.
 *
 * `role` is read from Firestore rather than from a custom claim on purpose:
 * that's where this platform's single admin is defined (see firestore.rules),
 * and a claim would follow the admin into an impersonated session — which is
 * precisely what must never happen.
 *
 * @returns {Promise<{uid: string, data: object, token: object}|null>}
 */
async function requireAdmin(req, res) {
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) {
    res.status(401).json({ error: 'Missing Authorization token' });
    return null;
  }

  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    return null;
  }

  // Belt and braces: a borrowed session carries the TARGET's authority, never
  // the admin's. adminImpersonateUser already refuses to impersonate another
  // admin, so the Firestore check below would normally catch this anyway.
  if (decoded.impersonatedBy) {
    res.status(403).json({ error: 'Admin access required.' });
    return null;
  }

  const snap = await db.collection('users').doc(decoded.uid).get();
  if (!snap.exists || snap.data().role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return null;
  }

  return { uid: decoded.uid, data: snap.data(), token: decoded };
}

// ─── Helper: the expert's selling currency ────────────────────────────────────
/**
 * Every currency the platform sells in, as Stripe's lowercase ISO codes.
 * Deliberately duplicated from src/utils/currency.js rather than shared —
 * functions/ has its own package.json and can't import from the Vite app.
 * KEEP THE TWO LISTS IN SYNC.
 */
const SUPPORTED_STRIPE_CURRENCIES = new Set(['usd', 'gbp', 'eur', 'cad', 'sar', 'aed', 'pkr', 'inr']);
const DEFAULT_STRIPE_CURRENCY = 'usd';

/**
 * How to render each of those, for text this function generates and sends —
 * the installment agreement and its emails. Same reason as the list above:
 * functions/ has its own package.json and cannot import src/utils/currency.js.
 * KEEP IN SYNC with CURRENCIES there.
 *
 * Deliberately NOT used for anything that decides a charge. Stripe is told a
 * lowercase code and an integer; this only decides whether a buyer reads "£700"
 * or "SR 700" in their agreement.
 */
const STRIPE_CURRENCY_DISPLAY = {
  usd: { symbol: '$', space: false, minorUnits: 100 },
  gbp: { symbol: '£', space: false, minorUnits: 100 },
  eur: { symbol: '€', space: false, minorUnits: 100 },
  cad: { symbol: 'C$', space: false, minorUnits: 100 },
  sar: { symbol: 'SR', space: true, minorUnits: 100 },
  aed: { symbol: 'AED', space: true, minorUnits: 100 },
  pkr: { symbol: 'Rs', space: true, minorUnits: 100 },
  inr: { symbol: '₹', space: false, minorUnits: 100 },
};

/** 68000, 'gbp' -> "£680.00". Mirrors formatCents() in src/utils/currency.js. */
function formatMinorUnits(minor, currency) {
  const def = STRIPE_CURRENCY_DISPLAY[String(currency || '').toLowerCase()]
    || STRIPE_CURRENCY_DISPLAY[DEFAULT_STRIPE_CURRENCY];
  const value = (Number(minor) || 0) / def.minorUnits;
  const [int, dec] = Math.abs(value).toFixed(2).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${value < 0 ? '-' : ''}${def.symbol}${def.space ? ' ' : ''}${grouped}.${dec}`;
}

/**
 * Which currency an expert sells in, resolved server-side from their user doc.
 *
 * Never taken from the request body: the currency decides what the buyer's card
 * is actually charged, so a tampered client must not be able to turn a
 * "SR 700" listing into a 700 USD charge. An expert with no `currency` field —
 * i.e. every account created before multi-currency — is USD, which is what
 * their existing prices have always meant.
 *
 * @returns {Promise<string>} a lowercase Stripe currency code
 */
async function expertStripeCurrency(expertId) {
  if (!expertId) return DEFAULT_STRIPE_CURRENCY;
  try {
    const snap = await db.collection('users').doc(expertId).get();
    const raw = snap.exists ? snap.data().currency : null;
    const code = String(raw || '').toLowerCase();
    return SUPPORTED_STRIPE_CURRENCIES.has(code) ? code : DEFAULT_STRIPE_CURRENCY;
  } catch (err) {
    // A lookup failure must not block a sale; USD matches how every price on
    // the platform behaved before this existed.
    console.error('[expertStripeCurrency] lookup failed, defaulting to USD:', err);
    return DEFAULT_STRIPE_CURRENCY;
  }
}

/**
 * Which currency a SPECIFIC item is priced in, resolved server-side from the
 * expert's stored lists — the per-item successor to expertStripeCurrency.
 *
 * Same threat model: the currency decides what the card is charged, so it is
 * NEVER taken from the request body. We look up the item the buyer is paying
 * for among the expert's own stored items and return ITS `currency`. A tampered
 * body that matches nothing (a swapped code, a title pointing nowhere) can at
 * worst fall back to the expert's account currency, then USD — never a currency
 * the attacker chose or that the expert never set on one of their own items.
 *
 * Fallback chain: matched item's currency → expert's account currency
 * (`users.currency`, what every pre-per-item price meant) → USD.
 *
 * `installment` is handled by its own branch in createCheckoutSession, which
 * reads `offering.currency` off the doc resolveInstallmentPlan already loaded,
 * so it never calls here (and lands on the account-currency fallback if it does).
 *
 * @param {object} args
 * @param {string} args.saleType  'booking' | 'subscription' | 'product'
 * @param {string} args.expertId
 * @param {string} [args.title]     item title (subscription/product/booking session)
 * @param {string} [args.duration]  session duration, to split same-titled sessions
 * @param {string} [args.bookRef]   `${expertId}__${slug}` when the product is a hosted book
 * @returns {Promise<string>} a lowercase Stripe currency code
 */
async function resolveItemCurrency({ saleType, expertId, title, duration, bookRef }) {
  // ── USD-base pivot (2026-11-29) ───────────────────────────────────────────
  // The platform now prices EVERY item in one base currency — USD — which is
  // the single source of truth. Buyers browsing the site are shown a converted
  // price in their own local currency for guidance only (the "CA$900 (≈ $650)"
  // dual display); that conversion is never the amount charged. The charge is
  // always taken in USD, and Stripe's adaptive pricing still lets a card buyer
  // settle in their own currency at Stripe's rate at checkout. Sellers no
  // longer pick a per-item currency, so there is nothing to resolve: USD always.
  //
  // The former per-seller lookup is kept below, unreachable, as a record of the
  // model it replaced — see the git history if it ever needs reviving.
  return DEFAULT_STRIPE_CURRENCY;

  /* eslint-disable no-unreachable */
  if (!expertId) return DEFAULT_STRIPE_CURRENCY;
  try {
    const snap = await db.collection('users').doc(expertId).get();
    if (!snap.exists) return DEFAULT_STRIPE_CURRENCY;
    const expert = snap.data();

    // The account currency is the fallback for an unmatched item and for every
    // item written before per-item currency existed.
    const accountCode = String(expert.currency || '').toLowerCase();
    const account = SUPPORTED_STRIPE_CURRENCIES.has(accountCode) ? accountCode : DEFAULT_STRIPE_CURRENCY;

    const wanted = String(title || '').trim().toLowerCase();
    const byTitle = (list) => (expert[list] || [])
      .find((x) => String(x && x.title || '').trim().toLowerCase() === wanted) || null;

    let item = null;
    if (saleType === 'subscription') {
      // Subscriptions now live in customOfferingsList (folded in from the old
      // Subscriptions tab); subscriptionsList is the fallback for any straggler
      // not yet migrated.
      item = byTitle('customOfferingsList') || byTitle('subscriptionsList');
    } else if (saleType === 'product') {
      // A hosted book is sold as a product; match the book by its slug first
      // (the same key downloads use), then fall back to a title match for a
      // non-book product or a legacy book.
      if (bookRef) {
        const slug = String(bookRef).slice(String(bookRef).indexOf('__') + 2);
        item = (expert.booksList || []).find((b) => bookSlugMatches(b, slug)) || null;
      }
      if (!item) item = byTitle('productsList') || byTitle('booksList');
    } else if (saleType === 'booking') {
      // Sessions have no stable id, so match on title and, when several share
      // one, split them by the duration the booking was made for.
      const sessions = (expert.sessionsList || [])
        .filter((s) => String(s && s.title || '').trim().toLowerCase() === wanted);
      item = sessions.length <= 1
        ? sessions[0] || null
        : (sessions.find((s) => String(s.duration || '') === String(duration || '')) || sessions[0]);
    }

    const itemCode = String(item && item.currency || '').toLowerCase();
    if (SUPPORTED_STRIPE_CURRENCIES.has(itemCode)) return itemCode;
    if (!item) {
      // Observable so a rename/delete that breaks the match key is noticed —
      // the charge still proceeds safely, in the expert's account currency.
      console.warn(`[resolveItemCurrency] no ${saleType} item matched "${title}" for ${expertId}; using account currency ${account}`);
    }
    return account;
  } catch (err) {
    console.error('[resolveItemCurrency] lookup failed, defaulting to USD:', err);
    return DEFAULT_STRIPE_CURRENCY;
  }
  /* eslint-enable no-unreachable */
}

// ─── Helper: validate a checkout coupon ───────────────────────────────────────
/**
 * Decides whether a coupon entered at checkout is usable, and by extension
 * whether the buyer gets their 5% off.
 *
 * The discount and the coupon owner's 7.5% are two halves of one decision, so
 * they must be made from the same answer — if this says no, neither happens.
 * The client validates too (for the error message), but this is the copy that
 * actually moves money.
 *
 * @returns {{ ownerId: string|null, valid: boolean, reason: string }}
 *   reason: 'none' | 'unknown' | 'self' | 'ok'
 */
async function validateCheckoutCoupon(couponCode, buyerUid, sellerId) {
  const fail = (reason) => ({ ownerId: null, valid: false, reason, discountType: 'percent', discountPercent: 0, discountAmountCents: 0 });

  if (!couponCode) return fail('none');
  // A discount code is always against a specific seller's goods, so there is
  // nothing to validate without one.
  if (!sellerId) return fail('not-seller');
  if (buyerUid && sellerId === buyerUid) return fail('self');

  try {
    const snap = await db.collection('users').doc(sellerId).get();
    if (!snap.exists) return fail('unknown');
    const seller = snap.data();

    // Compared against the seller's own coupons — no registry, no query. A code
    // only ever works on this expert's items, so their doc is the lookup.
    const typed = normalizeDiscountCode(couponCode);
    const coupon = sellerCoupons(seller).find((c) => c.code === typed);
    if (!coupon) return fail('not-seller');

    const state = couponState(coupon);
    if (!state.active) return fail(state.reason);

    // `code` rides back so the webhook can count the redemption against THIS
    // coupon rather than a seller-wide counter — the cap is per code.
    return {
      ownerId: sellerId,
      valid: true,
      reason: 'ok',
      discountType: state.discountType,
      discountPercent: state.percent,
      discountAmountCents: state.amountCents,
      code: coupon.code,
    };
  } catch (err) {
    // Never block a sale over this — no discount is the safe direction.
    console.error('[validateCheckoutCoupon] lookup failed, applying no discount:', err);
    return fail('error');
  }
}

/**
 * The 15-day life the single pre-list `discountCode` was issued under. Applied
 * ONLY to that legacy shape — see sellerCoupons(). Coupons in `discountCodes`
 * have no automatic expiry beyond what the expert sets.
 */
const LEGACY_CODE_LIFETIME_MS = 15 * 24 * 60 * 60 * 1000;

/** Uppercased, punctuation-free. MIRRORS normalizeDiscountCode() on the client. */
function normalizeDiscountCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

/**
 * An expert's discount coupons, normalized, from either storage shape.
 *
 * MIRRORS expertCoupons() in src/services/affiliateService.js. `discountCodes`
 * is the current shape — a list, because an expert can run several campaigns at
 * once. The single `discountCode` + `discount*` scalars are what every account
 * had before that, and are still honoured until the expert saves from the
 * coupons screen (which writes the array and clears them in one go). Reading
 * the array FIRST is what makes a deleted code actually stop working.
 */
function sellerCoupons(seller) {
  const list = Array.isArray(seller?.discountCodes) ? seller.discountCodes : null;
  const clampPct = (raw) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(Math.round(n), MAX_DISCOUNT_PERCENT);
  };
  // A flat amount, in whole minor units of the ITEM's currency, never negative.
  // No upper cap — applyCouponDiscount floors it at the list price per item.
  const clampAmt = (raw) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n);
  };
  const normType = (raw) => (raw === 'amount' ? 'amount' : 'percent');
  if (list) {
    return list.filter((c) => c && c.code).map((c) => ({
      code: normalizeDiscountCode(c.code),
      discountType: normType(c.discountType),
      percent: clampPct(c.percent),
      amountCents: clampAmt(c.amountCents),
      expiresAt: c.expiresAt || null,
      maxRedemptions: Math.max(0, Math.floor(Number(c.maxRedemptions) || 0)),
      redemptions: Math.max(0, Math.floor(Number(c.redemptions) || 0)),
    }));
  }
  if (!seller?.discountCode) return [];
  // A pre-list code keeps the 15-day life it was issued under. Rotation is gone
  // for coupons the expert names and manages, but applying that retroactively
  // would resurrect an old generated code that has been dead for weeks.
  const issuedAtMs = seller.discountCodeIssuedAt ? Date.parse(seller.discountCodeIssuedAt) : NaN;
  if (!Number.isFinite(issuedAtMs) || Date.now() >= issuedAtMs + LEGACY_CODE_LIFETIME_MS) return [];
  return [{
    code: normalizeDiscountCode(seller.discountCode),
    // The pre-list code only ever carried a percent.
    discountType: 'percent',
    percent: clampPct(seller.discountPercent),
    amountCents: 0,
    expiresAt: seller.discountExpiresAt || null,
    maxRedemptions: Math.max(0, Math.floor(Number(seller.discountMaxRedemptions) || 0)),
    redemptions: Math.max(0, Math.floor(Number(seller.discountRedemptions) || 0)),
  }];
}

/**
 * Whether ONE coupon is usable right now, and why not if it isn't. MIRRORS
 * couponState() in src/services/affiliateService.js — that one drives the
 * message the buyer sees, THIS one decides the actual charge. Keep the two in
 * step.
 *
 * Two independent things switch a coupon off, both computed from the clock and
 * the counter rather than a stored flag, so a doc nobody has touched can never
 * report a dead code as live:
 *   expired  — the expert's own end date has passed
 *   capped   — the per-code redemption limit is used up
 *
 * The 15-day auto-rotation this used to enforce is gone: codes are named and
 * managed by the expert now, and one that stopped working on a timer they never
 * set was worse than useless in a caption or a printed flyer.
 */
function couponState(coupon, now = Date.now()) {
  const discountType = coupon?.discountType === 'amount' ? 'amount' : 'percent';
  const percent = Math.min(Math.max(Math.round(Number(coupon?.percent) || 0), 0), MAX_DISCOUNT_PERCENT);
  const amountCents = Math.max(0, Math.round(Number(coupon?.amountCents) || 0));

  const endsAtMs = coupon?.expiresAt ? Date.parse(`${coupon.expiresAt}T23:59:59`) : NaN;
  const dateExpired = Number.isFinite(endsAtMs) && now > endsAtMs;

  const maxRedemptions = Math.max(0, Math.floor(Number(coupon?.maxRedemptions) || 0));
  const redemptions = Math.max(0, Math.floor(Number(coupon?.redemptions) || 0));
  const capped = maxRedemptions > 0 && redemptions >= maxRedemptions;

  // Measured against whichever knob the coupon uses — a $0 amount is as dead as 0%.
  const noDiscount = discountType === 'amount' ? amountCents <= 0 : percent <= 0;

  let reason = 'ok';
  if (noDiscount) reason = 'no-discount';
  else if (dateExpired) reason = 'expired';
  else if (capped) reason = 'capped';

  return { discountType, percent, amountCents, active: reason === 'ok', reason, dateExpired, capped };
}

/**
 * Adds one to the redemption count of the coupon that was actually used.
 *
 * A transaction because the counter lives inside the `discountCodes` array, and
 * FieldValue.increment can only address a whole field — the entry has to be
 * read, bumped and written back. Two buyers checking out in the same instant
 * are serialized by the transaction, so a limited run can't be oversold the way
 * the old seller-wide counter could.
 *
 * Legacy docs (single `discountCode`, no array) still increment the old scalar,
 * so an expert who hasn't opened the coupons screen keeps a working cap.
 */
async function countCouponRedemption(sellerId, couponCode) {
  const wanted = normalizeDiscountCode(couponCode);
  if (!sellerId || !wanted) return;
  const ref = db.collection('users').doc(sellerId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const seller = snap.data();

    const list = Array.isArray(seller.discountCodes) ? seller.discountCodes : null;
    if (!list) {
      // Pre-list doc — the scalar counter is still the one being read.
      if (normalizeDiscountCode(seller.discountCode) === wanted) {
        tx.update(ref, { discountRedemptions: FieldValue.increment(1) });
      }
      return;
    }

    let hit = false;
    const next = list.map((c) => {
      if (hit || normalizeDiscountCode(c?.code) !== wanted) return c;
      hit = true;
      return { ...c, redemptions: Math.max(0, Math.floor(Number(c.redemptions) || 0)) + 1 };
    });
    // The coupon was deleted between checkout and the webhook — the sale keeps
    // its discount (it was valid when charged), there's just nothing to count.
    if (hit) tx.update(ref, { discountCodes: next });
  });
}

/**
 * List price → what the buyer actually pays, at the expert's own rate.
 *
 * `discount` is either a validated-coupon descriptor ({ discountType,
 * discountPercent, discountAmountCents }) or — for older callers — a bare
 * percent number. A flat amount is floored at the list price, so it can take an
 * item to zero but never past it (which would hand the buyer money), and it is
 * applied as-is in the item's own currency.
 */
function applyCouponDiscount(listAmount, couponValid, discount = 0) {
  if (!couponValid) return { discountAmount: 0, chargedAmount: listAmount };

  if (discount && typeof discount === 'object' && discount.discountType === 'amount') {
    const amt = Math.max(0, Math.round(Number(discount.discountAmountCents) || 0));
    const discountAmount = Math.min(amt, listAmount);
    return { discountAmount, chargedAmount: listAmount - discountAmount };
  }

  const rawPct = (discount && typeof discount === 'object') ? discount.discountPercent : discount;
  const pct = Math.min(Math.max(Number(rawPct) || 0, 0), MAX_DISCOUNT_PERCENT);
  const discountAmount = Math.round(listAmount * (pct / 100));
  return { discountAmount, chargedAmount: listAmount - discountAmount };
}

// Reusable Stripe Coupons for subscriptions. Reducing `unit_amount` would
// discount EVERY renewal forever, while commission is only processed on the
// first payment — so subscriptions keep their full recurring price and take the
// discount once, via one of these.
//
// One Stripe Coupon object per percentage rather than one overall, now that
// each expert picks their own rate. The ID is derived from the percentage, so
// two experts on 10% share a single reusable object and we create at most one
// per distinct rate per Stripe account (bounded by MAX_DISCOUNT_PERCENT).
function onceCouponId(percent) {
  return `mindgigs_discount_${percent}pct_once`;
}

async function getOrCreateOnceCoupon(stripe, percent) {
  const pct = Math.min(Math.max(Math.round(Number(percent) || 0), 1), MAX_DISCOUNT_PERCENT);
  const id = onceCouponId(pct);
  try {
    return await stripe.coupons.retrieve(id);
  } catch (err) {
    if (err?.statusCode !== 404 && err?.raw?.code !== 'resource_missing') throw err;
    return await stripe.coupons.create({
      id,
      percent_off: pct,
      duration: 'once',
      name: `mindGigs ${pct}% expert discount`,
    });
  }
}

// Reusable fixed-amount Stripe Coupons, the flat-discount counterpart of the
// percent ones above. A Stripe amount_off coupon is bound to a single currency,
// so the reusable object is keyed by BOTH the amount and the currency — a "$10
// off" and a "€10 off" are different Stripe objects. Stripe already caps an
// amount_off at the invoice total, so an amount larger than the price simply
// makes the first invoice free; no clamping is needed here.
function onceAmountCouponId(amountCents, currency) {
  return `mindgigs_discount_amt_${amountCents}_${String(currency).toLowerCase()}_once`;
}

async function getOrCreateOnceAmountCoupon(stripe, amountCents, currency) {
  const amt = Math.max(1, Math.round(Number(amountCents) || 0));
  const cur = String(currency || DEFAULT_STRIPE_CURRENCY).toLowerCase();
  const id = onceAmountCouponId(amt, cur);
  try {
    return await stripe.coupons.retrieve(id);
  } catch (err) {
    if (err?.statusCode !== 404 && err?.raw?.code !== 'resource_missing') throw err;
    return await stripe.coupons.create({
      id,
      amount_off: amt,
      currency: cur,
      duration: 'once',
      name: `mindGigs ${(amt / 100).toFixed(2)} ${cur.toUpperCase()} expert discount`,
    });
  }
}

/**
 * Overrides that turn a fully-discounted one-off sale into a VALID $0 Checkout
 * Session. A 100% coupon would make `unit_amount` 0, which Stripe rejects for a
 * one-off payment — so instead charge the full list price and hand Stripe the
 * discount as a coupon. Stripe reduces the total to $0 and completes the
 * session with `payment_status: 'no_payment_required'` (no card collected); the
 * webhook fulfils it like any paid sale (charged 0, commission floors to 0, the
 * coupon redemption is still counted).
 *
 * Returns null when the sale isn't free after the coupon, so the caller keeps
 * its normal baked-in `unit_amount` and bank-transfer logic for partial- and
 * no-coupon sales — nothing about the common path changes.
 *
 * @returns {Promise<null | { unitAmount: number, config: object }>}
 */
async function freeCheckoutOverrides(stripe, coupon, listAmount, email) {
  if (!coupon.valid) return null;
  const { chargedAmount } = applyCouponDiscount(listAmount, coupon.valid, coupon);
  if (chargedAmount !== 0) return null;
  return {
    unitAmount: listAmount,
    config: {
      // Card-only with adaptive pricing off: there is nothing to collect or
      // convert, and bank transfer is meaningless on a $0 total.
      payment_method_types: ['card'],
      adaptive_pricing: { enabled: false },
      customer_email: email,
      // The sale is fully free, whichever coupon kind got it there (100% off, or
      // a flat amount at least as big as the price), so a 100%-off once-coupon
      // zeroes the full-price line in every case — no amount_off object needed.
      discounts: [{ coupon: (await getOrCreateOnceCoupon(stripe, 100)).id }],
    },
  };
}

// ─── Helper: commission split ─────────────────────────────────────────────────
// Three stacking channels — see the commission model block at the top of this
// file for the rates and the margin warning.
//
// `listAmount`   — the seller's advertised price. THE BASIS FOR EVERY PERCENTAGE.
// `chargedAmount`— what Stripe actually collected (list minus any 5% coupon
//                  discount). Only used to work out the platform's remainder,
//                  which is what makes the discount come out of the platform's
//                  cut rather than anyone else's.
// `currency`     — the seller's Stripe currency code. Every amount on the
//                  resulting doc is in it, and amounts from different sellers
//                  are NOT comparable — see groupByCurrency in the frontend.
async function processCommissionSplit(bookingId, sellerId, listAmount, chargedAmount, buyerUid, saleType, couponCode, currency = DEFAULT_STRIPE_CURRENCY) {
  const sellerDoc = await db.collection('users').doc(sellerId).get();
  const seller = sellerDoc.data() || {};

  let buyer = {};
  if (buyerUid) {
    const buyerDoc = await db.collection('users').doc(buyerUid).get();
    buyer = buyerDoc.data() || {};
  }

  // ── Channel 1 & 2: lifetime referrers ──────────────────────────────────────
  // One field for both sides now. Before the single-login merge these were two
  // separate fields that only ever applied to expert signups; with one account
  // covering both roles, "who referred this person" is a single fact and it
  // pays whether they turn up as the buyer or the seller.
  //
  // Guarded against self-attribution: signup never writes your own uid here,
  // but a hand-edited doc shouldn't be able to mint free money either.
  let sellerReferrerId = seller.referredById || null;
  if (sellerReferrerId === sellerId) sellerReferrerId = null;

  let buyerReferrerId = buyer.referredById || null;
  if (buyerReferrerId === buyerUid) buyerReferrerId = null;

  // ── The retired third channel ──────────────────────────────────────────────
  // Coupons are expert-only and only work on their owner's own items, so the
  // coupon owner is always the seller and is already being paid as the seller.
  // The field is still written to the ledger, permanently 0/null, because the
  // Affiliate and admin screens read it and historical docs carry real values.
  const couponOwnerId = null;
  const couponOwnerAmount = 0;

  // ── Amounts — every one off the CHARGED amount ─────────────────────────────
  // The expert chose the discount, so the expert shares its cost: their 70% is
  // 70% of what the buyer actually paid, not of the list price.
  const sellerAmount = Math.round(chargedAmount * SELLER_RATE);
  const sellerReferrerAmount = sellerReferrerId ? Math.round(chargedAmount * REFERRAL_RATE) : 0;
  const buyerReferrerAmount = buyerReferrerId ? Math.round(chargedAmount * REFERRAL_RATE) : 0;

  // Derived from what Stripe actually charged rather than recomputed, so the
  // ledger can never disagree with the money that moved.
  const discountAmount = Math.max(0, listAmount - chargedAmount);

  // The platform takes the remainder rather than a computed 30%, so the
  // independent Math.round() calls above can never lose or gain a cent. The two
  // referral channels come out of that remainder, which is what makes them
  // "paid from the platform's 30%".
  //
  // Floored at 0. With SELLER_RATE 70% and two referrers at 7.5% the worst case
  // is 85% of charged, so this can't bite today — it's a tripwire against a
  // future rate change quietly inverting the model, and platformNegative still
  // records that it happened.
  const rawPlatformAmount = chargedAmount
    - sellerAmount - sellerReferrerAmount - buyerReferrerAmount;
  const platformNegative = rawPlatformAmount < 0;
  const platformAmount = Math.max(0, rawPlatformAmount);

  if (platformNegative) {
    console.error(
      `[commission] NEGATIVE platform margin on ${saleType} ${bookingId || '(no booking)'} — ` +
      `list ${listAmount}, charged ${chargedAmount}, raw platform ${rawPlatformAmount} (floored to 0). ` +
      `Channels: sellerRef=${!!sellerReferrerId} buyerRef=${!!buyerReferrerId}. ` +
      `This should be unreachable — check SELLER_RATE / REFERRAL_RATE.`
    );
  }

  // ── Ledger ────────────────────────────────────────────────────────────────
  // buyerName is denormalized alongside buyerId on purpose. A referrer can read
  // this commission doc (they're one of the id fields) but NOT the buyer's
  // users/ doc — firestore.rules only opens a user doc to its owner and to
  // whoever referred them. A coupon-using buyer is attached to neither, so a
  // bare uid would be unresolvable in the UI. Email is deliberately left off:
  // the referrer has no prior relationship with this buyer, and a display name
  // is all the Referrals list needs.
  await db.collection('commissions').add({
    bookingId: bookingId || null,
    saleType,
    // `saleAmount` is kept as an alias of listAmount so existing admin volume
    // totals and CSV exports keep working — before the discount existed the two
    // were always equal.
    saleAmount: listAmount,
    listAmount,
    chargedAmount,
    discountAmount,
    // Every amount on this doc is in this currency. Absent on docs written
    // before multi-currency, which are all USD.
    currency,
    couponCode: couponCode || null,
    buyerId: buyerUid || null,
    buyerName: buyer.name || null,
    sellerId,
    sellerAmount,
    sellerReferrerId,
    sellerReferrerAmount,
    buyerReferrerId,
    buyerReferrerAmount,
    couponOwnerId,
    couponOwnerAmount,
    platformAmount,
    platformNegative,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });

  // ── Balances ──────────────────────────────────────────────────────────────
  // Accumulated per uid before writing, because one person can legitimately
  // occupy several roles on the same sale — the seller's referrer may also be
  // the buyer's referrer, or the coupon owner may be the seller. Summing first
  // means exactly one update per user and no double-increment, which the old
  // pairwise `!==` chain got wrong as soon as a third channel existed.
  const credits = new Map();
  const credit = (uid, kind, amount) => {
    if (!uid || amount <= 0) return;
    const cur = credits.get(uid) || { selling: 0, affiliate: 0 };
    cur[kind] += amount;
    credits.set(uid, cur);
  };

  credit(sellerId, 'selling', sellerAmount);
  credit(sellerReferrerId, 'affiliate', sellerReferrerAmount);
  credit(buyerReferrerId, 'affiliate', buyerReferrerAmount);
  credit(couponOwnerId, 'affiliate', couponOwnerAmount);

  for (const [uid, c] of credits) {
    const updates = { pendingPayout: FieldValue.increment(c.selling + c.affiliate) };
    if (c.selling > 0) updates.sellingEarnings = FieldValue.increment(c.selling);
    if (c.affiliate > 0) updates.affiliateEarnings = FieldValue.increment(c.affiliate);
    try {
      await db.collection('users').doc(uid).update(updates);
    } catch (err) {
      // A deleted account shouldn't abort the whole split — the commission doc
      // is already written, so the money is still accounted for and auditable.
      console.error(`[commission] Failed to credit ${uid}:`, err.message);
    }
  }

  // Platform earnings ledger — the fast aggregate the admin dashboard reads, so
  // it never needs to sum every commission doc on load.
  const totalAffiliatePaid = sellerReferrerAmount + buyerReferrerAmount + couponOwnerAmount;

  // Mirrored per currency under byCurrency.<code>, because the flat totals
  // below add up amounts from every seller on the platform and those are no
  // longer the same unit — a SAR sale and a USD sale both land in
  // `totalRevenue` as bare integers.
  //
  // The flat fields are KEPT and still incremented: they predate multi-currency,
  // other readers and any historical export depend on them, and while the
  // platform is USD-only the two agree exactly. Treat them as a transaction
  // counter's worth of signal once a second currency is in use — the admin
  // dashboard reads byCurrency and renders each separately.
  const perCurrency = {
    totalRevenue: FieldValue.increment(chargedAmount),
    totalListVolume: FieldValue.increment(listAmount),
    totalDiscountGiven: FieldValue.increment(discountAmount),
    totalPlatformEarnings: FieldValue.increment(platformAmount),
    totalSellerPayouts: FieldValue.increment(sellerAmount),
    totalAffiliatePayouts: FieldValue.increment(totalAffiliatePaid),
    totalTransactions: FieldValue.increment(1),
    negativeMarginSales: FieldValue.increment(platformNegative ? 1 : 0),
  };

  await db.collection('platformStats').doc('earnings').set({
    ...perCurrency,
    byCurrency: { [currency]: perCurrency },
    // How often the fully-stacked loss case actually fires — the number to
    // watch before deciding whether the rates need a floor.
    updatedAt: new Date().toISOString(),
  }, { merge: true });

  // ── Count the redemption ───────────────────────────────────────────────────
  // Only when a discount actually came off. Counted HERE, in the webhook, and
  // not at checkout-session creation: an abandoned checkout must not burn one
  // of a limited run, so the counter only moves once Stripe says money landed.
  //
  // Against the SPECIFIC coupon that was used — the cap is per code, and an
  // expert running two campaigns at once must not have one eat the other's
  // allowance. A read-modify-write in a transaction rather than
  // FieldValue.increment, which cannot address an element inside an array.
  if (discountAmount > 0 && couponCode) {
    try {
      await countCouponRedemption(sellerId, couponCode);
    } catch (err) {
      // The sale is already done and recorded — a miscounted redemption must
      // never fail the webhook and trigger a Stripe retry.
      console.error('[commission] Failed to count discount redemption:', err);
    }
  }

  if (bookingId) {
    await db.collection('bookings').doc(bookingId).update({ commissionPaid: true });
  }

  return {
    sellerAmount,
    sellerReferrerAmount,
    buyerReferrerAmount,
    couponOwnerAmount,
    discountAmount,
    platformAmount,
    platformNegative,
  };
}

// ─── Installments ─────────────────────────────────────────────────────────────
/**
 * "Pay in installments" on a custom offering.
 *
 * ── The shape of the deal ────────────────────────────────────────────────────
 * The EXPERT pre-approves the plans when they create the offering; the buyer
 * picks one and accepts a written agreement. Because the terms were approved in
 * advance there is no approval step here and nothing waits on a human — which
 * is the whole reason the money can be taken at checkout rather than before
 * anyone has agreed to anything.
 *
 * ── How it is actually charged ───────────────────────────────────────────────
 * As a Stripe SUBSCRIPTION, not a series of hand-rolled off-session charges.
 * The recurring amount is the monthly figure; the difference between it and a
 * larger deposit rides on the first invoice as a one-off line. Stripe then owns
 * the card, the retries, the dunning emails, the card-expiry notices and the
 * SCA prompts — all of which would otherwise have to be built and none of which
 * would be built as well.
 *
 * It is stopped two ways, deliberately:
 *   • the webhook cancels it the moment payment N succeeds — the primary path,
 *     because it counts what was actually collected rather than trusting a date;
 *   • `cancel_at` is set generously past the last due date as a backstop, so a
 *     plan that somehow stops being tracked can never bill forever.
 *
 * ── What the server refuses to take on trust ─────────────────────────────────
 * The price and the allowed plans are read from the expert's own doc. The
 * schedule is recomputed here with the same shared module the browser used, and
 * the deposit the client quoted must match it to the cent. So a tampered
 * request cannot buy a 2,000 programme on a 5 deposit, and cannot invent a plan
 * length the expert never offered.
 *
 * The agreement TEXT is the one thing taken from the client, because it is the
 * only record of what the buyer actually read — the offering could be edited
 * between them reading it and this running. It is stored, never executed.
 */

/** Cap on stored agreement text. Comfortably above the real one (~4KB). */
const MAX_AGREEMENT_CHARS = 20000;

/** Days past a due date before a plan is called defaulted. Mirrors the agreement. */
const INSTALLMENT_GRACE_DAYS = 14;

/** One custom offering off the expert's doc, matched the way everything else is. */
async function findCustomOffering(expertId, title) {
  const snap = await db.collection('users').doc(expertId).get();
  if (!snap.exists) return { expert: null, offering: null };
  const expert = snap.data();
  const wanted = String(title || '').trim().toLowerCase();
  const offering = (expert.customOfferingsList || [])
    .find((o) => String(o && o.title || '').trim().toLowerCase() === wanted) || null;
  return { expert, offering };
}

/** The offering's price in minor units. Mirrors parsePriceCents in src/utils/price.js. */
function offeringPriceMinor(price) {
  const num = parseFloat(String(price == null ? '' : price).replace(/[^0-9.]/g, ''));
  return Number.isNaN(num) ? 0 : Math.round(num * 100);
}

/**
 * Validates a requested plan against the expert's own doc and rebuilds the
 * schedule. Returns { ok: false, error } for anything that doesn't line up —
 * the caller turns that into a 4xx rather than opening a checkout.
 */
async function resolveInstallmentPlan({ expertId, title, count, depositCents, startedAt }) {
  const { expert, offering } = await findCustomOffering(expertId, title);
  if (!expert || !offering) return { ok: false, error: 'That offering is no longer available.' };
  if (offering.active === false) return { ok: false, error: 'That offering is no longer listed.' };

  const totalMinor = offeringPriceMinor(offering.price);
  const config = normalizeInstallments(offering.installments);
  if (!installmentsOffered(config, totalMinor)) {
    return { ok: false, error: 'This offering is not available in installments.' };
  }

  const n = Math.round(Number(count) || 0);
  if (!config.plans.includes(n)) {
    return { ok: false, error: 'That payment plan is not offered on this item.' };
  }

  // The buyer's clock decides the due dates they were shown, but only within
  // reason — a start far from now would move every charge date.
  const asked = Date.parse(startedAt || '');
  const now = Date.now();
  const start = Number.isFinite(asked) && Math.abs(asked - now) < 6 * 60 * 60 * 1000
    ? new Date(asked)
    : new Date(now);

  const schedule = buildInstallmentSchedule(totalMinor, n, config.depositPercent, start);
  if (!schedule) return { ok: false, error: 'That payment plan cannot be set up for this price.' };

  // The figure the buyer was shown and agreed to must be the figure this
  // computes. A mismatch means the offering changed under them, or the request
  // was edited — either way, do not charge.
  if (Number(depositCents) !== schedule.depositCents) {
    return { ok: false, error: 'The price of this offering changed. Please reopen the plan and check the new figures.' };
  }

  return { ok: true, expert, offering, schedule, totalMinor, start };
}

/**
 * Emails the accepted agreement to both parties.
 *
 * Sent once, when the plan starts. Best-effort like every other mail here: the
 * plan is already recorded and the card already charged by the time this runs,
 * so a mail failure must not fail the webhook and trigger a Stripe retry.
 */
async function sendInstallmentAgreementEmail(plan, agreementHtml) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[installments] RESEND_API_KEY not set — skipping agreement email');
    return;
  }
  const resend = new Resend(apiKey);
  const money = (v) => formatMinorUnits(v, plan.currency);

  const scheduleRows = plan.payments.map((p) => ({
    label: `Payment ${p.number} of ${plan.count}`,
    value: `${money(p.amountCents)} — ${p.number === 1 ? 'paid today' : new Date(p.dueAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`,
  }));

  const shell = (heading, intro) => `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:600px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Payment plan</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">${heading}</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 28px;">${intro}</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:28px;">
        ${emailDetailRows([
          { label: 'Item', value: plan.offeringTitle },
          { label: 'Total', value: money(plan.totalCents) },
          { label: 'Plan', value: `${plan.count} payments` },
          ...scheduleRows,
        ])}
      </div>
      <div style="border-top:1px solid #e5e7eb;padding-top:22px;">
        ${agreementHtml}
      </div>
      <div style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Keep this email — it is your copy of the agreement. Questions:
          <a href="mailto:support@mindgigs.com" style="color:#1ab8a0;">support@mindgigs.com</a>
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

  const jobs = [];
  if (plan.buyerEmail) {
    jobs.push(resend.emails.send({
      from: 'bookings@mindgigs.com',
      to: plan.buyerEmail,
      subject: `Your payment plan for ${plan.offeringTitle}`,
      html: shell(
        'Your payment plan is set up',
        `${money(plan.depositCents)} has been paid. The remaining ${plan.count - 1} payment${plan.count - 1 === 1 ? '' : 's'} will be charged to the same card on the dates below.`,
      ),
    }));
  }
  if (plan.expertEmail) {
    jobs.push(resend.emails.send({
      from: 'bookings@mindgigs.com',
      to: plan.expertEmail,
      subject: `${plan.buyerName || 'A buyer'} started a payment plan for ${plan.offeringTitle}`,
      html: shell(
        'A buyer started a payment plan',
        `${plan.buyerName || 'A buyer'} accepted the installment agreement and paid ${money(plan.depositCents)} today. Your share of each payment is credited as it clears.`,
      ),
    }));
  }

  const results = await Promise.allSettled(jobs);
  results.forEach((r) => {
    if (r.status === 'rejected') console.error('[installments] agreement email failed:', r.reason);
  });
}

/** Tells the buyer a scheduled payment went through, or didn't. */
async function sendInstallmentPaymentEmail(plan, payment, ok) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !plan.buyerEmail) return;
  const money = (v) => formatMinorUnits(v, plan.currency);
  const remaining = plan.count - plan.paidCount;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:${ok ? '#1ab8a0' : '#e84444'};padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Payment plan</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">
        ${ok ? `Payment ${payment.number} of ${plan.count} received` : `Payment ${payment.number} of ${plan.count} didn't go through`}
      </h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 28px;">
        ${ok
          ? (remaining > 0
            ? `Thanks — ${money(payment.amountCents)} for ${plan.offeringTitle}. ${remaining} payment${remaining === 1 ? '' : 's'} left.`
            : `That was the last one — ${plan.offeringTitle} is paid in full. Thank you.`)
          : `We couldn't take ${money(payment.amountCents)} for ${plan.offeringTitle}. We'll try again over the next few days — updating your card with your bank is usually all it takes. If it stays unpaid ${INSTALLMENT_GRACE_DAYS} days after the due date the plan goes into default and the full balance becomes payable.`}
      </p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;">
        ${emailDetailRows([
          { label: 'Item', value: plan.offeringTitle },
          { label: 'Amount', value: money(payment.amountCents) },
          { label: 'Paid so far', value: `${money(plan.paidCents)} of ${money(plan.totalCents)}` },
        ])}
      </div>
      <div style="border-top:1px solid #e5e7eb;padding-top:22px;margin-top:26px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Questions: <a href="mailto:support@mindgigs.com" style="color:#1ab8a0;">support@mindgigs.com</a>
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

  try {
    await resendSend(apiKey, {
      from: 'bookings@mindgigs.com',
      to: plan.buyerEmail,
      subject: ok
        ? `Payment ${payment.number} of ${plan.count} received — ${plan.offeringTitle}`
        : `Payment ${payment.number} of ${plan.count} failed — ${plan.offeringTitle}`,
      html,
    });
  } catch (err) {
    console.error('[installments] payment email failed:', err);
  }
}

/** Thin wrapper so the two mailers above don't each construct a Resend client. */
async function resendSend(apiKey, message) {
  const resend = new Resend(apiKey);
  return resend.emails.send(message);
}

/**
 * Rebuilds the payment rows from the figures the checkout was created with.
 *
 * Deliberately NOT re-derived from the offering: the offering can be edited the
 * moment after a buyer accepts, and the plan must keep the dates and amounts
 * that were actually agreed. Those figures came from buildSchedule() at
 * checkout time and are carried on the session's metadata.
 */
function expandInstallmentPayments(start, count, depositCents, perPaymentCents) {
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    rows.push({
      number: i + 1,
      amountCents: i === 0 ? depositCents : perPaymentCents,
      dueAt: (i === 0 ? start : addMonths(start, i)).toISOString(),
      status: i === 0 ? 'paid' : 'due',
      paidAt: i === 0 ? new Date().toISOString() : null,
      invoiceId: null,
    });
  }
  return rows;
}

/**
 * First payment has landed — open the plan.
 *
 * Everything about the deal is written here, once: the agreed schedule, the
 * exact agreement text the buyer read, and the Stripe ids needed to keep
 * charging and to stop. Payments 2..N are then handled by
 * handleInstallmentInvoice as their invoices arrive.
 */
async function openInstallmentPlan(stripe, session) {
  const m = session.metadata || {};
  const count = Number(m.installmentCount) || 0;
  const depositCents = Number(m.depositCents) || 0;
  const perPaymentCents = Number(m.perPaymentCents) || 0;
  const totalCents = Number(m.totalCents) || 0;
  const currency = (m.currency || DEFAULT_STRIPE_CURRENCY).toLowerCase();
  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : null;

  if (!count || !depositCents || !totalCents) {
    console.error('[installments] session %s has no usable plan metadata', session.id);
    return;
  }

  // The exact words the buyer accepted, staged at checkout because Stripe caps
  // a metadata value at 500 characters.
  let agreementText = '';
  if (m.agreementRef) {
    try {
      const staged = await db.collection('installmentAgreements').doc(m.agreementRef).get();
      if (staged.exists) {
        agreementText = staged.data().text || '';
        await staged.ref.update({ consumedAt: new Date().toISOString(), sessionId: session.id });
      }
    } catch (err) {
      console.error('[installments] could not read staged agreement:', err);
    }
  }

  const start = new Date(m.scheduleStartedAt || Date.now());
  const payments = expandInstallmentPayments(start, count, depositCents, perPaymentCents);

  let expertEmail = null;
  try {
    const expertSnap = await db.collection('users').doc(m.expertId).get();
    if (expertSnap.exists) expertEmail = expertSnap.data().email || null;
  } catch (err) {
    console.error('[installments] could not read expert email:', err);
  }

  const plan = {
    buyerId: m.buyerId || null,
    buyerName: m.buyerName || null,
    buyerEmail: session.customer_details?.email || session.customer_email || null,
    expertId: m.expertId || null,
    expertName: m.expertName || null,
    expertEmail,
    offeringTitle: m.itemTitle || 'Custom offering',
    offeringType: m.offeringType || null,
    currency,
    totalCents,
    depositCents,
    perPaymentCents,
    count,
    payments,
    paidCount: 1,
    paidCents: depositCents,
    status: count === 1 ? 'completed' : 'active',
    stripeSessionId: session.id,
    stripeSubscriptionId: subscriptionId,
    stripeCustomerId: typeof session.customer === 'string' ? session.customer : null,
    agreement: {
      version: m.agreementVersion || null,
      acceptedAt: m.acceptedAt || null,
      text: agreementText,
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const ref = await db.collection('installmentPlans').add(plan);
  console.log(`[installments] plan ${ref.id} opened for ${plan.offeringTitle} (${count} payments)`);

  // A backstop only — the webhook cancels the subscription the moment the last
  // payment lands (see handleInstallmentInvoice). This exists so a plan that
  // somehow stops being tracked cannot keep billing forever, and is set well
  // past the final due date so it can never cut a retry short.
  if (subscriptionId) {
    try {
      await stripe.subscriptions.update(subscriptionId, {
        cancel_at: Math.floor(addMonths(start, count + 2).getTime() / 1000),
        metadata: { ...(session.metadata || {}), planId: ref.id },
      });
    } catch (err) {
      console.error('[installments] could not set the cancel backstop:', err);
    }
  }

  // Commission on what was actually collected today, not on the whole price.
  // Every later payment splits the same way as it clears — an expert is paid
  // their 70% of each installment, not 70% of the total up front.
  try {
    await processCommissionSplit(
      null, plan.expertId, depositCents, depositCents, plan.buyerId, 'installment', null, currency,
    );
  } catch (err) {
    console.error('[installments] commission split failed for the first payment:', err);
  }

  try {
    const agreementHtml = agreementText
      ? `<pre style="white-space:pre-wrap;font-family:inherit;font-size:12px;line-height:1.6;color:#334155;margin:0;">${agreementText.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`
      : '';
    await sendInstallmentAgreementEmail({ ...plan, id: ref.id }, agreementHtml);
  } catch (err) {
    console.error('[installments] agreement email failed:', err);
  }
}

/**
 * Payments 2..N, arriving as subscription invoices.
 *
 * Only ever acts on subscriptions this feature created — everything else on the
 * platform that uses Stripe subscriptions (the expert Subscriptions section)
 * now produces invoice events too, and must be left alone. The check is the
 * subscription's own metadata, read from Stripe rather than trusted from the
 * invoice, plus `billing_reason`: the FIRST invoice of a plan is
 * `subscription_create` and is already handled by openInstallmentPlan, so
 * counting it here would record payment 1 twice and pay commission on it twice.
 */
async function handleInstallmentInvoice(stripe, event) {
  const invoice = event.data.object;
  const subscriptionId = typeof invoice.subscription === 'string' ? invoice.subscription : null;
  if (!subscriptionId) return;
  if (invoice.billing_reason === 'subscription_create') return;

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if ((subscription.metadata || {}).saleType !== 'installment') return;

  const snap = await db.collection('installmentPlans')
    .where('stripeSubscriptionId', '==', subscriptionId)
    .limit(1)
    .get();
  if (snap.empty) {
    console.error('[installments] no plan found for subscription %s', subscriptionId);
    return;
  }

  const ref = snap.docs[0].ref;
  const plan = snap.docs[0].data();
  const succeeded = event.type === 'invoice.payment_succeeded';

  // The next row that hasn't been collected. Keyed on position rather than on
  // the invoice, because Stripe retries reuse the same invoice and a retry must
  // settle the payment it was for rather than opening a new one.
  const payments = Array.isArray(plan.payments) ? [...plan.payments] : [];
  const index = payments.findIndex((p) => p.status !== 'paid');
  if (index < 0) {
    console.warn('[installments] plan %s already fully paid; ignoring %s', ref.id, event.type);
    return;
  }

  const payment = { ...payments[index] };
  const now = new Date();

  if (succeeded) {
    // What Stripe actually collected. Adaptive pricing is off for these, so it
    // is already in the seller's currency.
    const amount = Number(invoice.amount_paid) || payment.amountCents;
    payment.status = 'paid';
    payment.paidAt = now.toISOString();
    payment.invoiceId = invoice.id;
    payment.amountCents = amount;
    payments[index] = payment;

    const paidCount = payments.filter((p) => p.status === 'paid').length;
    const paidCents = payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + (p.amountCents || 0), 0);
    const done = paidCount >= (plan.count || payments.length);

    await ref.update({
      payments,
      paidCount,
      paidCents,
      status: done ? 'completed' : 'active',
      updatedAt: now.toISOString(),
    });

    try {
      await processCommissionSplit(
        null, plan.expertId, amount, amount, plan.buyerId, 'installment', null, plan.currency,
      );
    } catch (err) {
      console.error('[installments] commission split failed for payment %d:', payment.number, err);
    }

    // The primary stop. Counting collected payments is more trustworthy than a
    // date — a retried payment shifts the calendar but not the count.
    if (done) {
      try {
        await stripe.subscriptions.cancel(subscriptionId);
        console.log(`[installments] plan ${ref.id} paid in full; subscription cancelled`);
      } catch (err) {
        console.error('[installments] could not cancel a completed plan:', err);
      }
    }

    await sendInstallmentPaymentEmail({ ...plan, id: ref.id, paidCount, paidCents }, payment, true);
    return;
  }

  // Failed. Stripe keeps retrying on its own schedule; the plan is only called
  // defaulted once the grace period in the agreement has actually run out.
  const dueAt = Date.parse(payment.dueAt || '');
  const overdueDays = Number.isFinite(dueAt) ? (now.getTime() - dueAt) / 86400000 : 0;
  const defaulted = overdueDays > INSTALLMENT_GRACE_DAYS;

  payment.status = 'failed';
  payment.invoiceId = invoice.id;
  payment.lastFailedAt = now.toISOString();
  payments[index] = payment;

  await ref.update({
    payments,
    status: defaulted ? 'defaulted' : 'late',
    updatedAt: now.toISOString(),
  });

  console.warn(
    '[installments] payment %d of plan %s failed (%s)',
    payment.number, ref.id, defaulted ? 'now in default' : 'within grace period',
  );

  await sendInstallmentPaymentEmail({ ...plan, id: ref.id }, payment, false);
}

// ─── 1. createCheckoutSession ─────────────────────────────────────────────────
/**
 * Called by the frontend when a client clicks "Pay", "Subscribe", or "Buy Now".
 * Creates a Stripe Checkout session and returns the hosted URL.
 *
 * Request body:
 *   saleType    : 'booking' | 'subscription' | 'product'  (default: 'booking')
 *   amount      : number   — price in cents (required for all)
 *   email       : string   — customer email (required for all)
 *   bookingId   : string   — Firestore booking doc ID (required for 'booking')
 *   title       : string   — product/subscription name (required for 'subscription'/'product')
 *   expertId    : string   — expert uid (required for 'subscription'/'product')
 *   buyerId     : string   — buyer uid, used by the webhook to look up their
 *                            referral/affiliate status for commission splitting
 *
 * Response: { url } — Stripe Checkout URL
 */
exports.createCheckoutSession = onRequest({ secrets: ['STRIPE_SECRET_KEY', 'CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(503).json({ error: 'Payment system is not configured. Please contact support.' });
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const clientUrl = process.env.CLIENT_URL || 'https://mindgigs.com';

  // US bank transfer (via customer_balance) settles 1-2 business days after
  // checkout — Stripe issues the buyer a virtual account/routing number and
  // fires checkout.session.async_payment_succeeded once funds land. Only
  // valid for mode: 'payment' — Checkout doesn't support delayed payment
  // methods like this in mode: 'subscription' (bank transfer can't
  // auto-renew), so subscriptions stay card-only regardless of amount.
  const BANK_TRANSFER_MIN_CENTS = 100000; // $1000 — below this, card only
  const bankTransferOptions = {
    payment_method_types: ['card', 'customer_balance'],
    payment_method_options: {
      customer_balance: {
        funding_type: 'bank_transfer',
        bank_transfer: { type: 'us_bank_transfer' },
      },
    },
    // Adaptive Pricing (auto-converts the displayed price to the buyer's local
    // currency) is incompatible with bank transfer, which needs a fixed USD
    // amount for the virtual account — Stripe silently drops customer_balance
    // from payment_method_types on any session where adaptive pricing is on.
    adaptive_pricing: { enabled: false },
  };

  try {
    const { saleType = 'booking', bookingId, amount, email, title, expertId, deliveryLink, buyerId, couponCode, bookRef, contactNumber } = req.body;
    // A consultation product: after payment the buyer is returned to the
    // expert's calendar to schedule the call (see the product branch's
    // success_url and the consult=1 handler in App.jsx).
    const requiresBooking = req.body.requiresBooking === 1 || req.body.requiresBooking === '1' || req.body.requiresBooking === true;
    // Subscriptions recur monthly or yearly; everything else ignores this.
    const billingInterval = req.body.billingInterval === 'year' ? 'year' : 'month';

    if (!amount || !email) {
      return res.status(400).json({ error: 'amount and email are required' });
    }

    // A booking carries its expert on the doc, and that outranks anything in
    // the request body. Load it up front so the currency — and therefore which
    // payment methods the session may offer — is decided from the same source
    // the charge itself is built from.
    let booking = null;
    if (saleType === 'booking') {
      if (!bookingId) return res.status(400).json({ error: 'bookingId is required for booking payments' });
      const bookingSnap = await db.collection('bookings').doc(bookingId).get();
      if (!bookingSnap.exists) return res.status(404).json({ error: 'Booking not found' });
      booking = bookingSnap.data();

      // A booking can now be paid from the client's dashboard as well as from
      // the booking flow — an abandoned checkout leaves a real, unpaid booking
      // the buyer can come back and settle. That makes this endpoint reachable
      // more than once for the same booking, so it has to say no to the cases
      // where a second charge would be wrong.
      if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'free') {
        return res.status(409).json({ error: 'This booking has already been paid for.' });
      }
      if (booking.paymentStatus === 'pending_bank_transfer') {
        return res.status(409).json({
          error: 'A bank transfer for this booking is already in progress. It settles 1-2 business days after checkout.',
        });
      }
      if (booking.status === 'cancelled') {
        return res.status(409).json({ error: 'This booking was cancelled. Please book a new time.' });
      }

      // The original 10-minute hold lapsed the moment checkout was abandoned,
      // so the slot has been back on offer ever since. Re-take it before
      // sending the buyer to Stripe — otherwise two people can pay for the
      // same time and confirmSlotHold would accept both.
      const reservation = await reserveSlotForCheckout(bookingId, booking);
      if (!reservation.ok) return res.status(409).json({ error: reservation.error });
      if (reservation.slotHoldId && reservation.slotHoldId !== booking.slotHoldId) {
        await db.collection('bookings').doc(bookingId).update({ slotHoldId: reservation.slotHoldId });
        booking.slotHoldId = reservation.slotHoldId;
      }
    }

    // The ITEM's own currency drives the whole session, resolved from the
    // expert's stored lists rather than the request body — see
    // resolveItemCurrency. For a booking the item is the session named on the
    // booking doc; for an installment plan the authoritative currency is the
    // offering's, read inside that branch below, so here it only seeds a
    // fallback. `let` because the installment branch overrides it.
    const sellerId = booking?.expertId || expertId || null;
    let stripeCurrency = await resolveItemCurrency(
      saleType === 'booking'
        ? { saleType, expertId: sellerId, title: booking?.sessionTitle, duration: booking?.sessionDuration }
        : { saleType, expertId: sellerId, title, bookRef }
    );

    // Bank transfer stays USD-only, on two independent counts: us_bank_transfer
    // issues a virtual account denominated in USD, and Stripe silently drops
    // customer_balance from any session with adaptive pricing enabled. So a
    // non-USD expert is card-only — and in exchange their buyers get adaptive
    // pricing, which is the better trade for an overseas seller anyway.
    const isBankTransferEligible = saleType !== 'subscription' &&
      amount >= BANK_TRANSFER_MIN_CENTS &&
      stripeCurrency === DEFAULT_STRIPE_CURRENCY;

    // Enabled explicitly rather than left to the Stripe Dashboard default, so
    // the behaviour is the same in test and live and doesn't change under us if
    // someone toggles the account-level setting.
    const paymentMethodConfig = isBankTransferEligible
      ? bankTransferOptions
      : { payment_method_types: ['card'], adaptive_pricing: { enabled: true } };

    // customer_balance (bank transfer) needs funding instructions attached to
    // a real Customer at session-creation time — customer_creation: 'always'
    // only creates the Customer after checkout completes, which is too late.
    // So for bank-transfer-eligible sessions, create the Customer up front and
    // reference it by ID instead of customer_email.
    const customerParam = isBankTransferEligible
      ? { customer: (await stripe.customers.create({ email })).id }
      : { customer_email: email };

    let sessionConfig;

    if (saleType === 'booking') {
      // Coupon is entered and saved on the booking doc itself (BookingFlow),
      // not re-sent by the client here — that doc is the source of truth, same
      // as every other field derived from `booking`. The buyer is its clientId.
      const bookingCoupon = booking.couponCode || '';
      const coupon = await validateCheckoutCoupon(bookingCoupon, booking.clientId || null, sellerId);
      const { chargedAmount } = applyCouponDiscount(amount, coupon.valid, coupon);
      // A 100% coupon zeroes the charge; Stripe rejects a $0 one-off line item,
      // so switch to a full-price line with a Stripe discount coupon (see
      // freeCheckoutOverrides). null for every partial/zero-coupon sale, which
      // keeps the baked-in unit_amount and bank-transfer path untouched.
      const free = await freeCheckoutOverrides(stripe, coupon, amount, email);

      sessionConfig = {
        ...(free ? free.config : { ...paymentMethodConfig, ...customerParam }),
        mode: 'payment',
        line_items: [{
          price_data: {
            currency: stripeCurrency,
            product_data: {
              name: booking.sessionTitle || 'Expert Session',
              description: `with ${booking.expertName || 'Expert'} on ${booking.date || ''} at ${booking.time || ''}`,
            },
            unit_amount: free ? free.unitAmount : chargedAmount,
          },
          quantity: 1,
        }],
        metadata: {
          bookingId,
          saleType: 'booking',
          expertId: booking.expertId || expertId || '',
          // The LIST price, carried through so the webhook can take every
          // percentage off it rather than off the discounted charge.
          listAmount: String(amount),
          // The seller's currency, carried to the webhook so purchase and
          // commission docs record what the stored numbers actually mean.
          currency: stripeCurrency,
          // Only a coupon that actually applied is passed on — a rejected one
          // (unknown code, or the buyer's own) must not pay a commission after
          // failing to produce a discount.
          couponCode: coupon.valid ? bookingCoupon : '',
        },
        success_url: `${clientUrl}?payment=success&bookingId=${bookingId}`,
        cancel_url:  `${clientUrl}?payment=cancelled`,
      };

    } else if (saleType === 'subscription') {
      if (!expertId || !title) return res.status(400).json({ error: 'expertId and title are required for subscription payments' });

      const coupon = await validateCheckoutCoupon(couponCode, buyerId || null, sellerId);

      sessionConfig = {
        ...paymentMethodConfig,
        mode: 'subscription',
        ...customerParam,
        line_items: [{
          price_data: {
            currency: stripeCurrency,
            product_data: { name: title },
            // Full list price. Unlike the one-off paths, the discount is NOT
            // baked into unit_amount here — that would take 5% off every
            // renewal forever, while commission is only ever processed on the
            // first payment. A duration:'once' Stripe coupon discounts the
            // first invoice and leaves renewals at full price.
            unit_amount: amount,
            recurring: { interval: billingInterval },
          },
          quantity: 1,
        }],
        ...(coupon.valid
          ? {
              discounts: [{
                coupon: (coupon.discountType === 'amount'
                  // A flat amount on a subscription discounts the first invoice
                  // by that sum, in the subscription's own currency.
                  ? await getOrCreateOnceAmountCoupon(stripe, coupon.discountAmountCents, stripeCurrency)
                  : await getOrCreateOnceCoupon(stripe, coupon.discountPercent)).id,
              }],
            }
          : {}),
        metadata: {
          saleType: 'subscription',
          expertId,
          itemTitle: title,
          buyerId: buyerId || '',
          listAmount: String(amount),
          // The seller's currency, carried to the webhook so purchase and
          // commission docs record what the stored numbers actually mean.
          currency: stripeCurrency,
          couponCode: coupon.valid ? (couponCode || '') : '',
          // Carried to the webhook so the expert is told how to reach the new
          // subscriber and how often the plan recurs.
          billingPeriod: billingInterval,
          contactNumber: contactNumber || '',
        },
        success_url: `${clientUrl}?payment=success`,
        cancel_url:  `${clientUrl}?payment=cancelled`,
      };

    } else if (saleType === 'product') {
      if (!expertId || !title) return res.status(400).json({ error: 'expertId and title are required for product payments' });

      const coupon = await validateCheckoutCoupon(couponCode, buyerId || null, sellerId);
      const { chargedAmount } = applyCouponDiscount(amount, coupon.valid, coupon);
      // A 100% coupon zeroes the charge; Stripe rejects a $0 one-off line item,
      // so switch to a full-price line + Stripe discount coupon. null for
      // partial/zero-coupon sales, which keep the baked-in unit_amount and
      // bank-transfer path untouched. See freeCheckoutOverrides.
      const free = await freeCheckoutOverrides(stripe, coupon, amount, email);

      // A book hosted here has no link to email — its PDF is private and every
      // download is signed on demand. What the buyer gets instead is a
      // permanent link back into mindGigs, which re-checks the purchase and
      // hands over the file. Built here rather than in the webhook because
      // CLIENT_URL is only bound to this function.
      const bookPortalLink = bookRef ? `${clientUrl}?book=${encodeURIComponent(bookRef)}` : null;

      sessionConfig = {
        ...(free ? free.config : { ...paymentMethodConfig, ...customerParam }),
        mode: 'payment',
        line_items: [{
          price_data: {
            currency: stripeCurrency,
            product_data: { name: title },
            unit_amount: free ? free.unitAmount : chargedAmount,
          },
          quantity: 1,
        }],
        metadata: {
          saleType: 'product',
          expertId,
          itemTitle: title,
          deliveryLink: bookPortalLink || deliveryLink || '',
          bookRef: bookRef || '',
          buyerId: buyerId || '',
          listAmount: String(amount),
          // The seller's currency, carried to the webhook so purchase and
          // commission docs record what the stored numbers actually mean.
          currency: stripeCurrency,
          couponCode: coupon.valid ? (couponCode || '') : '',
          // Tags the purchase as a consultation so the buyer's dashboard can
          // offer "Book your call" until they've scheduled it.
          requiresBooking: requiresBooking ? '1' : '',
        },
        // A consultation returns the buyer to the expert's calendar to schedule
        // the call. A book lands them straight on their download. Everything
        // else gets the plain success toast. (A book is never a consultation,
        // so the bookPortalLink branch can't collide with this.)
        success_url: requiresBooking
          ? `${clientUrl}?payment=success&consult=1&expertId=${encodeURIComponent(expertId)}&title=${encodeURIComponent(title)}&amount=${chargedAmount}&currency=${encodeURIComponent(stripeCurrency)}`
          : bookPortalLink ? `${bookPortalLink}&payment=success` : `${clientUrl}?payment=success`,
        cancel_url:  `${clientUrl}?payment=cancelled`,
      };

    } else if (saleType === 'installment') {
      if (!expertId || !title) return res.status(400).json({ error: 'expertId and title are required for a payment plan' });
      if (!buyerId) return res.status(400).json({ error: 'You must be signed in to set up a payment plan.' });

      const { installmentCount, acceptedAt, scheduleStartedAt, agreementVersion, agreementText, depositCents } = req.body;

      // Nothing about the plan is taken on trust except the agreement text —
      // see the block comment above findCustomOffering.
      const resolved = await resolveInstallmentPlan({
        expertId,
        title,
        count: installmentCount,
        depositCents,
        startedAt: scheduleStartedAt,
      });
      if (!resolved.ok) return res.status(409).json({ error: resolved.error });

      const { schedule, offering, expert, start } = resolved;

      // The plan's currency is the offering's own, read off the doc we just
      // validated against — authoritative over the account-currency fallback
      // seeded up front. The buyer signs a schedule in exactly this currency.
      const offeringCode = String(offering.currency || '').toLowerCase();
      if (SUPPORTED_STRIPE_CURRENCIES.has(offeringCode)) stripeCurrency = offeringCode;

      const text = String(agreementText || '');
      if (!text.trim()) {
        return res.status(400).json({ error: 'The agreement was not accepted.' });
      }

      // A subscription whose recurring amount is the monthly figure, with the
      // deposit's excess added to the FIRST invoice as a one-off line. That is
      // why the deposit can never be smaller than a monthly payment — there is
      // no negative line item to make up the difference. buildSchedule()
      // guarantees it; this is the reason it does.
      const topUp = schedule.depositCents - schedule.perPaymentCents;
      const lineItems = [{
        price_data: {
          currency: stripeCurrency,
          product_data: { name: `${title} — ${schedule.count}-payment plan` },
          unit_amount: schedule.perPaymentCents,
          recurring: { interval: 'month' },
        },
        quantity: 1,
      }];
      if (topUp > 0) {
        lineItems.push({
          price_data: {
            currency: stripeCurrency,
            product_data: { name: `${title} — deposit` },
            unit_amount: topUp,
          },
          quantity: 1,
        });
      }

      // Adaptive pricing is deliberately OFF here, unlike the other paths. The
      // buyer has just accepted an agreement quoting exact figures in the
      // seller's currency; letting Stripe re-quote them in another currency
      // would put a different number on the card statement than on the signed
      // schedule.
      const planMetadata = {
        saleType: 'installment',
        expertId,
        itemTitle: title,
        buyerId,
        buyerName: String(req.body.buyerName || '').slice(0, 120),
        currency: stripeCurrency,
        installmentCount: String(schedule.count),
        depositCents: String(schedule.depositCents),
        perPaymentCents: String(schedule.perPaymentCents),
        totalCents: String(schedule.totalCents),
        scheduleStartedAt: start.toISOString(),
        acceptedAt: String(acceptedAt || new Date().toISOString()),
        agreementVersion: String(agreementVersion || ''),
        offeringType: String(offering.type || '').slice(0, 80),
        expertName: String(expert.name || '').slice(0, 120),
      };

      sessionConfig = {
        payment_method_types: ['card'],
        adaptive_pricing: { enabled: false },
        mode: 'subscription',
        customer_email: email,
        line_items: lineItems,
        // Stripe caps a metadata VALUE at 500 characters, and the agreement is
        // several thousand — it rides in the session's own metadata nowhere and
        // is instead written to the plan doc by the webhook from a staged copy.
        subscription_data: { metadata: planMetadata },
        metadata: planMetadata,
        success_url: `${clientUrl}?payment=success&plan=1`,
        cancel_url: `${clientUrl}?payment=cancelled`,
      };

      // Staged here rather than sent through Stripe: metadata values are capped
      // at 500 characters and the agreement is far longer. The webhook picks it
      // up by session id once Stripe confirms the money, and it is the only
      // record of the exact words the buyer read.
      const stagedRef = await db.collection('installmentAgreements').add({
        expertId,
        buyerId,
        offeringTitle: title,
        version: String(agreementVersion || ''),
        acceptedAt: String(acceptedAt || new Date().toISOString()),
        text: text.slice(0, MAX_AGREEMENT_CHARS),
        createdAt: new Date().toISOString(),
      });
      sessionConfig.metadata.agreementRef = stagedRef.id;
      sessionConfig.subscription_data.metadata.agreementRef = stagedRef.id;

    } else {
      return res.status(400).json({ error: `Unknown saleType: ${saleType}` });
    }

    const session = await stripe.checkout.sessions.create(sessionConfig);
    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('[createCheckoutSession]', err);
    return res.status(500).json({ error: err.message });
  }
});

// ─── 2. stripeWebhook ─────────────────────────────────────────────────────────
/**
 * Stripe calls this URL after a payment event.
 * This is the ONLY place that confirms bookings and writes commission splits.
 * Handles: booking payments, subscription sign-ups, and digital product purchases.
 *
 * Listens for: checkout.session.completed, checkout.session.async_payment_succeeded,
 * checkout.session.async_payment_failed
 *
 * Card payments settle synchronously, so `checkout.session.completed` arrives
 * with payment_status: 'paid' and fulfillment runs immediately. Bank transfer
 * (customer_balance) is a delayed payment method — `completed` fires first
 * with payment_status: 'unpaid' while Stripe waits for funds to actually
 * arrive (1-2 business days), then a separate async_payment_succeeded (or
 * _failed) event follows. Fulfillment must wait for the "paid" signal,
 * whichever event carries it.
 */
exports.stripeWebhook = onRequest({ secrets: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'GOOGLE_SERVICE_ACCOUNT_KEY', 'GOOGLE_CALENDAR_ID', 'CALENDAR_IMPERSONATE_USER', 'GOOGLE_IMPERSONATE_USER'] }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');

  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    console.error('[stripeWebhook] Missing STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET');
    return res.status(503).send('Webhook not configured');
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.rawBody, sig, webhookSecret);
  } catch (err) {
    console.error('[stripeWebhook] Signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const relevantEvents = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    // Installment plans only — payments 2..N of a plan arrive as subscription
    // invoices rather than checkout sessions. Routed out below before any of
    // the session handling, because an invoice is a different shape entirely.
    'invoice.payment_succeeded',
    'invoice.payment_failed',
  ];
  if (!relevantEvents.includes(event.type)) {
    return res.status(200).json({ received: true });
  }

  if (event.type === 'invoice.payment_succeeded' || event.type === 'invoice.payment_failed') {
    try {
      await handleInstallmentInvoice(stripe, event);
    } catch (err) {
      // 200 regardless: a retry would re-run a payment that has already been
      // recorded, and double-credit the commission for it.
      console.error('[stripeWebhook] installment invoice failed:', err);
    }
    return res.status(200).json({ received: true });
  }

  const session = event.data.object;
  const { bookingId, saleType = 'booking', expertId, itemTitle, deliveryLink, bookRef, buyerId, couponCode, listAmount: listAmountMeta, currency: currencyMeta, contactNumber: contactNumberMeta, billingPeriod: billingPeriodMeta, requiresBooking: requiresBookingMeta } = session.metadata || {};

  // The seller's currency — what every stored amount below is denominated in.
  // Sessions created before multi-currency carry no metadata.currency and were
  // all USD.
  const currency = (currencyMeta || DEFAULT_STRIPE_CURRENCY).toLowerCase();

  // What Stripe collected, IN THE SELLER'S CURRENCY.
  //
  // Adaptive Pricing (on for every card-only session — see createCheckoutSession)
  // lets the buyer pay in their own currency, and when it converts, Stripe
  // rewrites the TOP-LEVEL session fields to the presentment currency: a UK
  // buyer paying for a $200 listing comes back as currency 'gbp',
  // amount_total 15800. Taking that at face value would compute every
  // commission percentage against £158 while listAmount says 20000, quietly
  // corrupting the split and the platform remainder.
  //
  // `currency_conversion.amount_total` is the same charge expressed in the
  // ORIGINAL (seller's) currency, which is the only figure comparable to
  // listAmount. It's absent when no conversion happened, in which case the
  // top-level total already is the seller's currency.
  const chargedAmount = session.currency_conversion?.amount_total ?? session.amount_total;

  if (session.currency_conversion) {
    console.log(
      `[stripeWebhook] Adaptive pricing on session ${session.id}: buyer paid ` +
      `${session.amount_total} ${session.currency}, seller currency ` +
      `${session.currency_conversion.source_currency} ${chargedAmount} ` +
      `(fx ${session.currency_conversion.fx_rate})`
    );
  }

  if (chargedAmount == null) {
    console.error('[stripeWebhook] Missing amount_total on session', session.id);
    return res.status(200).json({ received: true });
  }

  // The advertised price, and the basis for every commission percentage. Falls
  // back to the charged amount for sessions created before listAmount existed
  // (and for any path that doesn't discount), where the two are identical.
  const listAmount = Number(listAmountMeta) || chargedAmount;

  // The buyer's own records (purchases, subscriptions, receipt email) store what
  // they were actually CHARGED — that's what "Total Spent" in their dashboard
  // has to add up to. Only the commission ledger works off the list price.
  const saleAmount = chargedAmount;

  // Bank transfer chose but funds haven't landed yet — record the pending
  // state (booking type only; product/subscription have no pre-existing doc
  // to update at this point) and stop. Fulfillment runs once payment_status
  // flips to 'paid' via async_payment_succeeded below.
  //
  // 'no_payment_required' is a COMPLETED state, not a pending one: it's what
  // Stripe returns when a 100% coupon reduces the total to $0, so there is no
  // card to collect. Treat it like 'paid' and fulfil normally (charged 0,
  // commission floors to 0, the redemption is still counted). This can only
  // occur now that coupons go up to 100% — under the old 50% cap every priced
  // sale had a positive total, so this is purely additive.
  const isPaidOrFree = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
  if (event.type === 'checkout.session.completed' && !isPaidOrFree) {
    if (saleType === 'booking' && bookingId) {
      await db.collection('bookings').doc(bookingId).update({
        paymentStatus: 'pending_bank_transfer',
        stripeSessionId: session.id,
      });
      console.log(`[stripeWebhook] Booking ${bookingId} awaiting bank transfer settlement.`);
    }
    return res.status(200).json({ received: true });
  }

  // Bank transfer failed to settle — release the hold so the client can retry.
  if (event.type === 'checkout.session.async_payment_failed') {
    if (saleType === 'booking' && bookingId) {
      await db.collection('bookings').doc(bookingId).update({
        paymentStatus: 'failed',
        stripeSessionId: session.id,
      });
      console.log(`[stripeWebhook] Booking ${bookingId} bank transfer failed.`);
    } else {
      console.log(`[stripeWebhook] ${saleType} bank transfer failed for session ${session.id}.`);
    }
    return res.status(200).json({ received: true });
  }

  try {
    // ── 1. Confirm booking (booking type only) ─────────────────────────────
    let confirmedBookingData = null;
    if (saleType === 'booking' && bookingId) {
      const bookingSnap = await db.collection('bookings').doc(bookingId).get();
      if (bookingSnap.exists) confirmedBookingData = bookingSnap.data();

      await db.collection('bookings').doc(bookingId).update({
        status: 'confirmed',
        paymentStatus: 'paid',
        paidAt: new Date().toISOString(),
        stripeSessionId: session.id,
        stripePaymentIntent: session.payment_intent || null,
        // `price` stays the LIST price (it's what the session was advertised
        // at). These record what the buyer actually paid after any coupon, so
        // "Total Spent" in their dashboard adds up to real money.
        chargedAmount,
        discountAmount: Math.max(0, listAmount - chargedAmount),
        currency,
      });

      // ── 1a. Promote the temporary slot hold to a permanent booking ─────────
      // Before creating the meeting: the slot must stop being offered to other
      // clients the moment the money lands, even if the calendar call fails.
      if (confirmedBookingData) {
        await confirmSlotHold(confirmedBookingData, bookingId);
      }

      // ── 1b. Create the Google Meet session (Google Calendar event) ─────────
      if (confirmedBookingData) {
        // Attendee invites need both addresses; expertEmail is denormalized onto
        // the booking at checkout, with a users/ lookup as the fallback for a
        // booking created before that field existed.
        let expertEmail = confirmedBookingData.expertEmail || null;
        if (!expertEmail && confirmedBookingData.expertId) {
          try {
            const expertSnap = await db.collection('users').doc(confirmedBookingData.expertId).get();
            if (expertSnap.exists) expertEmail = expertSnap.data().email || null;
          } catch (err) {
            console.error('[stripeWebhook] Failed to look up expert email for calendar invite:', err);
          }
        }

        const meeting = await createGoogleMeetSession({
          ...confirmedBookingData,
          bookingId,
          expertEmail,
        });

        if (meeting) {
          await db.collection('bookings').doc(bookingId).update({
            meetingUrl: meeting.meetingUrl,
            meetingPlatform: meeting.meetingPlatform,
            calendarEventId: meeting.calendarEventId,
            calendarLink: meeting.calendarLink,
          });
          console.log(`[GoogleMeet] Session created for booking ${bookingId}: ${meeting.meetingUrl || '(no meet link)'}`);
        }
      }

      // ── 1c. Re-fetch the booking (now includes meetingUrl) for calendar + email ──
      let freshBookingData = null;
      try {
        const freshSnap = await db.collection('bookings').doc(bookingId).get();
        if (freshSnap.exists) freshBookingData = freshSnap.data();
      } catch (err) {
        console.error('[stripeWebhook] Failed to re-fetch booking for calendar/email:', err);
      }

      // ── 1d. Calendar link — the real event's htmlLink wins ───────────────
      // createGoogleMeetSession already wrote calendarLink from the event it
      // created. Only fall back to a hand-built TEMPLATE url when there isn't
      // one, so the good link is never clobbered by the weaker one.
      let calendarLink = freshBookingData?.calendarLink || null;
      if (freshBookingData && !calendarLink) {
        try {
          calendarLink = generateCalendarLink(freshBookingData);
          if (calendarLink) {
            await db.collection('bookings').doc(bookingId).update({ calendarLink });
            console.log(`[Calendar] Fallback template link generated for booking ${bookingId}`);
          }
        } catch (err) {
          console.error('[Calendar] Failed to generate calendar link:', err);
        }
      }

      // ── 1d. Send Resend confirmation email (to the client) ──────────────
      if (freshBookingData) {
        try {
          await sendConfirmationEmail({ ...freshBookingData, calendarLink: calendarLink || freshBookingData.calendarLink });
        } catch (err) {
          console.error('[Resend] Failed to send confirmation email:', err);
        }
      }

      // ── 1e. Send Resend notification email (to the expert) ──────────────
      if (freshBookingData && freshBookingData.expertId) {
        try {
          const expertSnap = await db.collection('users').doc(freshBookingData.expertId).get();
          const expertEmail = expertSnap.exists ? expertSnap.data().email : null;
          const expertCalendarLink = generateCalendarLink(freshBookingData, `Session with ${freshBookingData.clientName || 'Client'}`);
          await sendExpertNotificationEmail(freshBookingData, expertEmail, expertCalendarLink);
        } catch (err) {
          console.error('[Resend] Failed to send expert notification email:', err);
        }
      }
    }

    // ── 1e. Record digital product/book purchase + send delivery email (product type only) ──
    if (saleType === 'product') {
      const buyerEmail = session.customer_details?.email || session.customer_email || null;

      try {
        await db.collection('purchases').add({
          buyerId: buyerId || null,
          buyerEmail,
          expertId: expertId || null,
          itemTitle: itemTitle || 'Digital Item',
          deliveryLink: deliveryLink || null,
          // Present only for books hosted here. It's what getBookDownload
          // matches on, and what turns this row into a Download button in the
          // buyer's dashboard however many times they come back for it.
          bookRef: bookRef || null,
          // A consultation is paid here but scheduled later — the buyer's
          // dashboard shows "Book your call" against this row until a booking
          // with the same expert + title exists. See ClientPurchases.
          consultation: requiresBookingMeta === '1',
          // `price` stays what the buyer was CHARGED (back-compat with every
          // reader of this field). listAmount/discountAmount/couponCode are
          // added so both dashboards' history can show a discount when one was
          // applied — mirrors what the booking doc already stores.
          price: saleAmount,
          listAmount,
          discountAmount: Math.max(0, listAmount - saleAmount),
          couponCode: couponCode || null,
          currency,
          stripeSessionId: session.id,
          createdAt: new Date().toISOString(),
        });
        console.log(`[Purchases] Recorded purchase of "${itemTitle || 'item'}" (session ${session.id})`);
      } catch (err) {
        console.error('[Purchases] Failed to record purchase:', err);
      }

      try {
        await sendPurchaseConfirmationEmail({ buyerEmail, itemTitle, deliveryLink, expertId, price: saleAmount });
      } catch (err) {
        console.error('[Resend] Failed to send purchase confirmation email:', err);
      }

      // Tell the expert they made a sale. Bookings and subscriptions already
      // email the seller; product/consultation sales did not, so a consultation
      // could be bought with the expert hearing nothing until the buyer showed
      // up on their calendar. Best-effort — never fails the webhook.
      try {
        let expertEmail = null;
        let expertName = null;
        if (expertId) {
          const expertSnap = await db.collection('users').doc(expertId).get();
          if (expertSnap.exists) {
            expertEmail = expertSnap.data().email || null;
            expertName = expertSnap.data().name || null;
          }
        }
        await sendSaleNotificationEmail({
          expertEmail,
          expertName,
          itemTitle,
          buyerEmail,
          chargedCents: saleAmount,
          discountCents: Math.max(0, listAmount - saleAmount),
          couponCode: couponCode || null,
          currency,
          isConsultation: requiresBookingMeta === '1',
        });
      } catch (err) {
        console.error('[Resend] Failed to send expert sale notification email:', err);
      }
    }

    // ── 1e-bis. Open an installment plan (installment type only) ──────────
    // The whole plan record is written here, on the first payment, so there is
    // one place that knows what was agreed and what has been collected.
    if (saleType === 'installment') {
      await openInstallmentPlan(stripe, session);
      // openInstallmentPlan runs its own commission split for payment 1 — the
      // shared one below works off `listAmount`, which for a plan is the whole
      // price rather than what was actually collected today.
      console.log(`[stripeWebhook] installment plan opened (session ${session.id}).`);
      return res.status(200).json({ received: true });
    }

    // ── 1f. Record subscription sign-up (subscription type only) ──
    if (saleType === 'subscription') {
      const buyerEmail = session.customer_details?.email || session.customer_email || null;
      const buyerName = session.customer_details?.name || null;
      const contactNumber = contactNumberMeta || null;
      const billingPeriod = billingPeriodMeta === 'year' ? 'year' : 'month';

      let expert = null;
      try {
        if (expertId) {
          const expertSnap = await db.collection('users').doc(expertId).get();
          expert = expertSnap.exists ? expertSnap.data() : null;
        }
      } catch (err) {
        console.error('[Subscriptions] Failed to look up expert:', err);
      }
      const expertName = expert?.name || null;

      try {
        await db.collection('subscriptions').add({
          buyerId: buyerId || null,
          buyerEmail,
          contactNumber,
          billingPeriod,
          expertId: expertId || null,
          expertName,
          itemTitle: itemTitle || 'Subscription',
          price: saleAmount,
          status: 'active',
          stripeSessionId: session.id,
          stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : null,
          createdAt: new Date().toISOString(),
        });
        console.log(`[Subscriptions] Recorded subscription "${itemTitle || 'Subscription'}" (session ${session.id})`);
      } catch (err) {
        console.error('[Subscriptions] Failed to record subscription:', err);
      }

      // Get the new subscriber's details to the expert two ways, both
      // best-effort so neither can fail the webhook: an email to their account
      // address, and a message that lands in their mindGigs inbox (which the
      // notifyNewMessage trigger also emails as a nudge).
      try {
        await sendSubscriberDetailsEmail({
          expertEmail: expert?.email || null,
          expertName,
          itemTitle: itemTitle || 'Subscription',
          buyerEmail,
          buyerName,
          contactNumber,
          billingPeriod,
          // The recurring list price, not the (possibly coupon-discounted) first
          // charge — that's what the expert will keep collecting each period.
          price: listAmount,
          currency,
        });
      } catch (err) {
        console.error('[Subscriptions] Failed to email subscriber details:', err);
      }

      try {
        if (buyerId && expertId) {
          await postSubscriberMessageToExpert({
            expertId,
            expert,
            buyerId,
            buyerEmail,
            buyerName,
            contactNumber,
            itemTitle: itemTitle || 'Subscription',
            billingPeriod,
          });
        }
      } catch (err) {
        console.error('[Subscriptions] Failed to post subscriber message:', err);
      }
    }

    // ── 2. Calculate and write commission split (all types) ────────────────
    // Buyer identity comes from the booking's clientId (already fetched above)
    // for bookings, or from the buyerId metadata for subscriptions/products.
    const buyerUid = saleType === 'booking' ? (confirmedBookingData?.clientId || null) : (buyerId || null);

    const split = await processCommissionSplit(
      bookingId || null, expertId, listAmount, chargedAmount, buyerUid, saleType, couponCode || null, currency
    );

    console.log(
      `[stripeWebhook] ${saleType} processed (session ${session.id}). ` +
      `List ${listAmount}, charged ${chargedAmount}, discount ${split.discountAmount} — ` +
      `Seller: ${split.sellerAmount}, SellerRef: ${split.sellerReferrerAmount}, ` +
      `BuyerRef: ${split.buyerReferrerAmount}, Coupon: ${split.couponOwnerAmount}, ` +
      `Platform: ${split.platformAmount}${split.platformNegative ? ' (NEGATIVE)' : ''}`
    );
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[stripeWebhook] Error processing payment:', err);
    return res.status(200).json({ received: true, error: err.message });
  }
});

// ─── confirmFreeBooking ────────────────────────────────────────────────────────
/**
 * Confirms a free "Book a Call" booking — no payment is involved. Called by
 * the frontend immediately after the booking doc is created, this promotes the
 * slot hold, creates the Google Meet session, and sends the confirmation email,
 * mirroring what stripeWebhook does for paid bookings (minus payment/commission
 * handling, since nothing was charged).
 *
 * Request body: { bookingId }
 */
exports.confirmFreeBooking = onRequest({ secrets: ['CLIENT_URL', 'RESEND_API_KEY', 'GOOGLE_SERVICE_ACCOUNT_KEY', 'GOOGLE_CALENDAR_ID', 'CALENDAR_IMPERSONATE_USER', 'GOOGLE_IMPERSONATE_USER'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { bookingId } = req.body || {};
  if (!bookingId) return res.status(400).json({ error: 'bookingId is required' });

  try {
    const bookingRef = db.collection('bookings').doc(bookingId);
    const bookingSnap = await bookingRef.get();
    if (!bookingSnap.exists) return res.status(404).json({ error: 'Booking not found' });

    await bookingRef.update({
      status: 'confirmed',
      paymentStatus: 'free',
      confirmedAt: new Date().toISOString(),
    });

    const booking = bookingSnap.data();

    await confirmSlotHold(booking, bookingId);

    let expertEmail = booking.expertEmail || null;
    if (!expertEmail && booking.expertId) {
      try {
        const expertSnap = await db.collection('users').doc(booking.expertId).get();
        if (expertSnap.exists) expertEmail = expertSnap.data().email || null;
      } catch (err) {
        console.error('[confirmFreeBooking] Failed to look up expert email:', err);
      }
    }

    const meeting = await createGoogleMeetSession({ ...booking, bookingId, expertEmail });
    if (meeting) {
      await bookingRef.update({
        meetingUrl: meeting.meetingUrl,
        meetingPlatform: meeting.meetingPlatform,
        calendarEventId: meeting.calendarEventId,
        calendarLink: meeting.calendarLink,
      });
      console.log(`[GoogleMeet] Session created for free booking ${bookingId}: ${meeting.meetingUrl || '(no meet link)'}`);
    }

    const freshSnap = await bookingRef.get();
    const freshBooking = freshSnap.data();

    // The real event's htmlLink wins; only build a TEMPLATE url if there is none.
    let calendarLink = freshBooking.calendarLink || null;
    if (!calendarLink) {
      try {
        calendarLink = generateCalendarLink(freshBooking);
        if (calendarLink) await bookingRef.update({ calendarLink });
      } catch (err) {
        console.error('[confirmFreeBooking] Failed to generate calendar link:', err);
      }
    }

    try {
      await sendConfirmationEmail({ ...freshBooking, calendarLink: calendarLink || freshBooking.calendarLink });
    } catch (err) {
      console.error('[confirmFreeBooking] Failed to send confirmation email:', err);
    }

    if (freshBooking.expertId) {
      try {
        const expertSnap = await db.collection('users').doc(freshBooking.expertId).get();
        const expertEmail = expertSnap.exists ? expertSnap.data().email : null;
        const expertCalendarLink = generateCalendarLink(freshBooking, `Session with ${freshBooking.clientName || 'Client'}`);
        await sendExpertNotificationEmail(freshBooking, expertEmail, expertCalendarLink);
      } catch (err) {
        console.error('[confirmFreeBooking] Failed to send expert notification email:', err);
      }
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[confirmFreeBooking] Error:', err);
    return res.status(500).json({ error: 'Failed to confirm booking.' });
  }
});

// ─── Google Calendar OAuth (expert-side, optional) ────────────────────────────
const GOOGLE_OAUTH_REDIRECT = 'https://us-central1-mindgigs-62f27.cloudfunctions.net/googleCalendarCallback';

/**
 * googleCalendarAuth — kicks off the expert's Google Calendar connection.
 *
 * Read-only by design: this exists so an expert's real commitments block out
 * slots before clients ever see them. It does NOT create the session events —
 * those go on the shared "mindGigs Sessions" calendar via the service account.
 *
 * Query: ?uid=<expert uid>  (round-tripped through OAuth `state`)
 */
exports.googleCalendarAuth = onRequest(
  { secrets: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'] },
  async (req, res) => {
    const { google } = require('googleapis');
    const uid = req.query.uid;
    if (!uid) return res.status(400).send('Missing uid');

    if (!process.env.GOOGLE_OAUTH_CLIENT_ID || !process.env.GOOGLE_OAUTH_CLIENT_SECRET) {
      console.error('[googleCalendarAuth] Missing GOOGLE_OAUTH_CLIENT_ID/SECRET');
      return res.status(503).send('Calendar connection is not configured.');
    }

    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_OAUTH_CLIENT_ID,
      process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      GOOGLE_OAUTH_REDIRECT
    );

    const url = oauth2Client.generateAuthUrl({
      // offline + consent so Google actually hands back a refresh_token —
      // without prompt:'consent' a returning expert gets an access token only,
      // and the busy check silently dies an hour later.
      access_type: 'offline',
      prompt: 'consent',
      scope: [
        'https://www.googleapis.com/auth/calendar.readonly',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
      state: uid,
    });

    return res.redirect(url);
  }
);

/**
 * googleCalendarCallback — Google redirects here with ?code & ?state=<uid>.
 * Exchanges the code, stores the tokens on the expert's user doc, and bounces
 * back to the app with a success/error flag for App.jsx to surface.
 */
exports.googleCalendarCallback = onRequest(
  { secrets: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'CLIENT_URL'] },
  async (req, res) => {
    const { google } = require('googleapis');
    const clientUrl = process.env.CLIENT_URL || 'https://mindgigs.com';
    const code = req.query.code;
    const uid = req.query.state;

    // The expert clicked "Cancel" on Google's consent screen — not an error
    // worth a scary toast, just send them back.
    if (req.query.error) {
      console.log(`[googleCalendarCallback] Consent declined: ${req.query.error}`);
      return res.redirect(`${clientUrl}?calendarError=true`);
    }
    if (!code || !uid) return res.status(400).send('Missing params');

    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_OAUTH_CLIENT_ID,
      process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      GOOGLE_OAUTH_REDIRECT
    );

    try {
      const { tokens } = await oauth2Client.getToken(code);
      oauth2Client.setCredentials(tokens);

      const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
      const { data } = await oauth2.userinfo.get();

      await db.collection('users').doc(uid).update({
        googleCalendarTokens: {
          access_token: tokens.access_token || null,
          refresh_token: tokens.refresh_token || null,
          expiry_date: tokens.expiry_date || null,
        },
        googleCalendarEmail: data.email || null,
      });

      console.log(`[googleCalendarCallback] Connected ${data.email} for expert ${uid}`);
      return res.redirect(`${clientUrl}?calendarConnected=true`);
    } catch (err) {
      console.error('[googleCalendarCallback] Calendar OAuth error:', err?.message || err);
      return res.redirect(`${clientUrl}?calendarError=true`);
    }
  }
);

// ─── getAvailableSlots ────────────────────────────────────────────────────────
/**
 * Public endpoint powering the booking calendar. Returns only slots that are
 * genuinely free, having subtracted three things from the expert's configured
 * window: slots already in the past, slots held/booked on mindGigs, and (when
 * they've connected it) anything busy on their own Google Calendar.
 *
 * The window differs per weekday — `bookingConfig.dayHours` — so a Saturday can
 * run 10:00–13:00 while Monday runs 09:00–17:00.
 *
 * Every time in `bookingConfig` is wall-clock time in the expert's OWN timezone,
 * so each candidate slot is resolved to a real UTC instant before being compared
 * against `now` or against freebusy ranges — comparing "09:00" against a real
 * calendar event only works once both are absolute.
 *
 * Request body : { expertId, startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD' }
 * Response     : { slots: { 'YYYY-MM-DD': ['09:00','10:15', ...] },
 *                  timezone, sessionDuration }
 */
// A client can't book something starting in the next few minutes — by the time
// they finish Stripe checkout it would already have begun.
const MIN_BOOKING_LEAD_MINUTES = 60;
// Ceiling on how much calendar one request can ask for, so a hand-crafted body
// can't make this walk years of days and hammer the freebusy API.
const MAX_SLOT_RANGE_DAYS = 62;

exports.getAvailableSlots = onRequest(
  { secrets: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'CLIENT_URL'] },
  async (req, res) => {
    setCors(res, req);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

    const { expertId, startDate, endDate } = req.body || {};
    if (!expertId || !startDate || !endDate) {
      return res.status(400).json({ error: 'expertId, startDate, endDate required' });
    }
    if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
      return res.status(400).json({ error: 'startDate and endDate must be YYYY-MM-DD' });
    }

    try {
      // ── 1. Expert + booking config ──────────────────────────────────────
      const expertDoc = await db.collection('users').doc(expertId).get();
      if (!expertDoc.exists) return res.status(404).json({ error: 'Expert not found' });

      const expert = expertDoc.data();
      const config = expert.bookingConfig;
      // An expert who hasn't set booking hours yet has no bookable slots —
      // an empty map, not an error, so the calendar renders its empty state.
      if (!config) return res.status(200).json({ slots: {}, timezone: null, expertTimezone: null });

      const timeZone = safeZone(config.timezone || 'UTC');
      const availableDays = config.availableDays || {};
      const sessionDuration = parseDurationMinutes(config.sessionDuration, 60);
      const sessionGap = Number.isFinite(Number(config.sessionGap)) ? Number(config.sessionGap) : 15;
      // Each day carries its own window (see utils/bookingConfig.js). A config
      // written before `dayHours` existed has none, so every day falls back to
      // the single startTime/endTime pair it does have — that expert's calendar
      // comes out byte-identical to what it was.
      const fallbackStart = String(config.startTime || '09:00');
      const fallbackEnd = String(config.endTime || '17:00');
      const toMinutes = (time, fallback) => {
        const [h, m] = String(time || '').split(':').map(Number);
        if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
        if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
        return h * 60 + m;
      };
      const dayHours = config.dayHours || {};
      const windowFor = (dayName) => ({
        startMin: toMinutes(dayHours[dayName]?.start, toMinutes(fallbackStart, 9 * 60)),
        endMin: toMinutes(dayHours[dayName]?.end, toMinutes(fallbackEnd, 17 * 60)),
      });

      const rangeStartMs = Date.parse(`${startDate}T00:00:00Z`);
      const rangeEndMs = Date.parse(`${endDate}T00:00:00Z`);
      if (!Number.isFinite(rangeStartMs) || !Number.isFinite(rangeEndMs) || rangeEndMs < rangeStartMs) {
        return res.status(400).json({ error: 'endDate must be on or after startDate' });
      }
      const dayCount = Math.min(
        Math.floor((rangeEndMs - rangeStartMs) / 86400000) + 1,
        MAX_SLOT_RANGE_DAYS
      );

      // ── 2. Expert's own Google Calendar busy blocks (optional) ───────────
      let busyBlocks = [];
      if (expert.googleCalendarTokens?.refresh_token && expert.googleCalendarEmail) {
        try {
          const { google } = require('googleapis');
          const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_OAUTH_CLIENT_ID,
            process.env.GOOGLE_OAUTH_CLIENT_SECRET,
            GOOGLE_OAUTH_REDIRECT
          );
          oauth2Client.setCredentials(expert.googleCalendarTokens);

          // The library refreshes on demand and emits 'tokens' with whatever is
          // new; capture it so the refreshed access token is persisted instead
          // of being re-fetched on every single calendar load.
          let refreshed = null;
          oauth2Client.on('tokens', (t) => { refreshed = t; });
          await oauth2Client.getAccessToken();
          if (refreshed?.access_token) {
            await db.collection('users').doc(expertId).update({
              googleCalendarTokens: {
                access_token: refreshed.access_token,
                // Google only returns refresh_token on the first consent, so
                // never overwrite the stored one with undefined.
                refresh_token: refreshed.refresh_token || expert.googleCalendarTokens.refresh_token,
                expiry_date: refreshed.expiry_date || null,
              },
            });
          }

          const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
          const freebusy = await calendar.freebusy.query({
            requestBody: {
              timeMin: new Date(rangeStartMs).toISOString(),
              timeMax: new Date(rangeEndMs + 86400000).toISOString(),
              items: [{ id: expert.googleCalendarEmail }],
            },
          });

          const calBusy = freebusy.data.calendars?.[expert.googleCalendarEmail]?.busy || [];
          busyBlocks = calBusy.map((b) => ({
            start: new Date(b.start).getTime(),
            end: new Date(b.end).getTime(),
          }));
        } catch (calErr) {
          const reason = calErr?.response?.data?.error || calErr?.message || calErr;
          console.error('[getAvailableSlots] Google Calendar check failed:', reason);
          // Access revoked from the Google side — drop the dead tokens so
          // Settings offers "Connect" again instead of failing forever.
          if (String(reason).includes('invalid_grant')) {
            await db.collection('users').doc(expertId)
              .update({ googleCalendarTokens: null, googleCalendarEmail: null })
              .catch(() => {});
          }
          // Otherwise degrade to config-only availability rather than 500 —
          // showing some slots beats showing an error.
        }
      }

      // ── 3. Slots already held or booked on mindGigs ──────────────────────
      const bookedTimes = {};
      try {
        const bookedSnap = await db.collection('users').doc(expertId)
          .collection('bookedSlots')
          .where('date', '>=', startDate)
          .where('date', '<=', endDate)
          .get();

        const nowMs = Date.now();
        bookedSnap.docs.forEach((d) => {
          const data = d.data();
          const liveHold = data.status === 'held' && Number(data.expiresAt) > nowMs;
          if (data.status === 'confirmed' || liveHold) {
            bookedTimes[`${data.date}_${data.time}`] = true;
          }
        });
      } catch (err) {
        // Never hand out a slot we couldn't verify as free — double-booking is
        // worse than an error the client can retry.
        console.error('[getAvailableSlots] Failed to read bookedSlots:', err);
        return res.status(500).json({ error: 'Could not load availability. Please try again.' });
      }

      // ── 4. Walk the range, emitting only genuinely free slots ────────────
      const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const slots = {};
      const earliestMs = Date.now() + MIN_BOOKING_LEAD_MINUTES * 60 * 1000;

      for (let i = 0; i < dayCount; i++) {
        // UTC-midnight cursor: UTC has no DST, so day arithmetic can't drift.
        const cursor = new Date(rangeStartMs + i * 86400000);
        const dateStr = cursor.toISOString().slice(0, 10);
        // Weekday is a property of the calendar date itself, so getUTCDay on a
        // UTC-midnight cursor is correct regardless of the expert's zone.
        const dayName = DAY_NAMES[cursor.getUTCDay()];
        if (!availableDays[dayName]) continue;
        const { startMin: windowStartMin, endMin: windowEndMin } = windowFor(dayName);

        const daySlots = [];
        for (let mins = windowStartMin; mins + sessionDuration <= windowEndMin; mins += sessionDuration + sessionGap) {
          const timeStr = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

          const slotStart = zonedWallClockToUtc(dateStr, timeStr, timeZone);
          if (!slotStart) continue;
          const startMs = slotStart.getTime();
          const endMs = startMs + sessionDuration * 60 * 1000;

          if (startMs < earliestMs) continue;
          if (bookedTimes[`${dateStr}_${timeStr}`]) continue;
          if (busyBlocks.some((b) => startMs < b.end && endMs > b.start)) continue;

          daySlots.push(timeStr);
        }

        if (daySlots.length > 0) slots[dateStr] = daySlots;
      }

      // sessionDuration is returned so the booking flow labels and stores the
      // real slot length from bookingConfig, rather than the offer's freeform
      // "60 min" text which the expert may never have kept in sync with it.
      //
      // The times in `slots` are the EXPERT's wall clock, and `expertTimezone`
      // is what they are expressed in — together they pin an exact instant, and
      // the browser converts to the viewer's zone for display. Deliberately not
      // converted here: the client's zone is not knowable server-side, and the
      // browser's Intl carries the full IANA database including DST rules for
      // dates the function's own copy may predate.
      //
      // `timezone` is the original field name and is kept because older
      // deployed frontends still read it; both carry the same value.
      return res.status(200).json({
        slots,
        timezone: timeZone,
        expertTimezone: timeZone,
        sessionDuration,
      });
    } catch (err) {
      console.error('[getAvailableSlots] error:', err);
      return res.status(500).json({ error: err.message });
    }
  }
);

// ─── confirmFreeSale ────────────────────────────────────────────────────────────
/**
 * Grants access to a zero-priced digital product/book/custom offering without
 * going through Stripe. Mirrors the "product" branch of stripeWebhook (record
 * purchase + send delivery email) but skips payment and commission entirely
 * since nothing was charged.
 *
 * Request body: { expertId, title, email, deliveryLink, buyerId }
 */
exports.confirmFreeSale = onRequest({ secrets: ['CLIENT_URL', 'RESEND_API_KEY'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { expertId, title, email, deliveryLink, buyerId, bookRef } = req.body || {};
  if (!expertId || !title) return res.status(400).json({ error: 'expertId and title are required' });

  // Same substitution as the paid path: a book hosted here is delivered by a
  // permanent link back into mindGigs, not by handing out the file's URL.
  const clientUrl = (process.env.CLIENT_URL || 'https://mindgigs.com').replace(/\/$/, '');
  const bookPortalLink = bookRef ? `${clientUrl}?book=${encodeURIComponent(bookRef)}` : null;

  try {
    await db.collection('purchases').add({
      buyerId: buyerId || null,
      buyerEmail: email || null,
      expertId,
      itemTitle: title,
      deliveryLink: bookPortalLink || deliveryLink || null,
      bookRef: bookRef || null,
      price: 0,
      // Zero is zero in any currency, but the buyer's purchase list renders
      // every row with its own — without this a free item from a SAR seller
      // would read "$0.00" in a column of "SR 700.00". Per-item: stamp the
      // free item's own currency, not just the account's.
      currency: await resolveItemCurrency({ saleType: 'product', expertId, title, bookRef }),
      stripeSessionId: null,
      createdAt: new Date().toISOString(),
    });
    console.log(`[confirmFreeSale] Recorded free purchase of "${title}" for ${email || buyerId || 'unknown buyer'}`);

    try {
      await sendPurchaseConfirmationEmail({ buyerEmail: email, itemTitle: title, deliveryLink: bookPortalLink || deliveryLink, expertId, price: 0 });
    } catch (err) {
      console.error('[confirmFreeSale] Failed to send confirmation email:', err);
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[confirmFreeSale] Error:', err);
    return res.status(500).json({ error: 'Failed to record free purchase.' });
  }
});

// ─── Books: the hosted PDF ─────────────────────────────────────────────────────
/**
 * A book's PDF lives at bookfiles/{expertUid}/… where storage.rules denies
 * reads to every client, and the book record on the expert's (public) user doc
 * carries only that path — never a URL, because a Firebase download URL is a
 * bearer token and the record is world-readable. So this is the only door in.
 *
 * The bucket is named explicitly: this project's bucket is the newer
 * <project>.firebasestorage.app, while getStorage().bucket() with no argument
 * falls back to the historical <project>.appspot.com on any deployment where
 * FIREBASE_CONFIG doesn't carry the name — which is a "bucket does not exist"
 * at download time rather than at deploy time.
 */
const BOOK_BUCKET =
  process.env.STORAGE_BUCKET ||
  (() => { try { return JSON.parse(process.env.FIREBASE_CONFIG || '{}').storageBucket; } catch (e) { return null; } })() ||
  'mindgigs-62f27.firebasestorage.app';

// Must stay identical to src/utils/slug.js — a book is addressed by the slug of
// its title (books are an array on the user doc with no persistent id), so a
// drift between the two spellings makes books undownloadable.
function slugifyTitle(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Must stay identical to normalizeSlug in src/utils/slug.js — the dash-free
// transform used for a book's stored custom slug (author-typed dashes are kept,
// spaces are dropped).
function normalizeSlug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Canonical slug for a book: stored custom slug wins, else the legacy title
// slug. Mirrors bookSlugOf in src/utils/slug.js.
function bookSlugOf(book) {
  return normalizeSlug(book && book.slug) || slugifyTitle(book && book.title);
}

// Whether an incoming URL slug addresses this book — tolerant so links shared
// before a custom slug was set still resolve. Mirrors bookSlugMatches in
// src/utils/slug.js.
function bookSlugMatches(book, incoming) {
  const want = String(incoming || '').toLowerCase();
  if (!want) return false;
  if (bookSlugOf(book) === want) return true;
  if (slugifyTitle(book && book.title) === want) return true;
  return ((book && book.slugAliases) || []).some((a) => String(a).toLowerCase() === want);
}

// Mirrors the frontend's isExplicitlyFree: a price has to actually say zero.
// "Contact for pricing" has no digits at all and is emphatically not free.
function isFreePriceString(price) {
  const str = String(price ?? '');
  if (!/\d/.test(str)) return false;
  const num = parseFloat(str.replace(/[^0-9.]/g, ''));
  return !isNaN(num) && Math.round(num * 100) === 0;
}

async function findExpertBook(expertId, bookSlug) {
  const snap = await db.collection('users').doc(expertId).get();
  if (!snap.exists) return null;
  const list = snap.data().booksList || [];
  return list.find((b) => bookSlugMatches(b, bookSlug)) || null;
}

/**
 * Whether this buyer has actually paid for this book.
 *
 * Queried on buyerId alone and filtered in memory: it keeps the read on a
 * single-field index, and a buyer's purchase list is small. `bookRef` is the
 * precise match written by every purchase from here on; the itemTitle
 * comparison is what covers purchases recorded before books carried a ref.
 */
async function buyerOwnsBook(buyerId, expertId, book, bookSlug) {
  const snap = await db.collection('purchases').where('buyerId', '==', buyerId).get();
  const ref = `${expertId}__${bookSlug}`;
  const title = String((book && book.title) || '').trim().toLowerCase();
  return snap.docs.some((d) => {
    const p = d.data();
    if (p.bookRef && p.bookRef === ref) return true;
    return p.expertId === expertId && String(p.itemTitle || '').trim().toLowerCase() === title;
  });
}

/**
 * Issues a download for one book PDF.
 *
 * Request body: { expertId, bookSlug, stream? }
 * Headers:      Authorization: Bearer <Firebase ID token>
 *
 * Two response shapes, because signed URLs are not always available: minting
 * one needs iam.serviceAccounts.signBlob on the runtime service account, which
 * is not granted by default. When it works the buyer downloads straight from
 * Cloud Storage ({ mode: 'url' }); when it doesn't, the caller is told to come
 * back with stream: true and the file is piped through this function instead
 * ({ mode: 'stream' }). The access check is identical on both paths.
 */
exports.getBookDownload = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return res.status(401).json({ error: 'Please log in to download this book.' });

  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }

  const { expertId, bookSlug, stream } = req.body || {};
  if (!expertId || !bookSlug) return res.status(400).json({ error: 'expertId and bookSlug are required' });

  try {
    const book = await findExpertBook(expertId, bookSlug);
    if (!book) return res.status(404).json({ error: 'This book is no longer available.' });
    if (!book.filePath) {
      return res.status(404).json({ error: 'The seller hasn\'t uploaded this book\'s PDF yet.' });
    }

    // The expert downloading their own book is how they check what buyers get.
    const isOwner = decoded.uid === expertId;
    const isFree = isFreePriceString(book.price);
    if (!isOwner && !isFree && !(await buyerOwnsBook(decoded.uid, expertId, book, bookSlug))) {
      return res.status(403).json({ error: 'Buy this book to download it.' });
    }

    const file = getStorage().bucket(BOOK_BUCKET).file(book.filePath);
    const [exists] = await file.exists();
    if (!exists) {
      console.error(`[getBookDownload] Missing object for "${book.title}": ${book.filePath}`);
      return res.status(404).json({ error: 'This book\'s file is missing. Please contact support.' });
    }

    // Quotes and control characters would break out of the Content-Disposition
    // header (and the signed URL's copy of it), so the filename is reduced to
    // something that can only ever be a filename.
    const safeName = (String(book.fileName || 'book.pdf').replace(/[^\w.\- ]+/g, '_') || 'book.pdf');

    if (stream === true) {
      res.set('Content-Type', 'application/pdf');
      res.set('Content-Disposition', `attachment; filename="${safeName}"`);
      // Count the download here, not on the earlier URL-check call: this branch
      // delivers the actual bytes (the signing-failed fallback). The owner
      // previewing their own book is never a sale, so it never counts. Bumped
      // before piping because once the stream starts the response is committed,
      // and non-blocking because a stats write must never break a download.
      if (!isOwner) bumpExpertStat(expertId, { downloads: 1, bookSlug }).catch((e) => console.warn('[getBookDownload] stat bump failed:', e?.message));
      // Set before piping: once the first chunk is written the status and
      // headers are committed, so a stream error after that can only be logged.
      return file.createReadStream()
        .on('error', (err) => {
          console.error('[getBookDownload] Stream failed:', err);
          if (!res.headersSent) res.status(500).json({ error: 'Download failed. Please try again.' });
          else res.end();
        })
        .pipe(res);
    }

    let size = 0;
    try {
      const [meta] = await file.getMetadata();
      size = Number(meta.size) || 0;
    } catch (err) {
      // Only ever used to print "2.4 MB" next to the button.
      console.warn('[getBookDownload] Could not read file metadata:', err.message);
    }

    try {
      const [url] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + 60 * 60 * 1000,
        responseDisposition: `attachment; filename="${safeName}"`,
      });
      // A signed URL IS the delivery — the browser downloads straight from it,
      // so this is the one call that counts (the stream fallback below only
      // tells the client to ask again, and that retry is counted in the
      // stream branch above). Non-blocking; the owner's own preview never counts.
      if (!isOwner) bumpExpertStat(expertId, { downloads: 1, bookSlug }).catch((e) => console.warn('[getBookDownload] stat bump failed:', e?.message));
      return res.status(200).json({ mode: 'url', url, fileName: safeName, fileSize: size, title: book.title || '' });
    } catch (err) {
      // Almost always the missing signBlob permission. Not fatal — the caller
      // asks again with stream: true and gets the bytes through this function.
      console.warn('[getBookDownload] Signed URL unavailable, falling back to streaming:', err.message);
      return res.status(200).json({ mode: 'stream', fileName: safeName, fileSize: size, title: book.title || '' });
    }
  } catch (err) {
    console.error('[getBookDownload] Error:', err);
    return res.status(500).json({ error: 'Could not prepare your download. Please try again.' });
  }
});

// ─── Expert analytics (self-tracked, no third party) ──────────────────────────
/**
 * The dashboard's Insights section is backed entirely by counters this platform
 * writes itself — no Google Analytics, no cookies, no data lag. Two signals an
 * expert actually asked for: how many people looked at their profile, and how
 * many times their books were downloaded.
 *
 * Shape, under each expert's own doc so a rule can scope reads to the owner:
 *   users/{uid}/stats/{YYYY-MM-DD}  — one bucket per UTC day: { date, views, downloads }
 *   users/{uid}/stats/_totals       — lifetime { views, downloads, downloadsByBook{} }
 *
 * The daily buckets give the day-by-day progress line the expert checks each
 * morning; _totals gives the headline numbers without reading a year of docs.
 * Every write goes through the Admin SDK, so firestore.rules can keep the whole
 * subcollection read-only to the owner and unwritable by anyone — a visitor can
 * never inflate their own view of someone's numbers.
 */
const STATS_DOC_TOTALS = '_totals';

/** UTC day key, e.g. "2026-12-26". One timezone for everyone keeps buckets stable. */
function statsDayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

/**
 * Add to an expert's view/download counters: the day bucket and the lifetime
 * total, in one atomic batch. `set(..., {merge:true})` creates either doc on
 * first use and FieldValue.increment is safe under concurrency. Per-book tallies
 * ride along only on a download, as a nested map so each book keeps its own count.
 */
async function bumpExpertStat(expertId, { views = 0, downloads = 0, bookSlug = null } = {}) {
  if (!expertId || (!views && !downloads)) return;
  const day = statsDayKey();
  const statsCol = db.collection('users').doc(expertId).collection('stats');
  const batch = db.batch();
  const stamp = FieldValue.serverTimestamp();

  const dailyPatch = { date: day, updatedAt: stamp };
  if (views) dailyPatch.views = FieldValue.increment(views);
  if (downloads) dailyPatch.downloads = FieldValue.increment(downloads);
  batch.set(statsCol.doc(day), dailyPatch, { merge: true });

  const totalPatch = { updatedAt: stamp };
  if (views) totalPatch.views = FieldValue.increment(views);
  if (downloads) totalPatch.downloads = FieldValue.increment(downloads);
  // Nested map (not a dotted key) so merge:true deep-merges and the increment
  // lands on this one book rather than replacing the whole map.
  if (downloads && bookSlug) totalPatch.downloadsByBook = { [bookSlug]: FieldValue.increment(downloads) };
  batch.set(statsCol.doc(STATS_DOC_TOTALS), totalPatch, { merge: true });

  await batch.commit();
}

// Obvious crawlers/preview bots — kept out of the view count so the number
// means humans. Not a security control (a UA is trivially spoofed), just hygiene
// against the social-preview and search bots that hit every public profile.
const VIEW_BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp|telegram|preview|embed|lighthouse|headless|curl|wget|python-requests|axios|node-fetch/i;

/**
 * trackProfileView — count one human visit to an expert's public profile.
 *
 * PUBLIC and unauthenticated: the profile is public, so the ping is too. It is
 * deliberately forgiving — every path answers 200, because a failed count must
 * never surface on the page. The guards it does apply:
 *   • the target must be a real seller doc (no inventing stats under any uid);
 *   • known bot user-agents don't count;
 *   • if an ID token is sent and it's the expert viewing their OWN profile,
 *     that doesn't count either — otherwise an expert refreshing their page all
 *     day would be their own best audience.
 * Reload-spam from one visitor is handled on the client (a per-session guard in
 * analyticsService), which is the cheap place for it: this endpoint stays
 * stateless and a missed/extra count on a vanity metric costs nothing.
 */
exports.trackProfileView = onRequest(async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const expertId = String((req.body || {}).expertId || '').trim();
    if (!expertId) return res.status(200).json({ counted: false, reason: 'no-expert' });

    const ua = String(req.headers['user-agent'] || '');
    if (VIEW_BOT_UA.test(ua)) return res.status(200).json({ counted: false, reason: 'bot' });

    // Owner self-view check — only when a token is actually sent. An anonymous
    // visitor skips the Auth round trip entirely.
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (idToken) {
      try {
        const decoded = await getAuth().verifyIdToken(idToken);
        if (decoded.uid === expertId) return res.status(200).json({ counted: false, reason: 'owner' });
      } catch (_) { /* a bad/expired token just means "treat as anonymous" */ }
    }

    const snap = await db.collection('users').doc(expertId).get();
    const data = snap.exists ? snap.data() : null;
    const isSeller = data && (data.isExpert === true || data.role === 'expert');
    if (!isSeller) return res.status(200).json({ counted: false, reason: 'not-a-seller' });

    await bumpExpertStat(expertId, { views: 1 });
    return res.status(200).json({ counted: true });
  } catch (err) {
    console.error('[trackProfileView] Error:', err);
    return res.status(200).json({ counted: false, reason: 'error' });
  }
});

// ─── adminDeleteUser ───────────────────────────────────────────────────────────
/**
 * Called by the Admin Dashboard to permanently remove a user profile from the
 * platform. Firestore security rules can't grant this on their own — deleting
 * the underlying Firebase Auth account requires the Admin SDK — so this runs
 * server-side with two checks before touching anything:
 *   1. The request carries a valid Firebase ID token (caller is signed in).
 *   2. That caller's own Firestore user doc has role === 'admin'.
 *
 * Request body: { targetUid }
 * Headers:      Authorization: Bearer <Firebase ID token>
 *
 * Response: { success, deletedUid, name }
 */
/**
 * checkAccountExists — does an account exist for this email?
 *
 * Purely a login-UX helper. Firebase Auth ships with email enumeration
 * protection on, which deliberately collapses "no such user" and "wrong
 * password" into one `auth/invalid-credential` error. That's good for privacy
 * but terrible here: a registered user who fat-fingers their password was
 * being offered "create an account", which is the wrong advice entirely.
 *
 * The login page calls this ONLY after a sign-in attempt has already failed,
 * to decide which message to show — never on the happy path, so a successful
 * login costs no extra round trip.
 *
 * Tradeoff, stated plainly: this endpoint is an enumeration oracle. Anyone can
 * POST an address and learn whether it has an account. That is the unavoidable
 * cost of the requested behaviour — you cannot tell a user "no account found"
 * without also telling an attacker the same thing. It returns a bare boolean
 * and nothing else (no name, uid, role or provider), so that is the entire
 * extent of what leaks.
 *
 * Request body: { email }
 * Response:     { exists: boolean }
 */
exports.checkAccountExists = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const rawEmail = (req.body || {}).email;
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  if (!email) return res.status(400).json({ error: 'email is required' });

  try {
    await getAuth().getUserByEmail(email);
    return res.status(200).json({ exists: true });
  } catch (err) {
    if (err.code === 'auth/user-not-found') return res.status(200).json({ exists: false });
    // Malformed address — treat as "no account" rather than 500ing, since the
    // caller only needs to know whether to offer signup.
    if (err.code === 'auth/invalid-email') return res.status(200).json({ exists: false });
    console.error('[checkAccountExists] lookup failed:', err);
    return res.status(500).json({ error: 'Lookup failed' });
  }
});

// ─── changeUserEmail ───────────────────────────────────────────────────────────
/**
 * changeUserEmail — move an account onto a new email address, for real.
 *
 * This replaces a client-side verifyBeforeUpdateEmail() flow that did NOT work
 * in practice. That call doesn't change anything by itself: it mails a
 * confirmation link to the new address and Firebase only swaps the Auth email
 * once somebody opens that link. If the link is never clicked — it lands in
 * spam, or the address belongs to an expert whose profile an admin is fixing
 * up on their behalf — Firebase Auth keeps the OLD address forever while the
 * app cheerfully reports the change as sent. Signing in with the new address
 * then finds no account, the login page offers signup, and the person ends up
 * in a brand-new empty profile with a second uid. That is the bug this fixes.
 *
 * So the write happens here instead, through the Admin SDK, and it takes
 * effect immediately: Firebase Auth and users/{uid}.email both move in the
 * same request. Nothing depends on an email being delivered or a link clicked.
 *
 * The cost, stated plainly: nobody has proven they can read the new address.
 * A typo now moves the login onto an inbox its owner can't open, and only an
 * admin (or this endpoint again) can undo it. That is the deliberate trade for
 * a flow that actually completes — mitigated by writing emailVerified: false,
 * so the account is honestly marked as unproven rather than inheriting the old
 * address's verified status.
 *
 * Two ways in, with different gates:
 *   • SELF  — any signed-in user changing their own address. The client
 *     reauthenticates first (password or Google popup); this checks the ID
 *     token's auth_time to confirm that actually happened recently, because a
 *     client-side reauth the server never sees is not a security control. This
 *     is the same "recent login required" rule Firebase enforces on
 *     updateEmail(), reimplemented here since the Admin SDK bypasses it.
 *   • ADMIN — role === 'admin' passing someone else's targetUid, for fixing up
 *     the placeholder addresses expert profiles are seeded with. No reauth
 *     window: an admin who can already delete accounts and mint sign-in tokens
 *     for them gains nothing from being made to retype a password.
 *
 * Request body: { newEmail, targetUid? }
 * Headers:      Authorization: Bearer <Firebase ID token>
 * Response:     { success, uid, email }
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// How long after a reauthentication a self-service email change stays allowed.
// Long enough to absorb a slow Google popup and a moment's hesitation, short
// enough that a stolen token from an idle session is useless here.
const REAUTH_MAX_AGE_SECONDS = 10 * 60;

exports.changeUserEmail = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return res.status(401).json({ error: 'Missing Authorization token' });

  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }

  const { newEmail, targetUid } = req.body || {};
  const email = typeof newEmail === 'string' ? newEmail.trim().toLowerCase() : '';
  if (!email) return res.status(400).json({ error: 'newEmail is required' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email address is not valid.' });

  // Whose account is moving, and what earns the right to move it.
  let uid = decoded.uid;
  if (targetUid && targetUid !== decoded.uid) {
    const caller = await requireAdmin(req, res);
    if (!caller) return;
    uid = targetUid;
  } else {
    const age = Math.floor(Date.now() / 1000) - (decoded.auth_time || 0);
    if (!decoded.auth_time || age > REAUTH_MAX_AGE_SECONDS) {
      return res.status(403).json({
        code: 'reauth-required',
        error: 'For your security, please confirm your password again before changing your email.',
      });
    }
  }

  try {
    // Taken by someone else? updateUser would reject this anyway, but its
    // error text isn't something to put in front of a user.
    try {
      const existing = await getAuth().getUserByEmail(email);
      if (existing.uid !== uid) {
        return res.status(409).json({ error: 'That email is already used by another mindGigs account.' });
      }
      // Already this account's address — nothing to do, and reporting success
      // is honest: the requested end state is the current one.
      return res.status(200).json({ success: true, uid, email });
    } catch (err) {
      if (err.code !== 'auth/user-not-found') throw err;
    }

    // emailVerified resets: the old address was proven, this one isn't, and
    // carrying the flag across would silently launder that.
    await getAuth().updateUser(uid, { email, emailVerified: false });

    // Auth is the credential, but users.email is what payout requests, the
    // account switcher and every booking email read. Letting the two drift is
    // precisely the failure being fixed, so this is not fire-and-forget: if it
    // throws, the caller hears about it.
    await db.collection('users').doc(uid).set({ email }, { merge: true });

    console.log(`[changeUserEmail] ${decoded.uid} changed ${uid} to ${email}`);
    return res.status(200).json({ success: true, uid, email });
  } catch (err) {
    if (err.code === 'auth/email-already-exists') {
      return res.status(409).json({ error: 'That email is already used by another mindGigs account.' });
    }
    if (err.code === 'auth/invalid-email') {
      return res.status(400).json({ error: 'That email address is not valid.' });
    }
    if (err.code === 'auth/user-not-found') {
      return res.status(404).json({ error: 'That account no longer exists.' });
    }
    console.error('[changeUserEmail] Failed:', err);
    return res.status(500).json({ error: 'Failed to change email. Please try again.' });
  }
});

exports.adminDeleteUser = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;
  const callerUid = caller.uid;

  const { targetUid } = req.body || {};
  if (!targetUid) return res.status(400).json({ error: 'targetUid is required' });
  if (targetUid === callerUid) {
    return res.status(400).json({ error: 'Cannot delete your own admin account.' });
  }

  try {
    const targetSnap = await db.collection('users').doc(targetUid).get();
    const targetData = targetSnap.exists ? targetSnap.data() : null;

    const writes = [db.collection('users').doc(targetUid).delete()];
    if (targetData?.handle) {
      writes.push(db.collection('handles').doc(targetData.handle).delete());
    }
    await Promise.all(writes);

    try {
      await getAuth().deleteUser(targetUid);
    } catch (err) {
      // Auth record may not exist (e.g. doc created manually) — Firestore
      // removal above already succeeded, so this alone isn't fatal.
      if (err.code !== 'auth/user-not-found') {
        console.error('[adminDeleteUser] Failed to delete Auth account:', err);
      }
    }

    console.log(`[adminDeleteUser] ${callerUid} deleted profile ${targetUid} (${targetData?.name || 'unknown'})`);
    return res.status(200).json({ success: true, deletedUid: targetUid, name: targetData?.name || null });
  } catch (err) {
    console.error('[adminDeleteUser] Error:', err);
    return res.status(500).json({ error: 'Failed to delete user profile.' });
  }
});

/**
 * adminImpersonateUser — "Log in as" any account, from the Admin Dashboard.
 *
 * Mints a Firebase custom token for the target uid. The admin's browser signs
 * in with it and genuinely BECOMES that user: same uid, same Firestore rules,
 * same dashboard. Nothing is faked client-side and no password is involved.
 *
 * Note what that costs the admin — while the borrowed session is active,
 * request.auth.uid is the target's, so the catch-all admin rule in
 * firestore.rules stops matching and their admin powers are gone until they
 * hand the session back. That's the correct trade: the point of the feature is
 * to see exactly what the user sees, including what they CAN'T do.
 *
 * The `impersonatedBy` developer claim rides in every ID token minted from this
 * session (Firebase persists custom-token claims across refreshes), which is
 * what lets the client show its exit banner, lets endImpersonation find its way
 * home without trusting the request body, and lets firestore.rules deny the
 * handful of writes that must never happen on someone else's behalf.
 *
 * Request body: { targetUid }
 * Headers:      Authorization: Bearer <Firebase ID token of an admin>
 * Response:     { token, name, email }
 */
exports.adminImpersonateUser = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;

  const { targetUid } = req.body || {};
  if (!targetUid) return res.status(400).json({ error: 'targetUid is required' });
  if (targetUid === caller.uid) {
    return res.status(400).json({ error: 'You are already signed in as yourself.' });
  }

  try {
    const targetSnap = await db.collection('users').doc(targetUid).get();
    if (!targetSnap.exists) return res.status(404).json({ error: 'That user no longer exists.' });
    const target = targetSnap.data();

    // No admin-as-admin. Two admins borrowing each other's sessions makes the
    // audit log unreadable, and endImpersonation's return path assumes exactly
    // one admin identity behind the session.
    if (target.role === 'admin') {
      return res.status(400).json({ error: 'Cannot log in as another admin account.' });
    }

    // A custom token for a uid with no Auth record signs in perfectly happily
    // and drops the admin into a ghost session with no email and no provider.
    // Check first so the failure is a sentence instead of a mystery.
    try {
      await getAuth().getUser(targetUid);
    } catch (err) {
      if (err.code === 'auth/user-not-found') {
        return res.status(404).json({ error: 'That profile has no sign-in account to borrow.' });
      }
      throw err;
    }

    const token = await getAuth().createCustomToken(targetUid, { impersonatedBy: caller.uid });

    // Fire-and-forget would be wrong here: the log is the accountability half
    // of the feature, so the session doesn't start until it's written.
    await db.collection('impersonationLogs').add({
      adminUid: caller.uid,
      adminEmail: caller.data.email || null,
      targetUid,
      targetName: target.name || null,
      targetEmail: target.email || null,
      startedAt: FieldValue.serverTimestamp(),
    });

    console.log(`[adminImpersonateUser] ${caller.uid} started a session as ${targetUid}`);
    return res.status(200).json({ token, name: target.name || null, email: target.email || null });
  } catch (err) {
    console.error('[adminImpersonateUser] Error:', err);
    // createCustomToken signs via the IAM signBlob API when the runtime has no
    // private key, so a missing "Service Account Token Creator" role surfaces
    // here — as an opaque 500 unless we name it.
    const message = String(err?.message || '');
    if (message.includes('signBlob') || message.includes('iam.serviceAccounts')) {
      return res.status(500).json({
        error: 'This function\'s service account cannot sign tokens. Grant it the "Service Account Token Creator" IAM role and try again.',
      });
    }
    return res.status(500).json({ error: 'Failed to start the session.' });
  }
});

/**
 * endImpersonation — hand a borrowed session back to the admin who started it.
 *
 * The ONLY credential accepted is the borrowed session's own ID token, and the
 * admin's uid is read out of the `impersonatedBy` claim we minted rather than
 * from the request body. So this endpoint can't be asked to hand out somebody
 * else's session: the caller can only ever get back the identity that opened
 * theirs, and only if that identity is still an admin.
 *
 * Headers:  Authorization: Bearer <Firebase ID token of the borrowed session>
 * Response: { token }
 */
exports.endImpersonation = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return res.status(401).json({ error: 'Missing Authorization token' });

  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }

  const adminUid = decoded.impersonatedBy;
  if (!adminUid) return res.status(400).json({ error: 'This is not a borrowed session.' });

  try {
    const adminSnap = await db.collection('users').doc(adminUid).get();
    if (!adminSnap.exists || adminSnap.data().role !== 'admin') {
      // Demoted or deleted mid-session — there is no longer an admin identity
      // to return to, so the client signs out rather than being handed one.
      return res.status(403).json({ error: 'Your admin account is no longer available. Please log in again.' });
    }

    const token = await getAuth().createCustomToken(adminUid);
    console.log(`[endImpersonation] ${adminUid} returned from a session as ${decoded.uid}`);
    return res.status(200).json({ token });
  } catch (err) {
    console.error('[endImpersonation] Error:', err);
    return res.status(500).json({ error: 'Failed to return to your admin account.' });
  }
});

// ─── ogProxy ──────────────────────────────────────────────────────────────────
//
// mindGigs is a client-rendered SPA: every URL serves the same index.html with
// the same generic tags, and social crawlers don't run JavaScript, so a shared
// expert or book link previewed as generic mindGigs branding.
//
// public/.htaccess matches known social-crawler User-Agents and 302s them here
// with the original path in ?path=. This returns a tiny HTML document carrying
// the right Open Graph tags for that path. Real browsers never match the UA
// rule and are never redirected; anything that does land here by accident is
// bounced onward by the meta refresh.
//
// ── Where this deliberately differs from a naive implementation ──────────────
//
// 1. EXPERT LOOKUP goes through the `handles/{handle}` registry (handle → uid),
//    which is the same registry claimHandle writes and the only thing guaranteed
//    to agree with users.handle. It does NOT filter on `role == 'expert'` or on
//    `onboardingComplete == true`:
//      • `role` is a frozen record of what an account picked at signup — since
//        the single-login merge a seller can still be role:'client'. The app
//        itself keys on `isExpert`, not `role` (see the experts query in
//        src/App.jsx).
//      • `onboardingComplete` is only ever set by the wizard's final submit, so
//        an expert who built their profile from the dashboard has it false
//        forever. Filtering on it is the exact bug that once made
//        mindgigs.com/{handle} fall back to the landing page.
//    Either filter would hand those experts a generic card — the precise case
//    this function exists to fix.
//
// 2. BOOK MATCHING uses bookSlugMatches: a book may now carry a stored custom
//    `slug` (and `slugAliases`), but one saved before that still has none and is
//    addressed by its title slug. The match is tolerant of both plus any alias,
//    exactly like src/utils/slug.js and App.jsx, so every link resolves.
//
const OG_RESERVED_HANDLES = new Set([
  // Mirrors RESERVED_HANDLES in src/services/handleService.js — these paths are
  // app routes, never expert profiles, so they keep the default card.
  'home', 'landingboard', 'login', 'signup', 'onboarding', 'experts',
  'public-profile', 'booking', 'expert-dashboard', 'admin-dashboard',
  'affiliate-dashboard', 'client-dashboard',
  'privacy', 'makemoney', 'info',
  'admin', 'api', 'dashboard', 'assets', 'www', 'mindgigs', 'settings',
  'help', 'support', 'terms', 'pricing', 'blog', 'ref',
]);

// KEEP IN SYNC with EXPERT_CATEGORIES in src/data/categories.js.
//
// Duplicated for the same reason every other list in this file is: functions/
// cannot import from src/. Only the NAMES are mirrored — the slug comes from
// running ogSlugify over them, which is the same transform categorySlug() uses,
// so the two can't drift on the URL shape even if this list falls behind on
// membership. A category missing from here degrades to the default card.
const OG_EXPERT_CATEGORIES = [
  'AI & Data', 'Software Development', 'Cybersecurity', 'Product & UX',
  'Business & Strategy', 'Marketing & Growth', 'Sales', 'Finance & Investing',
  'Operations & Supply Chain', 'International Trade', 'Real Estate',
  'Legal & Compliance', 'HR & Recruiting', 'Career Development',
  'Coaching & Leadership', 'Personal Development', 'Mental Health & Wellbeing',
  'Spirituality & Faith', 'Health & Medicine', 'Fitness & Nutrition',
  'Design & Branding', 'Writing & Publishing', 'Content & Social Media',
  'Music & Audio', 'Film & Photography', 'Fashion & Beauty',
  'Education & Academia', 'Engineering', 'Science & Environment', 'Languages',
  'Food & Hospitality', 'Travel & Lifestyle', 'Sports & Performance',
  'Gaming & Esports',
];

/** Slug -> canonical category name, or null. Mirrors categoryFromSlug(). */
function ogCategoryFromSlug(slug) {
  const target = ogSlugify(slug);
  if (!target) return null;
  return OG_EXPERT_CATEGORIES.find((c) => ogSlugify(c) === target) || null;
}

/** Same transform as src/utils/slug.js — book URLs are derived from the title. */
function ogSlugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Strips the mini rich-text syntax (**bold**, `- ` bullets) out of an overview. */
function ogPlainText(text) {
  return String(text || '')
    .replace(/\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*/g, (_, a, b, c) => a || b || c)
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function ogTruncate(text, max = 200) {
  const s = String(text || '').trim();
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Resolves a handle to a public seller doc, or null.
 * Registry first (authoritative), then a users query as a safety net for any
 * doc that predates the registry.
 */
async function ogLookupExpert(handle) {
  if (!handle || OG_RESERVED_HANDLES.has(handle)) return null;

  let data = null;
  const handleSnap = await db.collection('handles').doc(handle).get();
  if (handleSnap.exists && handleSnap.data().uid) {
    const userSnap = await db.collection('users').doc(handleSnap.data().uid).get();
    if (userSnap.exists) data = userSnap.data();
  }
  if (!data) {
    const q = await db.collection('users').where('handle', '==', handle).limit(1).get();
    if (!q.empty) data = q.docs[0].data();
  }
  if (!data) return null;

  // Sellers only, and not one an admin has pulled from public view — a hidden
  // profile shouldn't get a rich card built from its private contents.
  const isSeller = data.isExpert === true || data.role === 'expert';
  if (!isSeller || data.profileActive === false) return null;
  return data;
}

/** Frontend parity: generated avatars aren't real photos and make poor cards. */
function ogRealImage(url) {
  if (!url || typeof url !== 'string') return null;
  if (url.includes('placeholder') || url.includes('ui-avatars.com')) return null;
  return url;
}

// Rendering a blog post for a crawler uses the SAME renderer as the live page
// — see the sync note in scripts/syncNewsletterRenderer.mjs. Requiring it here
// rather than inside the handler keeps the cold-start cost on the module load.
const { renderPostBlocks, firstPostImage } = require('./blogRenderer');

/**
 * The installment schedule and agreement, GENERATED from src/utils by
 * `npm run sync:newsletter`. The browser quotes the buyer a schedule and shows
 * them an agreement; this is what actually charges and mails them. Two
 * implementations would mean quoting one figure and billing another, so there
 * is one — see the sync note in those files.
 */
const {
  buildSchedule: buildInstallmentSchedule,
  normalizeInstallments,
  installmentsOffered,
  addMonths,
} = require('./installments');
const { buildInstallmentAgreement } = require('./installmentAgreement');

/**
 * A published post by its URL, for the crawler renderer below.
 *
 * Reads with the Admin SDK, so firestore.rules do not apply — which is why the
 * `status == 'published'` filter is repeated here rather than trusted from the
 * client rules. A draft must never be served to a crawler; it would be indexed
 * and cached long after it was meant to be private.
 */
async function ogLookupPost(handle, slug) {
  if (!handle || !slug) return null;
  const q = await db.collection('blogPosts')
    .where('handle', '==', handle)
    .where('slug', '==', slug)
    .where('status', '==', 'published')
    .limit(1)
    .get();
  if (!q.empty) return q.docs[0].data();
  // Fall back to a superseded slug so a link shared before the author changed
  // the post's URL still resolves. Mirrors getPublishedPost in blogService.js.
  // Guarded so a still-building index degrades to "not found" (→ profile card)
  // rather than erroring the whole prerender/OG response.
  try {
    const aliased = await db.collection('blogPosts')
      .where('handle', '==', handle)
      .where('slugAliases', 'array-contains', slug)
      .where('status', '==', 'published')
      .limit(1)
      .get();
    return aliased.empty ? null : aliased.docs[0].data();
  } catch (err) {
    console.error('Alias lookup failed (slugAliases index may still be building):', err);
    return null;
  }
}

/** Published posts for a blog index card and its ItemList. */
async function ogLookupPosts(handle, max = 20) {
  if (!handle) return [];
  const q = await db.collection('blogPosts')
    .where('handle', '==', handle)
    .where('status', '==', 'published')
    .orderBy('publishedAt', 'desc')
    .limit(max)
    .get();
  return q.docs.map((d) => d.data());
}

exports.ogProxy = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  const rawPath = String(req.query.path || '').split('?')[0].replace(/^\/+/, '');
  const clientUrl = (process.env.CLIENT_URL || 'https://mindgigs.com').replace(/\/+$/, '');
  const segments = rawPath.split('/').filter(Boolean);

  // Every expert-controlled value below is escaped before it reaches HTML.
  // Declared up here, not next to the response builder where it used to live:
  // the blog builders call it from inside the try/catch above that point, and
  // a `const` referenced before its declaration is a TDZ error, not a hoist.
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const og = {
    title: 'mindGigs — Book a Brilliant Mind',
    description: 'Skip the guesswork. Book 1-on-1 video sessions with verified experts across business, tech, finance, law, health, creative, and coaching.',
    image: `${clientUrl}/images/og-default.png`,
    url: clientUrl,
    type: 'website',
    // Set only for blog paths. `body` turns this from a card-only response
    // into a real indexable document — see the response builder at the end.
    jsonLd: null,
    body: null,
    publishedTime: null,
    modifiedTime: null,
    author: null,
  };

  // KEEP IN SYNC with directoryMeta() in src/utils/seo.js — the rendered page
  // and this card must describe the directory the same way.
  const applyDirectory = (categoryName) => {
    og.title = categoryName ? `${categoryName} Experts — mindGigs` : 'Browse Verified Experts — mindGigs';
    og.description = categoryName
      ? `Book a 1-on-1 video session with a verified ${categoryName} expert on mindGigs. Compare profiles, sessions and pricing, then book in minutes.`
      : 'Find and book 1-on-1 video sessions with verified experts in business, tech, finance, law, health, creative and coaching on mindGigs.';
    og.url = categoryName ? `${clientUrl}/experts/${ogSlugify(categoryName)}` : `${clientUrl}/experts`;
    og.type = 'website';
  };

  const applyExpert = (expert, handle) => {
    const name = expert.name || handle;
    og.title = `${name} — mindGigs`;
    // ogPlainText and the 160 cap match expertMeta() in src/utils/seo.js. The
    // bio previously went out raw at 200 chars, so a bio written with the app's
    // **bold** syntax shared with the asterisks still in it, and the card read
    // differently from the page.
    og.description = expert.headline
      ? `${expert.headline} — Book a 1-on-1 session on mindGigs`
      : ogTruncate(ogPlainText(expert.bio), 160) || `Book a 1-on-1 session with ${name} on mindGigs`;
    const image = ogRealImage(expert.image);
    if (image) og.image = image;
    // Always the canonical vanity URL, whatever shape the crawler asked for —
    // /experts/{handle} is a reserved path the SPA does not resolve, so echoing
    // it back would send anyone following the link to the landing page.
    og.url = `${clientUrl}/${handle}`;
    og.type = 'profile';
  };

  const applyBook = (book, expert, handle, bookSlug) => {
    // Trimmed: stored titles carry stray whitespace ("The Brand Tax ") which
    // otherwise shows up as a double space in the shared card.
    const title = String(book.title || '').trim();
    const author = String(book.author || expert.name || handle).trim();
    og.title = `${title} by ${author} — mindGigs`;
    og.description = String(book.tagline || '').trim()
      || ogTruncate(ogPlainText(book.overview), 160)
      || `Buy ${title} on mindGigs`;
    if (book.coverUrl) og.image = book.coverUrl;
    // Canonical address, so a scrape of a legacy/aliased link still advertises
    // the current URL. (bookSlug is kept in the signature for the caller.)
    og.url = `${clientUrl}/${handle}/${bookSlugOf(book) || bookSlug}`;
    og.type = 'book';
  };

  /**
   * An expert's blog index. KEEP IN SYNC with blogMeta() in src/utils/seo.js.
   *
   * Carries a body: the index is a real page a crawler should be able to read
   * without executing JavaScript, and its list of post links is how a crawler
   * discovers the posts in the first place.
   */
  const applyBlog = (expert, handle, posts) => {
    const name = String(expert.name || handle).trim();
    og.title = `${name}'s Blog — mindGigs`;
    og.description = expert.headline
      ? ogTruncate(`Articles by ${name} — ${String(expert.headline).trim()}. Read and book a 1-on-1 session on mindGigs.`, 160)
      : `Articles and insights from ${name} on mindGigs.`;
    const image = ogRealImage(expert.image);
    if (image) og.image = image;
    og.url = `${clientUrl}/${handle}/blog`;
    og.type = 'website';
    og.jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Blog',
      '@id': og.url,
      url: og.url,
      name: `${name}'s Blog`,
      author: { '@type': 'Person', name, url: `${clientUrl}/${handle}` },
      publisher: { '@type': 'Organization', name: 'mindGigs', url: clientUrl },
      blogPost: posts.map((p) => ({
        '@type': 'BlogPosting',
        headline: String(p.title || '').trim(),
        url: `${clientUrl}/${handle}/blog/${p.slug}`,
        ...(p.publishedAt ? { datePublished: p.publishedAt } : {}),
      })),
    };
    og.body = `<h1>${esc(`${name}'s Blog`)}</h1>`
      + (expert.headline ? `<p>${esc(String(expert.headline).trim())}</p>` : '')
      + (posts.length
        ? `<ul>${posts.map((p) => `<li><a href="${esc(`${clientUrl}/${handle}/blog/${p.slug}`)}">`
            + `${esc(String(p.title || '').trim())}</a>`
            + (p.excerpt ? ` — ${esc(String(p.excerpt).trim())}` : '') + '</li>').join('')}</ul>`
        : '<p>No posts published yet.</p>');
  };

  /**
   * One post, rendered in full. KEEP IN SYNC with blogPostMeta() in
   * src/utils/seo.js.
   *
   * The body comes from renderPostBlocks — the SAME function the live page
   * uses — which is the whole point of syncing blogRenderer into functions/.
   * A crawler seeing different words from a reader is cloaking; sharing one
   * renderer makes that impossible by construction rather than by discipline.
   */
  const applyBlogPost = (post, expert, handle, slug) => {
    const name = String(expert.name || handle).trim();
    const title = String(post.title || '').trim();
    og.title = `${title} — mindGigs`;
    og.description = ogTruncate(String(post.excerpt || '').trim(), 160)
      || `An article by ${name} on mindGigs.`;
    const postImage = firstPostImage(post.blocks) || ogRealImage(expert.image);
    if (postImage) og.image = postImage;
    og.url = `${clientUrl}/${handle}/blog/${slug}`;
    og.type = 'article';
    og.publishedTime = post.publishedAt || null;
    og.modifiedTime = post.updatedAt || post.publishedAt || null;
    og.author = name;
    og.jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      '@id': og.url,
      url: og.url,
      headline: title,
      ...(og.description ? { description: og.description } : {}),
      ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
      ...(og.modifiedTime ? { dateModified: og.modifiedTime } : {}),
      ...(postImage ? { image: postImage } : {}),
      author: { '@type': 'Person', name, url: `${clientUrl}/${handle}` },
      publisher: { '@type': 'Organization', name: 'mindGigs', url: clientUrl },
      mainEntityOfPage: { '@type': 'WebPage', '@id': og.url },
      isPartOf: { '@type': 'Blog', '@id': `${clientUrl}/${handle}/blog` },
    };
    og.body = `<h1>${esc(title)}</h1>`
      + `<p>By <a href="${esc(`${clientUrl}/${handle}`)}">${esc(name)}</a>`
      + (post.publishedAt ? ` · <time datetime="${esc(post.publishedAt)}">${esc(String(post.publishedAt).slice(0, 10))}</time>` : '')
      + '</p>'
      // Already-escaped, already-sanitised HTML from the shared renderer —
      // every string in it went through escapeHtml and every href through
      // safeHref on the way in. Not re-escaped, or the article would render as
      // visible tag soup.
      + renderPostBlocks(post.blocks, post.style);
  };

  // Tolerant: a stored custom slug, the legacy title slug, or any alias all
  // resolve, so an OG scrape of an old shared link still finds the book.
  const findBook = (expert, bookSlug) =>
    (expert.booksList || []).find((b) => bookSlugMatches(b, bookSlug));

  try {
    // The directory's own pages, which are NOT expert profiles:
    //   /experts                 the index
    //   /experts/{category-slug} one category
    //
    // Checked before the handle shapes below, because /experts/{slug} is
    // ambiguous — it was the only /experts/x shape this function knew, and it
    // read every one of them as a handle. A category slug therefore fell
    // through to ogLookupExpert, found nothing, and shared as the generic card.
    // A slug that matches no category still falls through, so the older
    // /experts/{handle} links keep working.
    const directoryCategory = segments[0] === 'experts' && segments.length === 2
      ? ogCategoryFromSlug(segments[1])
      : null;
    const isDirectoryIndex = segments.length === 1 && segments[0] === 'experts';

    if (isDirectoryIndex || directoryCategory) {
      applyDirectory(directoryCategory);
    } else {
      // Normalise the four supported shapes down to { handle, bookSlug }:
      //   /handle                        /experts/handle
      //   /handle/book-slug              /experts/handle/books/book-slug
      let handle = null;
      let bookSlug = null;
      // Mirrors getPendingPathFromLocation() in src/App.jsx: 'blog' in the
      // second segment always means the blog, never a book slug.
      let blogSlug = null;
      let isBlog = false;

      if (segments.length === 1) {
        handle = segments[0].toLowerCase();
      } else if (segments.length === 2 && segments[0] === 'experts') {
        handle = segments[1].toLowerCase();
      } else if (segments.length >= 2 && segments[1].toLowerCase() === 'blog') {
        handle = segments[0].toLowerCase();
        isBlog = true;
        blogSlug = segments[2] ? segments[2].toLowerCase() : null;
      } else if (segments.length === 2) {
        handle = segments[0].toLowerCase();
        bookSlug = segments[1].toLowerCase();
      } else if (segments.length === 4 && segments[0] === 'experts' && segments[2] === 'books') {
        handle = segments[1].toLowerCase();
        bookSlug = segments[3].toLowerCase();
      }

      if (handle) {
        const expert = await ogLookupExpert(handle);
        if (expert) {
          applyExpert(expert, handle);
          if (isBlog) {
            // An expert who never turned the blog on has no blog page, so the
            // profile card stands — better than advertising an empty section.
            if (expert.blogEnabled) {
              if (blogSlug) {
                const post = await ogLookupPost(handle, blogSlug);
                // Unknown or unpublished slug falls back to the blog index
                // rather than 404-ing a link someone already shared.
                if (post) applyBlogPost(post, expert, handle, blogSlug);
                else applyBlog(expert, handle, await ogLookupPosts(handle));
              } else {
                applyBlog(expert, handle, await ogLookupPosts(handle));
              }
            }
          } else if (bookSlug) {
            const book = findBook(expert, bookSlug);
            // No such book — the expert's own card is still the right preview.
            if (book) applyBook(book, expert, handle, bookSlug);
          }
        }
      }
    }
  } catch (err) {
    console.error('[ogProxy] Error:', err);
    // Fall through to whatever og currently holds — never fail a crawler fetch.
  }

  // A blog response is a DOCUMENT, everything else is a CARD.
  //
  // The card form ends in a meta refresh, which is right for a social crawler:
  // it reads the og: tags and never follows it, and a human who somehow lands
  // here gets bounced to the real page. It is wrong for a search crawler, which
  // treats the refresh as a redirect and indexes the destination instead of
  // this response — so a post rendered that way would never be indexed at all.
  //
  // Blog paths therefore return the article itself, at 200, with a canonical
  // pointing at the reader-facing URL. Same words as the live page, because
  // both come from renderPostBlocks; a crawler shown different content from a
  // reader is cloaking, and the shared renderer is what rules that out.
  const isDocument = !!og.body;

  const head = `  <title>${esc(og.title)}</title>
  <meta name="description" content="${esc(og.description)}" />
  <link rel="canonical" href="${esc(og.url)}" />
  <meta property="og:type" content="${esc(og.type)}" />
  <meta property="og:site_name" content="mindGigs" />
  <meta property="og:title" content="${esc(og.title)}" />
  <meta property="og:description" content="${esc(og.description)}" />
  <meta property="og:image" content="${esc(og.image)}" />
  <meta property="og:url" content="${esc(og.url)}" />
  <meta property="og:locale" content="en_US" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(og.title)}" />
  <meta name="twitter:description" content="${esc(og.description)}" />
  <meta name="twitter:image" content="${esc(og.image)}" />`
    + (og.publishedTime ? `\n  <meta property="article:published_time" content="${esc(og.publishedTime)}" />` : '')
    + (og.modifiedTime ? `\n  <meta property="article:modified_time" content="${esc(og.modifiedTime)}" />` : '')
    + (og.author ? `\n  <meta property="article:author" content="${esc(og.author)}" />` : '')
    // JSON.stringify escapes the quotes; `<` is escaped as well so a title
    // containing "</script>" cannot break out of the block.
    + (og.jsonLd
      ? `\n  <script type="application/ld+json">${JSON.stringify(og.jsonLd).replace(/</g, '\\u003c')}</script>`
      : '')
    + (isDocument ? '' : `\n  <meta http-equiv="refresh" content="0;url=${esc(og.url)}" />`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1" />
${head}
</head>
<body>
${isDocument
    ? `  <main>${og.body}</main>\n  <p><a href="${esc(og.url)}">Read this on mindGigs</a></p>`
    : `  <p>Redirecting to <a href="${esc(og.url)}">${esc(og.title)}</a></p>`}
</body>
</html>`;

  res.set('Content-Type', 'text/html; charset=utf-8');
  // 5 minutes — WhatsApp in particular re-fetches a link for every chat it is
  // pasted into, and none of this data changes minute to minute.
  res.set('Cache-Control', 'public, max-age=300');
  return res.status(200).send(html);
});

// ─── prerender / sitemap ──────────────────────────────────────────────────────
//
// The server-rendered first paint of every public page, and the live sitemap.
//
// public/api/page.php calls `prerender` for each page request, splices the
// returned head and body into index.html and serves that to every visitor —
// browsers and crawlers alike, no User-Agent check. The HTML itself is built by
// src/ssr/prerender.js, bundled into functions/generated/ by
// `npm run build:prerender` so it shares the app's own seo builders rather than
// a copy of them. See that file for why this exists.
//
// This function is only the data layer: the `store` below, backed by the Admin
// SDK. Its lookups mirror the app's (and ogLookupExpert's) rules exactly —
// registry first, keyed on isExpert, hidden by profileActive === false.
//
// The expert roster is held in instance memory for a minute. Every page needs it
// (directory, related experts, footer categories) and it's one query over a few
// dozen docs, but it would otherwise run on every request. page.php caches the
// finished HTML on top of that, so a warm cache never reaches this at all.
const prerenderLib = require('./generated/prerender');

const ROSTER_TTL_MS = 60 * 1000;
let rosterCache = { at: 0, experts: null };

async function publicExperts() {
  if (rosterCache.experts && Date.now() - rosterCache.at < ROSTER_TTL_MS) return rosterCache.experts;
  const snap = await db.collection('users').where('isExpert', '==', true).get();
  const experts = snap.docs
    .map((d) => d.data())
    .filter((e) => e.profileActive !== false && e.handle);
  rosterCache = { at: Date.now(), experts };
  return experts;
}

const prerenderStore = {
  listExperts: publicExperts,
  async findExpert(handle) {
    const handleSnap = await db.collection('handles').doc(handle).get();
    let data = null;
    if (handleSnap.exists && handleSnap.data().uid) {
      const userSnap = await db.collection('users').doc(handleSnap.data().uid).get();
      if (userSnap.exists) data = userSnap.data();
    }
    if (!data) {
      const q = await db.collection('users').where('handle', '==', handle).limit(1).get();
      if (!q.empty) data = q.docs[0].data();
    }
    // Missing means the handle is free: nobody holds it. That is the only case
    // that becomes a 404 — a transient read error throws instead, and the
    // caller falls back to the plain shell rather than de-indexing a real page.
    if (!data) return { state: 'missing' };
    const isSeller = data.isExpert === true || data.role === 'expert';
    if (!isSeller || data.profileActive === false) return { state: 'hidden' };
    return { state: 'public', expert: data };
  },
  listPosts: (handle) => ogLookupPosts(handle, 50),
  findPost: ogLookupPost,
};

exports.prerender = onRequest({ memory: '512MiB', concurrency: 40 }, async (req, res) => {
  const path = String(req.query.path || '').slice(0, 300);
  try {
    const page = await prerenderLib.prerenderPath(path, prerenderStore);
    res.set('Cache-Control', 'public, max-age=300');
    return res.status(200).json(page);
  } catch (err) {
    console.error('[prerender] Error for', path, err);
    // 503 tells page.php "no answer" — it serves its stale copy or the plain
    // shell. Never a made-up 404: that would de-index a healthy URL.
    return res.status(503).json({ error: 'unavailable' });
  }
});

exports.sitemap = onRequest({ memory: '512MiB' }, async (req, res) => {
  try {
    const [experts, postsSnap] = await Promise.all([
      publicExperts(),
      db.collection('blogPosts').where('status', '==', 'published').get(),
    ]);
    const postsByHandle = new Map();
    for (const d of postsSnap.docs) {
      const p = d.data();
      if (!p.handle || !p.slug) continue;
      if (!postsByHandle.has(p.handle)) postsByHandle.set(p.handle, []);
      postsByHandle.get(p.handle).push(p);
    }
    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(prerenderLib.renderSitemap(experts, postsByHandle));
  } catch (err) {
    console.error('[sitemap] Error:', err);
    return res.status(503).send('unavailable');
  }
});

// ─── refreshFxRates ───────────────────────────────────────────────────────────
/**
 * Pulls the daily exchange rates into `config/fxRates`.
 *
 * Scheduled rather than fetched on demand — see the FX rates block above for
 * why, and for the hard rule that these rates never decide a charge.
 *
 * A failure is logged and swallowed on purpose: the previous day's rates stay
 * in place, which is a perfectly good basis for an approximation, and throwing
 * would only add noise to Cloud Scheduler's retry history.
 */
exports.refreshFxRates = onSchedule(
  { schedule: '15 4 * * *', timeZone: 'UTC', retryCount: 2 },
  async () => {
    try {
      await storeFxRates();
    } catch (err) {
      console.error('[refreshFxRates] Failed, keeping previous rates:', err);
    }
  },
);

/**
 * adminRefreshFxRates — fetch the rates right now, admin only.
 *
 * Exists so the cache can be primed the moment this deploys, rather than the
 * platform showing no approximations until the schedule first fires. Also the
 * manual fix if the provider was down at 04:15.
 */
exports.adminRefreshFxRates = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;

  try {
    const payload = await storeFxRates();
    return res.status(200).json({ success: true, fetchedAt: payload.fetchedAt, rates: payload.rates });
  } catch (err) {
    console.error('[adminRefreshFxRates] Error:', err);
    return res.status(502).json({ error: 'Could not reach the exchange-rate provider.' });
  }
});

// ─── geoCurrency ──────────────────────────────────────────────────────────────
/**
 * Guess a visitor's preferred display currency from their IP country.
 *
 * DISPLAY ONLY. Like the FX rates, this never decides a charge — it only seeds
 * which currency the dual price display opens in. The visitor's own choice,
 * saved in localStorage, always overrides whatever this returns, so a wrong
 * guess is a one-click fix and never a wrong charge.
 *
 * The IP is read from `x-forwarded-for` (the real client, since the SPA calls
 * this endpoint cross-origin so Cloud Functions sees the browser's address, not
 * a proxy's). The IP→country lookup is done SERVER-side against a free, keyless
 * geo service so the client never talks to a third party and the visitor's IP
 * is never handed to the browser. Country→currency is mapped to the small set
 * the platform can price in; everything else falls back to USD.
 *
 * Every failure path answers `{ currency: "USD" }` with 200, never an error:
 * the caller must always get a usable currency, and USD is the base, so a
 * failed guess simply shows the real base price with no conversion.
 */
const GEO_COUNTRY_TO_CURRENCY = {
  US: 'USD', GB: 'GBP', PK: 'PKR', IN: 'INR', CA: 'CAD', SA: 'SAR', AE: 'AED',
  IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR',
  BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR', LU: 'EUR',
};

/** First public IP in x-forwarded-for; null for private/loopback/empty. */
function clientIpFromRequest(req) {
  const chain = String(req.headers['x-forwarded-for'] || req.ip || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const ip of chain) {
    // Skip private/loopback ranges — in them a geo lookup is pointless and
    // leaks nothing useful. Covers IPv4 private blocks and IPv6 loopback/ULA.
    if (/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc|fd|fe80)/i.test(ip)) continue;
    return ip;
  }
  return null;
}

async function countryFromIp(ip) {
  // Two keyless providers, tried in order, each with a tight timeout so a slow
  // geo service never stalls first paint of a price.
  const providers = [
    { url: `https://ipwho.is/${encodeURIComponent(ip)}`, pick: (b) => (b && b.success !== false ? b.country_code : null) },
    { url: `https://ipapi.co/${encodeURIComponent(ip)}/country/`, pick: null }, // plain-text 2-letter body
  ];
  for (const p of providers) {
    try {
      const res = await fetch(p.url, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) continue;
      if (p.pick) {
        const body = await res.json();
        const cc = p.pick(body);
        if (cc) return String(cc).toUpperCase();
      } else {
        const text = (await res.text()).trim();
        if (/^[A-Za-z]{2}$/.test(text)) return text.toUpperCase();
      }
    } catch (_) { /* try the next provider */ }
  }
  return null;
}

exports.geoCurrency = onRequest(async (req, res) => {
  setCors(res, req);
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  // Per-visitor answer — cache in the browser only, never shared by a CDN.
  res.set('Cache-Control', 'private, max-age=3600');
  if (req.method === 'OPTIONS') return res.status(204).send('');

  try {
    const ip = clientIpFromRequest(req);
    if (!ip) return res.status(200).json({ currency: 'USD', country: null, source: 'no-ip' });
    const country = await countryFromIp(ip);
    const currency = (country && GEO_COUNTRY_TO_CURRENCY[country]) || 'USD';
    return res.status(200).json({ currency, country: country || null, source: country ? 'ip' : 'fallback' });
  } catch (err) {
    console.error('[geoCurrency] Error:', err);
    return res.status(200).json({ currency: 'USD', country: null, source: 'error' });
  }
});

// ─── Expert review ratings (denormalised aggregate) ───────────────────────────
/**
 * Recompute users/{expertId}.ratingCount/ratingSum/ratingAvg from the `reviews`
 * collection. Clients write reviews from their dashboard
 * (reviewService.submitReview); denormalising the aggregate onto the user doc
 * lets BOTH the live profile and the server pre-render show a star rating and
 * emit a truthful AggregateRating (see src/utils/seo.js `aggregateRatingNode`)
 * without every page scanning the reviews collection.
 *
 * Recompute-from-scratch, not increment: a profile has a bounded number of
 * reviews, the query is cheap, and it self-heals if a write is ever missed.
 */
async function recomputeRatingFor(expertId) {
  if (!expertId) return null;
  const snap = await db.collection('reviews').where('expertId', '==', expertId).get();
  let sum = 0;
  let count = 0;
  snap.forEach((d) => {
    const r = Number(d.data()?.rating);
    if (Number.isFinite(r) && r >= 1 && r <= 5) { sum += r; count += 1; }
  });
  const avg = count ? Math.round((sum / count) * 100) / 100 : 0;
  await db.collection('users').doc(expertId).set(
    { ratingCount: count, ratingSum: sum, ratingAvg: avg },
    { merge: true },
  );
  return { expertId, count, avg };
}

/**
 * Fires on every review create/update/delete and re-derives that expert's
 * aggregate. Delete matters as much as create — a removed review must lower the
 * average — which is why this is onDocumentWritten, not onDocumentCreated.
 */
exports.recomputeExpertRating = onDocumentWritten('reviews/{reviewId}', async (event) => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  const expertId = after?.expertId || before?.expertId;
  try {
    await recomputeRatingFor(expertId);
  } catch (err) {
    console.error('[recomputeExpertRating] Failed for', expertId, err);
  }
});

/**
 * One-time backfill: the trigger above only fires on writes made AFTER it is
 * deployed, so existing reviews need a sweep to populate the aggregates. Run
 * once after deploying (admin-only, POST, no body); safe to re-run.
 */
exports.adminBackfillRatings = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;

  try {
    const snap = await db.collection('reviews').get();
    const expertIds = new Set();
    snap.forEach((d) => { const id = d.data()?.expertId; if (id) expertIds.add(id); });
    let updated = 0;
    for (const expertId of expertIds) {
      await recomputeRatingFor(expertId);
      updated += 1;
    }
    return res.status(200).json({ success: true, experts: updated, reviews: snap.size });
  } catch (err) {
    console.error('[adminBackfillRatings] Error:', err);
    return res.status(500).json({ error: 'Backfill failed.' });
  }
});

/**
 * One-time backfill for per-item currency. Before this feature every item was
 * priced in the expert's single account currency (`users.currency`); each item
 * now carries its own `currency`. This stamps each existing item (and the
 * denormalized `sessionPrice` scalar) with the expert's current account
 * currency — which is exactly what those bare prices have always meant.
 *
 * Admin-only, POST, no body. Idempotent: an item that already has a supported
 * currency is left untouched, and a user doc is written only when something
 * changed, so re-running it is a cheap no-op. Read paths fall back
 * item.currency → users.currency → USD regardless, so the app is correct both
 * before and after this runs; the backfill just makes the stored data explicit.
 */
exports.adminBackfillItemCurrencies = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;

  const LISTS = ['sessionsList', 'subscriptionsList', 'productsList', 'booksList', 'customOfferingsList'];

  try {
    const snap = await db.collection('users').get();
    let usersUpdated = 0;
    let itemsStamped = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const baseCode = String(data.currency || '').toUpperCase();
      const base = SUPPORTED_STRIPE_CURRENCIES.has(baseCode.toLowerCase()) ? baseCode : 'USD';

      const updates = {};
      for (const list of LISTS) {
        const items = data[list];
        if (!Array.isArray(items) || items.length === 0) continue;
        let listChanged = false;
        const next = items.map((item) => {
          if (!item || typeof item !== 'object') return item;
          const code = String(item.currency || '').toLowerCase();
          if (SUPPORTED_STRIPE_CURRENCIES.has(code)) return item; // already explicit
          listChanged = true;
          itemsStamped += 1;
          return { ...item, currency: base };
        });
        if (listChanged) updates[list] = next;
      }

      // The directory scalar's companion — set only if the scalar exists and the
      // companion is missing or unsupported.
      if (data.sessionPrice != null && data.sessionPrice !== '') {
        const compCode = String(data.sessionPriceCurrency || '').toLowerCase();
        if (!SUPPORTED_STRIPE_CURRENCIES.has(compCode)) updates.sessionPriceCurrency = base;
      }

      if (Object.keys(updates).length > 0) {
        await docSnap.ref.update(updates);
        usersUpdated += 1;
      }
    }

    return res.status(200).json({ success: true, usersScanned: snap.size, usersUpdated, itemsStamped });
  } catch (err) {
    console.error('[adminBackfillItemCurrencies] Error:', err);
    return res.status(500).json({ error: 'Backfill failed.' });
  }
});

/**
 * One-time migration: fold every expert's old subscriptionsList plans into
 * customOfferingsList as subscription-type offerings, then clear the old list.
 * Admin-only. Idempotent — once a user's subscriptionsList is emptied there is
 * nothing left to move, so a re-run is a no-op.
 *
 * The plan's image is dropped (offerings don't render one) and its benefits are
 * folded into the description so nothing the expert wrote is lost.
 */
exports.adminMigrateSubscriptionsToOfferings = onRequest({ secrets: ['CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;

  try {
    const snap = await db.collection('users').get();
    let usersUpdated = 0;
    let plansMigrated = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const subs = data.subscriptionsList;
      if (!Array.isArray(subs) || subs.length === 0) continue;

      const migrated = subs.map((sub) => {
        const s = sub && typeof sub === 'object' ? sub : {};
        const benefits = Array.isArray(s.benefits)
          ? s.benefits.map((b) => String(b || '').trim()).filter(Boolean)
          : [];
        const baseDesc = String(s.desc || '').trim();
        const desc = benefits.length
          ? `${baseDesc}${baseDesc ? '\n\n' : ''}${benefits.map((b) => `• ${b}`).join('\n')}`
          : baseDesc;
        plansMigrated += 1;
        return {
          title: String(s.title || 'Subscription'),
          type: 'Subscription',
          price: String(s.price ?? ''),
          ...(s.currency ? { currency: s.currency } : {}),
          desc,
          active: s.active ?? true,
          isSubscription: true,
          // Every legacy subscription billed monthly.
          billingPeriod: 'month',
          link: String(s.link || ''),
        };
      });

      const existing = Array.isArray(data.customOfferingsList) ? data.customOfferingsList : [];
      await docSnap.ref.update({
        customOfferingsList: [...migrated, ...existing],
        subscriptionsList: [],
      });
      usersUpdated += 1;
    }

    return res.status(200).json({ success: true, usersScanned: snap.size, usersUpdated, plansMigrated, note: 'Plan images were not carried over (offerings have no image); benefits were folded into the description.' });
  } catch (err) {
    console.error('[adminMigrateSubscriptionsToOfferings] Error:', err);
    return res.status(500).json({ error: 'Migration failed.' });
  }
});

// ─── Expert verification (blue tick) ──────────────────────────────────────────
/**
 * How many experts get the badge for free. Mirrors FREE_VERIFICATION_LIMIT in
 * src/services/verificationService.js — KEEP THE TWO IN SYNC. Used here only to
 * tell the admin, in the notification email, whether this applicant still falls
 * inside the free allowance; nothing is refused on the strength of it.
 */
const FREE_VERIFICATION_LIMIT = 100;

/**
 * Every address that should hear about a verification request: whoever holds
 * role == 'admin' in Firestore. Falls back to support@ so a request is never
 * silently dropped if the admin doc has no email on it.
 */
async function adminNotificationEmails() {
  try {
    const snap = await db.collection('users').where('role', '==', 'admin').get();
    const emails = snap.docs.map((d) => d.data().email).filter(Boolean);
    if (emails.length) return emails;
  } catch (err) {
    console.error('[requestVerification] Could not resolve admin emails:', err);
  }
  return ['support@mindgigs.com'];
}

/**
 * requestVerification — an expert applies for the blue tick.
 *
 * Deliberately does NOT grant anything. It records the application on the user
 * doc and emails the admin, who awards the badge by hand from the Admin
 * Dashboard (`verified` is admin-only in firestore.rules, so this is the only
 * way for an expert to start the process).
 *
 * There is no payment step: the first FREE_VERIFICATION_LIMIT experts are free
 * and anything past that is settled off-platform, so the endpoint's job is the
 * same either way — it just tells the admin which side of the line the
 * applicant fell on.
 *
 * Request body: { message? }  optional note from the expert
 * Headers:      Authorization: Bearer <Firebase ID token>
 * Response:     { success: true, alreadyPending?: boolean }
 */
exports.requestVerification = onRequest({ secrets: ['RESEND_API_KEY', 'CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return res.status(401).json({ error: 'Missing Authorization token' });

  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }

  // Applying is the expert's own decision to make — an admin looking around a
  // borrowed session must not be able to file it for them.
  if (decoded.impersonatedBy) {
    return res.status(403).json({ error: 'Verification must be requested by the account holder.' });
  }

  try {
    const uid = decoded.uid;
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) return res.status(404).json({ error: 'Profile not found.' });
    const user = snap.data();

    if (!user.isExpert && user.role !== 'expert') {
      return res.status(400).json({ error: 'Only expert profiles can be verified.' });
    }
    if (user.verified) {
      return res.status(400).json({ error: 'Your profile is already verified.' });
    }
    // Idempotent rather than an error: a double-click, or a second device,
    // shouldn't look like a failure to the applicant.
    if (user.verificationStatus === 'pending') {
      return res.status(200).json({ success: true, alreadyPending: true });
    }

    const rawMessage = (req.body || {}).message;
    const message = typeof rawMessage === 'string' ? rawMessage.trim().slice(0, 500) : '';

    await db.collection('users').doc(uid).update({
      verificationStatus: 'pending',
      verificationRequestedAt: new Date().toISOString(),
      verificationNote: message || null,
    });

    // Best-effort from here on — the request is already recorded, so a mail
    // failure must not tell the expert their application didn't go through.
    // The Admin Dashboard's pending filter is the backstop.
    try {
      const apiKey = process.env.RESEND_API_KEY;
      if (!apiKey) {
        console.warn('[requestVerification] RESEND_API_KEY not set — skipping admin notification');
      } else {
        let verifiedCount = null;
        try {
          const countSnap = await db.collection('users').where('verified', '==', true).count().get();
          verifiedCount = countSnap.data().count;
        } catch (err) {
          console.warn('[requestVerification] Could not count verified experts:', err.message);
        }
        const freeLine = verifiedCount === null
          ? 'Free allowance: unknown (count unavailable).'
          : verifiedCount < FREE_VERIFICATION_LIMIT
            ? `Falls inside the free allowance — ${FREE_VERIFICATION_LIMIT - verifiedCount} of ${FREE_VERIFICATION_LIMIT} free spots left.`
            : `Free allowance used up (${verifiedCount} verified) — this one is chargeable.`;

        const dashboardUrl = `${(process.env.CLIENT_URL || 'https://mindgigs.com').replace(/\/$/, '')}/admin-dashboard`;
        const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Admin notification</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">Verification requested</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 28px;">An expert has applied for the blue tick.</p>

      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:24px;">
        <div style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">
          <strong>Expert:</strong> ${user.name || 'Unnamed'}
        </div>
        <div style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">
          <strong>Email:</strong> ${user.email || '—'}
        </div>
        <div style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">
          <strong>Profile:</strong> ${user.handle ? `mindgigs.com/${user.handle}` : uid}
        </div>
        <div style="padding:8px 0;font-size:13px;color:#111827;">
          <strong>Status:</strong> ${freeLine}
        </div>
      </div>

      ${message ? `<div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px 20px;margin-bottom:24px;font-size:13px;color:#374151;">
        <strong style="display:block;margin-bottom:6px;color:#111827;">Their note</strong>${message}
      </div>` : ''}

      <div style="text-align:center;margin-bottom:32px;">
        <a href="${dashboardUrl}" style="display:inline-block;background:#1ab8a0;color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">
          Review in Admin Dashboard
        </a>
      </div>

      <div style="border-top:1px solid #e5e7eb;padding-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Grant the badge from Admin → Users → the Verified toggle on this expert's row.
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

        const resend = new Resend(apiKey);
        const to = await adminNotificationEmails();
        await resend.emails.send({
          from: 'bookings@mindgigs.com',
          to,
          subject: `Verification requested — ${user.name || user.email || 'an expert'}`,
          html,
        });
        console.log(`[requestVerification] Admin notified (${to.join(', ')}) for ${uid}`);
      }
    } catch (err) {
      console.error('[requestVerification] Admin notification failed:', err);
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[requestVerification] Error:', err);
    return res.status(500).json({ error: 'Could not submit your verification request.' });
  }
});

// ─── Payout requests ──────────────────────────────────────────────────────────
/**
 * Minimum withdrawable balance, in cents. Mirrors MIN_PAYOUT ($50) in
 * src/services/payoutService.js — KEEP IN SYNC.
 */
const MIN_PAYOUT_CENTS = 5000;

/** Minimal HTML escape for user-entered bank fields rendered into the email. */
function escapeHtmlPayout(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * requestPayout — an expert/affiliate withdraws their pending balance.
 *
 * Creation is server-side rather than a client Firestore write so that bank
 * details are written by the Admin SDK (never exposed via client rules), the
 * single-open-request rule is actually enforced (the client flags were racy and
 * spawned duplicate 'pending' docs), and the admin + requester are emailed.
 *
 * Payouts are manual/off-platform: this records the request + details and
 * notifies the admin, who pays by hand and advances the status in the dashboard.
 *
 * Body:    { payoutDetails: { accountHolder, country, bankName, accountNumber, routingOrSwift, note } }
 * Headers: Authorization: Bearer <Firebase ID token>
 * Response:{ success: true, id? } | { success: true, alreadyOpen: true }
 */
exports.requestPayout = onRequest({ secrets: ['RESEND_API_KEY', 'CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return res.status(401).json({ error: 'Missing Authorization token' });

  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }

  // Requesting money is the account holder's own decision — an admin on a
  // borrowed session must not be able to file it for them.
  if (decoded.impersonatedBy) {
    return res.status(403).json({ error: 'A payout must be requested by the account holder.' });
  }

  try {
    const uid = decoded.uid;
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) return res.status(404).json({ error: 'Profile not found.' });
    const user = snap.data();

    const pendingCents = Math.max(0, Math.round(Number(user.pendingPayout) || 0));
    if (pendingCents < MIN_PAYOUT_CENTS) {
      return res.status(400).json({ error: `Minimum payout is $${(MIN_PAYOUT_CENTS / 100).toFixed(0)}. You have ${(pendingCents / 100).toFixed(2)} pending.` });
    }

    // Single-open-request rule — the real fix for duplicate 'pending' rows.
    // Equality-only query (no composite index); the open check is in code.
    const mineSnap = await db.collection('payoutRequests').where('affiliateId', '==', uid).get();
    const hasOpen = mineSnap.docs.some((d) => ['pending', 'processing'].includes(d.data().status));
    if (hasOpen) return res.status(200).json({ success: true, alreadyOpen: true });

    // Validate + sanitise the bank details (strings only, length-capped).
    const raw = (req.body || {}).payoutDetails || {};
    const clean = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
    const payoutDetails = {
      accountHolder: clean(raw.accountHolder),
      country: clean(raw.country, 80),
      bankName: clean(raw.bankName),
      accountNumber: clean(raw.accountNumber, 80),
      routingOrSwift: clean(raw.routingOrSwift, 80),
      note: clean(raw.note, 500),
    };
    const required = ['accountHolder', 'country', 'bankName', 'accountNumber', 'routingOrSwift'];
    const missing = required.find((k) => !payoutDetails[k]);
    if (missing) return res.status(400).json({ error: `Please provide your ${missing}.` });

    const currencyCode = String(user.currency || DEFAULT_STRIPE_CURRENCY).toUpperCase();
    const amountDollars = pendingCents / 100;

    const docRef = await db.collection('payoutRequests').add({
      affiliateId: uid,
      affiliateName: user.name || '',
      affiliateEmail: user.email || '',
      amount: amountDollars,        // major units — matches the admin decrement path
      amountCents: pendingCents,
      currency: currencyCode,
      payoutDetails,
      status: 'pending',
      balanceSettled: false,        // the admin's "Mark Paid"/"Sent" settles this once
      requestedAt: new Date().toISOString(),
    });
    // Never log the bank numbers; the doc id is enough for tracing.
    console.log(`[requestPayout] Created ${docRef.id} for ${uid} (${currencyCode} ${amountDollars.toFixed(2)})`);

    // Best-effort emails — the request is already recorded, so a mail failure
    // must not tell the requester it didn't go through.
    try {
      const apiKey = process.env.RESEND_API_KEY;
      if (!apiKey) {
        console.warn('[requestPayout] RESEND_API_KEY not set — skipping notifications');
      } else {
        const resend = new Resend(apiKey);
        const money = `${currencyCode} ${amountDollars.toFixed(2)}`;
        const dashboardUrl = `${(process.env.CLIENT_URL || 'https://mindgigs.com').replace(/\/$/, '')}/admin-dashboard`;

        // Admin — carries the amount AND the bank details to pay to.
        const row = (label, val) => `<div style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;"><strong>${label}:</strong> ${escapeHtmlPayout(val) || '—'}</div>`;
        const adminHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Payout request</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">Payout requested — ${money}</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 24px;">${escapeHtmlPayout(user.name || user.email || 'A user')} has requested a payout. Pay to the details below, then mark it paid in the dashboard.</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:24px;">
        ${row('Requester', user.name || '—')}
        ${row('Email', user.email || '—')}
        ${row('Amount', money)}
        ${row('Account holder', payoutDetails.accountHolder)}
        ${row('Country', payoutDetails.country)}
        ${row('Bank', payoutDetails.bankName)}
        ${row('Account / IBAN', payoutDetails.accountNumber)}
        ${row('Routing / SWIFT', payoutDetails.routingOrSwift)}
        <div style="padding:8px 0;font-size:13px;color:#111827;"><strong>Note:</strong> ${escapeHtmlPayout(payoutDetails.note) || '—'}</div>
      </div>
      <div style="text-align:center;margin-bottom:8px;">
        <a href="${dashboardUrl}" style="display:inline-block;background:#1ab8a0;color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">Open Admin Dashboard</a>
      </div>
    </div>
  </div>
</body></html>`;
        const adminTo = await adminNotificationEmails();
        await resend.emails.send({
          from: 'bookings@mindgigs.com',
          to: adminTo,
          subject: `Payout requested — ${user.name || user.email || 'a user'} (${money})`,
          html: adminHtml,
        });

        // Requester — reassurance that it's in process. No bank details echoed.
        if (user.email) {
          const expertHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Payout confirmation</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">Your payout is being processed</h1>
      <p style="font-size:14px;color:#374151;line-height:1.6;margin:0 0 20px;">Hi ${escapeHtmlPayout((user.name || '').split(' ')[0] || 'there')}, we&rsquo;ve received your payout request of <strong>${money}</strong> and it&rsquo;s being processed. We&rsquo;ll send it to the bank details you provided — payouts are processed manually, usually within 1&ndash;2 business days.</p>
      <p style="font-size:13px;color:#6b7280;margin:0;line-height:1.6;">You can track the status any time under Earnings &rarr; Payouts in your dashboard.</p>
    </div>
  </div>
</body></html>`;
          await resend.emails.send({
            from: 'bookings@mindgigs.com',
            to: [user.email],
            subject: 'Your payout request is being processed',
            html: expertHtml,
          });
        }
        console.log(`[requestPayout] Notified admin (${adminTo.join(', ')}) + requester for ${docRef.id}`);
      }
    } catch (err) {
      console.error('[requestPayout] Email notification failed:', err);
    }

    return res.status(200).json({ success: true, id: docRef.id });
  } catch (err) {
    console.error('[requestPayout] Error:', err);
    return res.status(500).json({ error: 'Could not submit your payout request. Please try again.' });
  }
});

/**
 * adminResolvePayout — the admin marks a payout PAID or CANCELS it, and the
 * requester is emailed either way.
 *
 *   • 'paid'   — status → confirmed, and the amount is deducted from the user's
 *                pendingPayout EXACTLY ONCE (guarded by `balanceSettled`, floored
 *                at 0) inside a transaction. That single deduction is what both
 *                lowers their "Pending Payout" card and raises "Total Withdrawn"
 *                (shown as earnings − pending). Sends a "payout sent" email.
 *   • 'cancel' — status → cancelled, balance left untouched, so the expert keeps
 *                the money and can request again (the open-request gate only
 *                blocks 'pending'/'processing'). Sends a "could not complete" email.
 *
 * Why server-side rather than the old direct client write: only here can we hold
 * the Resend key to notify the expert, and keep the balance maths atomic against
 * a double-click. Admin-only via requireAdmin.
 *
 * Body:    { payoutId, action: 'paid' | 'cancel' }
 * Headers: Authorization: Bearer <admin ID token>
 * Response:{ success: true, status, deductedCents }
 */
exports.adminResolvePayout = onRequest({ secrets: ['RESEND_API_KEY', 'CLIENT_URL'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const caller = await requireAdmin(req, res);
  if (!caller) return;

  const payoutId = String((req.body || {}).payoutId || '').trim();
  const action = String((req.body || {}).action || '').trim();
  if (!payoutId) return res.status(400).json({ error: 'Missing payoutId.' });
  if (!['paid', 'cancel'].includes(action)) return res.status(400).json({ error: 'Unknown action.' });

  try {
    const payoutRef = db.collection('payoutRequests').doc(payoutId);
    const payoutSnap = await payoutRef.get();
    if (!payoutSnap.exists) return res.status(404).json({ error: 'Payout request not found.' });
    const payout = payoutSnap.data();
    const affiliateId = payout.affiliateId;
    if (!affiliateId) return res.status(400).json({ error: 'This request has no user attached — cannot update.' });

    const now = new Date().toISOString();
    let deductedCents = 0;

    if (action === 'paid') {
      // Settle ONCE (floored at 0) and flip to confirmed, both in one transaction
      // so a double-click can't deduct the balance twice.
      const amountCents = Math.max(0, Math.round(
        payout.amountCents != null ? payout.amountCents : (payout.amount || 0) * 100,
      ));
      const userRef = db.collection('users').doc(affiliateId);
      await db.runTransaction(async (tx) => {
        const pSnap = await tx.get(payoutRef);
        if (!pSnap.exists) throw new Error('Payout request vanished mid-update.');
        if (!pSnap.data().balanceSettled) {
          const uSnap = await tx.get(userRef);
          const current = Math.max(0, Math.round(Number(uSnap.data()?.pendingPayout) || 0));
          deductedCents = Math.min(current, amountCents);
          tx.update(userRef, { pendingPayout: Math.max(0, current - amountCents) });
        }
        tx.update(payoutRef, { status: 'confirmed', confirmedAt: now, paidAt: now, balanceSettled: true, resolvedByAdmin: caller.uid });
      });
    } else {
      // Cancel never touches the balance — the expert keeps it and can request
      // again. `balanceSettled` stays false because nothing was deducted.
      await payoutRef.update({ status: 'cancelled', cancelledAt: now, resolvedByAdmin: caller.uid });
    }

    // Notify the requester — best-effort, so a mail failure never fails the
    // status change the admin just made.
    try {
      const apiKey = process.env.RESEND_API_KEY;
      let toEmail = payout.affiliateEmail;
      if (!toEmail) {
        const uSnap = await db.collection('users').doc(affiliateId).get();
        toEmail = uSnap.data()?.email || null;
      }
      if (!apiKey) {
        console.warn('[adminResolvePayout] RESEND_API_KEY not set — skipping notification');
      } else if (toEmail) {
        const resend = new Resend(apiKey);
        const paid = action === 'paid';
        const currencyCode = String(payout.currency || DEFAULT_STRIPE_CURRENCY).toUpperCase();
        const money = `${currencyCode} ${Number(payout.amount || 0).toFixed(2)}`;
        const firstName = escapeHtmlPayout(String(payout.affiliateName || '').split(' ')[0] || 'there');
        const dashboardUrl = `${(process.env.CLIENT_URL || 'https://mindgigs.com').replace(/\/$/, '')}/dashboard`;
        const banner = paid ? '#1ab8a0' : '#f59e0b';
        const kicker = paid ? 'Payout sent' : 'Payout update';
        const heading = paid ? 'Your payout has been sent' : 'Your payout could not be completed';
        const bodyText = paid
          ? `Hi ${firstName}, your payout of <strong>${money}</strong> has been sent to the bank details you provided. Depending on your bank it can take 1&ndash;2 business days to arrive. Your pending balance has been updated in your dashboard.`
          : `Hi ${firstName}, we weren&rsquo;t able to complete your payout request of <strong>${money}</strong>, so it has been cancelled. <strong>Your balance hasn&rsquo;t changed</strong> — you can request a payout again any time from your dashboard. If you think this was a mistake, just reply to this email.`;
        const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:${banner};padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.8);margin-top:4px;">${kicker}</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">${heading}</h1>
      <p style="font-size:14px;color:#374151;line-height:1.6;margin:0 0 24px;">${bodyText}</p>
      <div style="text-align:center;">
        <a href="${dashboardUrl}" style="display:inline-block;background:${banner};color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">Open your dashboard</a>
      </div>
    </div>
  </div>
</body></html>`;
        await resend.emails.send({
          from: 'bookings@mindgigs.com',
          to: [toEmail],
          subject: paid ? `Your payout of ${money} has been sent` : 'Your payout request was cancelled',
          html,
        });
        console.log(`[adminResolvePayout] ${action} ${payoutId} — notified ${toEmail}`);
      }
    } catch (err) {
      console.error('[adminResolvePayout] Email notification failed:', err);
    }

    return res.status(200).json({ success: true, status: action === 'paid' ? 'confirmed' : 'cancelled', deductedCents });
  } catch (err) {
    console.error('[adminResolvePayout] Error:', err);
    return res.status(500).json({ error: 'Could not update the payout. Please try again.' });
  }
});

// ─── Newsletter ───────────────────────────────────────────────────────────────
//
// Experts write newsletters in their dashboard; these three endpoints own the
// list and the sending.
//
// ── Why Gmail and not Resend ─────────────────────────────────────────────────
// Booking/purchase mail stays on Resend (bookings@mindgigs.com) — it's
// transactional, one message per event. A newsletter is bulk mail from a
// Workspace mailbox that already exists, so it goes out over the Gmail API
// using the SAME service account and Domain-Wide Delegation grant that creates
// Meet links, with the gmail.send scope added. Nothing here touches Resend or
// any of the booking paths.
//
// ── Who the mail is from ─────────────────────────────────────────────────────
//   From:      "{Expert Name} via mindGigs" <newsletter@mindgigs.com>
//   Reply-To:  the expert's own address, read server-side from their user doc
// One authenticated sending domain keeps SPF/DKIM/DMARC aligned (an expert's
// own gmail.com address in From: would fail DMARC outright), while replies
// still reach a human.
//
// ── Bulk-sender requirements ─────────────────────────────────────────────────
// Gmail and Yahoo require bulk senders to carry a working one-click
// unsubscribe. Every message therefore ships List-Unsubscribe +
// List-Unsubscribe-Post, both pointing at the `unsubscribe` function below,
// which accepts the POST (RFC 8058) as well as a human clicking the link.

const NEWSLETTER_TEAL = '#1AB8A0';
const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

/** Pacing. Gmail's per-user send quota is not generous — see sendNewsletter. */
const NEWSLETTER_BATCH_SIZE = 10;
const NEWSLETTER_DELAY_BETWEEN_MS = 200;
const NEWSLETTER_BATCH_DELAY_MS = 2000;


const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Where the unsubscribe link points.
 *
 * Built from the runtime's own project rather than hardcoded, so a deploy into
 * a different project (or the emulator) doesn't mail out links to production.
 * The region matches setGlobalOptions at the top of this file.
 */
function functionsOrigin() {
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'mindgigs-62f27';
  return `https://us-central1-${project}.cloudfunctions.net`;
}

function unsubscribeUrl(subscriberId) {
  return `${functionsOrigin()}/unsubscribe?id=${encodeURIComponent(subscriberId)}`;
}

// escapeHtml and newsletterSafeHref used to live here for the hand-copied body
// converter. Both now come from the generated renderer below, which is the only
// thing that builds newsletter markup.

/**
 * The renderer that turns a newsletter into the HTML a subscriber receives.
 *
 * GENERATED from src/utils/newsletterRenderer.js — the dashboard preview calls
 * the very same code, so what an expert approves is what ships. Regenerate with
 * `npm run sync:newsletter`; `npm run test:newsletter` fails while this copy is
 * stale. (Copied rather than imported for the same reason
 * SUPPORTED_STRIPE_CURRENCIES is — functions/ has its own package.json and
 * cannot import from the Vite app.)
 */
const newsletterRenderer = require('./newsletterRenderer');

/**
 * Strips anything that could start a new header line.
 *
 * A subject or display name is expert-supplied text going straight into an
 * RFC 5322 header, so a bare "\n" in it would let them append headers of their
 * own — a Bcc: to an arbitrary list, for instance, sent from our authenticated
 * domain. Folding whitespace is collapsed rather than kept.
 */
function sanitizeHeaderText(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

/**
 * RFC 2047 encoding for a header that may contain non-ASCII.
 * A raw UTF-8 subject line is not legal in a header and arrives as mojibake in
 * some clients, so anything outside printable ASCII goes out base64-encoded.
 */
function encodeHeaderText(value) {
  const clean = sanitizeHeaderText(value);
  // eslint-disable-next-line no-control-regex
  if (!/[^\x20-\x7E]/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/** A display name in a From: header — quoted, so punctuation can't break it. */
function encodeDisplayName(name) {
  const clean = sanitizeHeaderText(name).replace(/["\\]/g, '');
  // eslint-disable-next-line no-control-regex
  if (!/[^\x20-\x7E]/.test(clean)) return `"${clean}"`;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/** Deliberately permissive — the real test is whether Gmail accepts it. */
function isPlausibleEmail(value) {
  return typeof value === 'string' && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value.trim());
}

/** base64 body lines must not exceed 76 characters (RFC 2045). */
function wrapBase64(value) {
  return value.replace(/(.{76})/g, '$1\r\n');
}

/**
 * A Gmail API client acting AS a real mailbox via Domain-Wide Delegation.
 *
 * Same grant as createGoogleMeetSession, plus the gmail.send scope: the SA's
 * numeric client ID must be authorized for it in Admin console > Security >
 * API controls > Domain-wide delegation. Authorizes eagerly so a bad subject
 * or a missing scope fails here, once, instead of on the first recipient.
 */
async function gmailClientFor(subject, credentials) {
  const { google } = require('googleapis');
  const jwt = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: [GMAIL_SEND_SCOPE],
    subject,
  });
  await jwt.authorize();
  return google.gmail({ version: 'v1', auth: jwt });
}

/**
 * On a newsletter signup, emails both parties, best-effort:
 *   1. the new subscriber — a branded confirmation (with a one-click unsubscribe)
 *   2. the expert — a "you have a new subscriber" notification to their account
 *      email.
 * A missing RESEND_API_KEY or address just skips that send; a failure is logged
 * and never fails the subscription itself.
 */
async function sendNewsletterSignupEmails({ expert, subscriberEmail, subscriberName, subscriberId }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not set — skipping newsletter signup emails');
    return;
  }
  const resend = new Resend(apiKey);
  const expertName = (expert?.name || 'the expert').trim();

  // 1) Confirmation to the new subscriber.
  if (subscriberEmail) {
    const unsub = subscriberId ? unsubscribeUrl(subscriberId) : null;
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Newsletter</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">You're subscribed ✓</h1>
      <p style="font-size:14px;color:#374151;margin:0 0 24px;line-height:1.6;">
        You're now on <strong>${escapeEmailHtml(expertName)}</strong>'s newsletter. New updates will land straight in your inbox.
      </p>
      <div style="border-top:1px solid #e5e7eb;padding-top:20px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Didn't mean to subscribe?${unsub ? ` <a href="${unsub}" style="color:#1ab8a0;">Unsubscribe</a>.` : ' You can unsubscribe from any email you receive.'}
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;
    try {
      await resend.emails.send({
        from: 'bookings@mindgigs.com',
        to: subscriberEmail,
        subject: `You're subscribed to ${expertName}'s newsletter`,
        html,
        ...(unsub ? { headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
      });
      console.log(`[Resend] Newsletter confirmation sent to ${subscriberEmail}`);
    } catch (err) {
      console.error('[Resend] Newsletter confirmation failed:', err);
    }
  }

  // 2) Notification to the expert.
  if (expert?.email) {
    const firstName = expertName.split(/\s+/)[0];
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">New subscriber</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">
        ${firstName ? `${escapeEmailHtml(firstName)}, you` : 'You'} have a new newsletter subscriber
      </h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 28px;">Someone just joined your newsletter.</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;">
        ${emailDetailRows([
          { label: 'Email', value: subscriberEmail || null },
          { label: 'Name', value: subscriberName || null },
        ])}
      </div>
    </div>
  </div>
</body>
</html>`;
    try {
      await resend.emails.send({
        from: 'bookings@mindgigs.com',
        to: expert.email,
        subject: 'You have a new newsletter subscriber',
        html,
      });
      console.log(`[Resend] New-subscriber notification sent to ${expert.email}`);
    } catch (err) {
      console.error('[Resend] New-subscriber notification failed:', err);
    }
  }
}

/**
 * subscribeToNewsletter — anyone, signed in or not, joins an expert's list.
 *
 * This exists so firestore.rules can keep subscribers/ closed to client writes
 * entirely. A create rule permissive enough for a signed-out visitor would be
 * permissive enough for anyone with the project ID to fill the collection;
 * here the address is validated, the expert is checked to exist, and the write
 * goes through the Admin SDK.
 *
 * Request body: { expertId, email, name?, source? }
 * Response:     { result: 'subscribed' | 'resubscribed' | 'already_subscribed' }
 */
exports.subscribeToNewsletter = onRequest({ secrets: ['CLIENT_URL', 'RESEND_API_KEY'] }, async (req, res) => {
  setCors(res, req);
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { expertId, email, name, source } = req.body || {};

  if (!expertId || typeof expertId !== 'string') {
    return res.status(400).json({ error: 'expertId is required.' });
  }
  if (!isPlausibleEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const normalized = email.toLowerCase().trim();
  // Free-text from a public form — capped so a doc can't be used as storage.
  const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : null;
  const cleanSource = ['profile', 'booking', 'manual'].includes(source) ? source : 'profile';

  try {
    // Fetched up front so both the subscribe and resubscribe paths can email
    // the expert and the subscriber.
    const expertDoc = await db.collection('users').doc(expertId).get();
    if (!expertDoc.exists) return res.status(404).json({ error: 'Expert not found.' });
    const expert = expertDoc.data();

    const existing = await db.collection('subscribers')
      .where('expertId', '==', expertId)
      .where('email', '==', normalized)
      .limit(1)
      .get();

    if (!existing.empty) {
      const doc = existing.docs[0];
      const status = doc.data().status;
      // A previous unsubscribe is reversible by the person who made it —
      // they're the one typing their address in again. A BOUNCED row is not
      // resurrected here: it came back undeliverable, and re-adding it on a
      // form submission is how a sending reputation gets ruined.
      if (status === 'unsubscribed') {
        await doc.ref.update({ status: 'active', subscribedAt: new Date().toISOString() });
        // Best-effort — a mail failure must not fail the (already-committed)
        // resubscribe.
        try {
          await sendNewsletterSignupEmails({
            expert, subscriberEmail: normalized, subscriberName: cleanName, subscriberId: doc.id,
          });
        } catch (mailErr) {
          console.error('[subscribeToNewsletter] signup emails failed:', mailErr);
        }
        return res.status(200).json({ result: 'resubscribed' });
      }
      return res.status(200).json({ result: 'already_subscribed' });
    }

    const ref = await db.collection('subscribers').add({
      expertId,
      email: normalized,
      name: cleanName,
      status: 'active',
      subscribedAt: new Date().toISOString(),
      source: cleanSource,
    });

    try {
      await sendNewsletterSignupEmails({
        expert, subscriberEmail: normalized, subscriberName: cleanName, subscriberId: ref.id,
      });
    } catch (mailErr) {
      console.error('[subscribeToNewsletter] signup emails failed:', mailErr);
    }

    return res.status(200).json({ result: 'subscribed' });
  } catch (err) {
    console.error('[subscribeToNewsletter] Error:', err);
    return res.status(500).json({ error: 'Could not complete your subscription.' });
  }
});

/**
 * ── How a newsletter goes out (rebuilt 2026-09-03) ───────────────────────────
 *
 *   draft ──(Send now: sendNewsletter)──▶ queued ──▶ sending ──▶ sent | failed
 *   draft ──(Schedule: browser)──▶ scheduled ──(dispatchNewsletters, when due)──▶ queued …
 *
 * The work is done by processNewsletter, which mails the list in chunks and
 * bookmarks its place on the doc (`sendCursor`, the last subscriber ID
 * handled). Anything that runs it — the Send-now request for its first ~45s,
 * the dispatcher every minute after — takes a lease on the doc first, so two
 * workers can never mail the same stretch. A worker that dies mid-run just
 * leaves the lease to expire; the next tick carries on from the bookmark.
 * That is what replaced the single 540-second request: a send is no longer
 * bounded by one function's timeout, a browser does not sit waiting on it,
 * and a crash no longer means "re-mail everyone or nobody".
 *
 * Progress is written every batch, so the dashboard's live listener shows
 * `processed` of `totalRecipients` moving.
 */

/** Recipients fetched per query while working through a list. */
const NEWSLETTER_CHUNK_SIZE = 40;
/** How long a Send-now request works before handing the rest to the dispatcher. */
const NEWSLETTER_SYNC_BUDGET_MS = 45 * 1000;
/** How long one dispatcher tick may spend sending, under its 540s timeout. */
const NEWSLETTER_TICK_BUDGET_MS = 470 * 1000;
/** Slack on a lease past the worker's own deadline, for a slow final write. */
const NEWSLETTER_LEASE_SLACK_MS = 60 * 1000;
/** A newsletter that has been picked up this many times without finishing is given up on. */
const NEWSLETTER_MAX_ATTEMPTS = 15;

/** A configuration problem, with a message that is safe to show the expert. */
class NewsletterConfigError extends Error {}

/**
 * Everything a send needs from the environment, resolved once per invocation.
 *
 * Two distinct things, even though they hold the same address today:
 *   impersonateUser — WHO we authenticate as. Must be a real Workspace user;
 *                     domain-wide delegation cannot assume an alias.
 *   senderEmail     — what goes in the From: header.
 * newsletter@mindgigs.com started life as an alias and is now a full
 * Workspace user, which is what makes it usable as a delegation subject at
 * all. Keep the two reads separate: if the impersonated account ever moves,
 * only the subject changes and the From: line stays put.
 */
async function newsletterMailer() {
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  const senderEmail = (process.env.GMAIL_NEWSLETTER_SENDER || '').trim();
  if (!rawKey || !senderEmail) {
    console.error('[newsletter] GOOGLE_SERVICE_ACCOUNT_KEY or GMAIL_NEWSLETTER_SENDER not set');
    throw new NewsletterConfigError('Newsletter sending is not configured yet.');
  }
  let credentials;
  try {
    credentials = JSON.parse(rawKey);
  } catch (err) {
    // Same trap as GoogleMeet's: answering `functions:secrets:set` at the
    // interactive prompt stores one line of the key file.
    console.error('[newsletter] GOOGLE_SERVICE_ACCOUNT_KEY is not valid JSON — re-set it with --data-file.');
    throw new NewsletterConfigError('Newsletter sending is not configured correctly.');
  }
  const impersonateUser = (
    process.env.GMAIL_IMPERSONATE_USER
    || process.env.GOOGLE_IMPERSONATE_USER
    || ''
  ).trim();
  if (!impersonateUser) {
    console.error('[newsletter] GMAIL_IMPERSONATE_USER not set — nobody to authenticate as');
    throw new NewsletterConfigError('Newsletter sending is not configured yet.');
  }
  let gmail;
  try {
    gmail = await gmailClientFor(impersonateUser, credentials);
  } catch (err) {
    console.error('[newsletter] Gmail delegation failed for %s: %s', impersonateUser, err?.message || err);
    throw new NewsletterConfigError('Could not authenticate with Gmail. Check the domain-wide delegation grant for the gmail.send scope.');
  }
  return { gmail, senderEmail, clientUrl: process.env.CLIENT_URL || 'https://mindgigs.com' };
}

/**
 * Reply-To is read from the user doc, not from the newsletter's denormalized
 * copy: that copy was written by the browser, and it decides where a
 * stranger's reply lands.
 */
async function resolveReplyTo(nl, senderEmail) {
  try {
    const expertDoc = await db.collection('users').doc(nl.expertId).get();
    const liveEmail = expertDoc.exists ? expertDoc.data().email : null;
    if (isPlausibleEmail(liveEmail)) return liveEmail.trim();
    if (isPlausibleEmail(nl.expertEmail)) return nl.expertEmail.trim();
  } catch (err) {
    console.warn('[newsletter] Could not read expert email, replies go to the sender:', err.message);
  }
  return senderEmail;
}

const fromHeaderFor = (nl, senderEmail) => (
  `${encodeDisplayName(`${nl.expertName || 'An expert'} via mindGigs`)} <${senderEmail}>`
);

/**
 * One complete RFC 2822 message, base64url-encoded for the Gmail API.
 *
 * multipart/alternative — a text/plain part and the HTML. The text part is
 * what "simple" mail carries: HTML-only bulk mail scores worse with every
 * major spam filter, and it is what a watch, a screen reader, or a reader with
 * images off actually gets. Both parts come from the shared renderer.
 *
 * `unsubLink` is the bulk-sender requirement: List-Unsubscribe + the RFC 8058
 * Post header are what make Gmail render its own one-click "Unsubscribe"
 * beside the sender name. A test message to the author carries none of that.
 */
function buildRawMessage({ from, replyTo, to, subject, html, text, unsubLink }) {
  const boundary = `mg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const headers = [
    `From: ${from}`,
    `Reply-To: ${replyTo}`,
    `To: ${to}`,
    `Subject: ${encodeHeaderText(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  if (unsubLink) {
    headers.push(
      `List-Unsubscribe: <${unsubLink}>`,
      'List-Unsubscribe-Post: List-Unsubscribe=One-Click',
      'Precedence: bulk',
    );
  }
  const part = (type, body) => [
    `--${boundary}`,
    `Content-Type: ${type}; charset=utf-8`,
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(body, 'utf8').toString('base64')),
  ].join('\r\n');

  const raw = `${headers.join('\r\n')}\r\n\r\n${part('text/plain', text)}\r\n${part('text/html', html)}\r\n--${boundary}--`;
  return Buffer.from(raw)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** The per-recipient render context: their unsubscribe link and merge values. */
function renderContextFor(nl, subscriber, clientUrl, unsubscribe) {
  const handle = encodeURIComponent(nl.expertHandle || '');
  return {
    unsubscribeUrl: unsubscribe,
    profileUrl: `${clientUrl.replace(/\/$/, '')}/${handle}`,
    merge: {
      firstName: (subscriber.name || '').trim().split(' ')[0],
      name: subscriber.name || '',
      email: subscriber.email || '',
    },
  };
}

/**
 * The subject, per recipient.
 *
 * Merge tags are filled RAW here, not HTML-escaped: this is an RFC 5322 header,
 * not markup, and `&#39;` in a subject line is what the recipient would read.
 * sanitizeHeaderText inside encodeHeaderText still strips anything that could
 * start a header of its own, which is the risk that actually matters.
 */
function buildNewsletterSubject(nl, subscriber) {
  return newsletterRenderer.applyMergeTags(nl.subject || '', {
    firstName: (subscriber.name || '').trim().split(' ')[0],
    name: subscriber.name || '',
    email: subscriber.email || '',
  }, { raw: true });
}

/** Only a REJECTED ADDRESS counts as a bounce — see the note in processNewsletter. */
const isRejectedAddress = (message) => (
  /invalid to header|invalid recipient|address not found|recipient address rejected|invalid email/i.test(message)
);

/** Does the stored doc have anything to mail? Same test the composer uses. */
function newsletterIsSendable(nl) {
  if (!nl.subject || !String(nl.subject).trim()) return false;
  if (Array.isArray(nl.blocks) && nl.blocks.length) return newsletterRenderer.hasRenderableContent(nl.blocks);
  return !!(nl.body && String(nl.body).trim());
}

/**
 * Marks a newsletter ready to send and resets its counters.
 *
 * `totalRecipients` is counted here, once, with an aggregate — the progress
 * bar's denominator. It is a snapshot: someone unsubscribing mid-run makes
 * `processed` finish one short, which is fine.
 */
async function queueNewsletter(nlRef, nl) {
  const agg = await db.collection('subscribers')
    .where('expertId', '==', nl.expertId)
    .where('status', '==', 'active')
    .count()
    .get();
  const total = agg.data().count;
  await nlRef.update({
    status: 'queued',
    queuedAt: new Date().toISOString(),
    scheduledFor: null,
    totalRecipients: total,
    delivered: 0,
    bounced: 0,
    failed: 0,
    processed: 0,
    sendCursor: null,
    sendAttempts: 0,
    sendLockUntil: null,
    sendStartedAt: null,
    sentAt: null,
    lastError: null,
  });
  return total;
}

/**
 * Takes the lease on a queued or in-progress newsletter.
 *
 * A transaction, because the Send-now request and the dispatcher can both be
 * looking at the same doc in the same second. Returns the doc if this worker
 * now owns it, null if someone else does (or it is no longer sendable). Each
 * pickup counts as an attempt; a newsletter nobody can finish is failed rather
 * than retried every minute forever.
 */
async function acquireSendLease(nlRef, deadline, worker) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(nlRef);
    if (!snap.exists) return null;
    const nl = snap.data();
    if (nl.status !== 'queued' && nl.status !== 'sending') return null;
    const lockUntil = Date.parse(nl.sendLockUntil || '');
    if (Number.isFinite(lockUntil) && lockUntil > Date.now()) return null;

    const attempts = (nl.sendAttempts || 0) + 1;
    if (attempts > NEWSLETTER_MAX_ATTEMPTS) {
      tx.update(nlRef, {
        status: 'failed',
        sendLockUntil: null,
        lastError: `Gave up after ${NEWSLETTER_MAX_ATTEMPTS} attempts — ${nl.delivered || 0} were delivered before it stopped.`,
      });
      console.error('[newsletter] %s exceeded %d attempts, marking failed', nlRef.id, NEWSLETTER_MAX_ATTEMPTS);
      return null;
    }
    const now = new Date().toISOString();
    const patch = {
      status: 'sending',
      sendAttempts: attempts,
      sendLockUntil: new Date(deadline + NEWSLETTER_LEASE_SLACK_MS).toISOString(),
      sendWorker: worker,
      sendStartedAt: nl.sendStartedAt || now,
    };
    tx.update(nlRef, patch);
    return { id: snap.id, ...nl, ...patch };
  });
}

/**
 * Mails as much of a newsletter's list as fits before `deadline`, then either
 * finishes the doc or leaves it bookmarked for the next worker.
 *
 * Recipients are walked in document-ID order, `sendCursor` being the last ID
 * handled: a stable order that a subscriber joining or leaving mid-run cannot
 * shift, so nobody is mailed twice and nobody in the unmailed remainder is
 * skipped. Progress is written every batch.
 *
 * Bounces: only a REJECTED ADDRESS is one. Gmail accepting a message and the
 * far end rejecting it later is an asynchronous bounce that comes back to the
 * sending mailbox — it never surfaces here, so newsletter@mindgigs.com still
 * needs watching by hand.
 *
 * Finishing the loop is not the same thing as sending the newsletter. A run
 * where every single message was rejected is recorded as 'failed' with the
 * Gmail message that says why, never as 'sent' with a tick: the expert would
 * believe their audience heard from them and never look again.
 */
async function processNewsletter(nlRef, mailer, deadline, worker) {
  const nl = await acquireSendLease(nlRef, deadline, worker);
  if (!nl) return null;

  const counters = {
    delivered: nl.delivered || 0,
    bounced: nl.bounced || 0,
    failed: nl.failed || 0,
    processed: nl.processed || 0,
  };
  let cursor = nl.sendCursor || null;
  let lastError = null;
  let done = false;

  const fromHeader = fromHeaderFor(nl, mailer.senderEmail);
  const replyTo = await resolveReplyTo(nl, mailer.senderEmail);

  const writeProgress = (extra) => nlRef.update({
    ...counters,
    sendCursor: cursor,
    lastError: lastError ? String(lastError).slice(0, 500) : null,
    ...extra,
  });

  try {
    while (Date.now() < deadline) {
      let query = db.collection('subscribers')
        .where('expertId', '==', nl.expertId)
        .where('status', '==', 'active')
        .orderBy(FieldPath.documentId())
        .limit(NEWSLETTER_CHUNK_SIZE);
      if (cursor) query = query.startAfter(cursor);
      const snap = await query.get();
      if (snap.empty) { done = true; break; }

      let handledWholeChunk = true;
      for (const d of snap.docs) {
        if (Date.now() >= deadline) { handledWholeChunk = false; break; }
        const sub = { id: d.id, ...d.data() };

        if (!isPlausibleEmail(sub.email)) {
          // A malformed address is a certain bounce — marked without spending a
          // Gmail call (and a slice of the daily quota) proving it.
          counters.bounced++;
          await d.ref.update({ status: 'bounced', bouncedAt: new Date().toISOString() }).catch(() => {});
        } else {
          try {
            const unsubLink = unsubscribeUrl(sub.id);
            const ctx = renderContextFor(nl, sub, mailer.clientUrl, unsubLink);
            const raw = buildRawMessage({
              from: fromHeader,
              replyTo,
              to: sub.email,
              // Per recipient, not once: the subject may carry a {{first_name}},
              // and a non-ASCII name changes how it encodes.
              subject: buildNewsletterSubject(nl, sub),
              html: newsletterRenderer.renderNewsletterEmail(nl, ctx),
              text: newsletterRenderer.renderNewsletterText(nl, ctx),
              unsubLink,
            });
            await mailer.gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
            counters.delivered++;
          } catch (err) {
            const message = err?.message || String(err);
            lastError = message;
            console.error(`[newsletter] ${nlRef.id}: failed to send to ${sub.email}: ${message}`);
            if (isRejectedAddress(message)) {
              counters.bounced++;
              await d.ref.update({ status: 'bounced', bouncedAt: new Date().toISOString() }).catch(() => {});
            } else {
              counters.failed++;
            }
          }
          await sleep(NEWSLETTER_DELAY_BETWEEN_MS);
        }

        cursor = sub.id;
        counters.processed++;

        if (counters.processed % NEWSLETTER_BATCH_SIZE === 0) {
          await writeProgress({});
          await sleep(NEWSLETTER_BATCH_DELAY_MS);
        }
      }

      if (!handledWholeChunk) break;
      if (snap.size < NEWSLETTER_CHUNK_SIZE) { done = true; break; }
    }
  } catch (err) {
    // A Firestore or network failure, not a per-recipient one. The bookmark is
    // saved below and the next tick resumes from it; nothing is re-mailed.
    console.error(`[newsletter] ${nlRef.id}: worker stopped: ${err?.message || err}`);
    lastError = err?.message || String(err);
  }

  if (done) {
    const nothingDelivered = counters.delivered === 0;
    await writeProgress({
      status: nothingDelivered ? 'failed' : 'sent',
      sentAt: nothingDelivered ? null : new Date().toISOString(),
      sendLockUntil: null,
      lastError: nothingDelivered
        ? (lastError ? `Nothing was delivered — Gmail rejected every message: ${String(lastError).slice(0, 400)}` : 'Nothing was delivered. No subscriber could be reached.')
        : (lastError ? String(lastError).slice(0, 500) : null),
    }).catch((err) => console.error(`[newsletter] ${nlRef.id}: could not record the final report:`, err));
    console.log(`[newsletter] ${nlRef.id}: ${counters.delivered} delivered, ${counters.bounced} bounced, ${counters.failed} failed of ${counters.processed}`);
  } else {
    // Hand the rest to the next worker: release the lease, keep the bookmark.
    await writeProgress({ sendLockUntil: null })
      .catch((err) => console.error(`[newsletter] ${nlRef.id}: could not save progress:`, err));
    console.log(`[newsletter] ${nlRef.id}: paused at ${counters.processed} of ${nl.totalRecipients}, ${worker} out of time`);
  }

  return { ...counters, done, total: nl.totalRecipients || 0, lastError };
}

/** Shared by the two authenticated newsletter endpoints. */
async function authenticateNewsletterRequest(req, res) {
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) { res.status(401).json({ error: 'Missing Authorization token' }); return null; }
  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    return null;
  }
  // Same line as requestVerification: an admin looking around a borrowed
  // session must not be able to mail an expert's audience as that expert.
  if (decoded.impersonatedBy) {
    res.status(403).json({ error: 'A newsletter can only be sent by the account holder.' });
    return null;
  }
  const { newsletterId } = req.body || {};
  if (!newsletterId || typeof newsletterId !== 'string') {
    res.status(400).json({ error: 'newsletterId is required.' });
    return null;
  }
  const nlRef = db.collection('newsletters').doc(newsletterId);
  const nlDoc = await nlRef.get();
  if (!nlDoc.exists) { res.status(404).json({ error: 'Newsletter not found.' }); return null; }
  const nl = nlDoc.data();
  // Without this a doc ID — which the author's own browser has in plain sight
  // — would be enough to mail someone else's list under their name.
  if (nl.expertId !== decoded.uid) {
    res.status(403).json({ error: 'That newsletter belongs to another account.' });
    return null;
  }
  return { decoded, nlRef, nl };
}

const NEWSLETTER_SECRETS = ['GOOGLE_SERVICE_ACCOUNT_KEY', 'GMAIL_NEWSLETTER_SENDER', 'GMAIL_IMPERSONATE_USER', 'GOOGLE_IMPERSONATE_USER', 'CLIENT_URL'];

/**
 * sendNewsletter — starts mailing a saved newsletter to its author's active
 * subscribers, now.
 *
 * Headers:      Authorization: Bearer <Firebase ID token>
 * Request body: { newsletterId }
 * Response:     { done, delivered, bounced, failed, processed, total }
 *
 * Queues the doc and works through the list for up to ~45 seconds before
 * answering — long enough that a typical list is finished by the time the
 * dashboard hears back (`done: true`), short enough that nobody is staring at
 * a spinner for nine minutes. Whatever is left carries on under
 * dispatchNewsletters within the minute, and the live list shows it moving.
 *
 * A scheduled newsletter can be sent now; that cancels its schedule. A failed
 * one starts over from the top of the list.
 */
exports.sendNewsletter = onRequest(
  { secrets: NEWSLETTER_SECRETS, timeoutSeconds: 120, memory: '512MiB' },
  async (req, res) => {
    setCors(res, req);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    try {
      const auth = await authenticateNewsletterRequest(req, res);
      if (!auth) return undefined;
      const { nlRef, nl } = auth;

      if (nl.status === 'sent') return res.status(400).json({ error: 'This newsletter has already been sent.' });
      if (nl.status === 'queued' || nl.status === 'sending') {
        return res.status(409).json({ error: 'This newsletter is already being sent.' });
      }
      if (!newsletterIsSendable(nl)) {
        return res.status(400).json({ error: 'A subject and at least one section with something in it are required.' });
      }

      // Authorize BEFORE touching the doc — a credentials problem should leave
      // the draft editable rather than queued behind a broken mailer.
      let mailer;
      try {
        mailer = await newsletterMailer();
      } catch (err) {
        if (err instanceof NewsletterConfigError) return res.status(500).json({ error: err.message });
        throw err;
      }

      const total = await queueNewsletter(nlRef, nl);
      if (total === 0) {
        await nlRef.update({ status: 'draft' });
        return res.status(400).json({ error: 'You have no active subscribers yet.' });
      }

      const result = await processNewsletter(nlRef, mailer, Date.now() + NEWSLETTER_SYNC_BUDGET_MS, 'send-now');
      if (!result) {
        // The dispatcher beat us to the lease — it happens if the minute ticks
        // over between queueing and here. It has it; report that honestly.
        return res.status(200).json({ done: false, delivered: 0, bounced: 0, failed: 0, processed: 0, total });
      }

      if (result.done && result.delivered === 0) {
        // 502, and the underlying Gmail message verbatim: "Mail service not
        // enabled" or "unauthorized_client" tells whoever is looking exactly
        // which knob to turn, where "sending failed" would start a hunt.
        return res.status(502).json({
          error: result.lastError
            ? `Nothing was delivered — Gmail rejected every message: ${result.lastError}`
            : 'Nothing was delivered. No subscriber could be reached.',
          ...result,
        });
      }
      const { lastError, ...report } = result;
      return res.status(200).json(report);
    } catch (err) {
      console.error('[sendNewsletter] Error:', err);
      return res.status(500).json({ error: 'Could not start sending. Please try again.' });
    }
  },
);

/**
 * sendNewsletterTest — mails the saved draft to its author, subject prefixed
 * "[Test]". Same renderer, same headers, same sending mailbox as the real
 * thing; merge tags are filled with the author's own name. No List-Unsubscribe
 * (there is no subscriber row to unsubscribe) and nothing on the doc changes.
 *
 * Request body: { newsletterId }
 * Response:     { to }
 */
exports.sendNewsletterTest = onRequest(
  { secrets: NEWSLETTER_SECRETS, timeoutSeconds: 60 },
  async (req, res) => {
    setCors(res, req);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    try {
      const auth = await authenticateNewsletterRequest(req, res);
      if (!auth) return undefined;
      const { decoded, nl } = auth;

      if (!newsletterIsSendable(nl)) {
        return res.status(400).json({ error: 'Add a subject and some content before sending a test.' });
      }

      let mailer;
      try {
        mailer = await newsletterMailer();
      } catch (err) {
        if (err instanceof NewsletterConfigError) return res.status(500).json({ error: err.message });
        throw err;
      }

      const replyTo = await resolveReplyTo(nl, mailer.senderEmail);
      // The signed-in address first, then the profile's: a test has to reach a
      // mailbox the author can actually open.
      const to = isPlausibleEmail(decoded.email) ? decoded.email : replyTo;
      const me = { id: 'test', email: to, name: nl.expertName || '' };
      const ctx = renderContextFor(nl, me, mailer.clientUrl, `${functionsOrigin()}/unsubscribe?id=test`);

      const raw = buildRawMessage({
        from: fromHeaderFor(nl, mailer.senderEmail),
        replyTo,
        to,
        subject: `[Test] ${buildNewsletterSubject(nl, me)}`,
        html: newsletterRenderer.renderNewsletterEmail(nl, ctx),
        text: newsletterRenderer.renderNewsletterText(nl, ctx),
        unsubLink: null,
      });
      await mailer.gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
      return res.status(200).json({ to });
    } catch (err) {
      console.error('[sendNewsletterTest] Error:', err);
      return res.status(502).json({ error: `Gmail did not accept the test: ${err?.message || 'unknown error'}` });
    }
  },
);

/**
 * dispatchNewsletters — the newsletter clock. Every minute:
 *
 *   1. any 'scheduled' newsletter whose time has come is queued;
 *   2. anything 'queued' or left 'sending' by an earlier worker is carried on
 *      from its bookmark, one after another, until this tick's budget is spent.
 *
 * Sequential on purpose: Gmail's per-user quota belongs to one mailbox shared
 * by every expert, so two newsletters in parallel just split the same rate.
 * A tick that finds the mailer misconfigured records why on each waiting doc
 * (the dashboard shows it) and tries again next minute — a configuration
 * problem is fixed by fixing the configuration, not by failing the send.
 */
exports.dispatchNewsletters = onSchedule(
  {
    schedule: 'every 1 minutes',
    timeZone: 'UTC',
    timeoutSeconds: 540,
    memory: '512MiB',
    secrets: NEWSLETTER_SECRETS,
  },
  async () => {
    const deadline = Date.now() + NEWSLETTER_TICK_BUDGET_MS;

    const due = await db.collection('newsletters')
      .where('status', '==', 'scheduled')
      .where('scheduledFor', '<=', new Date().toISOString())
      .limit(50)
      .get();
    for (const d of due.docs) {
      try {
        const total = await queueNewsletter(d.ref, d.data());
        console.log(`[dispatchNewsletters] queued scheduled ${d.id} for ${total} recipients`);
      } catch (err) {
        console.error(`[dispatchNewsletters] could not queue ${d.id}:`, err);
      }
    }

    const pending = await db.collection('newsletters')
      .where('status', 'in', ['queued', 'sending'])
      .limit(25)
      .get();
    if (pending.empty) return;

    let mailer;
    try {
      mailer = await newsletterMailer();
    } catch (err) {
      const note = err instanceof NewsletterConfigError ? err.message : 'Newsletter sending is unavailable right now.';
      console.error('[dispatchNewsletters] mailer unavailable, %d waiting: %s', pending.size, err?.message || err);
      await Promise.all(pending.docs.map((d) => d.ref.update({ lastError: `Waiting: ${note}` }).catch(() => {})));
      return;
    }

    for (const d of pending.docs) {
      if (Date.now() >= deadline) break;
      try {
        await processNewsletter(d.ref, mailer, deadline, 'dispatcher');
      } catch (err) {
        console.error(`[dispatchNewsletters] ${d.id} threw:`, err);
      }
    }
  },
);

/**
 * unsubscribe — the opt-out target carried in every newsletter.
 *
 * Answers GET (a human clicking the footer link, which gets a page back) and
 * POST (Gmail/Yahoo's one-click button, RFC 8058, which gets 200 and no body).
 * Unauthenticated by design: nobody can be asked to log in to stop receiving
 * mail. The subscriber doc ID is the token — it's random, single-purpose, and
 * the worst a guessed one can do is unsubscribe someone.
 *
 * Idempotent, and deliberately quiet about whether the ID existed: an already-
 * unsubscribed or unknown link still shows the confirmation, because "that
 * didn't work" on an unsubscribe page is worse than useless.
 */
exports.unsubscribe = onRequest(async (req, res) => {
  const subscriberId = req.query.id || (req.body && req.body.id);

  if (req.method === 'POST') {
    // One-click. No page to render — the mail client only reads the status.
    if (subscriberId) {
      try {
        await db.collection('subscribers').doc(String(subscriberId))
          .update({ status: 'unsubscribed', unsubscribedAt: new Date().toISOString() });
      } catch (err) {
        console.error('[unsubscribe] One-click failed:', err);
      }
    }
    return res.status(200).send('');
  }

  const page = (heading, message) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} — mindGigs</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<div style="max-width:400px;margin:80px auto;padding:40px;background:#ffffff;border-radius:12px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
  <div style="font-size:22px;font-weight:700;color:#0F172A;">mind<span style="color:${NEWSLETTER_TEAL};">G</span>igs</div>
  <div style="height:1px;background:#e5e7eb;margin:20px 0;"></div>
  <p style="font-size:16px;color:#0F172A;font-weight:600;margin:0 0 8px;">${heading}</p>
  <p style="font-size:14px;color:#64748B;margin:0 0 24px;line-height:1.6;">${message}</p>
  <a href="https://mindgigs.com" style="display:inline-block;background:${NEWSLETTER_TEAL};color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">Visit mindGigs</a>
</div>
</body>
</html>`;

  res.set('Content-Type', 'text/html; charset=utf-8');

  if (!subscriberId) {
    return res.status(400).send(page(
      'That link is incomplete',
      'The unsubscribe link was missing its ID. Reply to the email and we\'ll take you off the list by hand.',
    ));
  }

  try {
    const ref = db.collection('subscribers').doc(String(subscriberId));
    const snap = await ref.get();
    if (snap.exists) {
      await ref.update({ status: 'unsubscribed', unsubscribedAt: new Date().toISOString() });
    }
    return res.status(200).send(page(
      "You've been unsubscribed",
      'You won\'t receive any more newsletter emails from this expert. You can resubscribe from their profile whenever you like.',
    ));
  } catch (err) {
    console.error('[unsubscribe] Error:', err);
    return res.status(500).send(page(
      'Something went wrong',
      'We couldn\'t process that just now. Please try the link again in a moment.',
    ));
  }
});

// ─── In-platform messaging: "you have a new message" email ─────────────────────
//
// Conversations live in conversations/{pairId} with messages under them (see
// src/services/messagingService.js). The app shows unread counts live; this is
// the nudge for someone who isn't in the app.
//
// One email per UNREAD RUN, not per message: once we've emailed the recipient
// about a conversation (notifiedAt) we stay quiet until they read it again
// (lastReadAt moves past notifiedAt). Checked in a transaction, so a burst of
// messages whose triggers run concurrently still produces a single email.
//
// The short wait before checking is what keeps a live back-and-forth quiet: if
// the recipient has the thread open, they've read the message (unread back to
// 0, lastReadAt bumped) long before the wait is over.
//
// Opt-out: users/{uid}.notificationPrefs.messages === false (Settings →
// Notifications). Best-effort like every other mail here — a failure is logged,
// never retried, and never affects the message itself.

const MESSAGE_EMAIL_DELAY_MS = 60 * 1000;

function escapeEmailHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

exports.notifyNewMessage = onDocumentCreated(
  {
    document: 'conversations/{conversationId}/messages/{messageId}',
    secrets: ['RESEND_API_KEY', 'CLIENT_URL'],
    timeoutSeconds: 120,
  },
  async (event) => {
    const msg = event.data?.data();
    if (!msg?.receiverId || !msg?.senderId) return;
    const { senderId, receiverId } = msg;

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.warn('[notifyNewMessage] RESEND_API_KEY not set — skipping');
      return;
    }

    const recipientSnap = await db.collection('users').doc(receiverId).get();
    const recipient = recipientSnap.exists ? recipientSnap.data() : null;
    if (!recipient?.email) return;
    if (recipient.notificationPrefs?.messages === false) return;

    await new Promise((resolve) => setTimeout(resolve, MESSAGE_EMAIL_DELAY_MS));

    const convoRef = db.collection('conversations').doc(event.params.conversationId);
    const millis = (ts) => (ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0);

    let convo = null;
    const shouldSend = await db.runTransaction(async (tx) => {
      const snap = await tx.get(convoRef);
      if (!snap.exists) return false;
      convo = snap.data();
      if (!((convo.unreadCount || {})[receiverId] > 0)) return false; // already read
      const lastRead = millis((convo.lastReadAt || {})[receiverId]);
      const lastNotified = millis((convo.notifiedAt || {})[receiverId]);
      if (lastNotified > lastRead) return false; // already emailed about this unread run
      tx.update(convoRef, { [`notifiedAt.${receiverId}`]: FieldValue.serverTimestamp() });
      return true;
    });
    if (!shouldSend) return;

    const senderName = (convo.participantDetails?.[senderId]?.name || '').trim() || 'Someone';
    const unread = convo.unreadCount[receiverId];
    const preview = String(msg.text || '').slice(0, 300) + (String(msg.text || '').length > 300 ? '…' : '');
    const clientUrl = (process.env.CLIENT_URL || 'https://mindgigs.com').replace(/\/+$/, '');
    const link = `${clientUrl}/?open=messages`;
    const firstName = (recipient.name || '').trim().split(/\s+/)[0];

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:28px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Messages</div>
    </div>
    <div style="padding:36px 40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">
        ${firstName ? `${escapeEmailHtml(firstName)}, you` : 'You'} have a new message from ${escapeEmailHtml(senderName)}
      </h1>
      ${unread > 1 ? `<p style="font-size:14px;color:#6b7280;margin:0 0 20px;">${unread} unread messages in this conversation.</p>` : '<div style="height:12px;"></div>'}
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-left:3px solid #1ab8a0;border-radius:8px;padding:16px 18px;margin-bottom:28px;font-size:14px;color:#374151;line-height:1.6;white-space:pre-wrap;">${escapeEmailHtml(preview)}</div>
      <a href="${link}" style="display:inline-block;background:#1ab8a0;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px;">Reply on mindGigs</a>
      <div style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:32px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">
          Replies to this email aren't delivered — answer on mindGigs instead.
          You can turn these emails off under Settings → Notifications.
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await resendSend(apiKey, {
        from: 'bookings@mindgigs.com',
        to: recipient.email,
        subject: `New message from ${senderName} on mindGigs`,
        html,
      });
      console.log(`[notifyNewMessage] Emailed ${receiverId} about ${event.params.conversationId}`);
    } catch (err) {
      console.error('[notifyNewMessage] Email failed:', err);
    }
  },
);

// ─── Avatar thumbnails ────────────────────────────────────────────────────────
/**
 * Why this exists
 * ===============
 * Experts upload avatars straight from a phone or a 1:1 crop tool, so the
 * stored file at `avatars/{uid}` is the full original — measured live at up to
 * ~800 KB (and some 3000×3000 / 4160×3120 camera frames). Those same faces
 * render as 56–160 px circles on the homepage fan, the experts directory, the
 * blog author card and the profile hero. One homepage view pulled **4.2 MB
 * across 23 avatars** — the single biggest thing on the page, ~18× the gzipped
 * JS/CSS. Firebase Storage does no resizing and no compression of its own.
 *
 * This generates a small square WebP once per avatar and records its URL on the
 * user doc as `imageThumb`; the public surfaces render `imageThumb || image`,
 * falling back to the original whenever a thumb hasn't been built yet (a brand
 * new upload in the second before this runs, or an avatar from before this
 * shipped and before the backfill). A 320 px WebP of a face is ~15–30 KB, so
 * the homepage drops from ~4.2 MB to a few hundred KB.
 *
 * 320 px, not 160: it has to stay crisp on a 2× display at the largest place an
 * avatar appears (the profile hero, ~150 px → 300 px of real pixels). One size
 * covers every use rather than carrying a matrix of sizes per avatar.
 *
 * Linking without guesswork
 * ==========================
 * The thumb is a DIFFERENT object from the original, with its own Firebase
 * download token, so its URL can't be derived from the stored original URL.
 * Rather than make callers fetch a download URL at render time (an extra
 * round-trip per face, racing the upload), the trigger writes the finished URL
 * onto the user doc. normalizeExpertDoc in src/App.jsx already spreads every
 * field through, so `expert.imageThumb` arrives on the public pages for free.
 *
 * Cache-busting
 * =============
 * The output path carries a short content hash — `thumbnails/avatars/{uid}-{h}.webp`
 * — so each new avatar yields a new object at a new URL. That makes the thumb
 * safely `immutable` for a year (a stable path would have to choose between a
 * long cache and ever showing the new face). Old hashes for the same uid are
 * deleted after the new one is saved, so stale thumbs don't accumulate.
 *
 * Re-trigger safety: the trigger only matches single-segment `avatars/{uid}`,
 * so the thumbnails it writes under `thumbnails/avatars/...` never fire it
 * again. The read rule for `thumbnails/**` lives in storage.rules.
 */
const AVATAR_THUMB_SIZE = 320;        // px, square (fit: cover)
const AVATAR_THUMB_QUALITY = 80;      // WebP quality
const AVATAR_THUMB_DIR = 'thumbnails/avatars';

function firebaseDownloadUrl(bucketName, objectPath, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}

/**
 * Resize the avatar original at `avatars/{uid}` into a square WebP thumb, store
 * it with a stable download token, delete any older thumb for the same uid, and
 * return the thumb's download URL. Returns null when there is no usable source
 * image (no avatar uploaded, or the bytes aren't a decodable image), so callers
 * can tell "nothing to do" from a thrown error.
 *
 * Shared by the onObjectFinalized trigger (new/changed avatars) and
 * adminBackfillThumbnails (the existing roster) so both produce identical output.
 */
async function buildAvatarThumb(bucket, uid) {
  const srcFile = bucket.file(`avatars/${uid}`);
  const [exists] = await srcFile.exists();
  if (!exists) return null;

  const [buf] = await srcFile.download();

  let out;
  try {
    out = await sharp(buf, { failOn: 'none' })
      .rotate()                        // bake in EXIF orientation before cropping
      // Face-aware crop: a plain 'centre' crop sliced the top of the head off
      // portrait avatars (the common "my photo is cut off at the top" report).
      // `attention` keeps the region with skin tones / highest detail — i.e. the
      // face — whether the subject sits high or centred in the frame.
      .resize(AVATAR_THUMB_SIZE, AVATAR_THUMB_SIZE, { fit: 'cover', position: sharp.strategy.attention })
      .webp({ quality: AVATAR_THUMB_QUALITY })
      .toBuffer();
  } catch (err) {
    console.error(`[thumbnails] sharp could not decode avatars/${uid}: ${err.message}`);
    return null;
  }

  const hash = crypto.createHash('sha1').update(out).digest('hex').slice(0, 12);
  const thumbPath = `${AVATAR_THUMB_DIR}/${uid}-${hash}.webp`;
  const token = crypto.randomUUID();

  await bucket.file(thumbPath).save(out, {
    resumable: false,
    contentType: 'image/webp',
    metadata: {
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });

  // Delete older thumbs for this uid (different hash). Best-effort: a leftover
  // object is only wasted storage, never a correctness problem.
  try {
    const [olds] = await bucket.getFiles({ prefix: `${AVATAR_THUMB_DIR}/${uid}-` });
    await Promise.all(
      olds
        .filter((f) => f.name !== thumbPath)
        .map((f) => f.delete().catch((e) => console.warn(`[thumbnails] stale delete ${f.name}: ${e.message}`))),
    );
  } catch (err) {
    console.warn(`[thumbnails] cleanup skipped for ${uid}: ${err.message}`);
  }

  return firebaseDownloadUrl(bucket.name, thumbPath, token);
}

/**
 * Fires on every Storage upload; acts only on avatar originals (`avatars/{uid}`,
 * a single path segment — not the `thumbnails/...` it writes, and not book or
 * product images). Builds the thumb and stamps `imageThumb` on the user doc.
 *
 * `generateBookCoverThumbnails` does watch users/{uid}, so this `imageThumb`
 * write does wake it — but with no stale cover it is a snapshot-only no-op, so
 * there is no meaningful cascade.
 */
exports.generateAvatarThumbnail = onObjectFinalized(
  // Storage triggers must run in the same region as the bucket. The default
  // bucket (mindgigs-62f27.firebasestorage.app) is in us-east1, which differs
  // from the us-central1 setGlobalOptions default, so pin it explicitly.
  { region: 'us-east1', memory: '1GiB', timeoutSeconds: 120, concurrency: 20 },
  async (event) => {
    const name = event.data?.name;
    const contentType = event.data?.contentType || '';
    if (!name) return;

    const m = name.match(/^avatars\/([^/]+)$/);
    if (!m) return; // not an avatar original

    if (contentType && !contentType.startsWith('image/')) {
      console.warn(`[thumbnails] skipping non-image avatar ${name} (${contentType})`);
      return;
    }

    const uid = m[1];
    const bucket = getStorage().bucket(event.data.bucket);
    try {
      const url = await buildAvatarThumb(bucket, uid);
      if (!url) return;
      await db.collection('users').doc(uid).set({ imageThumb: url }, { merge: true });
      console.log(`[thumbnails] avatar thumb ready for ${uid}`);
    } catch (err) {
      console.error(`[thumbnails] failed for ${name}:`, err);
    }
  },
);

/**
 * One-time (and re-runnable) backfill of avatar thumbnails for the existing
 * roster. Admin-only, POST, no body. Idempotent: a user that already has
 * `imageThumb` is skipped, so if this ever times out mid-run just POST it again
 * and it resumes where it left off. Pass `?force=1` to rebuild every thumb (for
 * a size or quality change). Users with no uploaded avatar are counted and
 * skipped, never written.
 *
 * Deliberately long-running and memory-heavy (each avatar is downloaded and
 * decoded), so it carries its own 1 GiB / 9-minute budget rather than the
 * defaults.
 */
exports.adminBackfillThumbnails = onRequest(
  { secrets: ['CLIENT_URL'], memory: '1GiB', timeoutSeconds: 540 },
  async (req, res) => {
    setCors(res, req);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const caller = await requireAdmin(req, res);
    if (!caller) return;

    const force = req.query.force === '1' || req.body?.force === true;
    const bucket = getStorage().bucket(BOOK_BUCKET);

    try {
      const snap = await db.collection('users').get();
      let scanned = 0, built = 0, skipped = 0, noAvatar = 0, failed = 0;

      for (const d of snap.docs) {
        scanned += 1;
        if (!force && d.data().imageThumb) { skipped += 1; continue; }
        try {
          const url = await buildAvatarThumb(bucket, d.id);
          if (!url) { noAvatar += 1; continue; }
          await d.ref.set({ imageThumb: url }, { merge: true });
          built += 1;
        } catch (err) {
          console.error(`[adminBackfillThumbnails] ${d.id}: ${err.message}`);
          failed += 1;
        }
      }

      return res.status(200).json({ success: true, scanned, built, skipped, noAvatar, failed });
    } catch (err) {
      console.error('[adminBackfillThumbnails] Error:', err);
      return res.status(500).json({ error: 'Backfill failed.' });
    }
  },
);

/* ──────────────────────────────────────────────────────────────────────────
 * Book-cover thumbnails
 *
 * Unlike avatars, a book is not its own document: each is an element of the
 * `booksList` array on `users/{uid}`, and a cover is linked only by its
 * `coverUrl` download URL (originals live at `books/{uid}/{ts}-{name}`). There
 * is therefore no Storage path that maps to one record, and a Storage-finalize
 * trigger would also race the array write that follows the upload. The reliable
 * hook is the user doc itself: reconcile the whole booksList whenever it
 * changes.
 *
 * Covers are portrait, so the thumb preserves aspect (fit: inside) inside a
 * 480×720 box rather than cropping to a square. Thumbs are content-hashed,
 * immutable-cached and written under `thumbnails/books/{uid}/` (public read is
 * already granted by the `thumbnails/{allPaths=**}` rule in storage.rules, so
 * no rules change is needed). Idempotency: each element carries a
 * `coverThumbSrc` / `backCoverThumbSrc` fingerprint = the exact source URL its
 * thumb was built from, so a reconcile that changes nothing writes nothing and
 * the function's own write does not loop.
 * ────────────────────────────────────────────────────────────────────────── */
const BOOK_THUMB_W = 480;             // px, max width  (portrait cover, fit: inside)
const BOOK_THUMB_H = 720;             // px, max height
const BOOK_THUMB_QUALITY = 80;        // WebP quality
const BOOK_THUMB_DIR = 'thumbnails/books';

/** The Storage object path encoded in a Firebase download URL, or null. */
function storagePathFromDownloadUrl(url) {
  const m = /\/o\/([^?]+)/.exec(typeof url === 'string' ? url : '');
  try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
}

/**
 * Build one cover thumb and return its download URL. Returns null for a source
 * that isn't a cover we own (an external URL, or no such object in this bucket)
 * or an undecodable image — all permanent "nothing to do" outcomes the caller
 * can mark as processed. Throws only on a transient download failure, so the
 * caller can leave it unmarked and let the next write retry.
 *
 * The `books/${uid}/` prefix check is also the guard that stops this from
 * fetching an arbitrary URL a user might have put in `coverUrl`.
 */
async function buildBookCoverThumb(bucket, uid, srcUrl) {
  const path = storagePathFromDownloadUrl(srcUrl);
  if (!path || !path.startsWith(`books/${uid}/`)) return null; // not an own-bucket cover
  const srcFile = bucket.file(path);
  const [exists] = await srcFile.exists();
  if (!exists) return null;

  const [buf] = await srcFile.download();

  let out;
  try {
    out = await sharp(buf, { failOn: 'none' })
      .rotate()
      .resize(BOOK_THUMB_W, BOOK_THUMB_H, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: BOOK_THUMB_QUALITY })
      .toBuffer();
  } catch (err) {
    console.error(`[bookThumb] sharp could not decode ${path}: ${err.message}`);
    return null; // undecodable = permanent
  }

  const hash = crypto.createHash('sha1').update(out).digest('hex').slice(0, 12);
  const thumbPath = `${BOOK_THUMB_DIR}/${uid}/${hash}.webp`;
  const token = crypto.randomUUID();
  await bucket.file(thumbPath).save(out, {
    resumable: false,
    contentType: 'image/webp',
    metadata: {
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return firebaseDownloadUrl(bucket.name, thumbPath, token);
}

/**
 * Reconcile every cover in a booksList against its thumbs. Returns the possibly
 * rebuilt list and whether anything changed; never writes Firestore itself, so
 * it is shared verbatim by the user-doc trigger and the backfill. Does the
 * heavy image work (download + resize + upload) and, when something changed,
 * best-effort deletes thumbs under this uid that no element references anymore.
 */
async function reconcileBookThumbs(bucket, uid, booksList) {
  if (!Array.isArray(booksList) || booksList.length === 0) return { list: booksList, changed: false };

  let changed = false;
  const next = [];
  for (const b of booksList) {
    const book = { ...b };
    for (const [srcKey, thumbKey] of [['coverUrl', 'coverThumb'], ['backCoverUrl', 'backCoverThumb']]) {
      const src = book[srcKey];
      const markKey = `${thumbKey}Src`;
      if (!src) {
        // Source removed: clear any stale thumb bookkeeping so it isn't rendered.
        if (book[thumbKey] || book[markKey]) { delete book[thumbKey]; delete book[markKey]; changed = true; }
        continue;
      }
      if (book[markKey] === src) continue; // thumb already built from this exact source
      try {
        const url = await buildBookCoverThumb(bucket, uid, src);
        book[markKey] = src;               // mark processed (covers the permanent outcomes)
        if (url) book[thumbKey] = url; else delete book[thumbKey];
        changed = true;
      } catch (err) {
        // Transient (download/IO): leave unmarked so the next write retries it.
        console.error(`[bookThumb] transient for ${uid} ${srcKey}: ${err.message}`);
      }
    }
    next.push(book);
  }

  if (!changed) return { list: booksList, changed: false };

  try {
    const keep = new Set();
    for (const b of next) {
      for (const u of [b.coverThumb, b.backCoverThumb]) {
        const p = storagePathFromDownloadUrl(u);
        if (p) keep.add(p);
      }
    }
    const [olds] = await bucket.getFiles({ prefix: `${BOOK_THUMB_DIR}/${uid}/` });
    await Promise.all(
      olds.filter((f) => !keep.has(f.name))
        .map((f) => f.delete().catch((e) => console.warn(`[bookThumb] stale delete ${f.name}: ${e.message}`))),
    );
  } catch (err) {
    console.warn(`[bookThumb] cleanup skipped for ${uid}: ${err.message}`);
  }

  return { list: next, changed: true };
}

/**
 * Fires on every users/{uid} write and keeps book-cover thumbs in step. Most
 * invocations are no-ops — the avatar function's `imageThumb` write, rating
 * recomputes and ordinary profile edits all land here, but with no stale cover
 * they decide entirely from the event snapshot, change nothing and return. When
 * it does rebuild a thumb it writes `booksList` back, which re-fires it once;
 * the second pass finds every `*ThumbSrc` current and stops. Only the `booksList`
 * field is written, so it never clobbers a concurrent edit to another field.
 */
exports.generateBookCoverThumbnails = onDocumentWritten(
  { document: 'users/{uid}', memory: '1GiB', timeoutSeconds: 300 },
  async (event) => {
    const after = event.data?.after?.data();
    if (!after || !Array.isArray(after.booksList) || after.booksList.length === 0) return;
    const uid = event.params.uid;
    const bucket = getStorage().bucket(BOOK_BUCKET);
    try {
      const { list, changed } = await reconcileBookThumbs(bucket, uid, after.booksList);
      if (changed) {
        await db.collection('users').doc(uid).update({ booksList: list });
        console.log(`[bookThumb] updated covers for ${uid}`);
      }
    } catch (err) {
      console.error(`[bookThumb] failed for ${uid}:`, err);
    }
  },
);

/**
 * One-time (and re-runnable) backfill of book-cover thumbnails for the existing
 * roster. Admin-only, POST, no body. Idempotent: reconcileBookThumbs skips
 * covers whose `*ThumbSrc` is already current, so a mid-run timeout just means
 * POST it again. 1 GiB / 9 min, since each cover is downloaded and decoded.
 */
exports.adminBackfillBookThumbnails = onRequest(
  { secrets: ['CLIENT_URL'], memory: '1GiB', timeoutSeconds: 540 },
  async (req, res) => {
    setCors(res, req);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const caller = await requireAdmin(req, res);
    if (!caller) return;

    const bucket = getStorage().bucket(BOOK_BUCKET);
    try {
      const snap = await db.collection('users').get();
      let scanned = 0, updated = 0, skipped = 0, failed = 0;

      for (const d of snap.docs) {
        scanned += 1;
        const booksList = d.data().booksList;
        if (!Array.isArray(booksList) || booksList.length === 0) { skipped += 1; continue; }
        try {
          const { list, changed } = await reconcileBookThumbs(bucket, d.id, booksList);
          if (changed) { await d.ref.update({ booksList: list }); updated += 1; }
          else skipped += 1;
        } catch (err) {
          console.error(`[adminBackfillBookThumbnails] ${d.id}: ${err.message}`);
          failed += 1;
        }
      }

      return res.status(200).json({ success: true, scanned, updated, skipped, failed });
    } catch (err) {
      console.error('[adminBackfillBookThumbnails] Error:', err);
      return res.status(500).json({ error: 'Backfill failed.' });
    }
  },
);

/**
 * MindGigs – Backfill missing Google Meet links
 * =============================================
 * Repairs bookings that were confirmed while `createGoogleMeetSession` was
 * failing, and so carry `meetingUrl: null`.
 *
 * The outage this was written for: `GOOGLE_IMPERSONATE_USER` was read by BOTH
 * the calendar integration and `sendNewsletter`. The newsletter work pointed it
 * at `newsletter@mindgigs.com`, which is not in the Workspace domain the
 * calendar Domain-Wide Delegation grant covers, so every `events.insert` came
 * back 404 `Not Found`. Bookings from 25–29 Aug 2026 confirmed with no meeting.
 * Fixed by splitting the secret into `CALENDAR_IMPERSONATE_USER` and
 * `GMAIL_IMPERSONATE_USER` — see docs-vault/createGoogleMeetSession.md.
 *
 * Nothing self-heals: Meet creation only ever runs inside `stripeWebhook` and
 * `confirmFreeBooking`, at the moment money moves. There is no retry path, so a
 * booking that missed its link stays broken until something like this runs.
 *
 * WHAT IT TOUCHES
 *   Bookings where ALL of:
 *     • `meetingUrl` is missing/empty
 *     • `status` === 'confirmed'
 *     • `paymentStatus` is 'paid' or 'free'  (an unpaid booking has no session
 *       to attend, and creating a room for one would be a lie)
 *     • the session is in the FUTURE  (--include-past to override; a link for
 *       a session that already happened helps nobody and mails noise)
 *
 * WHAT IT WRITES
 *   `meetingUrl`, `meetingPlatform`, `calendarEventId`, `calendarLink` — the
 *   same four fields `createGoogleMeetSession` returns, so a repaired booking
 *   is indistinguishable from one that worked first time.
 *
 * Usage:
 *   SA=<file> IMP=<file> CAL=<file> node scripts/backfillMeetingLinks.mjs
 *       → report only. Writes nothing, sends nothing. Run this first.
 *
 *   ... node scripts/backfillMeetingLinks.mjs --apply
 *       → creates the calendar events + Meet links and updates the bookings.
 *
 *   ... RESEND=<file> node scripts/backfillMeetingLinks.mjs --apply --send-emails
 *       → also mails both parties the link. Separate flag on purpose: writing a
 *         field is reversible, mailing a client is not.
 *
 *   --include-past   also repair sessions whose start time has passed
 *   --limit=N        stop after N bookings (default 50)
 *
 * The SA/IMP/CAL/RESEND env vars are PATHS to files holding each secret, so no
 * credential is ever passed on a command line or printed. Fetch them with:
 *   firebase functions:secrets:access CALENDAR_IMPERSONATE_USER > /tmp/imp.txt
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
// googleapis and resend live only under functions/, so anchor requires there.
const requireFromFunctions = createRequire(resolve(here, '../functions/package.json'));
const { google } = requireFromFunctions('googleapis');
const { Resend } = requireFromFunctions('resend');
const { initializeApp, cert } = requireFromFunctions('firebase-admin/app');
const { getFirestore } = requireFromFunctions('firebase-admin/firestore');

const APPLY = process.argv.includes('--apply');
const SEND_EMAILS = process.argv.includes('--send-emails');
const INCLUDE_PAST = process.argv.includes('--include-past');
const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) || '').split('=')[1]) || 50;

const readSecret = (envName, what, required = true) => {
  const path = process.env[envName];
  if (!path) {
    if (!required) return null;
    console.error(`Set ${envName} to the file holding the ${what}.`);
    process.exit(1);
  }
  try { return readFileSync(path, 'utf8').trim(); }
  catch (e) { console.error(`Could not read ${what} from ${path}: ${e.message}`); process.exit(1); }
};

/* ── timezone helpers, copied from functions/index.js ──────────────────────
   Copied rather than imported because functions/index.js registers Cloud
   Functions on import. If the originals change, change these too — a booking
   whose start instant is computed differently here than there would get an
   event at the wrong time, which is worse than no event. */
function tzOffsetMs(utcMs, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const m = {};
  for (const p of parts) m[p.type] = p.value;
  const hour = m.hour === '24' ? 0 : Number(m.hour);
  const asIfUtc = Date.UTC(Number(m.year), Number(m.month) - 1, Number(m.day), hour, Number(m.minute), Number(m.second));
  return asIfUtc - utcMs;
}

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

function safeZone(timeZone) {
  try { new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0)); return timeZone; }
  catch { return 'UTC'; }
}

const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

function parseDurationMinutes(value, fallback = 60) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const n = parseInt(String(value ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function startInstant(booking) {
  const zone = safeZone(booking.timezone || 'UTC');
  if (isIsoDate(booking.date)) return zonedWallClockToUtc(booking.date, booking.time, zone);
  const parsed = new Date(`${booking.date}, ${new Date().getFullYear()} ${booking.time}`);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatWhen(booking, instant) {
  const zone = safeZone(booking.expertTimezone || booking.timezone || 'UTC');
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  }).format(instant);
  const renderTime = (z) => new Intl.DateTimeFormat('en-US', {
    timeZone: z, hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  }).format(instant);
  const clientZone = booking.clientTimezone ? safeZone(booking.clientTimezone) : null;
  const showBoth = !!clientZone && clientZone !== zone && renderTime(clientZone) !== renderTime(zone);
  return { date, time: showBoth ? `${renderTime(zone)} / ${renderTime(clientZone)}` : renderTime(zone) };
}

/* ── main ─────────────────────────────────────────────────────────────────── */
const rawKey = readSecret('SA', 'calendar service account key');
const impersonate = readSecret('IMP', 'calendar impersonation user');
const calendarId = readSecret('CAL', 'calendar id');
const resendKey = SEND_EMAILS ? readSecret('RESEND', 'Resend API key') : null;

let credentials;
try { credentials = JSON.parse(rawKey); }
catch (e) {
  console.error(`Service account key is not valid JSON (${rawKey.length} bytes): ${e.message}`);
  console.error('The --data-file gotcha: functions:secrets:set reads ONE line.');
  process.exit(1);
}

const require2 = createRequire(import.meta.url);
initializeApp({ credential: cert(require2('./serviceAccountKey.json')) });
const db = getFirestore();

const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: ['https://www.googleapis.com/auth/calendar'],
  clientOptions: { subject: impersonate },
});
const calendar = google.calendar({ version: 'v3', auth: await auth.getClient() });

console.log(`mode          : ${APPLY ? 'APPLY' : 'REPORT ONLY'}${SEND_EMAILS ? ' + SEND EMAILS' : ''}`);
console.log(`impersonating : ${impersonate}`);
console.log(`calendar      : ${calendarId}`);
console.log(`scope         : ${INCLUDE_PAST ? 'all' : 'future sessions only'}, limit ${LIMIT}\n`);

// Fail fast on a calendar we can't reach, rather than once per booking.
try {
  const got = await calendar.calendars.get({ calendarId });
  console.log(`calendar reachable: "${got.data.summary}"\n`);
} catch (err) {
  console.error(`Cannot reach the calendar: ${err.message}`);
  console.error('Fix the config before backfilling — see docs-vault/createGoogleMeetSession.md.');
  process.exit(1);
}

const snap = await db.collection('bookings').where('status', '==', 'confirmed').get();
const now = Date.now();
const candidates = [];

for (const doc of snap.docs) {
  const b = doc.data();
  if (b.meetingUrl) continue;
  if (!['paid', 'free'].includes(b.paymentStatus)) continue;
  if (!b.date || !b.time) continue;
  const instant = startInstant(b);
  if (!instant) { console.warn(`skip ${doc.id}: unparseable date/time "${b.date}" / "${b.time}"`); continue; }
  if (!INCLUDE_PAST && instant.getTime() < now) continue;
  candidates.push({ id: doc.id, b, instant });
}

candidates.sort((x, y) => x.instant - y.instant);
const work = candidates.slice(0, LIMIT);

if (!work.length) {
  console.log('Nothing to repair. Every confirmed, paid/free booking in scope already has a meeting link.');
  process.exit(0);
}

console.log(`${candidates.length} booking(s) need a link${candidates.length > work.length ? `, showing ${work.length}` : ''}:\n`);
for (const { id, b, instant } of work) {
  const { date, time } = formatWhen(b, instant);
  console.log(`  ${id}  ${date} ${time}`);
  console.log(`      ${b.sessionTitle || 'Session'} — ${b.expertName || '?'} / ${b.clientEmail || 'no client email'} [${b.paymentStatus}]`);
}

if (!APPLY) {
  console.log('\nReport only. Re-run with --apply to create the links.');
  console.log('Add --send-emails (and RESEND=<file>) to mail both parties as well.');
  process.exit(0);
}

const resend = resendKey ? new Resend(resendKey) : null;
let repaired = 0, failed = 0, mailed = 0;

for (const { id, b, instant } of work) {
  const duration = parseDurationMinutes(b.sessionDuration);
  const end = new Date(instant.getTime() + duration * 60 * 1000);
  const attendees = [{ email: b.clientEmail }, { email: b.expertEmail }].filter((a) => a.email);

  let meetingUrl = null, eventId = null, htmlLink = null, conferenceStatus = 'none';
  try {
    const event = await calendar.events.insert({
      calendarId,
      conferenceDataVersion: 1,
      // Same as the live path: attendees are on the event so it lands on their
      // calendars, but Google does NOT mail its own invitation — our email is
      // the one that goes out, from bookings@mindgigs.com.
      sendUpdates: 'none',
      requestBody: {
        summary: `mindGigs: ${b.sessionTitle || 'Expert Session'}`,
        description: `Session with ${b.expertName || 'Expert'}\nBooked on mindGigs\nBooking ID: ${id}`,
        start: { dateTime: instant.toISOString(), timeZone: 'UTC' },
        end: { dateTime: end.toISOString(), timeZone: 'UTC' },
        attendees,
        conferenceData: {
          createRequest: {
            requestId: `mg-backfill-${id}-${Date.now()}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      },
    });
    eventId = event.data.id || null;
    htmlLink = event.data.htmlLink || null;
    conferenceStatus = event.data.conferenceData?.createRequest?.status?.statusCode || 'none';
    meetingUrl = event.data.conferenceData?.entryPoints
      ?.find((e) => e.entryPointType === 'video')?.uri || null;
  } catch (err) {
    console.error(`FAIL ${id}: events.insert -> ${err.message}`);
    failed += 1;
    continue;
  }

  if (!meetingUrl) {
    // The event exists but carries no conference. Leaving the booking's fields
    // untouched keeps it in this script's candidate set, so a later run retries
    // it — better than stamping a half-repaired booking that looks done.
    console.error(`FAIL ${id}: event ${eventId} created but Google returned no Meet link `
      + `(conference status: ${conferenceStatus}). Booking left untouched; delete the stray event.`);
    failed += 1;
    continue;
  }

  await db.collection('bookings').doc(id).update({
    meetingUrl,
    meetingPlatform: 'google-meet',
    calendarEventId: eventId,
    calendarLink: htmlLink,
  });
  repaired += 1;
  console.log(`OK   ${id}  ${meetingUrl}`);

  if (!resend) continue;

  const { date, time } = formatWhen(b, instant);
  const rows = (pairs) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
${pairs.filter((r) => r.value).map(({ label, value }, i, arr) => {
    const divider = i < arr.length - 1 ? 'border-bottom:1px solid #e5e7eb;' : '';
    return `<tr><td style="font-size:13px;color:#6b7280;padding:10px 12px 10px 0;${divider}white-space:nowrap;vertical-align:top;">${label}:</td>`
      + `<td align="right" style="font-size:13px;font-weight:600;color:#111827;padding:10px 0;${divider}text-align:right;vertical-align:top;">${value}</td></tr>`;
  }).join('\n')}
</table>`;

  // A purpose-built follow-up, NOT a replay of the original confirmation. The
  // client already has one of those; what they are missing is the link, and
  // saying so plainly beats a second identical email they have to diff.
  const body = (heading, pairs) => `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1ab8a0;padding:32px 40px;">
      <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">mindGigs</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Expert Sessions</div>
    </div>
    <div style="padding:40px;">
      <h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 8px;">${heading}</h1>
      <p style="font-size:14px;color:#6b7280;margin:0 0 32px;">Your earlier confirmation went out without a join link. Here it is — the session itself is unchanged.</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin-bottom:32px;">${rows(pairs)}</div>
      <div style="text-align:center;margin-bottom:16px;">
        <a href="${meetingUrl}" style="display:inline-block;background:#1ab8a0;color:#ffffff;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;text-decoration:none;">Join on Google Meet</a>
      </div>
      <p style="text-align:center;font-size:12px;color:#9ca3af;margin:0 0 32px;">Join from this link, your calendar invite, or your mindGigs dashboard</p>
      <div style="border-top:1px solid #e5e7eb;padding-top:24px;">
        <p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.6;">Questions? <a href="mailto:support@mindgigs.com" style="color:#1ab8a0;">support@mindgigs.com</a></p>
      </div>
    </div>
  </div>
</body></html>`;

  const mail = async (to, subject, html) => {
    if (!to) return;
    const { error } = await resend.emails.send({ from: 'bookings@mindgigs.com', to, subject, html });
    if (error) console.error(`     mail FAILED ${to}: ${JSON.stringify(error)}`);
    else { mailed += 1; console.log(`     mailed ${to}`); }
  };

  const label = `${b.sessionTitle || 'your session'} — ${date}`;
  await mail(b.clientEmail, `Your Google Meet link: ${label}`,
    body('Your meeting link is ready', [
      { label: 'Expert', value: b.expertName }, { label: 'Session', value: b.sessionTitle },
      { label: 'Date', value: date }, { label: 'Time', value: time },
    ]));
  await mail(b.expertEmail, `Google Meet link: ${label}`,
    body('Your meeting link is ready', [
      { label: 'Client', value: b.clientName }, { label: 'Session', value: b.sessionTitle },
      { label: 'Date', value: date }, { label: 'Time', value: time },
    ]));
}

console.log(`\nrepaired ${repaired}, failed ${failed}${resend ? `, emails sent ${mailed}` : ''}`);
process.exit(failed ? 1 : 0);

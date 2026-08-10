/**
 * Timezone conversion tests.
 *
 *   npm run test:timezone
 *
 * The platform stores a booking as the EXPERT's wall clock plus the zone those
 * strings are written in, and converts to the viewer's zone at display time.
 * Every one of these is a case where the naive
 * `new Date("2026-08-15T10:00:00")` approach silently gives the wrong answer,
 * because that parses as the VIEWER's zone rather than the expert's.
 *
 * The algorithm mirrors zonedWallClockToUtc in functions/index.js on purpose —
 * if these two ever disagree, a calendar invite lands at a different time than
 * the slot the client picked.
 */
import { convertTimezone, zonedWallClockToUtc, getTimezoneLabel, sameZone, describeBookingTime } from '../src/utils/timezone';
let pass=0, fail=0;
const eq=(n,g,w)=>{ if(JSON.stringify(g)===JSON.stringify(w)){pass++;return;} fail++; console.log(`FAIL ${n}\n  got ${JSON.stringify(g)}\n  want ${JSON.stringify(w)}`); };

// The exact scenario in the report: Karachi 10:00 seen from London (BST, +1).
const uk = convertTimezone('2026-08-15','10:00','Asia/Karachi','Europe/London');
eq('Karachi 10:00 -> London', [uk.date, uk.time], ['2026-08-15','06:00']);

// And the reverse must round-trip.
const back = convertTimezone(uk.date, uk.time, 'Europe/London', 'Asia/Karachi');
eq('round trip back to Karachi', [back.date, back.time], ['2026-08-15','10:00']);

// Real UTC instant: 10:00 PKT = 05:00Z
eq('UTC instant', zonedWallClockToUtc('2026-08-15','10:00','Asia/Karachi').toISOString(), '2026-08-15T05:00:00.000Z');

// Day rollover backwards — 09:00 Karachi is the previous evening in LA.
const la = convertTimezone('2026-08-15','09:00','Asia/Karachi','America/Los_Angeles');
eq('Karachi 09:00 -> LA (prev day)', [la.date, la.time], ['2026-08-14','21:00']);

// Day rollover forwards — 23:00 New York is next day in Karachi.
const kh = convertTimezone('2026-08-15','23:00','America/New_York','Asia/Karachi');
eq('NY 23:00 -> Karachi (next day)', [kh.date, kh.time], ['2026-08-16','08:00']);

// DST: London is +1 in August, +0 in January. Same wall clock, different offset.
eq('London summer offset', zonedWallClockToUtc('2026-08-15','12:00','Europe/London').toISOString(), '2026-08-15T11:00:00.000Z');
eq('London winter offset', zonedWallClockToUtc('2026-01-15','12:00','Europe/London').toISOString(), '2026-01-15T12:00:00.000Z');

// A slot inside the US spring-forward gap (02:30 doesn't exist on 2026-03-08).
const gap = zonedWallClockToUtc('2026-03-08','02:30','America/New_York');
eq('spring-forward gap resolves to a real instant', Number.isFinite(gap.getTime()), true);

// Half-hour and 45-minute zones.
eq('Kolkata +5:30', zonedWallClockToUtc('2026-08-15','10:00','Asia/Kolkata').toISOString(), '2026-08-15T04:30:00.000Z');
eq('Kathmandu +5:45', zonedWallClockToUtc('2026-08-15','10:00','Asia/Kathmandu').toISOString(), '2026-08-15T04:15:00.000Z');

// Same zone in, same wall clock out.
const same = convertTimezone('2026-08-15','10:00','Asia/Karachi','Asia/Karachi');
eq('identity', [same.date, same.time], ['2026-08-15','10:00']);

eq('sameZone identical', sameZone('Europe/London','Europe/London'), true);
eq('sameZone differs over DST', sameZone('Europe/London','Africa/Abidjan'), false);
eq('bad zone falls back to UTC', zonedWallClockToUtc('2026-08-15','10:00','Not/AZone').toISOString(), '2026-08-15T10:00:00.000Z');
eq('unparseable input', convertTimezone('','','Asia/Karachi','Europe/London'), null);

// describeBookingTime: the dashboards' entry point.
const b = describeBookingTime({ date:'2026-08-15', time:'10:00', timezone:'Asia/Karachi' }, 'Europe/London');
eq('describe converts', [b.converted, b.date, b.time], [true,'2026-08-15','06:00']);
eq('describe knows zones differ', b.matchesSource, false);
// Legacy row: freeform date, no zone — must NOT invent a time.
const legacy = describeBookingTime({ date:'Jul 15', time:'10:00 AM' }, 'Europe/London');
eq('legacy left alone', [legacy.converted, legacy.date, legacy.time], [false,'Jul 15','10:00 AM']);

console.log(`\n${pass} passed, ${fail} failed`);
console.log('labels:', getTimezoneLabel('Asia/Karachi'), '/', getTimezoneLabel('Europe/London'), '/', getTimezoneLabel('America/New_York'));
process.exit(fail?1:0);

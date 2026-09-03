import React, { useMemo, useState } from 'react';
import { ArrowLeft, Send, CalendarClock, Loader2, Mail, Users, Reply, Monitor, Smartphone } from 'lucide-react';
import { TimezoneSelect } from '../../../../common/TimezoneSelect';
import { zonedWallClockToUtc, utcToZonedWallClock, getUserTimezone, safeZone } from '../../../../../utils/timezone';
import { EmailFrame, InboxRow } from './EmailPreview';

/**
 * Review — the step between writing and sending, Kit's "Review & send".
 *
 * Left: who it goes to and how it will read in the inbox, then the one
 * decision — now, or at a time. Right: the email itself, rendered by the
 * function that will mail it. Nothing here edits the document; the way back
 * to that is the button at the top.
 *
 * Times are chosen as wall-clock in a zone and converted with the same
 * helper the booking flow uses, so "9:00 AM Lisbon" cannot drift by the
 * viewer's offset on the way to the server (see utils/timezone.js).
 */

/** A sensible first suggestion: tomorrow at 9:00 in the chosen zone. */
function defaultSlot(timeZone) {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const { date } = utcToZonedWallClock(tomorrow, timeZone);
  return { date, time: '09:00' };
}

export function ReviewStep({
  draft, expert, recipients, scheduled, onBack, onSendNow, onSchedule, onSendTest, busy,
}) {
  const [mode, setMode] = useState(scheduled?.scheduledFor ? 'schedule' : 'now');
  const [timeZone, setTimeZone] = useState(() => safeZone(scheduled?.scheduledTimezone || getUserTimezone()));
  const [slot, setSlot] = useState(() => {
    if (scheduled?.scheduledFor) {
      const at = new Date(scheduled.scheduledFor);
      if (Number.isFinite(at.getTime())) return utcToZonedWallClock(at, safeZone(scheduled.scheduledTimezone || getUserTimezone()));
    }
    return defaultSlot(safeZone(scheduled?.scheduledTimezone || getUserTimezone()));
  });
  const [device, setDevice] = useState('desktop');

  const instant = useMemo(() => zonedWallClockToUtc(slot.date, slot.time, timeZone), [slot, timeZone]);
  const tooSoon = !instant || instant.getTime() < Date.now() + 60 * 1000;

  // What that instant is on the expert's own clock, when they picked another zone.
  const localNote = useMemo(() => {
    const mine = getUserTimezone();
    if (!instant || mine === timeZone) return null;
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: mine, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(instant);
    } catch (err) { return null; }
  }, [instant, timeZone]);

  const previewDoc = { ...draft, expertName: expert?.name || '', expertHandle: expert?.handle || '', expertImage: expert?.image || null, expertHeadline: expert?.headline || null };

  return (
    <div className="nlr">
      <div className="nlr-top">
        <button type="button" className="btn btn-gh btn-sm" onClick={onBack} disabled={busy} style={{ display: 'inline-flex', gap: 6 }}>
          <ArrowLeft size={15} /> Back to editing
        </button>
        <button type="button" className="btn btn-gh btn-sm" onClick={onSendTest} disabled={busy} style={{ display: 'inline-flex', gap: 6 }}>
          <Mail size={14} /> Send me a test
        </button>
      </div>

      <div className="nlr-grid">
        <div className="nlr-left">
          <div className="card nlr-card">
            <h3 className="nlr-h">Summary</h3>
            <dl className="nlr-dl">
              <dt><Users size={13} /> To</dt>
              <dd><strong>{recipients}</strong> active subscriber{recipients === 1 ? '' : 's'}</dd>
              <dt><Mail size={13} /> From</dt>
              <dd>{expert?.name} via mindGigs <span className="nlr-dim">&lt;newsletter@mindgigs.com&gt;</span></dd>
              <dt><Reply size={13} /> Replies to</dt>
              <dd>{expert?.email}</dd>
            </dl>
            <InboxRow newsletter={draft} expert={expert} />
          </div>

          <div className="card nlr-card">
            <h3 className="nlr-h">When</h3>
            <label className={`nlr-choice${mode === 'now' ? ' is-on' : ''}`}>
              <input type="radio" name="nl-when" checked={mode === 'now'} onChange={() => setMode('now')} />
              <span>
                <strong>Send now</strong>
                <small>Starts within seconds. Large lists keep sending in the background.</small>
              </span>
            </label>
            <label className={`nlr-choice${mode === 'schedule' ? ' is-on' : ''}`}>
              <input type="radio" name="nl-when" checked={mode === 'schedule'} onChange={() => setMode('schedule')} />
              <span>
                <strong>Schedule for later</strong>
                <small>Pick a date and time. You can edit or unschedule it until then.</small>
              </span>
            </label>

            {mode === 'schedule' && (
              <div className="nlr-when">
                <div className="nlr-when-row">
                  <div>
                    <label className="nlc-label" htmlFor="nl-date">Date</label>
                    <input id="nl-date" type="date" className="nlc-input" value={slot.date} min={utcToZonedWallClock(new Date(), timeZone).date} onChange={(e) => setSlot({ ...slot, date: e.target.value })} />
                  </div>
                  <div>
                    <label className="nlc-label" htmlFor="nl-time">Time</label>
                    <input id="nl-time" type="time" className="nlc-input" value={slot.time} step={300} onChange={(e) => setSlot({ ...slot, time: e.target.value })} />
                  </div>
                </div>
                <label className="nlc-label" htmlFor="nl-tz">Timezone</label>
                <TimezoneSelect id="nl-tz" value={timeZone} onChange={setTimeZone} />
                <div className="nlc-hint" style={{ marginTop: 8 }}>
                  {tooSoon
                    ? 'Pick a time at least a minute from now.'
                    : localNote ? `That's ${localNote} on your clock.` : 'Goes out within a minute of that time.'}
                </div>
              </div>
            )}
          </div>

          <div className="nlr-cta">
            {mode === 'now' ? (
              <button type="button" className="btn btn-gr" onClick={onSendNow} disabled={busy || recipients === 0} style={{ display: 'inline-flex', gap: 8 }}>
                {busy ? <Loader2 size={16} className="nlb-spin" /> : <Send size={16} />}
                {busy ? 'Sending…' : `Send to ${recipients} subscriber${recipients === 1 ? '' : 's'}`}
              </button>
            ) : (
              <button type="button" className="btn btn-gr" onClick={() => onSchedule(instant, timeZone)} disabled={busy || tooSoon || recipients === 0} style={{ display: 'inline-flex', gap: 8 }}>
                {busy ? <Loader2 size={16} className="nlb-spin" /> : <CalendarClock size={16} />}
                {busy ? 'Scheduling…' : scheduled?.scheduledFor ? 'Update schedule' : 'Schedule broadcast'}
              </button>
            )}
            {recipients === 0 && <div className="nlc-hint">You have no active subscribers yet.</div>}
          </div>
        </div>

        <div className="nlr-right">
          <div className="nlr-devices">
            <button type="button" className={`nlb-filter${device === 'desktop' ? ' is-active' : ''}`} onClick={() => setDevice('desktop')}><Monitor size={13} /> Desktop</button>
            <button type="button" className={`nlb-filter${device === 'mobile' ? ' is-active' : ''}`} onClick={() => setDevice('mobile')}><Smartphone size={13} /> Mobile</button>
          </div>
          {/* The real email, from the real renderer — the same string the
              Cloud Function will mail. */}
          <div className="nlr-stage">
            <EmailFrame newsletter={previewDoc} expert={expert} mobile={device === 'mobile'} className="nlr-frame" />
          </div>
        </div>
      </div>
    </div>
  );
}

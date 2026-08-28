import React from 'react';
import { Copy } from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS,
  DAY_FULL_LABELS,
  TIME_OPTIONS,
  SESSION_DURATIONS,
  SESSION_GAPS,
  dayWindow,
  minutesOfDay,
} from '../../utils/bookingConfig';
import { TimezoneSelect } from './TimezoneSelect';

/**
 * BookingConfigFields — the day/hours/duration/buffer/timezone controls.
 *
 * Rendered in two places (the onboarding wizard's Profile step and the expert
 * dashboard's Settings page) against the same `bookingConfig` shape, so it lives
 * here rather than being written twice. The parent owns the state and the save
 * button; this is presentation plus onChange only.
 *
 * Hours are set per day, the way Google Calendar's working hours are: one row
 * per weekday, a toggle for whether it's bookable at all, and its own start/end
 * beside it. The old single pair applied Monday's hours to Saturday, so an
 * expert who only took short weekend calls had to switch the weekend off.
 *
 * @param {object}   config            normalized bookingConfig (see utils/bookingConfig)
 * @param {function} onChange          (key, value) => void
 * @param {boolean}  showSessionRules  render duration + buffer. Off in the
 *   onboarding wizard: a brand-new expert has no basis for choosing a slot
 *   length or a gap yet, and the defaults (60 min / 15 min) are right for
 *   almost everyone. They live in Settings, where they belong once there's a
 *   real schedule to tune. The stored config still carries both either way.
 */
export function BookingConfigFields({ config, onChange, showSessionRules = true }) {
  const toggleDay = (day) =>
    onChange('availableDays', { ...config.availableDays, [day]: !config.availableDays[day] });

  const setDayTime = (day, edge, value) => {
    const win = { ...dayWindow(config, day), [edge]: value };
    // Moving the start past the end would leave a day that saves as an error.
    // Push the end along instead of letting them find out on submit — an hour
    // ahead, or the last slot of the day when there isn't room for one.
    if (edge === 'start' && minutesOfDay(win.end) <= minutesOfDay(value)) {
      const bumped = minutesOfDay(value) + 60;
      win.end = bumped >= 24 * 60
        ? '23:30'
        : `${String(Math.floor(bumped / 60)).padStart(2, '0')}:${String(bumped % 60).padStart(2, '0')}`;
    }
    onChange('dayHours', { ...config.dayHours, [day]: win });
  };

  /** The whole point of the row-per-day layout is not having to set seven rows. */
  const copyToAvailableDays = (day) => {
    const win = dayWindow(config, day);
    const next = { ...config.dayHours };
    for (const d of DAY_KEYS) if (config.availableDays[d]) next[d] = { ...win };
    onChange('dayHours', next);
  };

  const availableCount = DAY_KEYS.filter((d) => config.availableDays[d]).length;

  return (
    <>
      {/* ── Weekly hours ── */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 4 }}>
          Weekly hours
        </label>
        <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--mu)', marginBottom: 10 }}>
          Clients only see slots inside these hours. Switch a day off to block it out.
        </span>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {DAY_KEYS.map((day) => {
            const on = !!config.availableDays[day];
            const win = dayWindow(config, day);
            return (
              <div
                key={day}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '8px 12px',
                  borderRadius: 12,
                  border: '1px solid rgba(0,0,0,0.06)',
                  background: on ? '#fff' : 'rgba(0,0,0,0.02)',
                }}
              >
                <button
                  type="button"
                  onClick={() => toggleDay(day)}
                  aria-pressed={on}
                  aria-label={`${DAY_FULL_LABELS[day]} — ${on ? 'available' : 'unavailable'}`}
                  style={{
                    width: 62,
                    flexShrink: 0,
                    padding: '7px 0',
                    borderRadius: 20,
                    border: '1.5px solid',
                    borderColor: on ? 'var(--teal)' : 'rgba(0,0,0,0.08)',
                    background: on ? 'var(--teal)' : 'rgba(0,0,0,0.04)',
                    color: on ? '#fff' : 'var(--mu)',
                    fontFamily: 'var(--fu)',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  {DAY_LABELS[day]}
                </button>

                {on ? (
                  <>
                    <select
                      className="input"
                      value={win.start}
                      onChange={(e) => setDayTime(day, 'start', e.target.value)}
                      aria-label={`${DAY_FULL_LABELS[day]} start time`}
                      style={{ flex: 1, minWidth: 108 }}
                    >
                      {TIME_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                    <span style={{ fontSize: '0.82rem', color: 'var(--mu)', flexShrink: 0 }}>to</span>
                    <select
                      className="input"
                      value={win.end}
                      onChange={(e) => setDayTime(day, 'end', e.target.value)}
                      aria-label={`${DAY_FULL_LABELS[day]} end time`}
                      style={{ flex: 1, minWidth: 108 }}
                    >
                      {TIME_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                    {/* Hidden when it would be a no-op, so the row stays quiet
                        for anyone who only works one day. */}
                    {availableCount > 1 && (
                      <button
                        type="button"
                        onClick={() => copyToAvailableDays(day)}
                        title={`Apply ${DAY_FULL_LABELS[day]}'s hours to every available day`}
                        aria-label={`Apply ${DAY_FULL_LABELS[day]}'s hours to every available day`}
                        style={{
                          flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          width: 32, height: 32, borderRadius: 8, cursor: 'pointer',
                          border: '1px solid rgba(0,0,0,0.08)', background: 'transparent', color: 'var(--mu)',
                        }}
                      >
                        <Copy size={14} />
                      </button>
                    )}
                  </>
                ) : (
                  <span style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>Unavailable</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Duration + buffer ── */}
      {showSessionRules && (
      <div className="grid-2" style={{ gap: 20, marginBottom: 20 }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
            Session duration
          </label>
          <select
            className="input"
            value={config.sessionDuration}
            onChange={(e) => onChange('sessionDuration', Number(e.target.value))}
            style={{ width: '100%' }}
          >
            {SESSION_DURATIONS.map((d) => (
              <option key={d} value={d}>{d} min</option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
            Buffer between sessions
          </label>
          <select
            className="input"
            value={config.sessionGap}
            onChange={(e) => onChange('sessionGap', Number(e.target.value))}
            style={{ width: '100%' }}
          >
            {SESSION_GAPS.map((g) => (
              <option key={g.value} value={g.value}>{g.label}</option>
            ))}
          </select>
        </div>
      </div>
      )}

      {/* ── Timezone ── */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
          Timezone
        </label>
        <TimezoneSelect
          value={config.timezone}
          onChange={(zone) => onChange('timezone', zone)}
        />
        <span style={{ display: 'block', marginTop: 6, fontSize: '0.75rem', color: 'var(--mu)' }}>
          Your booking hours are in this timezone. Clients see slots converted to their own.
        </span>
      </div>
    </>
  );
}

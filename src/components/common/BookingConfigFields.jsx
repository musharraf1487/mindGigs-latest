import React from 'react';
import {
  DAY_KEYS,
  DAY_LABELS,
  TIME_OPTIONS,
  SESSION_DURATIONS,
  SESSION_GAPS,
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

  return (
    <>
      {/* ── Available days ── */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
          Available days
        </label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {DAY_KEYS.map((day) => {
            const on = !!config.availableDays[day];
            return (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                aria-pressed={on}
                style={{
                  padding: '7px 16px',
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
            );
          })}
        </div>
      </div>

      {/* ── Booking hours ── */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
          Booking hours
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <select
            className="input"
            value={config.startTime}
            onChange={(e) => onChange('startTime', e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          >
            {TIME_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <span style={{ fontSize: '0.82rem', color: 'var(--mu)', flexShrink: 0 }}>to</span>
          <select
            className="input"
            value={config.endTime}
            onChange={(e) => onChange('endTime', e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          >
            {TIME_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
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

import React from 'react';
import {
  DAY_KEYS,
  DAY_LABELS,
  TIME_OPTIONS,
  SESSION_DURATIONS,
  SESSION_GAPS,
  TIMEZONE_GROUPS,
  formatTimezoneLabel,
  timezoneOffsetMinutes,
} from '../../utils/bookingConfig';

/**
 * BookingConfigFields — the day/hours/duration/buffer/timezone controls.
 *
 * Rendered in two places (the onboarding wizard's Profile step and the expert
 * dashboard's Settings page) against the same `bookingConfig` shape, so it lives
 * here rather than being written twice. The parent owns the state and the save
 * button; this is presentation plus onChange only.
 *
 * @param {object}   config    normalized bookingConfig (see utils/bookingConfig)
 * @param {function} onChange  (key, value) => void
 */
export function BookingConfigFields({ config, onChange }) {
  const toggleDay = (day) =>
    onChange('availableDays', { ...config.availableDays, [day]: !config.availableDays[day] });

  // Labels are derived from Intl (offset + standard-time name), which means
  // ~2 DateTimeFormat constructions per zone — done once per mount rather than
  // on every keystroke elsewhere in the form. Sorted west-to-east inside each
  // region so the list reads in offset order instead of alphabetically.
  const zoneGroups = React.useMemo(
    () =>
      TIMEZONE_GROUPS.map((group) => ({
        region: group.region,
        zones: group.zones
          .map((z) => ({
            id: z.id,
            label: formatTimezoneLabel(z.id, z.cities),
            offset: timezoneOffsetMinutes(z.id),
          }))
          .sort((a, b) => a.offset - b.offset),
      })),
    []
  );

  const listedZones = React.useMemo(
    () => new Set(zoneGroups.flatMap((g) => g.zones.map((z) => z.id))),
    [zoneGroups]
  );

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

      {/* ── Timezone ── */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
          Timezone
        </label>
        <select
          className="input"
          value={config.timezone}
          onChange={(e) => onChange('timezone', e.target.value)}
          style={{ width: '100%' }}
        >
          {/* The current zone may not be in the curated list below (it's a short
              list, not the whole tz database) — keep it selectable so a valid
              value can never silently reset to something else. Covers both a
              browser-detected zone and one saved before this list changed, so
              it's labelled "current" rather than "detected". Runs through the
              same formatter, so it doesn't stand out as the one raw IANA
              string in the menu. */}
          {!listedZones.has(config.timezone) && (
            <option value={config.timezone}>
              {formatTimezoneLabel(config.timezone)} — current
            </option>
          )}
          {zoneGroups.map((group) => (
            <optgroup key={group.region} label={group.region}>
              {group.zones.map((z) => (
                <option key={z.id} value={z.id}>{z.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <span style={{ display: 'block', marginTop: 6, fontSize: '0.75rem', color: 'var(--mu)' }}>
          Your booking hours are in this timezone. Clients see slots converted to their own.
        </span>
      </div>
    </>
  );
}

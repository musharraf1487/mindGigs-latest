import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Check, ChevronDown } from 'lucide-react';
import { listTimezones, searchTimezones, formatTimezoneLabel } from '../../utils/bookingConfig';

/**
 * Searchable timezone picker.
 *
 * A native <select> can't hold a search field, and with ~420 zones scrolling
 * to yours is unusable — hence a custom combobox. The value is still a plain
 * IANA id handed back through onChange, so callers are unchanged.
 *
 * The full list is built lazily by listTimezones() on first open, not at
 * module load, so the ~80ms of Intl labelling never lands on initial page
 * render.
 */
export function TimezoneSelect({ value, onChange, id = 'timezone-select' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const results = useMemo(() => {
    if (!open) return [];
    const found = searchTimezones(query);
    // A saved zone this engine doesn't enumerate (an old alias, or one added to
    // tzdata after this browser shipped) must still be shown and tickable —
    // otherwise the picker silently disowns the value the expert is actually
    // using, and reopening it looks like nothing is selected.
    if (found.some((z) => z.id === value)) return found;
    const label = formatTimezoneLabel(value);
    if (query && !label.toLowerCase().includes(query.trim().toLowerCase())) return found;
    return [{ id: value, label: `${label} — current`, region: 'Current', cities: value }, ...found];
  }, [open, query, value]);

  // Label for the closed state. Looked up from the full list when it's already
  // built; otherwise formatted directly, so the first paint doesn't have to
  // label 420 zones just to show one.
  const currentLabel = useMemo(() => formatTimezoneLabel(value), [value]);

  // Close on outside click and on Escape. Both are expected of a dropdown, and
  // without the former a stray click leaves it hanging open over the form.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Opening starts from a clean query but scrolled to the current zone, so the
  // picker opens showing where you already are rather than at Honolulu.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    const all = listTimezones();
    const idx = all.findIndex((z) => z.id === value);
    setActive(idx >= 0 ? idx : 0);
    inputRef.current?.focus();
  }, [open, value]);

  // Keep the highlighted row in view for both keyboard nav and the initial
  // jump to the current zone.
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector('[data-active="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, active, results]);

  const commit = (zone) => {
    onChange(zone.id);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[active]) commit(results[active]);
    } else if (e.key === 'Home') {
      e.preventDefault(); setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault(); setActive(results.length - 1);
    }
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        type="button"
        id={id}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="input"
        style={{
          width: '100%', textAlign: 'left', cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 8,
          background: '#fff',
        }}
      >
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {currentLabel}
        </span>
        <ChevronDown size={16} color="var(--mu)" style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 60,
            background: '#fff', borderRadius: 12,
            border: '1px solid rgba(0,0,0,0.10)',
            boxShadow: '0 18px 44px rgba(15,23,42,0.18)',
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: 10, borderBottom: '1px solid rgba(0,0,0,0.06)', position: 'relative' }}>
            <Search size={15} color="var(--mu)" style={{ position: 'absolute', left: 22, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              ref={inputRef}
              className="input"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onKeyDown}
              placeholder="Search city, country or GMT offset…"
              aria-controls={`${id}-listbox`}
              style={{ width: '100%', paddingLeft: 34, fontSize: '0.85rem' }}
            />
          </div>

          <div
            ref={listRef}
            id={`${id}-listbox`}
            role="listbox"
            style={{ maxHeight: 300, overflowY: 'auto', overscrollBehavior: 'contain' }}
          >
            {results.length === 0 && (
              <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--mu)' }}>
                No timezone matches “{query}”.
              </div>
            )}

            {results.map((z, i) => {
              // Region headers only while browsing. Once a query narrows the
              // list, headers for one-row groups are pure noise.
              const showHeader = !query && (i === 0 || results[i - 1].region !== z.region);
              const selected = z.id === value;
              return (
                <React.Fragment key={z.id}>
                  {showHeader && (
                    <div style={{
                      position: 'sticky', top: 0, zIndex: 1,
                      padding: '7px 14px', background: 'rgba(0,0,0,0.03)',
                      fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em',
                      textTransform: 'uppercase', color: 'var(--mu)',
                    }}>
                      {z.region}
                    </div>
                  )}
                  <div
                    role="option"
                    aria-selected={selected}
                    data-active={i === active}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => commit(z)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '9px 14px', cursor: 'pointer', fontSize: '0.84rem',
                      background: i === active ? 'rgba(26,184,160,0.08)' : 'transparent',
                      color: 'var(--gd)',
                    }}
                  >
                    <span style={{ width: 14, flexShrink: 0, display: 'flex' }}>
                      {selected && <Check size={14} color="var(--teal)" />}
                    </span>
                    <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{z.label}</span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          <div style={{ padding: '7px 14px', borderTop: '1px solid rgba(0,0,0,0.06)', fontSize: '0.72rem', color: 'var(--mu)' }}>
            {query
              ? `${results.length} match${results.length === 1 ? '' : 'es'}`
              : `${results.length} timezones`}
          </div>
        </div>
      )}
    </div>
  );
}

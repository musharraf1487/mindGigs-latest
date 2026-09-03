import React, { useMemo, useState } from 'react';
import {
  PenSquare, Copy, Trash2, CalendarClock, CalendarX, Loader2, Send, FileText, AlertTriangle, Plus,
} from 'lucide-react';

/**
 * The Broadcasts list — every newsletter the expert has written, Kit-style:
 * filter chips across the top, one row per broadcast, the status and its
 * dates in the row, actions on the right.
 *
 * Fed by a live listener (see newsletterService.watchNewsletters), so a send
 * running server-side advances its own row here without a refresh. That is the
 * whole reason a 'sending' row shows a progress bar rather than a spinner: the
 * numbers are real and moving.
 */

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'sent', label: 'Sent' },
];

const STATUS_META = {
  draft: { label: 'Draft', Icon: FileText, tone: 'muted' },
  scheduled: { label: 'Scheduled', Icon: CalendarClock, tone: 'blue' },
  queued: { label: 'Sending', Icon: Loader2, tone: 'amber', spin: true },
  sending: { label: 'Sending', Icon: Loader2, tone: 'amber', spin: true },
  sent: { label: 'Sent', Icon: Send, tone: 'teal' },
  failed: { label: 'Failed', Icon: AlertTriangle, tone: 'red' },
};

/** Which filter chip a status falls under. */
const bucket = (status) => {
  if (status === 'queued' || status === 'sending' || status === 'failed') return 'sent';
  return status;
};

export function formatWhen(iso, { withTime = false, timeZone } = {}) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  const opts = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  if (withTime) { opts.hour = 'numeric'; opts.minute = '2-digit'; }
  if (timeZone) {
    try { return new Intl.DateTimeFormat('en-US', { ...opts, timeZone }).format(d); } catch (err) { /* fall through */ }
  }
  return d.toLocaleString('en-US', opts);
}

/** Short zone label — "Lisbon", not "Europe/Lisbon". */
const zoneCity = (tz) => (tz ? String(tz).split('/').pop().replace(/_/g, ' ') : '');

export function StatusPill({ status }) {
  const meta = STATUS_META[status] || STATUS_META.draft;
  return (
    <span className={`nlb-pill is-${meta.tone}`}>
      <meta.Icon size={11} className={meta.spin ? 'nlb-spin' : undefined} />
      {meta.label}
    </span>
  );
}

function RowMeta({ nl }) {
  switch (nl.status) {
    case 'sent': {
      const parts = [`Sent ${formatWhen(nl.sentAt, { withTime: true })}`, `${nl.delivered ?? 0} delivered`];
      if (nl.bounced > 0) parts.push(`${nl.bounced} bounced`);
      if (nl.failed > 0) parts.push(`${nl.failed} failed`);
      return <>{parts.join(' · ')}</>;
    }
    case 'scheduled':
      return (
        <>
          Goes out {formatWhen(nl.scheduledFor, { withTime: true, timeZone: nl.scheduledTimezone || undefined })}
          {nl.scheduledTimezone ? ` (${zoneCity(nl.scheduledTimezone)})` : ''}
        </>
      );
    case 'queued':
      return <>Starting…</>;
    case 'sending':
      return <>{nl.processed ?? 0} of {nl.totalRecipients ?? '?'} sent{nl.lastError ? ` · ${nl.lastError}` : ''}</>;
    case 'failed':
      return (
        <>
          {nl.delivered > 0 ? `Stopped after ${nl.delivered} delivered` : 'Nothing was delivered'}
          {nl.lastError ? <span className="nlb-err"> · {nl.lastError}</span> : null}
        </>
      );
    default:
      return <>Edited {formatWhen(nl.updatedAt || nl.createdAt, { withTime: true })}</>;
  }
}

/** Live progress for a run in flight. Shown under the row, not in place of it. */
function Progress({ nl }) {
  const total = Math.max(1, Number(nl.totalRecipients) || 1);
  const done = Math.min(total, Number(nl.processed) || 0);
  return (
    <div className="nlb-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      <span style={{ width: `${(done / total) * 100}%` }} />
    </div>
  );
}

export function BroadcastList({
  newsletters, onNew, onEdit, onDuplicate, onDelete, onUnschedule, busyId,
}) {
  const [filter, setFilter] = useState('all');

  const counts = useMemo(() => {
    const c = { all: newsletters.length, draft: 0, scheduled: 0, sent: 0 };
    for (const nl of newsletters) c[bucket(nl.status)] = (c[bucket(nl.status)] || 0) + 1;
    return c;
  }, [newsletters]);

  const rows = useMemo(() => {
    const list = filter === 'all' ? newsletters : newsletters.filter((nl) => bucket(nl.status) === filter);
    // Scheduled soonest-first, everything else newest-first — a calendar reads
    // forwards and a history reads backwards.
    if (filter === 'scheduled') {
      return [...list].sort((a, b) => String(a.scheduledFor).localeCompare(String(b.scheduledFor)));
    }
    return list;
  }, [newsletters, filter]);

  const canEdit = (nl) => ['draft', 'scheduled', 'failed'].includes(nl.status);
  const canDelete = (nl) => !['queued', 'sending'].includes(nl.status);

  return (
    <div className="card nlb">
      <div className="nlb-head">
        <div className="nlb-filters" role="tablist" aria-label="Filter broadcasts">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`nlb-filter${filter === f.id ? ' is-active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
              <span className="nlb-count">{counts[f.id] || 0}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-gr btn-sm" onClick={onNew} style={{ display: 'inline-flex', gap: 6 }}>
          <Plus size={15} /> New broadcast
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="nlb-empty">
          {filter === 'all'
            ? <>Nothing here yet. <button type="button" className="nlc-linkbtn" onClick={onNew}>Write your first broadcast</button>.</>
            : `No ${FILTERS.find((f) => f.id === filter)?.label.toLowerCase()} yet.`}
        </div>
      ) : rows.map((nl) => {
        const inFlight = nl.status === 'queued' || nl.status === 'sending';
        const busy = busyId === nl.id;
        return (
          <div key={nl.id} className={`nlb-row${inFlight ? ' is-live' : ''}`}>
            <button
              type="button"
              className="nlb-main"
              onClick={() => (canEdit(nl) ? onEdit(nl) : onDuplicate(nl))}
              title={canEdit(nl) ? 'Edit' : 'Duplicate into a new draft'}
            >
              <div className="nlb-subject">{nl.subject?.trim() || <em>Untitled broadcast</em>}</div>
              <div className="nlb-meta"><RowMeta nl={nl} /></div>
              {inFlight && <Progress nl={nl} />}
            </button>

            <div className="nlb-side">
              {(nl.status === 'sent' || nl.status === 'failed') && (
                <div className="nlb-stat" title="Delivered / recipients">
                  <strong>{nl.delivered ?? 0}</strong>
                  <span>/ {nl.totalRecipients ?? 0}</span>
                </div>
              )}
              <StatusPill status={nl.status} />
              <div className="nlb-actions">
                {canEdit(nl) && (
                  <button type="button" className="nlb-icon" onClick={() => onEdit(nl)} title="Edit" aria-label="Edit" disabled={busy}>
                    <PenSquare size={15} />
                  </button>
                )}
                {nl.status === 'scheduled' && (
                  <button type="button" className="nlb-icon" onClick={() => onUnschedule(nl)} title="Unschedule" aria-label="Unschedule" disabled={busy}>
                    <CalendarX size={15} />
                  </button>
                )}
                <button type="button" className="nlb-icon" onClick={() => onDuplicate(nl)} title="Duplicate" aria-label="Duplicate" disabled={busy}>
                  <Copy size={14} />
                </button>
                {canDelete(nl) && (
                  <button type="button" className="nlb-icon is-danger" onClick={() => onDelete(nl)} title="Delete" aria-label="Delete" disabled={busy}>
                    {busy ? <Loader2 size={14} className="nlb-spin" /> : <Trash2 size={14} />}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}


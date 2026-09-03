import React, { useMemo, useState } from 'react';
import { Search, Download, UserPlus, Trash2, Loader2, X } from 'lucide-react';
import { addSubscribers, removeSubscriber, subscribersToCsv } from '../../../../../services/newsletterService';
import { formatWhen } from './BroadcastList';

/**
 * The Subscribers tab: the list, a search box, status chips, an Add form and a
 * CSV export.
 *
 * Manual adds go through the same public signup function the profile box uses
 * (`source: 'manual'`), so this tab never needed a write rule on subscribers/ —
 * see newsletterService.addSubscribers.
 */

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'unsubscribed', label: 'Unsubscribed' },
  { id: 'bounced', label: 'Bounced' },
];

export function SubscribersPanel({ expertId, subscribers, stats, onChanged, notify }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [adding, setAdding] = useState(false);
  const [pasted, setPasted] = useState('');
  const [working, setWorking] = useState(false);
  const [removing, setRemoving] = useState(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return subscribers.filter((s) => (status === 'all' || s.status === status)
      && (!needle || s.email.includes(needle) || (s.name || '').toLowerCase().includes(needle)));
  }, [subscribers, q, status]);

  const counts = { all: stats.total, active: stats.active, unsubscribed: stats.unsubscribed, bounced: stats.bounced };

  const submitAdd = async () => {
    if (!pasted.trim()) return;
    setWorking(true);
    try {
      const r = await addSubscribers(expertId, pasted);
      const bits = [];
      if (r.added) bits.push(`${r.added} added`);
      if (r.resubscribed) bits.push(`${r.resubscribed} resubscribed`);
      if (r.existing) bits.push(`${r.existing} already on the list`);
      if (r.invalid.length) bits.push(`${r.invalid.length} skipped`);
      notify(bits.join(' · ') || 'Nothing to add.', r.invalid.length && !r.added ? 'warn' : 'success');
      setPasted(r.invalid.join('\n'));
      if (!r.invalid.length) setAdding(false);
      onChanged();
    } catch (err) {
      notify(err.message || 'Could not add those addresses.', 'error');
    } finally {
      setWorking(false);
    }
  };

  const remove = async (sub) => {
    setRemoving(sub.id);
    try {
      await removeSubscriber(sub.id);
      notify('Subscriber removed.', 'success');
      onChanged();
    } catch (err) {
      notify('Could not remove that subscriber.', 'error');
    } finally {
      setRemoving(null);
    }
  };

  // A dashboard download, not an artifact: the expert is exporting their own
  // list to their own machine.
  const exportCsv = () => {
    const blob = new Blob([subscribersToCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card nlb">
      <div className="nlb-head">
        <div className="nlb-filters" role="tablist" aria-label="Filter subscribers">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={status === f.id}
              className={`nlb-filter${status === f.id ? ' is-active' : ''}`}
              onClick={() => setStatus(f.id)}
            >
              {f.label}<span className="nlb-count">{counts[f.id] || 0}</span>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label className="nlb-search">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email or name" aria-label="Search subscribers" />
            {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search"><X size={13} /></button>}
          </label>
          <button type="button" className="btn btn-gh btn-sm" onClick={exportCsv} disabled={!rows.length} style={{ display: 'inline-flex', gap: 6 }}>
            <Download size={14} /> Export
          </button>
          <button type="button" className="btn btn-gr btn-sm" onClick={() => setAdding((a) => !a)} style={{ display: 'inline-flex', gap: 6 }}>
            <UserPlus size={14} /> Add
          </button>
        </div>
      </div>

      {adding && (
        <div className="nlb-addbox">
          <label className="nlc-label" htmlFor="nl-add-subs">Add subscribers</label>
          <textarea
            id="nl-add-subs"
            className="nlc-input"
            rows={4}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={'one@example.com\ntwo@example.com — or comma-separated, up to 200 at a time'}
          />
          <div className="nlc-hint" style={{ marginBottom: 10 }}>
            Only add people who asked to hear from you. Addresses that bounced before stay off the list.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-gr btn-sm" onClick={submitAdd} disabled={working || !pasted.trim()}>
              {working ? <><Loader2 size={14} className="nlb-spin" /> Adding…</> : 'Add to list'}
            </button>
            <button type="button" className="btn btn-gh btn-sm" onClick={() => { setAdding(false); setPasted(''); }} disabled={working}>Cancel</button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="nlb-empty">
          {subscribers.length === 0
            ? 'No subscribers yet. Share your profile — the signup box sits under your bio.'
            : 'Nobody matches that.'}
        </div>
      ) : rows.map((sub) => (
        <div key={sub.id} className="nlb-row">
          <div className="nlb-main" style={{ cursor: 'default' }}>
            <div className="nlb-subject" style={{ overflowWrap: 'anywhere' }}>{sub.email}</div>
            <div className="nlb-meta">
              {sub.name ? `${sub.name} · ` : ''}{formatWhen(sub.subscribedAt)} · via {sub.source || 'profile'}
            </div>
          </div>
          <div className="nlb-side">
            <span className={`nlb-pill is-${sub.status === 'active' ? 'teal' : sub.status === 'bounced' ? 'red' : 'muted'}`}>{sub.status}</span>
            <div className="nlb-actions">
              {sub.status === 'active' && (
                <button type="button" className="nlb-icon is-danger" onClick={() => remove(sub)} title="Remove from list" aria-label="Remove subscriber" disabled={removing === sub.id}>
                  {removing === sub.id ? <Loader2 size={14} className="nlb-spin" /> : <Trash2 size={14} />}
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

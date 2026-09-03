import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import {
  getSubscribers, subscriberStats, watchNewsletters,
  saveDraft, deleteDraft, sendNewsletter, sendTestNewsletter,
  scheduleNewsletter, unscheduleNewsletter,
} from '../../../../services/newsletterService';
import { storage } from '../../../../config/storage';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { blocksToPlainText, legacyBodyToBlocks, EMAIL_DEFAULTS } from '../../../../utils/newsletterRenderer';
import { starterBlocks, hasContent, wordCount, duplicateBlock } from '../../../../utils/newsletterBlocks';
import {
  Send, Users, Mail, Eye, ArrowLeft, ArrowRight, Loader2, CalendarClock, CalendarX, Check,
} from 'lucide-react';
import { BroadcastComposer } from './newsletter/BroadcastComposer';
import { EmailPreview } from './newsletter/EmailPreview';
import { BroadcastList, formatWhen } from './newsletter/BroadcastList';
import { SubscribersPanel } from './newsletter/SubscribersPanel';
import { ReviewStep } from './newsletter/ReviewStep';
// Imported HERE, not only by the composer: the list, tabs and review step use
// these classes, and the composer chunk (which also imports this file) is
// lazy — before it loads, the list would render with no styles at all.
import '../../../../styles/newsletter.css';

/**
 * Newsletter — broadcasts, subscribers, and the composer.
 *
 * Three screens inside one dashboard section, Kit-shaped:
 *   list    — Broadcasts (drafts / scheduled / sent) and Subscribers tabs
 *   compose — the block composer, autosaving into one draft
 *   review  — recipients, inbox preview, and Send now / Schedule
 *
 * The send itself is a Cloud Function: it holds the Gmail credentials and
 * walks the list in resumable chunks, and a scheduled function picks up
 * anything due or unfinished (see functions/index.js: sendNewsletter,
 * dispatchNewsletters). The list here is a live listener, so a run in
 * progress advances its own row. Mail goes out as "{Expert Name} via
 * mindGigs" <newsletter@mindgigs.com> with Reply-To set to the expert.
 */

const AUTOSAVE_MS = 2500;

/** Statuses the browser may still write to. Mirrors the update rule. */
const EDITABLE = ['draft', 'scheduled', 'failed'];

/** Firestore's permission error, read as the thing that actually happened. */
const explain = (err, fallback) => (
  /permission|insufficient/i.test(err?.message || '') ? 'That broadcast already started sending.' : (err?.message || fallback)
);

const emptyDraft = (name) => ({
  subject: '',
  previewText: '',
  blocks: starterBlocks(name),
  email: { ...EMAIL_DEFAULTS },
});

/** The composer document for a stored newsletter (legacy body → blocks). */
function draftFromDoc(nl, name) {
  const blocks = Array.isArray(nl.blocks) && nl.blocks.length
    ? nl.blocks
    : legacyBodyToBlocks(nl.body, nl.imageUrl);
  return {
    subject: nl.subject || '',
    previewText: nl.previewText || '',
    blocks: blocks.length ? blocks : starterBlocks(name),
    email: { ...EMAIL_DEFAULTS, ...(nl.email || {}) },
  };
}

export function Newsletter({ user, notify }) {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;

  const [view, setView] = useState('list');          // 'list' | 'compose' | 'review'
  const [tab, setTab] = useState('broadcasts');      // list view only
  const [newsletters, setNewsletters] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  // Compose state — one draft document, exactly the shape the renderer takes.
  const [draft, setDraft] = useState(() => emptyDraft(user?.name));
  const [draftId, setDraftId] = useState(null);
  const [saveState, setSaveState] = useState('idle'); // idle | dirty | saving | saved | error
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const stats = useMemo(() => subscriberStats(subscribers), [subscribers]);
  const openDoc = useMemo(() => newsletters.find((n) => n.id === draftId) || null, [newsletters, draftId]);
  // Read from a ref inside the save so a doc the dispatcher just picked up
  // (scheduled → queued while the expert was typing) is seen for what it is.
  const openDocRef = useRef(null);
  openDocRef.current = openDoc;
  const locked = !!openDoc && !EDITABLE.includes(openDoc.status);

  /* ── data ──────────────────────────────────────────────────────────────── */

  const loadSubscribers = useCallback(async () => {
    if (!uid) return;
    try {
      setSubscribers(await getSubscribers(uid));
    } catch (err) {
      console.error('Failed to load subscribers:', err);
      notify('Could not load your subscribers.', 'error');
    }
  }, [uid, notify]);

  useEffect(() => {
    if (!uid) return undefined;
    let first = true;
    const stop = watchNewsletters(uid, (list) => {
      setNewsletters(list);
      if (first) { first = false; setLoading(false); }
    }, () => {
      notify('Could not load your newsletters.', 'error');
      setLoading(false);
    });
    loadSubscribers();
    return stop;
  }, [uid, loadSubscribers, notify]);

  /* ── saving ────────────────────────────────────────────────────────────── */

  const draftPayload = useCallback((d, id) => ({
    id,
    keepScheduled: openDocRef.current?.id === id && openDocRef.current?.status === 'scheduled',
    expertId: uid,
    expertName: user?.name || '',
    expertEmail: user?.email || currentUser?.email || '',
    expertHandle: user?.handle || '',
    expertImage: user?.image || null,
    expertHeadline: user?.headline || null,
    subject: (d.subject || '').trim(),
    previewText: (d.previewText || '').trim(),
    blocks: d.blocks,
    email: d.email,
    // A plain-text mirror of the sections — see saveDraft for why it is kept.
    body: blocksToPlainText(d.blocks),
  }), [uid, user, currentUser?.email]);

  // The save pipeline. One in flight at a time; a change that lands mid-save
  // is picked up by the next tick rather than racing to create a second doc.
  const lastSavedJson = useRef('');
  const savingRef = useRef(false);
  // The stored doc's ID, readable from inside an async save without waiting
  // for React to re-render. Kept in step with `draftId` by hand wherever that
  // changes, rather than reassigned every render, so a save that has just
  // created the doc can't be undone by a render that still holds null.
  const draftIdRef = useRef(null);

  const persist = useCallback(async (d) => {
    const json = JSON.stringify(d);
    // Wait out a save already in flight, then write only if this is newer
    // than what it wrote — never a second addDoc for the same draft.
    while (savingRef.current) await new Promise((r) => setTimeout(r, 60));
    if (json === lastSavedJson.current) return draftIdRef.current;
    savingRef.current = true;
    setSaveState('saving');
    try {
      const id = await saveDraft(draftPayload(d, draftIdRef.current));
      draftIdRef.current = id;
      setDraftId(id);
      lastSavedJson.current = json;
      setLastSavedAt(new Date());
      setSaveState('saved');
      return id;
    } catch (err) {
      console.error('Failed to save draft:', err);
      setSaveState('error');
      throw err;
    } finally {
      savingRef.current = false;
    }
  }, [draftPayload]);

  // Autosave: a couple of seconds after the last keystroke, once there is
  // something worth keeping. A brand-new empty draft is never written.
  useEffect(() => {
    if (view !== 'compose' || locked) return undefined;
    const json = JSON.stringify(draft);
    if (json === lastSavedJson.current) return undefined;
    if (!draft.subject.trim() && !hasContent(draft.blocks)) return undefined;
    setSaveState('dirty');
    const t = setTimeout(() => { persist(draft).catch(() => {}); }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [draft, view, persist, locked]);

  /** Flush before anything that reads the stored doc (send, test, schedule). */
  const flush = () => persist(draft);

  /* ── navigation ────────────────────────────────────────────────────────── */

  const openNew = () => {
    setDraft(emptyDraft(user?.name));
    setDraftId(null);
    draftIdRef.current = null;
    lastSavedJson.current = '';
    setSaveState('idle');
    setLastSavedAt(null);
    setView('compose');
  };

  const openExisting = (nl) => {
    const d = draftFromDoc(nl, user?.name);
    setDraft(d);
    setDraftId(nl.id);
    draftIdRef.current = nl.id;
    // Treat what is on disk as saved so opening a draft doesn't rewrite it.
    lastSavedJson.current = JSON.stringify(d);
    setSaveState('saved');
    setLastSavedAt(nl.updatedAt ? new Date(nl.updatedAt) : null);
    setView('compose');
  };

  const backToList = () => {
    setView('list');
    setShowPreview(false);
  };

  /* ── actions ───────────────────────────────────────────────────────────── */

  const uploadImage = useCallback(async (file) => {
    const storageRef = ref(storage, `newsletters/${uid}/${Date.now()}-${file.name}`);
    await uploadBytes(storageRef, file);
    return getDownloadURL(storageRef);
  }, [uid]);

  const readyToSend = () => {
    if (!draft.subject.trim()) { notify('Give it a subject line first.', 'warn'); return false; }
    if (!hasContent(draft.blocks)) { notify('Add at least one section with something in it.', 'warn'); return false; }
    return true;
  };

  const goReview = () => {
    if (!readyToSend()) return;
    flush().catch(() => notify('Could not save your draft.', 'error'));
    setView('review');
  };

  const handleSendNow = async () => {
    if (stats.active === 0) { notify('No active subscribers yet.', 'warn'); return; }
    setBusy(true);
    try {
      const id = await flush();
      const result = await sendNewsletter(id);
      if (result.done) {
        const missed = (result.bounced || 0) + (result.failed || 0);
        notify(missed > 0
          ? `Sent to ${result.delivered} subscribers — ${missed} didn't go through.`
          : `Sent to ${result.delivered} subscribers.`, missed > 0 ? 'warn' : 'success');
      } else {
        notify(`Sending started — ${result.processed} of ${result.total} so far. It carries on in the background.`, 'success');
      }
      backToList();
    } catch (err) {
      console.error('Failed to send newsletter:', err);
      notify(err.message || 'Failed to send newsletter.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSchedule = async (instant, timeZone) => {
    setBusy(true);
    try {
      const id = await flush();
      await scheduleNewsletter(id, instant, timeZone);
      notify(`Scheduled for ${formatWhen(instant.toISOString(), { withTime: true, timeZone })}.`, 'success');
      backToList();
    } catch (err) {
      console.error('Failed to schedule newsletter:', err);
      notify(explain(err, 'Could not schedule that.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnschedule = async (nl) => {
    setBusyId(nl.id);
    try {
      await unscheduleNewsletter(nl.id);
      notify('Back to drafts.', 'success');
    } catch (err) {
      notify(explain(err, 'Could not unschedule that.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendTest = async () => {
    if (!readyToSend()) return;
    setBusy(true);
    try {
      const id = await flush();
      const r = await sendTestNewsletter(id);
      notify(`Test sent to ${r.to}.`, 'success');
    } catch (err) {
      notify(err.message || 'Could not send the test.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (nl) => {
    const d = draftFromDoc(nl, user?.name);
    const copy = {
      ...d,
      subject: d.subject ? `Copy of ${d.subject}` : '',
      blocks: d.blocks.map(duplicateBlock),
    };
    setBusyId(nl.id);
    try {
      const id = await saveDraft(draftPayload(copy, null));
      setDraft(copy);
      setDraftId(id);
      draftIdRef.current = id;
      lastSavedJson.current = JSON.stringify(copy);
      setSaveState('saved');
      setLastSavedAt(new Date());
      setView('compose');
    } catch (err) {
      notify('Could not duplicate that.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (nl) => {
    setBusyId(nl.id);
    try {
      await deleteDraft(nl.id);
      if (draftId === nl.id) { setDraftId(null); draftIdRef.current = null; }
      notify('Deleted.', 'success');
    } catch (err) {
      notify('Could not delete that.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  /* ── derived ───────────────────────────────────────────────────────────── */

  const expert = { ...user, email: user?.email || currentUser?.email };
  const previewDoc = {
    ...draft,
    expertName: user?.name || '',
    expertHandle: user?.handle || '',
    expertImage: user?.image || null,
    expertHeadline: user?.headline || null,
  };
  const words = wordCount(draft.blocks);
  const sentCount = newsletters.filter((n) => n.status === 'sent').length;
  const scheduledCount = newsletters.filter((n) => n.status === 'scheduled').length;

  const saveLabel = {
    idle: '',
    dirty: 'Unsaved changes',
    saving: 'Saving…',
    saved: lastSavedAt ? `Saved ${lastSavedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : 'Saved',
    error: 'Couldn\'t save — check your connection',
  }[saveState];

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>
        Loading newsletter…
      </div>
    );
  }

  /* ── review ────────────────────────────────────────────────────────────── */

  if (view === 'review') {
    return (
      <ReviewStep
        draft={draft}
        expert={expert}
        recipients={stats.active}
        scheduled={openDoc?.status === 'scheduled' ? openDoc : null}
        onBack={() => setView('compose')}
        onSendNow={handleSendNow}
        onSchedule={handleSchedule}
        onSendTest={handleSendTest}
        busy={busy}
      />
    );
  }

  /* ── compose ───────────────────────────────────────────────────────────── */

  if (view === 'compose') {
    const isScheduled = openDoc?.status === 'scheduled';
    return (
      <>
        {showPreview && (
          <EmailPreview newsletter={previewDoc} expert={expert} onClose={() => setShowPreview(false)} />
        )}

        <div className="nlx-bar">
          <button type="button" className="btn btn-gh btn-sm" onClick={backToList} style={{ display: 'inline-flex', gap: 6 }}>
            <ArrowLeft size={15} /> Broadcasts
          </button>
          <span className={`nlx-save is-${saveState}`}>
            {saveState === 'saving' && <Loader2 size={12} className="nlb-spin" />}
            {saveState === 'saved' && <Check size={12} />}
            {saveLabel}
          </span>
          <span className="nlx-words">{words} words</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-gh btn-sm" onClick={() => setShowPreview(true)} style={{ display: 'inline-flex', gap: 6 }}>
            <Eye size={14} /> Preview
          </button>
          <button type="button" className="btn btn-gh btn-sm" onClick={handleSendTest} disabled={busy} style={{ display: 'inline-flex', gap: 6 }}>
            <Mail size={14} /> Test
          </button>
          <button type="button" className="btn btn-gr btn-sm" onClick={goReview} disabled={busy || locked} style={{ display: 'inline-flex', gap: 6 }}>
            Continue <ArrowRight size={14} />
          </button>
        </div>

        {locked && (
          <div className="nlx-banner is-locked">
            <Send size={15} />
            <span>
              This broadcast {openDoc.status === 'sent' ? 'has been sent' : 'is being sent'} — edits here won't be saved.
            </span>
            <button type="button" className="nlc-linkbtn" onClick={() => handleDuplicate(openDoc)} disabled={busyId === openDoc.id}>
              Duplicate into a new draft
            </button>
          </div>
        )}

        {isScheduled && (
          <div className="nlx-banner">
            <CalendarClock size={15} />
            <span>
              Scheduled for <strong>{formatWhen(openDoc.scheduledFor, { withTime: true, timeZone: openDoc.scheduledTimezone || undefined })}</strong>.
              Edits save into the scheduled version.
            </span>
            <button type="button" className="nlc-linkbtn" onClick={() => handleUnschedule(openDoc)} disabled={busyId === openDoc.id}>
              <CalendarX size={13} /> Unschedule
            </button>
          </div>
        )}

        {/* Sending-as: a fact about the account, not something the builder changes. */}
        <div className="nlx-from">
          <div className="nlx-avatar">
            {user?.image
              ? <img src={user.image} alt="" />
              : <span>{(user?.name || 'E')[0]}</span>}
          </div>
          <span style={{ fontWeight: 600, color: 'var(--gd)' }}>{user?.name} via mindGigs</span>
          <span style={{ color: 'var(--mu)' }}>newsletter@mindgigs.com · replies go to {expert.email}</span>
        </div>

        <BroadcastComposer
          value={draft}
          onChange={setDraft}
          onPreview={() => setShowPreview(true)}
          onUploadImage={uploadImage}
          notify={notify}
        />
      </>
    );
  }

  /* ── list ──────────────────────────────────────────────────────────────── */

  return (
    <>
      <div className="nlx-head">
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>Newsletter</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>
            Plain, personal emails to the people who asked to hear from you — sent as "{user?.name} via mindGigs", replies back to you.
          </p>
        </div>
        <button type="button" className="btn btn-gr" onClick={openNew} style={{ display: 'inline-flex', gap: 8 }}>
          <Send size={16} /> New broadcast
        </button>
      </div>

      <div className="grid-4" style={{ gap: 16, marginBottom: 24 }}>
        {[
          { label: 'Active subscribers', val: stats.active, color: 'var(--teal)' },
          { label: 'Broadcasts sent', val: sentCount, color: 'var(--gd)' },
          { label: 'Scheduled', val: scheduledCount, color: '#2563EB' },
          { label: 'Unsubscribed', val: stats.unsubscribed, color: 'var(--mu)' },
        ].map((s) => (
          <div key={s.label} className="stat-card">
            <div className="stat-label">{s.label}</div>
            <div className="stat-val" style={{ color: s.color }}>{s.val}</div>
          </div>
        ))}
      </div>

      <div className="nlx-tabs">
        {[
          { id: 'broadcasts', label: 'Broadcasts', icon: Mail },
          { id: 'subscribers', label: 'Subscribers', icon: Users },
        ].map((t) => (
          <button key={t.id} type="button" className={`nlx-tab${tab === t.id ? ' is-active' : ''}`} onClick={() => setTab(t.id)}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'broadcasts' && (
        <BroadcastList
          newsletters={newsletters}
          onNew={openNew}
          onEdit={openExisting}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
          onUnschedule={handleUnschedule}
          busyId={busyId}
        />
      )}

      {tab === 'subscribers' && (
        <SubscribersPanel
          expertId={uid}
          subscribers={subscribers}
          stats={stats}
          onChanged={loadSubscribers}
          notify={notify}
        />
      )}
    </>
  );
}

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import {
  getSubscriberStats, getSubscribers, getNewsletters,
  saveDraft, deleteDraft, removeSubscriber, sendNewsletter,
} from '../../../../services/newsletterService';
import { storage } from '../../../../config/storage';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { blocksToPlainText, legacyBodyToBlocks, EMAIL_DEFAULTS } from '../../../../utils/newsletterRenderer';
import { starterBlocks, hasContent, wordCount } from '../../../../utils/newsletterBlocks';
import {
  Send, Users, Clock, FileText, Eye, Trash2,
} from 'lucide-react';
import { BroadcastComposer } from './newsletter/BroadcastComposer';
import { EmailPreview } from './newsletter/EmailPreview';

/**
 * Newsletter — compose, subscribers, history.
 *
 * The send itself is a Cloud Function (sendNewsletter): it needs the Gmail
 * service-account credentials and it walks the whole subscriber list, neither
 * of which belongs in a browser. Everything here is the composing half.
 *
 * Mail goes out as "{Expert Name} via mindGigs" <newsletter@mindgigs.com> with
 * Reply-To set to the expert's own address — one authenticated sending domain
 * for deliverability, replies still land with the expert.
 */
export function Newsletter({ user, notify }) {
  const { currentUser } = useAuth();
  const [tab, setTab] = useState('compose');
  const [stats, setStats] = useState({ total: 0, active: 0, unsubscribed: 0, bounced: 0 });
  const [subscribers, setSubscribers] = useState([]);
  const [newsletters, setNewsletters] = useState([]);
  const [loading, setLoading] = useState(true);

  // Compose state — one draft document, exactly the shape the renderer takes.
  const [draft, setDraft] = useState(() => ({
    subject: '',
    previewText: '',
    blocks: starterBlocks(user?.name),
    email: { ...EMAIL_DEFAULTS },
  }));
  const [draftId, setDraftId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    if (!currentUser?.uid) return;
    loadData();
    // loadData closes over currentUser.uid only, which is what this depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid]);

  async function loadData() {
    if (!currentUser?.uid) return;
    setLoading(true);
    try {
      const [s, subs, nl] = await Promise.all([
        getSubscriberStats(currentUser.uid),
        getSubscribers(currentUser.uid),
        getNewsletters(currentUser.uid),
      ]);
      setStats(s);
      setSubscribers(subs);
      setNewsletters(nl);
    } catch (err) {
      console.error('Failed to load newsletter data:', err);
      notify('Could not load your newsletter data.', 'error');
    } finally {
      setLoading(false);
    }
  }

  /**
   * Image sections upload straight from the composer, into the same
   * `newsletters/{uid}/` path the old single-image field used. Returns the URL
   * the block stores — the composer merges it into whichever section asked.
   */
  const uploadImage = useCallback(async (file) => {
    const storageRef = ref(storage, `newsletters/${currentUser.uid}/${Date.now()}-${file.name}`);
    await uploadBytes(storageRef, file);
    return getDownloadURL(storageRef);
  }, [currentUser?.uid]);

  /** The denormalized expert fields every newsletter doc carries. */
  const draftPayload = () => ({
    id: draftId,
    expertId: currentUser.uid,
    expertName: user?.name || '',
    expertEmail: user?.email || currentUser.email || '',
    expertHandle: user?.handle || '',
    expertImage: user?.image || null,
    expertHeadline: user?.headline || null,
    subject: (draft.subject || '').trim(),
    previewText: (draft.previewText || '').trim(),
    blocks: draft.blocks,
    email: draft.email,
    // A plain-text mirror of the sections — see saveDraft for why it is kept.
    body: blocksToPlainText(draft.blocks),
  });

  const resetCompose = () => {
    setDraft({
      subject: '',
      previewText: '',
      blocks: starterBlocks(user?.name),
      email: { ...EMAIL_DEFAULTS },
    });
    setDraftId(null);
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      const id = await saveDraft(draftPayload());
      setDraftId(id);
      await loadData();
      notify('Draft saved.', 'success');
    } catch (err) {
      console.error('Failed to save draft:', err);
      notify('Could not save your draft.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSend = async () => {
    if (!draft.subject.trim() || !hasContent(draft.blocks)) {
      notify('A subject and at least one section with something in it are required.', 'error');
      return;
    }
    if (stats.active === 0) {
      notify('No active subscribers yet.', 'warn');
      return;
    }

    setSending(true);
    setSendResult(null);
    setShowConfirm(false);

    try {
      // Saved first, always: the send is driven off the stored doc, so what
      // goes out is exactly what the history will show.
      const id = await saveDraft(draftPayload());
      const result = await sendNewsletter(id);

      setSendResult(result);
      const missed = (result.bounced || 0) + (result.failed || 0);
      notify(
        missed > 0
          ? `Sent to ${result.delivered} subscribers — ${missed} didn't go through.`
          : `Sent to ${result.delivered} subscribers.`,
        missed > 0 ? 'warn' : 'success',
      );
      resetCompose();
      await loadData();
    } catch (err) {
      console.error('Failed to send newsletter:', err);
      setSendResult({ error: err.message });
      notify(err.message || 'Failed to send newsletter.', 'error');
      // A partial send still updated the doc server-side — reload so the
      // history and counters reflect whatever actually went out.
      loadData();
    } finally {
      setSending(false);
    }
  };

  /**
   * Reopens a stored newsletter in the composer.
   *
   * One written before the block editor has only `body` and `imageUrl`, so it
   * is converted to sections on the way in. The stored doc is left alone until
   * the expert saves — a draft they merely looked at is not rewritten into a
   * format the old renderer couldn't read.
   */
  const loadDraft = (nl) => {
    const blocks = Array.isArray(nl.blocks) && nl.blocks.length
      ? nl.blocks
      : legacyBodyToBlocks(nl.body, nl.imageUrl);
    setDraft({
      subject: nl.subject || '',
      previewText: nl.previewText || '',
      blocks: blocks.length ? blocks : starterBlocks(user?.name),
      email: { ...EMAIL_DEFAULTS, ...(nl.email || {}) },
    });
    setDraftId(nl.id);
    setSendResult(null);
    setTab('compose');
  };

  const handleRemoveSubscriber = async (subId) => {
    try {
      await removeSubscriber(subId);
      notify('Subscriber removed.', 'success');
      loadData();
    } catch (err) {
      console.error('Failed to remove subscriber:', err);
      notify('Could not remove that subscriber.', 'error');
    }
  };

  const handleDeleteDraft = async (id) => {
    try {
      await deleteDraft(id);
      if (draftId === id) resetCompose();
      notify('Draft deleted.', 'success');
      loadData();
    } catch (err) {
      console.error('Failed to delete draft:', err);
      notify('Could not delete that draft.', 'error');
    }
  };

  const formatDate = (iso) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  };

  /**
   * Can this row be reopened in the composer?
   *
   * A send in flight can't be — but a doc left in 'sending' by a function that
   * timed out and never reached its own error handler has to be, or it's stuck
   * there forever. Matches NEWSLETTER_STALE_SEND_MS in functions/index.js,
   * which is what actually permits the retry.
   */
  const isEditable = (nl) => {
    if (nl.status === 'sent') return false;
    if (nl.status !== 'sending') return true;
    const startedAt = Date.parse(nl.sendStartedAt || '');
    return !Number.isFinite(startedAt) || Date.now() - startedAt > 30 * 60 * 1000;
  };

  const words = wordCount(draft.blocks);

  /** What the preview and the send both read. */
  const previewDoc = {
    ...draft,
    expertName: user?.name || '',
    expertHandle: user?.handle || '',
    expertImage: user?.image || null,
    expertHeadline: user?.headline || null,
  };

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>
        Loading newsletter…
      </div>
    );
  }

  return (
    <>
      {/* The preview renders the REAL email HTML in a sandboxed iframe — the
          same string the Cloud Function mails. See EmailPreview.jsx. */}
      {showPreview && (
        <EmailPreview
          newsletter={previewDoc}
          expert={{ ...user, email: user?.email || currentUser?.email }}
          onClose={() => setShowPreview(false)}
        />
      )}

      {/* Header */}
      <div style={{ marginBottom: 30 }}>
        <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>Newsletter</h2>
        <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>
          Write and send newsletters to your subscribers. Emails go out as
          {' '}"{user?.name} via mindGigs", with replies coming back to you.
        </p>
      </div>

      {/* Stats */}
      <div className="grid-4" style={{ gap: 16, marginBottom: 28 }}>
        {[
          { label: 'Total Subscribers', val: stats.total, color: 'var(--gd)' },
          { label: 'Active', val: stats.active, color: 'var(--teal)' },
          { label: 'Unsubscribed', val: stats.unsubscribed, color: 'var(--mu)' },
          { label: 'Bounced', val: stats.bounced, color: '#e84444' },
        ].map((s) => (
          <div key={s.label} className="stat-card">
            <div className="stat-label">{s.label}</div>
            <div className="stat-val" style={{ color: s.color }}>{s.val}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{
        display: 'flex', gap: 4, marginBottom: 24, background: 'rgba(0,0,0,0.03)',
        padding: 4, borderRadius: 10, width: 'fit-content', flexWrap: 'wrap',
      }}>
        {[
          { id: 'compose', label: 'Compose', icon: FileText },
          { id: 'subscribers', label: 'Subscribers', icon: Users },
          { id: 'history', label: 'Sent', icon: Clock },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', borderRadius: 8,
              fontSize: '0.82rem', fontWeight: 600,
              background: tab === t.id ? '#fff' : 'transparent',
              color: tab === t.id ? 'var(--gd)' : 'var(--mu)',
              border: 'none', cursor: 'pointer',
              boxShadow: tab === t.id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </div>

      {/* ─── COMPOSE ─── */}
      {tab === 'compose' && (
        <>
          {/* Sending-as sits outside the composer card: it is a fact about the
              account, not something the builder can change. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
            <div style={{
              width: 30, height: 30, borderRadius: '50%', overflow: 'hidden',
              background: 'var(--teal)', display: 'flex', alignItems: 'center',
              justifyContent: 'center', flexShrink: 0,
            }}>
              {user?.image ? (
                <img src={user.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ color: '#fff', fontWeight: 600, fontSize: '0.8rem' }}>
                  {(user?.name || 'E')[0]}
                </span>
              )}
            </div>
            <span style={{ fontWeight: 600, color: 'var(--gd)', fontSize: '0.85rem' }}>
              {user?.name} via mindGigs
            </span>
            <span style={{ color: 'var(--mu)', fontSize: '0.76rem' }}>newsletter@mindgigs.com</span>
            <span style={{ color: 'var(--mu)', fontSize: '0.76rem', marginLeft: 'auto' }}>
              {words} words{draftId ? ' · draft saved' : ''}
            </span>
          </div>

          <BroadcastComposer
            value={draft}
            onChange={setDraft}
            onPreview={() => setShowPreview(true)}
            onUploadImage={uploadImage}
            notify={notify}
          />

        <div className="card" style={{ padding: 20, marginTop: 20 }}>
          {/* Actions */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              className="btn btn-gh"
              onClick={() => setShowPreview(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Eye size={16} /> Preview
            </button>
            <button
              className="btn btn-gh"
              onClick={handleSaveDraft}
              disabled={saving || sending || !draft.subject.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <FileText size={16} /> {saving ? 'Saving…' : 'Save Draft'}
            </button>
            <button
              className="btn btn-gr"
              onClick={() => setShowConfirm(true)}
              disabled={sending || saving || !draft.subject.trim() || !hasContent(draft.blocks) || stats.active === 0}
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}
            >
              <Send size={16} />
              {sending ? 'Sending…' : `Send to ${stats.active} subscribers`}
            </button>
          </div>

          {/* Send confirmation */}
          {showConfirm && (
            <div style={{
              marginTop: 20, padding: 20, background: 'rgba(25,181,166,0.04)',
              border: '1px solid rgba(25,181,166,0.15)', borderRadius: 10,
            }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--gd)', fontWeight: 600, marginBottom: 12 }}>
                Send this newsletter to {stats.active} active subscribers?
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 16 }}>
                Subject: "{draft.subject}" — this can't be undone once it goes out.
              </p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn-gh btn-sm" onClick={() => setShowConfirm(false)} disabled={sending}>
                  Cancel
                </button>
                <button className="btn btn-gr btn-sm" onClick={handleSend} disabled={sending}>
                  {sending ? 'Sending…' : 'Yes, Send Now'}
                </button>
              </div>
            </div>
          )}

          {/* Result. A run that delivered nothing comes back as an error from
              the function, so it can never reach the tick below. Anything that
              partly failed is reported in amber rather than dressed up as a
              clean success. */}
          {sendResult && !sendResult.error && (() => {
            const imperfect = (sendResult.bounced || 0) + (sendResult.failed || 0) > 0;
            return (
              <div style={{
                marginTop: 20, padding: 16, borderRadius: 8,
                background: imperfect ? 'rgba(255,155,81,0.08)' : 'rgba(25,181,166,0.06)',
                border: `1px solid ${imperfect ? 'rgba(255,155,81,0.25)' : 'rgba(25,181,166,0.15)'}`,
              }}>
                <p style={{ fontSize: '0.88rem', fontWeight: 600, color: imperfect ? '#b45309' : 'var(--teal)' }}>
                  {imperfect
                    ? `Sent to ${sendResult.delivered} of ${sendResult.total} subscribers`
                    : '✓ Newsletter sent'}
                </p>
                <p style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 4 }}>
                  Delivered: {sendResult.delivered} · Bounced: {sendResult.bounced} · Failed: {sendResult.failed}
                </p>
              </div>
            );
          })()}
          {sendResult?.error && (
            <div style={{
              marginTop: 20, padding: 16, background: 'rgba(232,68,68,0.06)',
              border: '1px solid rgba(232,68,68,0.15)', borderRadius: 8,
              fontSize: '0.82rem', color: '#e84444',
            }}>
              {sendResult.error}
            </div>
          )}
          </div>
        </>
      )}

      {/* ─── SUBSCRIBERS ─── */}
      {tab === 'subscribers' && (
        <div className="card">
          <div style={{
            padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>
              Subscribers ({stats.active} active)
            </h3>
          </div>
          <div style={{ padding: '0 24px' }}>
            {subscribers.length === 0 ? (
              <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mu)', fontSize: '0.88rem' }}>
                No subscribers yet. Share your profile to grow your audience.
              </div>
            ) : (
              subscribers.map((sub, i) => (
                <div
                  key={sub.id}
                  style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    gap: 12, padding: '14px 0', flexWrap: 'wrap',
                    borderBottom: i < subscribers.length - 1 ? '1px solid rgba(0,0,0,0.04)' : 'none',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--gd)', overflowWrap: 'anywhere' }}>
                      {sub.email}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 2 }}>
                      {formatDate(sub.subscribedAt)} · {sub.source}
                      {sub.name ? ` · ${sub.name}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{
                      fontSize: '0.72rem', fontWeight: 600, padding: '3px 10px', borderRadius: 99,
                      color: sub.status === 'active' ? 'var(--teal)'
                        : sub.status === 'bounced' ? '#e84444' : 'var(--mu)',
                      background: sub.status === 'active' ? 'rgba(25,181,166,0.08)'
                        : sub.status === 'bounced' ? 'rgba(232,68,68,0.08)' : 'rgba(0,0,0,0.04)',
                    }}>
                      {sub.status}
                    </span>
                    {sub.status === 'active' && (
                      <button
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mu)', padding: 4 }}
                        onClick={() => handleRemoveSubscriber(sub.id)}
                        title="Remove subscriber"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ─── HISTORY ─── */}
      {/* Drafts live here too — the compose tab holds one at a time, so this is
          the only way back into an earlier one. */}
      {tab === 'history' && (
        <div className="card">
          <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gd)' }}>
              Newsletters
            </h3>
          </div>
          <div style={{ padding: '0 24px' }}>
            {newsletters.length === 0 ? (
              <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mu)', fontSize: '0.88rem' }}>
                Nothing here yet — write your first newsletter in the Compose tab.
              </div>
            ) : (
              newsletters.map((nl, i) => (
                <div
                  key={nl.id}
                  style={{
                    padding: '16px 0', display: 'flex', justifyContent: 'space-between',
                    alignItems: 'center', gap: 16, flexWrap: 'wrap',
                    borderBottom: i < newsletters.length - 1 ? '1px solid rgba(0,0,0,0.04)' : 'none',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontWeight: 600, color: 'var(--gd)', fontSize: '0.9rem' }}>
                      {nl.subject}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>
                      {nl.status === 'sent'
                        ? `Sent ${formatDate(nl.sentAt)} · ${nl.delivered} delivered`
                        : nl.status === 'draft'
                          ? `Draft · ${formatDate(nl.createdAt)}`
                          : `${nl.status} · ${formatDate(nl.createdAt)}`}
                      {nl.bounced > 0 && ` · ${nl.bounced} bounced`}
                      {nl.failed > 0 && ` · ${nl.failed} failed`}
                    </div>
                    {nl.status === 'failed' && nl.lastError && (
                      <div style={{ fontSize: '0.72rem', color: '#e84444', marginTop: 4, overflowWrap: 'anywhere' }}>
                        {nl.lastError}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isEditable(nl) && (
                      <>
                        <button className="btn btn-gh btn-sm" onClick={() => loadDraft(nl)}>
                          Edit
                        </button>
                        <button
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#e84444', padding: 4 }}
                          onClick={() => handleDeleteDraft(nl.id)}
                          title="Delete draft"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                    <span style={{
                      fontSize: '0.72rem', fontWeight: 600, padding: '4px 10px', borderRadius: 99,
                      background: nl.status === 'sent' ? 'rgba(25,181,166,0.08)'
                        : nl.status === 'draft' ? 'rgba(0,0,0,0.04)' : 'rgba(232,68,68,0.08)',
                      color: nl.status === 'sent' ? 'var(--teal)'
                        : nl.status === 'draft' ? 'var(--mu)' : '#e84444',
                    }}>
                      {nl.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}

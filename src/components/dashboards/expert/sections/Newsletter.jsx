import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import {
  getSubscriberStats, getSubscribers, getNewsletters,
  saveDraft, deleteDraft, removeSubscriber, sendNewsletter,
} from '../../../../services/newsletterService';
import { storage } from '../../../../config/storage';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { newsletterBodyToHtml } from '../../../../utils/newsletterMarkdown';
import {
  Send, Users, Clock, FileText, Image as ImageIcon, Eye, Trash2, ChevronLeft,
} from 'lucide-react';
import { AutoTextarea } from '../../../common/AutoTextarea';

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

  // Compose state
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [imageUrl, setImageUrl] = useState(null);
  const [draftId, setDraftId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const imageInputRef = useRef(null);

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

  const handleImageChange = (e) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  /**
   * Uploads the picked image if there is one, otherwise keeps whatever URL the
   * draft already had. Clears imageFile on success so a save-then-send doesn't
   * upload the same bytes twice.
   */
  const uploadImage = async () => {
    if (!imageFile) return imageUrl;
    const storageRef = ref(
      storage,
      `newsletters/${currentUser.uid}/${Date.now()}-${imageFile.name}`,
    );
    await uploadBytes(storageRef, imageFile);
    const url = await getDownloadURL(storageRef);
    setImageUrl(url);
    setImageFile(null);
    return url;
  };

  /** The denormalized expert fields every newsletter doc carries. */
  const draftPayload = (img) => ({
    id: draftId,
    expertId: currentUser.uid,
    expertName: user?.name || '',
    expertEmail: user?.email || currentUser.email || '',
    expertHandle: user?.handle || '',
    expertImage: user?.image || null,
    expertHeadline: user?.headline || null,
    subject: subject.trim(),
    body,
    imageUrl: img,
  });

  const resetCompose = () => {
    setSubject('');
    setBody('');
    setImageFile(null);
    setImagePreview('');
    setImageUrl(null);
    setDraftId(null);
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      const img = await uploadImage();
      const id = await saveDraft(draftPayload(img));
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
    if (!subject.trim() || !body.trim()) {
      notify('Subject and body are required.', 'error');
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
      const img = await uploadImage();
      const id = await saveDraft(draftPayload(img));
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

  const loadDraft = (nl) => {
    setSubject(nl.subject || '');
    setBody(nl.body || '');
    setImageUrl(nl.imageUrl || null);
    setImagePreview(nl.imageUrl || '');
    setImageFile(null);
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

  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const firstName = user?.name?.split(' ')[0] || 'me';

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center', color: 'var(--mu)' }}>
        Loading newsletter…
      </div>
    );
  }

  /* ─── PREVIEW ─── */
  // Renders the same markup the email will, from the same converter the sender
  // uses — see utils/newsletterMarkdown.js.
  if (showPreview) {
    return (
      <div>
        <button
          className="btn btn-gh btn-sm"
          onClick={() => setShowPreview(false)}
          style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <ChevronLeft size={16} /> Back to editor
        </button>
        <div className="card" style={{ padding: 0, maxWidth: 600, margin: '0 auto', overflow: 'hidden' }}>
          <div style={{ background: 'var(--teal)', padding: '20px 32px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '1rem', fontWeight: 700, color: '#fff' }}>
              mind<span style={{ opacity: 0.8 }}>G</span>igs
            </span>
            <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)' }}>Newsletter</span>
          </div>
          <div style={{ padding: '28px 32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24 }}>
              <div style={{
                width: 48, height: 48, borderRadius: '50%', overflow: 'hidden',
                background: 'linear-gradient(135deg, var(--gd), var(--teal))',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                {user?.image ? (
                  <img src={user.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span style={{ color: '#fff', fontWeight: 700, fontSize: '1.1rem' }}>
                    {(user?.name || 'E')[0].toUpperCase()}
                  </span>
                )}
              </div>
              <div>
                <div style={{ fontWeight: 700, color: 'var(--gd)', fontSize: '0.95rem' }}>{user?.name}</div>
                {user?.headline && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--mu)' }}>{user.headline}</div>
                )}
              </div>
            </div>
            <div style={{ height: 1, background: 'rgba(0,0,0,0.06)', marginBottom: 24 }} />
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 16, lineHeight: 1.3 }}>
              {subject || 'Newsletter subject'}
            </h2>
            {imagePreview && (
              <img src={imagePreview} alt="" style={{ width: '100%', borderRadius: 8, marginBottom: 20 }} />
            )}
            <div
              style={{ fontSize: '0.92rem', color: 'var(--sl)', lineHeight: 1.7 }}
              // Safe: newsletterBodyToHtml escapes the expert's text before
              // applying the mini formatting syntax, so nothing typed into the
              // textarea can reach the DOM as markup.
              dangerouslySetInnerHTML={{
                __html: newsletterBodyToHtml(body || 'Newsletter body…'),
              }}
            />
            <div style={{ marginTop: 32, textAlign: 'center' }}>
              <span style={{
                display: 'inline-block', background: 'var(--teal)', color: '#fff',
                padding: '12px 28px', borderRadius: 8, fontWeight: 600, fontSize: '0.9rem',
              }}>
                Book a Session with {firstName} →
              </span>
              <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 8 }}>
                mindgigs.com/{user?.handle}
              </div>
            </div>
          </div>
          <div style={{
            borderTop: '1px solid rgba(0,0,0,0.06)', padding: '16px 32px',
            fontSize: '0.72rem', color: 'var(--mu)', lineHeight: 1.6,
          }}>
            You received this because you subscribed to {user?.name}'s newsletter on mindGigs.
            <br />
            <span style={{ color: 'var(--teal)' }}>Unsubscribe</span>{' · '}mindgigs.com
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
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
        <div className="card" style={{ padding: 32 }}>
          <div style={{ marginBottom: 24 }}>
            <div style={{
              fontSize: '0.78rem', fontWeight: 700, color: 'var(--mu)',
              textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6,
            }}>
              Sending as
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{
                width: 32, height: 32, borderRadius: '50%', overflow: 'hidden',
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
              <div>
                <span style={{ fontWeight: 600, color: 'var(--gd)', fontSize: '0.88rem' }}>
                  {user?.name} via mindGigs
                </span>
                <span style={{ color: 'var(--mu)', fontSize: '0.78rem', marginLeft: 8 }}>
                  newsletter@mindgigs.com
                </span>
              </div>
            </div>
          </div>

          <div className="field">
            <label className="label">Subject</label>
            <input
              className="input"
              placeholder="What's this newsletter about?"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              style={{ fontSize: '1rem', fontWeight: 600 }}
            />
          </div>

          <div className="field">
            <label className="label">Body</label>
            <AutoTextarea
              className="textarea"
              placeholder={'Write your newsletter content here…\n\n**bold text** for emphasis\n*italic* for a lighter touch\n[link text](https://url.com) for links\n\nKeep it personal and valuable — your subscribers signed up because they want to hear from you.'}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              style={{ minHeight: 280, fontSize: '0.92rem', lineHeight: 1.7 }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 4 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--mu)' }}>
                Supports **bold**, *italic*, and [links](https://…)
              </span>
              <span style={{ fontSize: '0.72rem', color: 'var(--mu)', whiteSpace: 'nowrap' }}>
                {wordCount} words
              </span>
            </div>
          </div>

          <div className="field">
            <label className="label">Image (optional)</label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 16,
              border: '2px dashed rgba(25,181,166,0.2)', borderRadius: 'var(--rsm)',
              padding: 16, cursor: 'pointer', background: 'var(--gmt)',
            }}>
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt=""
                  style={{ width: 80, height: 56, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <div style={{
                  width: 56, height: 56, borderRadius: 8, display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  background: 'rgba(25,181,166,0.08)', flexShrink: 0,
                }}>
                  <ImageIcon size={22} color="var(--teal)" />
                </div>
              )}
              <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>
                {imageFile ? imageFile.name : 'Upload an image (PNG, JPG, WebP)'}
              </div>
              <input
                type="file"
                style={{ display: 'none' }}
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageChange}
                ref={imageInputRef}
              />
            </label>
            {imagePreview && (
              <button
                style={{
                  fontSize: '0.75rem', color: '#e84444', cursor: 'pointer',
                  background: 'none', border: 'none', marginTop: 6, padding: 0,
                }}
                onClick={() => {
                  setImageFile(null);
                  setImagePreview('');
                  setImageUrl(null);
                  if (imageInputRef.current) imageInputRef.current.value = '';
                }}
              >
                Remove image
              </button>
            )}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
            <button
              className="btn btn-gh"
              onClick={() => setShowPreview(true)}
              disabled={!subject.trim() && !body.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Eye size={16} /> Preview
            </button>
            <button
              className="btn btn-gh"
              onClick={handleSaveDraft}
              disabled={saving || sending || !subject.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <FileText size={16} /> {saving ? 'Saving…' : 'Save Draft'}
            </button>
            <button
              className="btn btn-gr"
              onClick={() => setShowConfirm(true)}
              disabled={sending || saving || !subject.trim() || !body.trim() || stats.active === 0}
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
                Subject: "{subject}" — this can't be undone once it goes out.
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

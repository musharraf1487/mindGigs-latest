import React, { useState, useEffect, useRef } from 'react';
import { Trash2, Clock, Calendar } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { ReorderArrows } from '../../../common/ReorderArrows';
import { PriceInput } from '../../../common/PriceInput';
import { CurrencySelect } from '../../../common/CurrencySelect';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { formatOfferPrice } from '../../../../utils/price';
import { currencyOf } from '../../../../utils/currency';
import { toPlainText } from '../../../../utils/richTextSyntax';
import { sanitizeForFirestore, firestoreErrorMessage } from '../../../../utils/firestoreSafe';

const EMPTY_SESSION = {
  title: '',
  duration: '',
  price: '',
  desc: '',
  active: true,
};

function SessionModal({ session, onSave, onClose, onDelete }) {
  const { currency } = useAuth();
  const isNew = !session;
  // Merged over the empty shape so records written by the onboarding wizard
  // (which sets only a subset of fields) still open with every input
  // controlled and no undefined in the payload Firestore receives.
  // title/price are forced to strings: the wizard stores `price: null` when the
  // expert leaves the price blank, and the null threw on `form.price.trim()`
  // below — the submit handler died mid-way, so Save did nothing and said
  // nothing either.
  const [form, setForm] = useState({
    ...EMPTY_SESSION,
    ...(session || {}),
    title: String(session?.title ?? ''),
    price: String(session?.price ?? ''),
    // Per-item currency, seeded from the account currency for a new session.
    currency: currencyOf(session?.currency || currency).code,
  });

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = String(form.title ?? '').trim();
    const price = String(form.price ?? '').trim();
    if (!title || !price) return;
    onSave({ ...form, title, price });
  };

  return (
    <div className="mg-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mg-modal-panel">
        <div className="mg-modal-head">
          <div>
            <div className="mg-modal-title">{isNew ? 'Create 1:1 Session' : 'Edit Session'}</div>
            <div className="mg-modal-sub">
              {isNew ? 'Add a bookable time slot clients can purchase.' : 'Update your session details.'}
            </div>
          </div>
          <button type="button" className="mg-modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mg-modal-form">
          <div className="mg-modal-body">
            <div className="mg-form-stack">
              {/* Left: the facts about the session. Right: the pitch, which is
                  the only field that wants real height. */}
              <div className="mg-form-group">
                <div className="mg-field">
                  <label className="mg-field-label">Session Title <span className="req">*</span></label>
                  <input className="input" type="text" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. 60-min Strategy Deep Dive" required style={{ width: '100%' }} />
                </div>
                <div className="mg-field is-short">
                  <label className="mg-field-label">Price <span className="req">*</span></label>
                  <PriceInput currency={form.currency} value={form.price} onChange={(v) => set('price', v)} placeholder="e.g. 250" required />
                </div>
                <div className="mg-field is-short">
                  <label className="mg-field-label">Currency <span className="req">*</span></label>
                  <CurrencySelect value={form.currency} onChange={(v) => set('currency', v)} />
                </div>
                <div className="mg-field is-short">
                  <label className="mg-field-label">Duration</label>
                  <input className="input" type="text" value={form.duration} onChange={(e) => set('duration', e.target.value)} placeholder="e.g. 60 min" style={{ width: '100%' }} />
                </div>
              </div>

              <div className="mg-form-group">
                <div className="mg-field">
                  <label className="mg-field-label">Description</label>
                  <RichTextEditor
                    value={form.desc}
                    onChange={(v) => set('desc', v)}
                    placeholder="What will clients get out of this session?"
                    minHeight={150}
                  />
                </div>
              </div>

              <div className="mg-form-group">
                <div className="mg-switch-row">
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Active Listing</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Visible to clients when enabled</div>
                  </div>
                  <div onClick={() => set('active', !form.active)} role="switch" aria-checked={form.active} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0, background: form.active ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
                    <div style={{ position: 'absolute', top: 3, left: form.active ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pinned: Save no longer sits at the bottom of a scroll, and Delete
              is kept well away from it. */}
          <div className="mg-modal-foot">
            {!isNew && onDelete && (
              <button type="button" className="mg-modal-delete" onClick={onDelete}>
                <Trash2 size={14} /> Delete
              </button>
            )}
            <div className="mg-modal-actions">
              <button type="button" onClick={onClose} className="btn btn-gh">Cancel</button>
              <button type="submit" className="btn btn-gr">{isNew ? 'Create Session' : 'Save Changes'}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function Sessions({ user, expertData, notify }) {
  const { currentUser, refreshUserData } = useAuth();

  // Position-derived rather than random: a profile refresh landing while the
  // edit modal is open must rebuild the list with the SAME ids, or the open
  // modal's id matches nothing on save and the edit vanishes silently.
  const buildInitial = (list) => (list || []).map((s, i) => ({ ...s, id: s.id || `session-${i}`, active: s.active ?? true }));

  const [sessions, setSessions] = useState(() => buildInitial(user?.sessionsList || expertData?.sessionsList));
  const [showCreate, setShowCreate] = useState(false);
  const [editSession, setEditSession] = useState(null);

  useEffect(() => {
    setSessions(buildInitial(user?.sessionsList || expertData?.sessionsList));
  }, [user, expertData]);

  // Returns whether the write landed — callers must await it before claiming
  // success, or a failed save still reports "Session created successfully!"
  // and is contradicted a moment later by the error toast.
  const saveToFirestore = async (updated) => {
    if (!currentUser) return true;
    // Sanitized because one undefined anywhere in the array makes the SDK
    // reject the whole write client-side, which surfaces as a save that fails
    // for no visible reason.
    const sessionsList = sanitizeForFirestore(updated.map(({ id, ...rest }) => rest));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { sessionsList });
      refreshUserData(); // fire-and-forget resync; not part of the save result
      return true;
    } catch (err) {
      console.error('Failed to save sessions to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  const handleCreate = async (form) => {
    const previous = sessions;
    const newSession = { ...form, id: Date.now().toString(36) };
    const updated = [newSession, ...sessions];
    setSessions(updated);
    setShowCreate(false);
    if (await saveToFirestore(updated)) notify && notify('Session created successfully!');
    else setSessions(previous);
  };

  const handleEdit = async (form) => {
    const previous = sessions;
    const updated = sessions.map((s) => (s.id === editSession.id ? { ...form, id: s.id } : s));
    setSessions(updated);
    setEditSession(null);
    if (await saveToFirestore(updated)) notify && notify('Session updated!');
    else setSessions(previous);
  };

  const handleDelete = async () => {
    const previous = sessions;
    const updated = sessions.filter((s) => s.id !== editSession.id);
    setSessions(updated);
    setEditSession(null);
    if (await saveToFirestore(updated)) notify && notify('Session deleted.');
    else setSessions(previous);
  };

  const handleMove = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= sessions.length) return;
    const previous = sessions;
    const updated = [...sessions];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    setSessions(updated);
    if (!await saveToFirestore(updated)) setSessions(previous);
  };

  return (
    <>
      {showCreate && <SessionModal session={null} onSave={handleCreate} onClose={() => setShowCreate(false)} />}
      {editSession && <SessionModal session={editSession} onSave={handleEdit} onClose={() => setEditSession(null)} onDelete={handleDelete} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 30 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>1:1 Sessions</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Manage the bookable time slots clients can purchase.</p>
        </div>
        <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ Create Session</button>
      </div>

      {sessions.length > 0 ? (
        <div className="offer-grid">
          {sessions.map((s, i) => {
            // Clamped plain text — see the note in Offers.jsx and
            // .offer-card-desc in components.css for why the preview isn't the
            // rendered rich text.
            const desc = toPlainText(s.desc);
            return (
              <div key={s.id} className="offer-card">
                <div className="offer-card-head">
                  <h3 className="offer-card-title">{s.title}</h3>
                  <div className="offer-card-price">{formatOfferPrice(s.price, s.currency || user)}</div>
                </div>

                <div className="offer-card-meta">
                  <span className="offer-card-type">Session</span>
                  {s.duration && (
                    <span className="offer-card-meta-text" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={12} /> {s.duration}
                    </span>
                  )}
                  {!s.active && <span className="offer-card-status">Inactive</span>}
                </div>

                <div className={`offer-card-desc${desc ? '' : ' is-empty'}`}>
                  {desc || 'No description provided.'}
                </div>

                <div className="offer-card-foot">
                  <ReorderArrows
                    onMoveUp={() => handleMove(i, -1)}
                    onMoveDown={() => handleMove(i, 1)}
                    disableUp={i === 0}
                    disableDown={i === sessions.length - 1}
                  />
                  <div className="offer-card-actions">
                    <button className="offer-btn offer-btn-primary" onClick={() => setEditSession(s)}>Edit</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="offer-empty">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><Calendar size={40} color="var(--teal)" /></div>
          <h3 style={{ fontSize: '1.1rem', color: 'var(--gd)', marginBottom: 6 }}>No sessions yet</h3>
          <p style={{ maxWidth: 320, margin: '0 auto 20px' }}>Create your first 1:1 session so clients can book time with you.</p>
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>Create My First Session</button>
        </div>
      )}
    </>
  );
}

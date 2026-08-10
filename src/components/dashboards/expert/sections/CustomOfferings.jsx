import React, { useState, useEffect, useRef } from 'react';
import { Trash2, Sparkles } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { ReorderArrows } from '../../../common/ReorderArrows';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { PriceInput } from '../../../common/PriceInput';
import { formatOfferPrice } from '../../../../utils/price';
import { renderFormattedText } from '../../../../utils/richText';
import { sanitizeForFirestore, firestoreErrorMessage } from '../../../../utils/firestoreSafe';

const EMPTY_OFFERING = {
  title: '',
  type: '',
  price: '',
  desc: '',
  active: true,
};

function OfferingModal({ offering, onSave, onClose, onDelete }) {
  const { currency } = useAuth();
  const isNew = !offering;
  // Merged over the empty shape so records written by the onboarding wizard
  // (which sets only a subset of fields) still open with every input
  // controlled and no undefined in the payload Firestore receives.
  // title/price are forced to strings: the onboarding wizard stores
  // `price: null` when the expert leaves the price blank, and a null reaching
  // .trim() kills the submit handler mid-way — Save then does nothing and says
  // nothing, which reads as the offering being uneditable.
  const [form, setForm] = useState({
    ...EMPTY_OFFERING,
    ...(offering || {}),
    title: String(offering?.title ?? ''),
    price: String(offering?.price ?? ''),
  });

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = String(form.title ?? '').trim();
    if (!title) return;
    onSave({ ...form, title, price: String(form.price ?? '').trim() });
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 560, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ padding: '24px 28px', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
          <div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)' }}>{isNew ? '+ List a Custom Offering' : 'Edit Offering'}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: 2 }}>
              {isNew ? "Pitch any idea that doesn't fit sessions, subscriptions, or products." : 'Update your offering details.'}
            </div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sl)', fontWeight: 700 }}>×</button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 28 }}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Title <span style={{ color: '#e84444' }}>*</span></label>
            <input className="input" type="text" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Custom Workshop for Your Team" required style={{ width: '100%' }} />
          </div>

          <div className="grid-2" style={{ gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
                Category <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input className="input" type="text" value={form.type} onChange={(e) => set('type', e.target.value)} placeholder="e.g. Workshop" style={{ width: '100%' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
                Price <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(optional)</span>
              </label>
              <PriceInput currency={currency} value={form.price} onChange={(v) => set('price', v)} placeholder="e.g. 500 or leave blank" />
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Description</label>
            <RichTextEditor
              value={form.desc}
              onChange={(v) => set('desc', v)}
              placeholder="Describe what this offering includes..."
              minHeight={130}
            />
          </div>

          <p style={{ fontSize: '0.78rem', color: 'var(--mu)', marginBottom: 20, lineHeight: 1.5 }}>
            Every offering shows both a "Book a Call" and a "Buy Now" button on your public profile — clients can either schedule a free call with you or pay for this offering directly.
          </p>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, padding: '14px 16px', background: 'rgba(0,0,0,0.02)', borderRadius: 10 }}>
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Active Listing</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Visible on your public profile</div>
            </div>
            <div onClick={() => set('active', !form.active)} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', background: form.active ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
              <div style={{ position: 'absolute', top: 3, left: form.active ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" onClick={onClose} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
            <button type="submit" className="btn btn-gr" style={{ flex: 2 }}>{isNew ? 'List Offering' : 'Save Changes'}</button>
          </div>

          {!isNew && onDelete && (
            <>
              <div style={{ height: 1, background: 'rgba(0,0,0,0.06)', margin: '20px 0 16px' }} />
              <button
                type="button"
                onClick={onDelete}
                style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.06)', color: '#e84444', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem', transition: 'background 0.15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                onMouseOver={(e) => (e.currentTarget.style.background = 'rgba(232,68,68,0.14)')}
                onMouseOut={(e) => (e.currentTarget.style.background = 'rgba(232,68,68,0.06)')}
              >
                <Trash2 size={14} /> Delete Offering
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

export function CustomOfferings({ user, expertData, notify }) {
  const { currentUser, refreshUserData } = useAuth();

  // Position-derived rather than random: a profile refresh landing while the
  // edit modal is open must rebuild the list with the SAME ids, or the open
  // modal's id matches nothing on save and the edit vanishes silently.
  const buildInitial = (list) => (list || []).map((o, i) => ({ ...o, id: o.id || `offering-${i}`, active: o.active ?? true }));

  const [offerings, setOfferings] = useState(() => buildInitial(user?.customOfferingsList || expertData?.customOfferingsList));
  const [showCreate, setShowCreate] = useState(false);
  const [editOffering, setEditOffering] = useState(null);

  useEffect(() => {
    setOfferings(buildInitial(user?.customOfferingsList || expertData?.customOfferingsList));
  }, [user, expertData]);

  // Returns whether the write landed — callers must await it before claiming
  // success, or a failed save still reports "Offering listed successfully!"
  // and is contradicted a moment later by the error toast.
  const saveToFirestore = async (updated) => {
    if (!currentUser) return true;
    // Sanitized because one undefined anywhere in the array makes the SDK
    // reject the whole write client-side, which surfaces as a save that fails
    // for no visible reason.
    const customOfferingsList = sanitizeForFirestore(updated.map(({ id, ...rest }) => rest));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { customOfferingsList });
      refreshUserData(); // fire-and-forget resync; not part of the save result
      return true;
    } catch (err) {
      console.error('Failed to save custom offerings to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  const handleCreate = async (form) => {
    const previous = offerings;
    const newOffering = { ...form, id: Date.now().toString(36) };
    const updated = [newOffering, ...offerings];
    setOfferings(updated);
    setShowCreate(false);
    if (await saveToFirestore(updated)) notify && notify('Offering listed successfully!');
    else setOfferings(previous);
  };

  const handleEdit = async (form) => {
    const previous = offerings;
    const updated = offerings.map((o) => (o.id === editOffering.id ? { ...form, id: o.id } : o));
    setOfferings(updated);
    setEditOffering(null);
    if (await saveToFirestore(updated)) notify && notify('Offering updated!');
    else setOfferings(previous);
  };

  const handleDelete = async () => {
    const previous = offerings;
    const updated = offerings.filter((o) => o.id !== editOffering.id);
    setOfferings(updated);
    setEditOffering(null);
    if (await saveToFirestore(updated)) notify && notify('Offering deleted.');
    else setOfferings(previous);
  };

  const handleMove = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= offerings.length) return;
    const previous = offerings;
    const updated = [...offerings];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    setOfferings(updated);
    if (!await saveToFirestore(updated)) setOfferings(previous);
  };

  return (
    <>
      {showCreate && <OfferingModal offering={null} onSave={handleCreate} onClose={() => setShowCreate(false)} />}
      {editOffering && <OfferingModal offering={editOffering} onSave={handleEdit} onClose={() => setEditOffering(null)} onDelete={handleDelete} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 30 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>Custom Offerings</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>List any idea that doesn't fit sessions, subscriptions, or products — with your own price and call to action.</p>
        </div>
        <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ List an Idea</button>
      </div>

      {offerings.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {offerings.map((o, i) => (
            <div
              key={o.id}
              className="card"
              style={{ padding: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', transition: 'transform 0.2s, box-shadow 0.2s' }}
              onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.1)'; }}
              onMouseOut={(e) => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = ''; }}
            >
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)' }}>{o.title}</h3>
                  {o.type && <span className="tag tag-tl" style={{ fontSize: '0.65rem' }}>{o.type}</span>}
                  {!o.active && <span className="tag tag-gh" style={{ fontSize: '0.65rem' }}>Inactive</span>}
                </div>
                {o.desc ? (
                  <div style={{ fontSize: '0.85rem', color: 'var(--sl)', lineHeight: 1.5 }}>{renderFormattedText(o.desc)}</div>
                ) : (
                  <p style={{ fontSize: '0.85rem', color: 'var(--sl)', lineHeight: 1.5 }}>No description provided.</p>
                )}
                <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 8 }}>Buttons: <strong style={{ color: 'var(--teal)' }}>Book a Call · Buy Now</strong></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, minWidth: 120 }}>
                <ReorderArrows
                  onMoveUp={() => handleMove(i, -1)}
                  onMoveDown={() => handleMove(i, 1)}
                  disableUp={i === 0}
                  disableDown={i === offerings.length - 1}
                />
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--gb)' }}>{o.price ? formatOfferPrice(o.price, user) : 'Custom'}</div>
                <button className="btn btn-sm btn-gh" onClick={() => setEditOffering(o)}>✏️ Edit</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card" style={{ padding: '100px 20px', textAlign: 'center', color: 'var(--mu)' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}><Sparkles size={48} color="var(--teal)" /></div>
          <h3 style={{ fontSize: '1.2rem', color: 'var(--gd)', marginBottom: 8 }}>No custom offerings yet</h3>
          <p style={{ maxWidth: 360, margin: '0 auto 24px' }}>Have an idea that doesn't fit a session, subscription, or product? List it here with your own title, price, and call to action.</p>
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ List an Idea</button>
        </div>
      )}
    </>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { Trash2, Users, Check, RefreshCw, AlertTriangle, X, ExternalLink } from 'lucide-react';
import { usePlatformConfig } from '../../../../context/PlatformConfigContext';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { storage } from '../../../../config/storage';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getExpertSubscriptions } from '../../../../services/subscriptionService';
import { ReorderArrows } from '../../../common/ReorderArrows';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { PriceInput } from '../../../common/PriceInput';
import { renderFormattedText } from '../../../../utils/richText';
import { formatOfferPrice } from '../../../../utils/price';
import { safeExternalUrl, isBlankOrSafeUrl } from '../../../../utils/externalUrl';
import { sanitizeForFirestore, firestoreErrorMessage } from '../../../../utils/firestoreSafe';

const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];

const EMPTY_SUB = {
  title: '',
  desc: '',
  price: '',
  subscribers: 0,
  active: true,
  imageUrl: null,
  // Optional. When set, the plan is a signpost to a subscription the expert
  // runs elsewhere (Substack, Patreon, a private community) and the public
  // profile's Subscribe button opens it instead of starting a Stripe checkout.
  // Blank means the plan is sold through mindGigs as before.
  link: '',
  benefits: ['', '', ''], // Start with 3 empty benefits
};

// Benefits are free text typed by the expert, but a plan written by an older
// build (or by the onboarding wizard, which writes none at all) can arrive as
// undefined, a string, or a list with nulls in it. Everything downstream calls
// .trim() on each entry, so coerce once here rather than guarding at every use.
function normalizeBenefits(benefits) {
  if (!Array.isArray(benefits)) return [];
  return benefits.map(b => String(b ?? ''));
}

// The numeric mirror of `price` that the onboarding wizard writes and
// convertPrices keeps in step during a currency switch. Nothing displays it,
// but leaving it stale after a manual price edit makes the two disagree about
// what the plan costs — and the currency converter trusts it.
function priceToNumber(price) {
  const num = parseFloat(String(price ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

function SubImageThumb({ imageUrl, size = 64 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        overflow: 'hidden',
        flexShrink: 0,
        background: imageUrl ? '#fff' : 'linear-gradient(135deg, var(--gd), var(--teal))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 2px 10px rgba(0,0,0,0.16)',
      }}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <RefreshCw size={size * 0.4} color="#fff" opacity={0.85} />
      )}
    </div>
  );
}

function SubModal({ sub, onSave, onClose, onDelete, notify }) {
  const { currentUser, currency } = useAuth();
  const isNew = !sub;
  // Merged over EMPTY_SUB, never used raw: the onboarding wizard writes a plan
  // with only {title, price, priceNum, desc}, so an expert editing the plan
  // they created during signup hit `form.benefits.map` on undefined and the
  // modal blew up. It also keeps every input controlled and guarantees no
  // undefined reaches Firestore, which rejects the whole write.
  //
  // title/price are forced to strings for the same reason: the wizard stores
  // `price: null` when the expert leaves the price blank, and the null then
  // threw on `form.price.trim()` below — the submit handler died mid-way, so
  // Save Changes did nothing at all and reported nothing either.
  const [form, setForm] = useState({
    ...EMPTY_SUB,
    ...(sub || {}),
    title: String(sub?.title ?? ''),
    price: String(sub?.price ?? ''),
    // A plan with nothing stored (the wizard writes no benefits at all) opens
    // with the same three blank rows a new plan does — blanks are filtered out
    // of the card, so an expert who wants none simply leaves them empty.
    benefits: normalizeBenefits(sub?.benefits).length
      ? normalizeBenefits(sub.benefits)
      : [...EMPTY_SUB.benefits],
  });
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(sub?.imageUrl || null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const handleImageFile = (file) => {
    if (!file || !ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      notify && notify('Please upload a PNG or JPEG image.', 'warn');
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleImageDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  };

  const removeImage = (e) => {
    e.stopPropagation();
    setImageFile(null);
    setImagePreview(null);
    setForm(p => ({ ...p, imageUrl: null }));
  };

  // Shown inline under the link field. Blank is fine — the field is optional —
  // so only a non-empty value that won't normalize counts as wrong.
  const linkInvalid = !isBlankOrSafeUrl(form.link);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const title = String(form.title ?? '').trim();
    const price = String(form.price ?? '').trim();
    // Say why rather than returning in silence — a plan saved without a price
    // by the onboarding wizard opens with the field empty, and a dead Save
    // button reads as the whole editor being broken.
    if (!title) {
      notify && notify('Give the plan a title.', 'warn');
      return;
    }
    if (!price) {
      notify && notify('Enter a monthly price for the plan.', 'warn');
      return;
    }
    if (linkInvalid) {
      notify && notify('Enter a valid https:// link, or clear the field to sell through mindGigs.', 'warn');
      return;
    }
    setUploading(true);
    try {
      let imageUrl = form.imageUrl || null;
      if (imageFile && currentUser) {
        const imageRef = ref(storage, `subscriptions/${currentUser.uid}/${Date.now()}-${imageFile.name}`);
        await uploadBytes(imageRef, imageFile);
        imageUrl = await getDownloadURL(imageRef);
      }
      // Stored normalized ("substack.com/x" -> "https://substack.com/x") so the
      // public profile never has to re-derive a scheme at click time.
      onSave({
        ...form,
        title,
        price,
        imageUrl,
        link: safeExternalUrl(form.link) || '',
        benefits: normalizeBenefits(form.benefits),
        // Only re-mirrored when the plan already carries it — adding it to
        // plans that never had one would spread a field nothing reads.
        ...(form.priceNum !== undefined ? { priceNum: priceToNumber(price) } : {}),
      });
    } catch (err) {
      console.error('Failed to upload subscription image:', err);
      notify && notify('Failed to upload image. Please try again.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const updateBenefit = (idx, val) => {
    const newBenefits = [...form.benefits];
    newBenefits[idx] = val;
    setForm(p => ({ ...p, benefits: newBenefits }));
  };

  const addBenefit = () => {
    setForm(p => ({ ...p, benefits: [...p.benefits, ''] }));
  };

  const removeBenefit = (idx) => {
    setForm(p => ({ ...p, benefits: p.benefits.filter((_, i) => i !== idx) }));
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 560, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ padding: '24px 28px', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
          <div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)' }}>{isNew ? 'Create Subscription Plan' : 'Edit Subscription Plan'}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: 2 }}>Define the recurring plan details.</div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sl)', fontWeight: 700 }}>×</button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 28 }}>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
              Plan Image <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(PNG or JPG, optional)</span>
            </label>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleImageDrop}
              onClick={() => document.getElementById('sub-image-input').click()}
              style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: 16,
                border: `2px dashed ${dragging ? 'var(--teal)' : 'rgba(0,0,0,0.12)'}`,
                borderRadius: 12, cursor: 'pointer', transition: 'all 0.2s',
                background: dragging ? 'rgba(26,184,160,0.04)' : 'rgba(0,0,0,0.01)',
              }}
            >
              <input
                id="sub-image-input"
                type="file"
                accept="image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => handleImageFile(e.target.files[0])}
              />
              <div style={{ position: 'relative' }}>
                <SubImageThumb imageUrl={imagePreview} />
                {imagePreview && (
                  <button
                    type="button"
                    onClick={removeImage}
                    style={{ position: 'absolute', top: -8, right: -8, width: 22, height: 22, borderRadius: '50%', background: '#fff', border: '1px solid rgba(0,0,0,0.12)', boxShadow: '0 2px 6px rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <X size={12} color="var(--sl)" />
                  </button>
                )}
              </div>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>
                  {imagePreview ? 'Change plan image' : 'Upload plan image'}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>
                  Drag & drop or click to browse · shown on your public profile
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Plan Title *</label>
            <input className="input" type="text" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. VIP Inner Circle" required style={{ width: '100%' }} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Description</label>
            <RichTextEditor
              value={form.desc || ''}
              onChange={(v) => setForm(p => ({ ...p, desc: v }))}
              placeholder="What is this membership plan for?"
              minHeight={130}
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Monthly Price *</label>
            <PriceInput currency={currency} value={form.price} onChange={v => setForm(p => ({ ...p, price: v }))} placeholder="e.g. 199/mo" required />
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
              External Subscription Link <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(optional)</span>
            </label>
            <input
              className="input"
              type="url"
              value={form.link || ''}
              onChange={e => setForm(p => ({ ...p, link: e.target.value }))}
              placeholder="https://yourname.substack.com"
              style={{ width: '100%' }}
            />
            <div style={{
              fontSize: '0.75rem', marginTop: 6, lineHeight: 1.5,
              color: linkInvalid ? '#e84444' : 'var(--mu)',
            }}>
              {linkInvalid
                ? 'That doesn’t look like a valid web address. Use a full https:// link.'
                : 'Leave blank to sell this plan through mindGigs. If you add a link, Subscribe sends visitors straight there — no checkout, and no commission is earned on it.'}
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Included Benefits</label>
            {form.benefits.map((b, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <input className="input" type="text" value={b} onChange={e => updateBenefit(i, e.target.value)} placeholder="e.g. Weekly Q&A calls" style={{ flex: 1 }} />
                <button type="button" onClick={() => removeBenefit(i)} style={{ width: 44, height: 44, borderRadius: 8, border: '1px solid rgba(0,0,0,0.1)', background: 'rgba(0,0,0,0.02)', cursor: 'pointer', color: 'var(--mu)', fontSize: '1.2rem' }}>×</button>
              </div>
            ))}
            <button type="button" onClick={addBenefit} style={{ fontSize: '0.8rem', color: 'var(--teal)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0' }}>+ Add Benefit</button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, padding: '14px 16px', background: 'rgba(0,0,0,0.02)', borderRadius: 10 }}>
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Active Plan</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Allow new subscribers to join</div>
            </div>
            <div onClick={() => setForm(p => ({ ...p, active: !p.active }))} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', background: form.active ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
              <div style={{ position: 'absolute', top: 3, left: form.active ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" onClick={onClose} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
            <button type="submit" className="btn btn-gr" style={{ flex: 2 }} disabled={uploading}>{uploading ? 'Uploading...' : isNew ? 'Create Plan' : 'Save Changes'}</button>
          </div>

          {!isNew && onDelete && (
            <>
              <div style={{ height: 1, background: 'rgba(0,0,0,0.06)', margin: '20px 0 16px' }} />
              <button
                type="button"
                onClick={onDelete}
                style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.06)', color: '#e84444', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem', transition: 'background 0.15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                onMouseOver={e => e.currentTarget.style.background = 'rgba(232,68,68,0.14)'}
                onMouseOut={e => e.currentTarget.style.background = 'rgba(232,68,68,0.06)'}
              >
                <Trash2 size={14} /> Delete Plan
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

export function Subscriptions({ user, expertData, notify }) {
  const { currentUser, refreshUserData } = useAuth();
  const { features } = usePlatformConfig();

  // NB: the feature-flag early return lives at the BOTTOM of this component,
  // after every hook. Platform config loads asynchronously, so the flag flips
  // from undefined to false while the section is already mounted — returning
  // early up here skipped the hooks below on that render and took the whole
  // tab down with "rendered fewer hooks than expected".

  // Every stored plan gets a local id on the way in, exactly as Sessions,
  // Books, Products, Highlights and Custom Offerings do.
  //
  // This section used to skip that step and match plans by `p.id || p.title`
  // instead, which broke editing outright for anyone whose plan came from the
  // onboarding wizard: the wizard writes no id, so the edit built
  // `{ ...form, id: p.id || form.id }` with BOTH sides undefined, and the Web
  // SDK rejects an entire updateDoc() payload containing a single undefined —
  // client-side, before any request. Every edit of such a plan (changing the
  // price being the common one) died as "Failed to save changes to database."
  //
  // The id lives in local state only and is stripped before the write, so
  // nothing on the public profile (which matches plans by title) is affected.
  // The fallback id is derived from position rather than random, so a profile
  // refresh landing while the edit modal is open rebuilds the list with the
  // SAME ids — with random ones, the open modal's id would match nothing on
  // save and the edit would vanish without a word.
  const buildInitial = (list) => (list || []).map((p, i) => ({
    ...p,
    id: p.id || `sub-${i}`,
    title: String(p.title ?? ''),
    price: String(p.price ?? ''),
    benefits: normalizeBenefits(p.benefits),
    active: p.active ?? true,
    subscribers: p.subscribers ?? 0,
  }));

  // Use local state initialized from expertData or the user document
  const [plans, setPlans] = useState(() => buildInitial(user?.subscriptionsList || expertData?.subscriptionsList));
  const [showCreate, setShowCreate] = useState(false);
  const [editPlan, setEditPlan] = useState(null);

  // Real subscription records for this expert — drives both the table below
  // and each plan's Active Members count.
  const [subs, setSubs] = useState([]);
  const [loadingSubs, setLoadingSubs] = useState(true);

  // Initialize plans from the active user profile or fallback to mock
  useEffect(() => {
    setPlans(buildInitial(user?.subscriptionsList || expertData?.subscriptionsList));
  }, [user, expertData]);

  // Real subscribers, from the `subscriptions` collection.
  //
  // This used to read the expert's BOOKINGS and keep any whose title contained
  // "month" or "subscription" — so a one-off session called "3-Month Reset"
  // appeared as a subscriber, and an unpaid booking appeared as one too, since
  // nothing checked whether money had moved. Subscription docs are written
  // only by stripeWebhook after Stripe confirms the payment, so a row here now
  // means somebody genuinely subscribed.
  useEffect(() => {
    if (!currentUser) {
      setLoadingSubs(false);
      return;
    }
    let cancelled = false;
    getExpertSubscriptions(currentUser.uid)
      .then((rows) => { if (!cancelled) setSubs(rows); })
      .catch((err) => console.error('Failed to fetch subscribers:', err))
      .finally(() => { if (!cancelled) setLoadingSubs(false); });

    return () => { cancelled = true; };
  }, [currentUser]);

  const subscribers = subs.map((s) => ({
    name: s.buyerEmail || 'Subscriber',
    plan: s.itemTitle || 'Subscription Plan',
    since: s.createdAt
      ? new Date(s.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '—',
    status: s.status === 'cancelled' ? 'cancelled' : 'active',
  }));

  // Counted from real subscription records rather than read off the plan.
  // `subscribers` on the plan object is written once as 0 when the plan is
  // created and incremented by nothing, so every card claimed 0 members no
  // matter how many people had actually subscribed. Matched on title because
  // that is what checkout stores as itemTitle — the same key the public
  // profile and the webhook use.
  const activeMembersFor = (plan) =>
    subs.filter((s) => s.status !== 'cancelled' && s.itemTitle === plan.title).length;

  // Writes the list and reports whether it actually landed. Callers MUST await
  // this before announcing success — firing it un-awaited is what produced a
  // "Plan updated successfully!" toast immediately followed by a "Failed to
  // save changes to database." one, with the plan only ever existing on screen.
  const saveToFirestore = async (newPlans) => {
    if (!currentUser) return true; // demo mode — nothing to persist
    // `id` is a local handle for matching and React keys — it is not part of
    // the stored plan (the public profile and checkout both key off title), so
    // it comes off here. sanitizeForFirestore is the belt to that braces: any
    // undefined that ever creeps into a plan would otherwise take the whole
    // write down rather than just that one field.
    const subscriptionsList = sanitizeForFirestore(newPlans.map(({ id, ...rest }) => rest));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { subscriptionsList });
      // Fire-and-forget: a stale AuthContext is not a failed save, so its
      // outcome must not turn a successful write into an error toast.
      refreshUserData();
      return true;
    } catch (err) {
      console.error('Failed to save subscriptions to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  const handleCreate = async (form) => {
    const previous = plans;
    const newPlan = { ...form, id: Date.now().toString(36), subscribers: 0 };
    const updatedPlans = [...plans, newPlan];
    setPlans(updatedPlans);
    setShowCreate(false);
    if (await saveToFirestore(updatedPlans)) {
      notify && notify('Subscription plan created!');
    } else {
      // Put the list back so what's on screen matches what's stored.
      setPlans(previous);
    }
  };

  const handleEdit = async (form) => {
    const previous = plans;
    const updatedPlans = plans.map(p => (p.id === editPlan.id ? { ...form, id: p.id } : p));
    setPlans(updatedPlans);
    setEditPlan(null);
    if (await saveToFirestore(updatedPlans)) {
      notify && notify('Plan updated successfully!');
    } else {
      setPlans(previous);
    }
  };

  const handleDelete = async () => {
    const previous = plans;
    const updatedPlans = plans.filter(p => p.id !== editPlan.id);
    setPlans(updatedPlans);
    setEditPlan(null);
    if (await saveToFirestore(updatedPlans)) {
      notify && notify('Subscription plan deleted.');
    } else {
      setPlans(previous);
    }
  };

  const handleMove = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= plans.length) return;
    const previous = plans;
    const updated = [...plans];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    setPlans(updated);
    if (!await saveToFirestore(updated)) setPlans(previous);
  };

  // Feature flag check — deliberately here, below every hook. See the note at
  // the top of the component.
  if (features['Subscriptions'] === false) {
    return (
      <div style={{ padding: '60px 20px', textAlign: 'center' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(232,68,68,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <AlertTriangle size={24} color="#e84444" />
        </div>
        <h3 style={{ fontFamily: 'var(--fu)', fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 8 }}>Subscriptions Disabled</h3>
        <p style={{ fontSize: '0.875rem', color: 'var(--mu)' }}>The Subscriptions feature has been temporarily disabled by the platform administrator.</p>
      </div>
    );
  }

  return (
    <>
      {showCreate && <SubModal sub={null} onSave={handleCreate} onClose={() => setShowCreate(false)} notify={notify} />}
      {editPlan && <SubModal sub={editPlan} onSave={handleEdit} onClose={() => setEditPlan(null)} onDelete={handleDelete} notify={notify} />}

      <div style={{ marginBottom: '30px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '4px' }}>Membership Plans</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Manage your recurring revenue streams and subscriber community.</p>
        </div>
        {plans.length > 0 && (
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ Create Plan</button>
        )}
      </div>

      {plans.length > 0 ? (
        <div className="grid-2" style={{ gap: '24px', marginBottom: '40px' }}>
          {plans.map((sub, i) => (
            <div key={sub.id} className="card" style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '24px', borderBottom: '1px solid rgba(0,0,0,0.05)', background: 'rgba(0,0,0,0.01)', display: 'flex', gap: 16 }}>
                <SubImageThumb imageUrl={sub.imageUrl} size={56} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '12px', gap: 8 }}>
                    {/* Plan titles run long ("Become a Published Author –
                        Private WhatsApp Group"); wrap them instead of letting
                        one push the status tag off the edge of the card. */}
                    <h3 style={{
                      fontSize: '1.1rem', fontWeight: '700', color: 'var(--gd)',
                      margin: 0, lineHeight: 1.35, minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}>{sub.title}</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <ReorderArrows
                        onMoveUp={() => handleMove(i, -1)}
                        onMoveDown={() => handleMove(i, 1)}
                        disableUp={i === 0}
                        disableDown={i === plans.length - 1}
                      />
                      <span className={`tag tag-${sub.active ? 'gr' : 'gh'}`} style={{ fontSize: '0.7rem' }}>
                        {sub.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: '800', color: 'var(--gb)' }}>
                    {formatOfferPrice(sub.price, user)}
                  </div>
                  {/* Worth stating plainly on the card: this plan's Subscribe
                      button leaves mindGigs, so no payment or commission runs
                      through the platform for it. */}
                  {safeExternalUrl(sub.link) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: '0.72rem', color: 'var(--mu)', overflowWrap: 'anywhere' }}>
                      <ExternalLink size={12} style={{ flexShrink: 0 }} />
                      <span>Sold externally — {safeExternalUrl(sub.link)}</span>
                    </div>
                  )}
                </div>
              </div>
              {/* Column layout so the Edit button can be pinned to the bottom
                  of every card — grid rows already stretch cards to a common
                  height, so without it the button floated mid-card next to any
                  taller neighbour. */}
              <div style={{ padding: '24px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                {sub.desc && (
                  // Same rich-text pipeline as Sessions, Custom Offerings and
                  // Books: justified paragraphs, real bullets, **bold**. Raw
                  // {sub.desc} collapsed every line break the expert typed, so
                  // a structured pitch rendered as one unbroken wall of text.
                  <div style={{
                    fontSize: '0.85rem', color: 'var(--sl)', lineHeight: 1.6,
                    marginBottom: '20px', overflowWrap: 'anywhere', hyphens: 'auto',
                  }}>
                    {renderFormattedText(sub.desc)}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px', padding: '12px', background: 'var(--gmt)', borderRadius: '8px' }}>
                  <Users size={24} color="var(--gd)" />
                  <div>
                    <div style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>{activeMembersFor(sub)}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--sl)' }}>Active Members</div>
                  </div>
                </div>
                <h4 style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--gd)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Included Benefits:</h4>
                <ul style={{ fontSize: '0.85rem', color: 'var(--sl)', display: 'flex', flexDirection: 'column', gap: '8px', padding: 0, margin: '0 0 24px', listStyle: 'none' }}>
                  {(sub.benefits || []).filter(b => b.trim() !== '').map((benefit, j) => (
                    <li key={j} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                      {/* Nudged down to sit on the first line's baseline — the
                          tick used to centre itself against the whole item, so
                          it drifted to the middle of a two-line benefit. */}
                      <span style={{ color: 'var(--gb)', flexShrink: 0, display: 'flex', marginTop: 3 }}><Check size={14} /></span>
                      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{benefit}</span>
                    </li>
                  ))}
                  {(!sub.benefits || sub.benefits.filter(b => b.trim() !== '').length === 0) && (
                    <li style={{ color: 'var(--mu)', fontStyle: 'italic' }}>No benefits listed</li>
                  )}
                </ul>
                <button className="btn btn-gh w-full" style={{ marginTop: 'auto' }} onClick={() => setEditPlan(sub)}>Edit Plan Details</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card" style={{ padding: '100px 20px', textAlign: 'center', color: 'var(--mu)', marginBottom: '40px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}><RefreshCw size={48} color="var(--teal)" /></div>
          <h3 style={{ fontSize: '1.2rem', color: 'var(--gd)', marginBottom: '8px' }}>No subscriptions offered</h3>
          <p style={{ maxWidth: '400px', margin: '0 auto 24px' }}>Create a recurring membership plan to build a stable income and community.</p>
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>Create Subscription Plan</button>
        </div>
      )}

      {/* Subscriber List */}
      <div className="card">
        <div style={{ padding: '20px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Recent Subscribers</h3>
        </div>

        {loadingSubs ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--mu)' }}>
            <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>Loading subscribers...</div>
          </div>
        ) : subscribers.length > 0 ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Member</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Plan</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Joined</th>
                  <th style={{ padding: '16px 20px', fontSize: '0.75rem', color: 'var(--mu)', textTransform: 'uppercase' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {subscribers.map((s, i) => (
                  <tr key={i} style={{ borderBottom: i === subscribers.length - 1 ? 'none' : '1px solid rgba(0,0,0,0.03)' }}>
                    <td style={{ padding: '16px 20px', fontWeight: 600, color: 'var(--gd)', fontSize: '0.9rem' }}>{s.name}</td>
                    <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>{s.plan}</td>
                    <td style={{ padding: '16px 20px', fontSize: '0.85rem', color: 'var(--sl)' }}>{s.since}</td>
                    <td style={{ padding: '16px 20px' }}>
                      <span className={`tag tag-${s.status === 'active' ? 'gr' : s.status === 'cancelled' ? 'rd' : 'yl'}`} style={{ fontSize: '0.65rem', textTransform: 'capitalize' }}>{s.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--mu)' }}>
            <div style={{ fontSize: '2rem', marginBottom: '10px' }}>👥</div>
            <p style={{ fontSize: '0.9rem' }}>No subscribers yet. Keep promoting your plans!</p>
          </div>
        )}
      </div>
    </>
  );
}

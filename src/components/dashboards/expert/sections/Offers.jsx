import React, { useState, useEffect } from 'react';
import { Trash2, Link2 } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { formatOfferPrice } from '../../../../utils/price';
import { offerSlug } from '../../../../utils/slug';
import { toPlainText } from '../../../../utils/richTextSyntax';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { PriceInput } from '../../../common/PriceInput';
import { CurrencySelect } from '../../../common/CurrencySelect';
import { currencyOf } from '../../../../utils/currency';
import { sanitizeForFirestore, firestoreErrorMessage } from '../../../../utils/firestoreSafe';

const EMPTY_OFFER = {
  title: '',
  price: '',
  duration: '',
  desc: '',
  // Deliberately blank rather than 'Session'. The old default meant an expert
  // who never touched the type chips had their subscription or product filed
  // as a 1:1 session — it saved fine and showed up under the wrong heading on
  // their public profile, which reads as "my subscription isn't visible".
  category: '',
  active: true,
};

function OfferModal({ offer, onSave, onClose }) {
  // The price field shows the expert's own currency as a fixed prefix, so a SAR
  // seller isn't left typing a symbol for prices charged in riyals.
  const { currency } = useAuth();
  // Merged over the empty shape so records written by the onboarding wizard
  // (which sets only a subset of fields) still open with every input
  // controlled and no undefined in the payload Firestore receives.
  // title/price are forced to strings: the onboarding wizard stores
  // `price: null` when the expert leaves the price blank, and the null threw
  // on `form.price.trim()` below — the submit handler died mid-way, so Save
  // did nothing and reported nothing, making the offer look uneditable.
  const [form, setForm] = useState({
    ...EMPTY_OFFER,
    ...(offer || {}),
    title: String(offer?.title ?? ''),
    price: String(offer?.price ?? ''),
    // Per-item currency: an existing offer keeps its own; a new one is seeded
    // from the account currency but the pick is explicit and saved on the item.
    currency: currencyOf(offer?.currency || currency).code,
  });
  const [showCategoryError, setShowCategoryError] = useState(false);
  const isNew = !offer;

  const set = (field, value) => {
    if (field === 'category') setShowCategoryError(false);
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    // Type decides which list this is stored in, and so which section of the
    // public profile it appears under — there is no sensible fallback, so it
    // has to be chosen rather than defaulted.
    if (!form.category) {
      setShowCategoryError(true);
      return;
    }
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
            <div className="mg-modal-title">{isNew ? 'Create New Offer' : 'Edit Offer'}</div>
            <div className="mg-modal-sub">
              {isNew ? 'Add a new session, subscription, or product.' : 'Update your offer details below.'}
            </div>
          </div>
          <button type="button" className="mg-modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mg-modal-form">
          <div className="mg-modal-body">
            {/* Type spans both columns — it changes the placeholders and which
                fields apply below it, so it reads as the question that comes
                before the form rather than as one field inside it. */}
            <div className="mg-field" style={{ marginBottom: 20 }}>
              <label className="mg-field-label">Offer Type <span className="req">*</span></label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['Session', 'Subscription', 'Product'].map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => set('category', cat)}
                    style={{
                      padding: '7px 18px', borderRadius: 20, border: '1.5px solid',
                      borderColor: form.category === cat
                        ? 'var(--teal)'
                        : showCategoryError ? '#e84444' : 'rgba(0,0,0,0.1)',
                      background: form.category === cat ? 'rgba(26,184,160,0.08)' : '#fff',
                      color: form.category === cat ? 'var(--teal)' : 'var(--sl)',
                      fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', transition: 'all 0.15s',
                    }}
                  >{cat}</button>
                ))}
              </div>
              <div className="mg-field-hint" style={{ color: showCategoryError ? '#e84444' : 'var(--mu)' }}>
                {showCategoryError
                  ? 'Pick an offer type — it decides where this appears on your public profile.'
                  : 'Sessions, subscriptions and products each get their own section on your profile.'}
              </div>
            </div>

            <div className="mg-form-stack">
              <div className="mg-form-group">
                <div className="mg-field">
                  <label className="mg-field-label">Title <span className="req">*</span></label>
                  <input
                    className="input"
                    type="text"
                    value={form.title}
                    onChange={e => set('title', e.target.value)}
                    placeholder={form.category === 'Session' ? 'e.g. 60-min Strategy Deep Dive' : form.category === 'Subscription' ? 'e.g. Monthly Mentorship Club' : form.category === 'Product' ? 'e.g. Pitch Deck Template' : 'Name this offer'}
                    required
                    style={{ width: '100%' }}
                  />
                </div>

                <div className="mg-field is-short">
                  <label className="mg-field-label">Price <span className="req">*</span></label>
                  <PriceInput
                    currency={form.currency}
                    value={form.price}
                    onChange={v => set('price', v)}
                    placeholder={form.category === 'Subscription' ? '199/mo' : '250'}
                    required
                  />
                </div>

                <div className="mg-field is-short">
                  <label className="mg-field-label">Currency <span className="req">*</span></label>
                  <CurrencySelect value={form.currency} onChange={v => set('currency', v)} />
                </div>

                {form.category === 'Session' && (
                  <div className="mg-field is-short">
                    <label className="mg-field-label">Duration</label>
                    <input
                      className="input"
                      type="text"
                      value={form.duration}
                      onChange={e => set('duration', e.target.value)}
                      placeholder="e.g. 60 min"
                      style={{ width: '100%' }}
                    />
                  </div>
                )}
              </div>

              <div className="mg-form-group">
                <div className="mg-field">
                  <label className="mg-field-label">Description</label>
                  <RichTextEditor
                    value={form.desc}
                    onChange={(v) => set('desc', v)}
                    placeholder="Describe what clients get from this offer..."
                    minHeight={form.category === 'Session' ? 150 : 130}
                  />
                </div>
              </div>

              <div className="mg-form-group">
                <div className="mg-switch-row">
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Active Listing</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Visible to clients when enabled</div>
                  </div>
                  <div
                    onClick={() => set('active', !form.active)}
                    role="switch"
                    aria-checked={form.active}
                    style={{
                      width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0,
                      background: form.active ? 'var(--teal)' : 'rgba(0,0,0,0.15)',
                    }}
                  >
                    <div style={{
                      position: 'absolute', top: 3, left: form.active ? 23 : 3,
                      width: 18, height: 18, borderRadius: '50%', background: '#fff',
                      transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                    }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mg-modal-foot">
            <div className="mg-modal-actions">
              <button type="button" onClick={onClose} className="btn btn-gh">Cancel</button>
              <button type="submit" className="btn btn-gr">{isNew ? 'Create Offer' : 'Save Changes'}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteConfirmModal({ offer, onConfirm, onClose }) {
  return (
    <div className="mg-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mg-modal-panel is-narrow">
        <div style={{ padding: '32px 28px', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><Trash2 size={44} color="#e84444" /></div>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 8 }}>
            Delete Offer?
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 26 }}>
            Are you sure you want to delete <strong>"{offer.title}"</strong>? This action cannot be undone.
          </p>
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="btn btn-gh" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
            <button className="mg-modal-delete is-confirm" style={{ flex: 1, justifyContent: 'center' }} onClick={onConfirm}>Delete</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Offers({ user, notify }) {
  const { currentUser, refreshUserData } = useAuth();

  const buildInitialOffers = (u) => {
    const sessionOffers = (u?.sessionsList || []).map((o, i) => ({ ...o, category: 'Session', id: o.id || `session-${i}` }));
    const subscriptionOffers = (u?.subscriptionsList || []).map((o, i) => ({ ...o, category: 'Subscription', id: o.id || `subscription-${i}` }));
    const productOffers = (u?.productsList || []).map((o, i) => ({ ...o, category: 'Product', id: o.id || `product-${i}` }));
    return [...sessionOffers, ...subscriptionOffers, ...productOffers];
  };

  const [offers, setOffers] = useState(() => buildInitialOffers(user));
  const [showCreate, setShowCreate] = useState(false);
  const [editOffer, setEditOffer] = useState(null);   // { index, offer }
  const [deleteOffer, setDeleteOffer] = useState(null); // { index, offer }

  // Keep local list in sync whenever the underlying user profile changes
  // (e.g. after onboarding, or after a save made from this component).
  useEffect(() => {
    setOffers(buildInitialOffers(user));
  }, [user]);

  // Returns whether the write landed — callers must await it before claiming
  // success, or a failed save still reports "Offer created successfully!" and
  // is contradicted a moment later by the error toast.
  const saveToFirestore = async (updatedOffers) => {
    if (!currentUser) return true;
    const strip = (o) => {
      const { id, category, ...rest } = o;
      return rest;
    };
    // Sanitized because one undefined anywhere in these arrays makes the SDK
    // reject the whole write client-side, which surfaces as a save that fails
    // for no visible reason.
    const sessionsList = sanitizeForFirestore(updatedOffers.filter(o => o.category === 'Session').map(strip));
    const subscriptionsList = sanitizeForFirestore(updatedOffers.filter(o => o.category === 'Subscription').map(strip));
    const productsList = sanitizeForFirestore(updatedOffers.filter(o => o.category === 'Product').map(strip));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { sessionsList, subscriptionsList, productsList });
      refreshUserData(); // fire-and-forget resync; not part of the save result
      return true;
    } catch (err) {
      console.error('Failed to save offers to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  const handleCreate = async (form) => {
    const previous = offers;
    const newOffer = { ...form, id: Date.now().toString(36) };
    const updated = [newOffer, ...offers];
    setOffers(updated);
    setShowCreate(false);
    if (await saveToFirestore(updated)) notify && notify('Offer created successfully!', 'success');
    else setOffers(previous);
  };

  const handleEdit = async (form) => {
    const previous = offers;
    const updated = offers.map(o => o.id === editOffer.offer.id ? { ...form, id: o.id } : o);
    setOffers(updated);
    setEditOffer(null);
    if (await saveToFirestore(updated)) notify && notify('Offer updated successfully!');
    else setOffers(previous);
  };

  const handleDelete = async () => {
    const previous = offers;
    const updated = offers.filter(o => o.id !== deleteOffer.offer.id);
    setOffers(updated);
    setDeleteOffer(null);
    if (await saveToFirestore(updated)) notify && notify('Offer deleted.');
    else setOffers(previous);
  };

  // The shareable public link for one offer: mindgigs.com/{handle}/{offer-slug}.
  // Opening it lands on the expert's profile scrolled to this offer's card.
  // Null until the expert has claimed a handle, since the URL has nowhere to
  // point without one. Built from window.location.origin so the link matches
  // whatever host the dashboard is being used on.
  const offerLinkFor = (offer) =>
    user?.handle ? `${window.location.origin}/${user.handle}/${offerSlug(offer.title)}` : null;

  const handleCopyLink = async (offer) => {
    const link = offerLinkFor(offer);
    if (!link) {
      notify && notify('Set your profile handle first to get a shareable offer link.', 'error');
      return;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        // Fallback for insecure contexts / older browsers where the async
        // Clipboard API is unavailable.
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      notify && notify('Offer link copied to clipboard!', 'success');
    } catch {
      notify && notify(`Couldn't copy automatically — your link is ${link}`, 'error');
    }
  };

  return (
    <>
      {/* Modals */}
      {showCreate && (
        <OfferModal
          offer={null}
          onSave={handleCreate}
          onClose={() => setShowCreate(false)}
        />
      )}
      {editOffer && (
        <OfferModal
          offer={editOffer.offer}
          onSave={handleEdit}
          onClose={() => setEditOffer(null)}
        />
      )}
      {deleteOffer && (
        <DeleteConfirmModal
          offer={deleteOffer.offer}
          onConfirm={handleDelete}
          onClose={() => setDeleteOffer(null)}
        />
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '4px' }}>My Offers</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Manage your sessions, subscriptions, and digital products.</p>
        </div>
        {/* Was missing entirely: once there was at least one offer, the only
            create button on the page was the one inside the empty state, so
            adding a second offer from here was impossible. Every sibling
            section carries one in the header. */}
        <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ Create Offer</button>
      </div>

      {/* Offers */}
      {offers.length > 0 ? (
        <div className="offer-grid">
          {offers.map((offer) => {
            // toPlainText, not renderFormattedText: the stored description
            // carries the app's formatting syntax, and rendering it in full is
            // what made these cards every possible height — one offer with a
            // headed, bulleted pitch stretched the whole row it sat in. This
            // keeps the expert's words without the markers (which is why the
            // raw string was never printed either), and .offer-card-desc clamps
            // it to three lines. The formatting itself is still live in the
            // editor and on the public profile.
            const desc = toPlainText(offer.desc);
            return (
              <div key={offer.id} className="offer-card">
                {/* Title and price share a row and a baseline; the type pill
                    gets its own beneath them. Nesting the pill under the title
                    inside a left column, as this did, meant a card whose title
                    wrapped to two lines pushed its pill a row lower than its
                    neighbour's. */}
                <div className="offer-card-head">
                  <h3 className="offer-card-title">{offer.title}</h3>
                  <div className="offer-card-price">{formatOfferPrice(offer.price, offer.currency || user)}</div>
                </div>

                <div className="offer-card-meta">
                  <span className="offer-card-type">
                    {offer.category}
                  </span>
                  {offer.duration && <span className="offer-card-meta-text">{offer.duration}</span>}
                  {!offer.active && <span className="offer-card-status">Inactive</span>}
                </div>

                <div className={`offer-card-desc${desc ? '' : ' is-empty'}`}>
                  {desc || 'No description provided.'}
                </div>

                <div className="offer-card-foot">
                  <div className="offer-card-actions">
                    <button className="offer-btn offer-btn-primary" onClick={() => setEditOffer({ offer })}>Edit</button>
                    <button className="offer-btn offer-btn-outline" onClick={() => setDeleteOffer({ offer })}>Delete</button>
                    {user?.handle && (
                      <button
                        className="offer-btn offer-btn-outline"
                        onClick={() => handleCopyLink(offer)}
                        title={offerLinkFor(offer)}
                      >
                        <Link2 size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} /> Copy link
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="offer-empty">
          <div style={{ fontSize: '2.6rem', marginBottom: 14 }}>💼</div>
          <h3 style={{ fontSize: '1.1rem', color: 'var(--gd)', marginBottom: 6 }}>No offers yet</h3>
          <p style={{ maxWidth: 320, margin: '0 auto 20px' }}>Create your first session or product to start earning.</p>
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>Create My First Offer</button>
        </div>
      )}
    </>
  );
}

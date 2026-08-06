import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../config/firebase';
import { storage } from '../../config/storage';
import { doc, updateDoc } from 'firebase/firestore';
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY } from '../../utils/currency';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { claimHandle, normalizeHandle } from '../../services/handleService';
import { EXPERT_CATEGORIES, detectCategory } from '../../data/categories';
import { BookingConfigFields } from '../common/BookingConfigFields';
import { PriceInput } from '../common/PriceInput';
import { defaultBookingConfig, validateBookingConfig } from '../../utils/bookingConfig';
import {
  Calendar,
  RefreshCw,
  Box,
  Paperclip,
  Camera,
  Sparkles,
  Award,
} from 'lucide-react';

const BIO_MAX_WORDS = 1000;

function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/**
 * The expert setup wizard. Two ways in, one flow:
 *
 *   1. A fresh expert signup, routed here right after the account is created.
 *   2. An existing buyer who hit "Become an Expert" — `becomingExpert` is true.
 *      Their account already exists and already has a name, avatar and referral
 *      code; this is the only path that can set `isExpert`, which is why the
 *      switch is gated behind finishing the wizard rather than flipping on the
 *      click (an abandoned toggle would otherwise publish an empty profile).
 *
 * Both paths write the same fields and both end with completeExpertOnboarding().
 */
export function OnboardingPage({ nav, notify, addExpert, becomingExpert = false }) {
  const [step, setStep] = useState(0);
  const [offerTab, setOfferTab] = useState(0);

  // Step 1 — Profile
  const [bio, setBio] = useState('');
  const [headline, setHeadline] = useState('');
  const [handleEdit, setHandleEdit] = useState('');
  const [tags, setTags] = useState('');
  // Category is suggested from what they've typed so far, but stays editable —
  // keyword detection gets the broad strokes right and the edges wrong (a
  // pathologist who mentions "quality control", a coach who writes like an
  // author), and nobody knows which shelf they belong on better than they do.
  // `null` means "still following the suggestion".
  const [categoryChoice, setCategoryChoice] = useState(null);
  const [linkedin, setLinkedin] = useState('');
  const [twitter, setTwitter] = useState('');
  const [youtube, setYoutube] = useState('');
  const [whatsapp, setWhatsapp] = useState('');

  // Booking availability — one object rather than six useStates so it maps
  // straight onto the `bookingConfig` document field, and Settings can reuse the
  // exact same field component against the same shape. Timezone is pre-filled
  // from the browser (see defaultBookingConfig).
  const [bookingConfig, setBookingConfig] = useState(defaultBookingConfig);
  const setBookingField = (key, value) => setBookingConfig((prev) => ({ ...prev, [key]: value }));

  // 1:1 Session
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionPrice, setSessionPrice] = useState('');
  // The currency every price on this wizard is denominated in. Written to the
  // user doc on finish; the server re-reads it on every checkout.
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [sessionDesc, setSessionDesc] = useState('');
  const [sessionDuration, setSessionDuration] = useState('60 min');

  // Subscription
  const [subTitle, setSubTitle] = useState('');
  const [subPrice, setSubPrice] = useState('');
  const [subDesc, setSubDesc] = useState('');

  // Digital Product
  const [productTitle, setProductTitle] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productDesc, setProductDesc] = useState('');

  // Custom Offering
  const [customTitle, setCustomTitle] = useState('');
  const [customType, setCustomType] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customDesc, setCustomDesc] = useState('');

  const suggestedCategory = useMemo(
    () => detectCategory({ headline, tags, bio }),
    [headline, tags, bio]
  );

  // Highlights & Achievements
  const [highlightTitle, setHighlightTitle] = useState('');
  const [highlightLink, setHighlightLink] = useState('');

  const { currentUser, userData, refreshUserData, completeExpertOnboarding } = useAuth();

  // Prefill from whatever the account already has. Matters most for a buyer
  // converting to a seller — they've had an account for a while and shouldn't
  // retype a bio they already wrote — but it also rescues anyone who abandoned
  // the wizard halfway and came back, on either path.
  //
  // Guarded on each field being untouched so a re-render after userData
  // refreshes can't stomp on what the user is in the middle of typing. Runs
  // once per field, keyed on the doc arriving.
  const prefilledRef = useRef(false);
  useEffect(() => {
    if (prefilledRef.current || !userData) return;
    prefilledRef.current = true;
    if (userData.bio) setBio(userData.bio);
    if (userData.headline) setHeadline(userData.headline);
    if (userData.handle) setHandleEdit(userData.handle);
    if (Array.isArray(userData.tags) && userData.tags.length) setTags(userData.tags.join(', '));
    if (userData.category) setCategoryChoice(userData.category);
    if (userData.linkedin) setLinkedin(userData.linkedin);
    if (userData.twitter) setTwitter(userData.twitter);
    if (userData.youtube) setYoutube(userData.youtube);
    if (userData.whatsapp) setWhatsapp(userData.whatsapp);
    if (userData.bookingConfig) {
      setBookingConfig(prev => ({ ...prev, ...userData.bookingConfig }));
    }
  }, [userData]);
  const fileInputRef = useRef(null);
  const productFileInputRef = useRef(null);
  const highlightImageInputRef = useRef(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [productFile, setProductFile] = useState(null);
  const [highlightImageFile, setHighlightImageFile] = useState(null);
  const [highlightImagePreview, setHighlightImagePreview] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pre-fill handle from existing user data (important for Google signups)
  useEffect(() => {
    if (userData?.handle && !handleEdit) setHandleEdit(userData.handle);
  }, [userData?.handle]);

  const handleFileChange = (e) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
    }
  };

  const handleProductFileChange = (e) => {
    if (e.target.files?.[0]) setProductFile(e.target.files[0]);
  };

  const handleHighlightImageChange = (e) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      setHighlightImageFile(file);
      setHighlightImagePreview(URL.createObjectURL(file));
    }
  };

  const steps = ['Profile Setup', 'Add First Offer'];

  const offerTabs = [
    { label: '1:1 Session', icon: Calendar },
    { label: 'Subscription', icon: RefreshCw },
    { label: 'Digital Product', icon: Box },
    { label: 'Custom Offer', icon: Sparkles },
    { label: 'Highlights', icon: Award },
  ];

  return (
    <div
      style={{ minHeight: '100vh', background: 'var(--gmt)', padding: '80px 24px 40px' }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          if (e.target.tagName.toLowerCase() === 'textarea') return;
          e.preventDefault();
          if (step < steps.length - 1) {
            setStep((s) => s + 1);
          } else {
            const btn = document.getElementById('onboarding-submit-btn');
            if (btn && !isSubmitting) btn.click();
          }
        }
      }}
    >
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 60% 40% at 50% 0%,rgba(25, 181, 166, 0.1) 0%,transparent 65%)', pointerEvents: 'none' }} />

      <div style={{ maxWidth: 600, margin: '0 auto', position: 'relative' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <span style={{ fontFamily: 'var(--fb)', fontWeight: 700, fontSize: '1.3rem', color: '#0F172A', letterSpacing: '-0.04em' }}>
            mind<span style={{ color: 'var(--teal)' }}>G</span>igs
          </span>
          <p style={{ fontSize: '.82rem', color: 'var(--mu)', marginTop: 4 }}>
            {becomingExpert ? 'Become an Expert' : 'Expert Onboarding'} · Step {step + 1} of {steps.length}
          </p>
          {becomingExpert && (
            <p style={{ fontSize: '.8rem', color: 'var(--mu)', marginTop: 10, maxWidth: 460, marginLeft: 'auto', marginRight: 'auto' }}>
              You'll keep your existing account, bookings and referral code — this just adds
              a seller profile you can switch to whenever you want.
            </p>
          )}
        </div>

        <div className="progress-bar" style={{ marginBottom: 8 }}>
          <div className="progress-fill" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 32 }}>
          {steps.map((s, i) => (
            <span key={s} style={{ fontSize: '.72rem', fontFamily: 'var(--fu)', fontWeight: 600, color: i <= step ? 'var(--gb)' : 'var(--mu)' }}>
              {s}
            </span>
          ))}
        </div>

        <div className="card" style={{ padding: 40 }}>
          {/* ── STEP 1: Profile Setup ── */}
          {step === 0 && (
            <>
              <div className="slabel">Step 01</div>
              <h2 className="stitle" style={{ fontSize: '1.6rem' }}>Set Up Your Profile</h2>

              {/* Avatar */}
              <div
                style={{ width: 80, height: 80, borderRadius: '50%', background: avatarPreview ? `url(${avatarPreview}) top center/cover` : 'rgba(25, 181, 166, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px', border: '3px dashed rgba(25, 181, 166, 0.2)', cursor: 'pointer', overflow: 'hidden', color: 'var(--teal)', fontWeight: 700, fontSize: '1.5rem' }}
                onClick={() => fileInputRef.current?.click()}
              >
                {avatarPreview ? null : (userData?.name?.charAt(0).toUpperCase() || <Camera size={28} />)}
              </div>
              <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept="image/*" onChange={handleFileChange} />
              <p style={{ textAlign: 'center', fontSize: '.78rem', color: 'var(--mu)', marginBottom: 24 }}>
                {avatarPreview ? 'Photo selected. Click to change.' : 'Click to upload profile photo'}
              </p>

              <div className="field">
                <label className="label">Bio (max {BIO_MAX_WORDS} words)</label>
                <textarea
                  className="textarea"
                  placeholder="Tell experts and visitors who you are and what you offer..."
                  style={{ minHeight: 120 }}
                  value={bio}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (countWords(value) <= BIO_MAX_WORDS) setBio(value);
                  }}
                />
                <span style={{ fontSize: '.72rem', color: countWords(bio) >= BIO_MAX_WORDS ? '#e0554f' : 'var(--mu)', float: 'right' }}>{countWords(bio)}/{BIO_MAX_WORDS} words</span>
              </div>

              <div className="field">
                <label className="label">Professional Headline</label>
                <input
                  className="input"
                  placeholder="e.g. CMO · SaaS Advisor · Author"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                />
                <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>Shown below your name on your profile card</span>
              </div>

              <div className="field">
                <label className="label">Your Public Handle</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: '.85rem', color: 'var(--mu)' }}>
                    mindgigs.com/
                  </span>
                  <input
                    className="input"
                    style={{ paddingLeft: 120 }}
                    placeholder="yourname"
                    value={handleEdit}
                    onChange={(e) => setHandleEdit(normalizeHandle(e.target.value))}
                  />
                </div>
                <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>Only lowercase letters, numbers, hyphens</span>
              </div>

              <div className="field">
                <label className="label">Expertise Tags</label>
                <input
                  className="input"
                  placeholder="e.g. Product Strategy, SaaS, Fundraising"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label">Category</label>
                <select
                  className="input"
                  value={categoryChoice ?? ''}
                  onChange={(e) => setCategoryChoice(e.target.value || null)}
                >
                  <option value="">
                    {suggestedCategory ? `Suggested — ${suggestedCategory}` : 'Suggest one from my bio and tags'}
                  </option>
                  {EXPERT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>
                  {categoryChoice
                    ? `Clients browsing ${categoryChoice} will find you here`
                    : suggestedCategory
                      ? `We'll list you under ${suggestedCategory} — pick another if that's not right`
                      : 'Add a headline, bio or tags and we\'ll suggest one'}
                </span>
              </div>

              <div className="field">
                <label className="label">LinkedIn (optional)</label>
                <input className="input" placeholder="https://linkedin.com/in/yourname" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} />
              </div>
              <div className="field">
                <label className="label">X (optional)</label>
                <input className="input" placeholder="https://x.com/yourhandle" value={twitter} onChange={(e) => setTwitter(e.target.value)} />
              </div>
              <div className="field">
                <label className="label">YouTube (optional)</label>
                <input className="input" placeholder="https://youtube.com/@yourchannel" value={youtube} onChange={(e) => setYoutube(e.target.value)} />
              </div>
              <div className="field">
                <label className="label">WhatsApp (optional)</label>
                <input className="input" placeholder="e.g. 15551234567 (with country code, no + or spaces)" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
              </div>

              {/* ── Booking availability ── */}
              <div style={{ borderTop: '1px solid rgba(0,0,0,0.08)', margin: '28px 0 24px' }} />

              <div style={{ marginBottom: 20 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)', marginBottom: 4 }}>
                  Booking availability
                </div>
                <p style={{ fontSize: '.8rem', color: 'var(--mu)', lineHeight: 1.5 }}>
                  When can clients book sessions with you? You can change this later in Settings.
                </p>
              </div>

              <BookingConfigFields config={bookingConfig} onChange={setBookingField} />
            </>
          )}

          {/* ── STEP 2: Offers ── */}
          {step === 1 && (
            <>
              <div className="slabel">Step 02</div>
              <h2 className="stitle" style={{ fontSize: '1.6rem' }}>Add Your First Offer</h2>
              <p style={{ fontSize: '.82rem', color: 'var(--mu)', marginBottom: 20 }}>
                You can fill in multiple offer types — all non-empty ones will be saved.
              </p>

              {/* Asked before any price is typed, so the numbers below mean what
                  the expert thinks they mean. Changeable later in Settings, but
                  changing it there only re-labels prices — it can't convert them. */}
              <div className="field" style={{ marginBottom: 20 }}>
                <label className="label">Currency</label>
                <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.symbol} — {c.label} ({c.code})</option>
                  ))}
                </select>
                <span style={{ display: 'block', marginTop: 6, fontSize: '.75rem', color: 'var(--mu)' }}>
                  Every price you set below is in this currency. Buyers can still pay in their
                  own — Stripe converts at checkout.
                </span>
              </div>

              <div className="offer-tabs" style={{ flexWrap: 'wrap' }}>
                {offerTabs.map((t, i) => (
                  <button
                    key={t.label}
                    className={`offer-tab ${offerTab === i ? 'active' : ''}`}
                    onClick={() => setOfferTab(i)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', fontSize: '.8rem' }}
                  >
                    <t.icon size={14} />
                    {t.label}
                  </button>
                ))}
              </div>

              {/* 1:1 Session */}
              {offerTab === 0 && (
                <>
                  <div className="field">
                    <label className="label">Session Title</label>
                    <input className="input" placeholder="e.g. 60-min Strategy Deep Dive" value={sessionTitle} onChange={e => setSessionTitle(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Duration</label>
                    <select className="select w-full" value={sessionDuration} onChange={e => setSessionDuration(e.target.value)}>
                      <option value="15 min">15 minutes</option>
                      <option value="30 min">30 minutes</option>
                      <option value="60 min">60 minutes</option>
                      <option value="90 min">90 minutes</option>
                      <option value="Custom">Custom</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="label">Price ({currency})</label>
                    <PriceInput currency={currency} type="number" min="0" placeholder="e.g. 150" value={sessionPrice} onChange={setSessionPrice} />
                  </div>
                  <div className="field">
                    <label className="label">Description</label>
                    <textarea className="textarea" placeholder="What will you cover in this session?" value={sessionDesc} onChange={e => setSessionDesc(e.target.value)} />
                  </div>
                </>
              )}

              {/* Subscription */}
              {offerTab === 1 && (
                <>
                  <div className="field">
                    <label className="label">Subscription Name</label>
                    <input className="input" placeholder="e.g. Monthly Mentorship Club" value={subTitle} onChange={e => setSubTitle(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Monthly Price ({currency})</label>
                    <PriceInput currency={currency} type="number" min="0" placeholder="e.g. 99" value={subPrice} onChange={setSubPrice} />
                  </div>
                  <div className="field">
                    <label className="label">What's Included</label>
                    <textarea className="textarea" placeholder="Weekly Q&A, WhatsApp group access, monthly 1:1..." value={subDesc} onChange={e => setSubDesc(e.target.value)} />
                  </div>
                </>
              )}

              {/* Digital Product */}
              {offerTab === 2 && (
                <>
                  <div className="field">
                    <label className="label">Product Title</label>
                    <input className="input" placeholder="e.g. The Ultimate SaaS Pitch Deck Template" value={productTitle} onChange={e => setProductTitle(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Price ({currency})</label>
                    <PriceInput currency={currency} type="number" min="0" placeholder="e.g. 49" value={productPrice} onChange={setProductPrice} />
                  </div>
                  <div className="field">
                    <label className="label">Description</label>
                    <textarea className="textarea" placeholder="What's inside and who is it for?" value={productDesc} onChange={e => setProductDesc(e.target.value)} />
                  </div>
                  <label style={{ display: 'block', border: '2px dashed rgba(25, 181, 166, .2)', borderRadius: 'var(--rsm)', padding: 24, textAlign: 'center', cursor: 'pointer', background: 'var(--gmt)', marginBottom: 16, color: 'var(--teal)' }}>
                    <div style={{ marginBottom: 8 }}><Paperclip size={24} style={{ margin: '0 auto' }} /></div>
                    <div style={{ fontSize: '.82rem', color: 'var(--mu)' }}>{productFile ? productFile.name : 'Upload file (PDF, ZIP, DOC) — optional'}</div>
                    <input type="file" style={{ display: 'none' }} accept=".pdf,.zip,.doc,.docx" onChange={handleProductFileChange} ref={productFileInputRef} />
                  </label>
                </>
              )}

              {/* Custom Offering */}
              {offerTab === 3 && (
                <>
                  <div style={{ background: 'rgba(25,181,166,0.05)', border: '1px solid rgba(25,181,166,0.15)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: '.82rem', color: 'var(--sl)' }}>
                    Use this for anything that doesn't fit the standard types — workshops, courses, consulting packages, newsletters, group programs, etc.
                  </div>
                  <div className="field">
                    <label className="label">Offer Title</label>
                    <input className="input" placeholder="e.g. 8-Week Startup Bootcamp" value={customTitle} onChange={e => setCustomTitle(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Offer Type / Format</label>
                    <input className="input" placeholder="e.g. Online Course, Workshop, Group Program, Newsletter" value={customType} onChange={e => setCustomType(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Price ({currency})</label>
                    <PriceInput currency={currency} type="number" min="0" placeholder="e.g. 499 — leave blank if free or contact-based" value={customPrice} onChange={setCustomPrice} />
                  </div>
                  <div className="field">
                    <label className="label">Description</label>
                    <textarea className="textarea" placeholder="What's included, how it works, who it's for..." value={customDesc} onChange={e => setCustomDesc(e.target.value)} style={{ minHeight: 100 }} />
                  </div>
                </>
              )}

              {/* Highlights & Achievements */}
              {offerTab === 4 && (
                <>
                  <div style={{ background: 'rgba(25,181,166,0.05)', border: '1px solid rgba(25,181,166,0.15)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: '.82rem', color: 'var(--sl)' }}>
                    Showcase an award, press mention, or achievement on your profile.
                  </div>
                  <div className="field">
                    <label className="label">Title</label>
                    <input className="input" placeholder="e.g. Featured in Forbes 30 Under 30" value={highlightTitle} onChange={e => setHighlightTitle(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Link (optional)</label>
                    <input className="input" placeholder="https://..." value={highlightLink} onChange={e => setHighlightLink(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label">Image (optional)</label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 16, border: '2px dashed rgba(25, 181, 166, .2)', borderRadius: 'var(--rsm)', padding: 16, cursor: 'pointer', background: 'var(--gmt)' }}>
                      <div
                        style={{ width: 56, height: 56, borderRadius: 10, background: highlightImagePreview ? `url(${highlightImagePreview}) center/cover` : 'rgba(25, 181, 166, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}
                      >
                        {!highlightImagePreview && <Award size={22} color="var(--teal)" />}
                      </div>
                      <div style={{ fontSize: '.82rem', color: 'var(--mu)' }}>{highlightImageFile ? highlightImageFile.name : 'Upload image (PNG, JPG) — optional'}</div>
                      <input type="file" style={{ display: 'none' }} accept="image/png,image/jpeg" onChange={handleHighlightImageChange} ref={highlightImageInputRef} />
                    </label>
                  </div>
                </>
              )}
            </>
          )}


          {/* Navigation */}
          <div style={{ display: 'flex', gap: 12, marginTop: 32 }}>
            {step > 0 && (
              <button className="btn btn-gh flex-1" onClick={() => setStep((s) => s - 1)}>
                ← Back
              </button>
            )}
            <button
              id="onboarding-submit-btn"
              className="btn btn-gr flex-1 btn-lg"
              disabled={isSubmitting}
              onClick={async () => {
                if (step < steps.length - 1) {
                  // Caught here rather than at submit: the booking fields live on
                  // this step, so an impossible window (ends before it starts, or
                  // no days picked) should be flagged while they're still visible.
                  const check = validateBookingConfig(bookingConfig);
                  if (!check.valid) {
                    notify(check.reason, 'warn');
                    return;
                  }
                  setStep((s) => s + 1);
                } else {
                  if (!currentUser) return notify('User not authenticated', 'error');
                  setIsSubmitting(true);
                  try {
                    let photoUrl = userData?.image || null;

                    if (avatarFile) {
                      const storageRef = ref(storage, `avatars/${currentUser.uid}`);
                      await uploadBytes(storageRef, avatarFile);
                      photoUrl = await getDownloadURL(storageRef);
                    } else if (avatarPreview) {
                      photoUrl = avatarPreview;
                    }

                    const newSession = sessionTitle
                      ? { title: sessionTitle, price: sessionPrice ? String(sessionPrice) : null, priceNum: Number(sessionPrice) || 0, desc: sessionDesc, duration: sessionDuration }
                      : null;
                    const newSub = subTitle
                      ? { title: subTitle, price: subPrice ? String(subPrice) : null, priceNum: Number(subPrice) || 0, desc: subDesc }
                      : null;
                    const newCustom = customTitle
                      ? { title: customTitle, type: customType || 'Custom', price: customPrice ? String(customPrice) : null, priceNum: Number(customPrice) || 0, desc: customDesc }
                      : null;

                    let newProduct = productTitle
                      ? { title: productTitle, price: productPrice ? String(productPrice) : null, priceNum: Number(productPrice) || 0, desc: productDesc }
                      : null;

                    if (newProduct && productFile) {
                      const productStorageRef = ref(storage, `products/${currentUser.uid}/${productFile.name}`);
                      await uploadBytes(productStorageRef, productFile);
                      newProduct.fileUrl = await getDownloadURL(productStorageRef);
                      newProduct.fileName = productFile.name;
                    }

                    let newHighlight = highlightTitle
                      ? { title: highlightTitle, link: highlightLink || null, imageUrl: null, active: true }
                      : null;

                    if (newHighlight && highlightImageFile) {
                      const highlightStorageRef = ref(storage, `highlights/${currentUser.uid}/${Date.now()}-${highlightImageFile.name}`);
                      await uploadBytes(highlightStorageRef, highlightImageFile);
                      newHighlight.imageUrl = await getDownloadURL(highlightStorageRef);
                    }

                    // Lowest non-zero price across all offers
                    const prices = [sessionPrice, subPrice, productPrice, customPrice]
                      .map(Number)
                      .filter(v => v > 0);
                    const startingPrice = prices.length > 0 ? Math.min(...prices) : 0;

                    const requestedHandle = handleEdit || userData?.handle || '';
                    if (!requestedHandle) {
                      notify('Please choose a public username before publishing your profile.', 'warn');
                      setIsSubmitting(false);
                      return;
                    }
                    // This is the moment the expert's profile (and vanity/coupon URL) go public.
                    const claimedHandle = await claimHandle({
                      uid: currentUser.uid,
                      role: 'expert',
                      oldHandle: userData?.handle || null,
                      newHandle: requestedHandle,
                    });

                    const expertUpdates = {
                      // Set here rather than defaulted later, so the prices just
                      // entered above are stored against the currency they were
                      // typed in.
                      currency,
                      image: photoUrl,
                      name: userData?.name || currentUser.displayName || 'Expert',
                      headline: headline || '',
                      // Their explicit pick wins. Falling back to detection
                      // here (rather than reusing `suggestedCategory`) lets the
                      // offer titles they just wrote count towards the guess —
                      // "Amazon Ads Account Teardown" says more about someone
                      // than a one-line headline does.
                      category: categoryChoice || detectCategory({
                        headline,
                        tags,
                        bio,
                        offers: [newSession, newSub, newProduct, newCustom].filter(Boolean).map(o => o.title),
                      }),
                      categorySetManually: Boolean(categoryChoice),
                      tags: tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [],
                      bio: bio || '',
                      linkedin: linkedin || null,
                      twitter: twitter || null,
                      youtube: youtube || null,
                      whatsapp: whatsapp.replace(/\D/g, '') || null,
                      rating: userData?.rating ?? 0,
                      sessions: userData?.sessions ?? 0,
                      startingPrice,
                      // `verified` is deliberately NOT written here. It's the
                      // blue tick, admin-only in firestore.rules — re-sending
                      // even the same value from a stale userData would get the
                      // whole profile write denied.
                      sessionsList: newSession ? [newSession] : [],
                      subscriptionsList: newSub ? [newSub] : [],
                      productsList: newProduct ? [newProduct] : [],
                      customOfferingsList: newCustom ? [newCustom] : [],
                      highlightsList: newHighlight ? [newHighlight] : [],
                      // Read server-side by getAvailableSlots to generate the
                      // booking calendar. Every time here is wall-clock in
                      // `timezone`, never UTC — see utils/bookingConfig.js.
                      bookingConfig: {
                        availableDays: bookingConfig.availableDays,
                        startTime: bookingConfig.startTime,
                        endTime: bookingConfig.endTime,
                        sessionDuration: Number(bookingConfig.sessionDuration),
                        sessionGap: Number(bookingConfig.sessionGap),
                        timezone: bookingConfig.timezone,
                      },
                    };

                    await updateDoc(doc(db, 'users', currentUser.uid), expertUpdates);

                    // Deliberately AFTER the profile write, and deliberately a
                    // separate call: this is what sets `isExpert` and makes the
                    // profile public (directory listing, vanity URL, handle as
                    // a coupon). Doing it second means a failed profile write
                    // can never leave a live-but-empty seller behind.
                    await completeExpertOnboarding();

                    const newExpertProfile = {
                      ...userData, ...expertUpdates,
                      handle: claimedHandle, id: currentUser.uid,
                      isExpert: true, onboardingComplete: true,
                    };
                    if (addExpert) addExpert(newExpertProfile);
                    if (refreshUserData) await refreshUserData();

                    notify(becomingExpert
                      ? "You're an expert now — your profile is live."
                      : 'Profile live! Your page is ready.');
                    nav('dashboard');
                  } catch (err) {
                    console.error('Error saving profile:', err);
                    notify('Failed to save profile: ' + (err.message || 'Unknown error'), 'error');
                  } finally {
                    setIsSubmitting(false);
                  }
                }
              }}
            >
              {isSubmitting ? 'Launching...' : step < steps.length - 1 ? 'Continue →' : 'Launch My Profile'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

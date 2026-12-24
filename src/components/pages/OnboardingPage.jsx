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
import { defaultBookingConfig, validateBookingConfig, normalizeBookingConfig, toStoredBookingConfig } from '../../utils/bookingConfig';
import {
  RefreshCw,
  Box,
  Paperclip,
  Camera,
  Sparkles,
  Award,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { AutoTextarea } from '../common/AutoTextarea';
import { RichTextEditor } from '../common/RichTextEditor';
import { toPlainText } from '../../utils/richTextSyntax';
import '../../styles/onboarding.css';

const BIO_MAX_WORDS = 1000;

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

/**
 * The links an expert can put on their profile, in menu order.
 *
 * Replaces the four always-visible inputs this step used to open with. Most
 * experts fill in one or two of them, so five empty fields read as five things
 * left undone — the menu asks for a link only once they've said they have one.
 * `key` is the user-doc field each one writes to.
 */
const SOCIAL_OPTIONS = [
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/yourname' },
  { key: 'twitter', label: 'X (Twitter)', placeholder: 'https://x.com/yourhandle' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourchannel' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourhandle' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/yourpage' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@yourhandle' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: 'e.g. 15551234567 (country code, no + or spaces)' },
  { key: 'website', label: 'Website', placeholder: 'https://yoursite.com' },
];

const socialOption = (key) => SOCIAL_OPTIONS.find((o) => o.key === key);

// Counted on the PROSE, not the stored string. The bio is written in the
// formatting syntax, and counting the raw value would charge the expert words
// for "**", "## " and the whole of every [label](https://…) URL.
function countWords(text) {
  const prose = toPlainText(text);
  return prose ? prose.split(/\s+/).length : 0;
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
/**
 * `embedded`: render inside the dashboard content area rather than as its own
 * full-height page — no logo header, no page background, no min-height. This is
 * how expert activation works now: the wizard is a section OF the dashboard,
 * not a route you're sent away to. `onDone` is called instead of navigating
 * when it finishes.
 */
export function OnboardingPage({ nav, notify, addExpert, becomingExpert = false, embedded = false, onDone = null }) {
  const [step, setStep] = useState(0);
  const [offerTab, setOfferTab] = useState(0);

  // Step 1 — Profile
  const [bio, setBio] = useState('');
  const bioWords = countWords(bio);
  const bioOverLimit = bioWords > BIO_MAX_WORDS;
  const [headline, setHeadline] = useState('');
  const [handleEdit, setHandleEdit] = useState('');
  const [tags, setTags] = useState('');
  // Category is suggested from what they've typed so far, but stays editable —
  // keyword detection gets the broad strokes right and the edges wrong (a
  // pathologist who mentions "quality control", a coach who writes like an
  // author), and nobody knows which shelf they belong on better than they do.
  // `null` means "still following the suggestion".
  const [categoryChoice, setCategoryChoice] = useState(null);
  // [{ key, value }] in the order they were added — one row per link the expert
  // actually has. Mapped back onto the individual user-doc fields on save.
  const [socials, setSocials] = useState([]);
  // True while the "which one?" menu is open.
  const [pickingSocial, setPickingSocial] = useState(false);

  const usedSocialKeys = socials.map((s) => s.key);
  const availableSocials = SOCIAL_OPTIONS.filter((o) => !usedSocialKeys.includes(o.key));
  const socialValue = (key) => (socials.find((s) => s.key === key)?.value || '').trim();

  const addSocial = (key) => {
    setSocials((prev) => [...prev, { key, value: '' }]);
    setPickingSocial(false);
  };
  const updateSocial = (key, value) =>
    setSocials((prev) => prev.map((s) => (s.key === key ? { ...s, value } : s)));
  const removeSocial = (key) => setSocials((prev) => prev.filter((s) => s.key !== key));

  // Booking availability — one object rather than six useStates so it maps
  // straight onto the `bookingConfig` document field, and Settings can reuse the
  // exact same field component against the same shape. Timezone is pre-filled
  // from the browser (see defaultBookingConfig).
  const [bookingConfig, setBookingConfig] = useState(defaultBookingConfig);
  const setBookingField = (key, value) => setBookingConfig((prev) => ({ ...prev, [key]: value }));

  // The currency every price on this wizard is denominated in. Written to the
  // user doc on finish; the server re-reads it on every checkout.
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);

  // Subscription
  const [subTitle, setSubTitle] = useState('');
  const [subPrice, setSubPrice] = useState('');
  const [subDesc, setSubDesc] = useState('');

  // Digital Product
  const [productTitle, setProductTitle] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productDesc, setProductDesc] = useState('');

  // Custom Offerings — a repeatable list so an expert can add several during
  // onboarding. This absorbed the old "1:1 Session" tab: a session is just a
  // custom offering now. Each non-empty row writes one entry into
  // customOfferingsList on finish.
  const emptyCustomOffer = () => ({ title: '', type: '', price: '', desc: '' });
  const [customOffers, setCustomOffers] = useState([emptyCustomOffer()]);
  const updateCustomOffer = (i, field, value) =>
    setCustomOffers((prev) => prev.map((o, idx) => (idx === i ? { ...o, [field]: value } : o)));
  const addCustomOffer = () => setCustomOffers((prev) => [...prev, emptyCustomOffer()]);
  const removeCustomOffer = (i) =>
    setCustomOffers((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev));

  const suggestedCategory = useMemo(
    () => detectCategory({ headline, tags, bio }),
    [headline, tags, bio]
  );

  // Highlights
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
    // Only the links the account already has become rows — the rest stay
    // behind the "Add socials" menu, same as for a brand-new expert.
    const existingSocials = SOCIAL_OPTIONS
      .filter((o) => userData[o.key])
      .map((o) => ({ key: o.key, value: userData[o.key] }));
    if (existingSocials.length) setSocials(existingSocials);
    if (userData.bookingConfig) {
      // normalize, not a spread: a config written before per-day hours existed
      // has no `dayHours`, and a shallow merge would leave the rows blank.
      setBookingConfig(normalizeBookingConfig(userData.bookingConfig));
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

  const calendarConnected = !!userData?.googleCalendarTokens;
  const [showCalendarHelp, setShowCalendarHelp] = useState(false);

  const handleConnectCalendar = () => {
    if (!currentUser) return notify('Please sign in again to connect your calendar.', 'error');
    if (!FUNCTIONS_URL) {
      notify('Calendar connection is not configured. Please contact support.', 'error');
      return;
    }
    window.open(`${FUNCTIONS_URL}/googleCalendarAuth?uid=${currentUser.uid}`, '_blank', 'noopener,noreferrer');
  };

  // The consent flow finishes in that other tab and writes the tokens to the
  // user doc, which this page holds a one-shot copy of. Re-read it when they
  // come back so the panel flips to "connected" instead of still inviting them
  // to connect something they just connected.
  useEffect(() => {
    if (calendarConnected || !refreshUserData) return;
    const onFocus = () => refreshUserData();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [calendarConnected, refreshUserData]);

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

  // Custom Offer leads: it absorbed the 1:1 Session type and is the primary
  // thing most experts set up, so the wizard opens on it.
  const offerTabs = [
    { label: 'Custom Offer', icon: Sparkles },
    { label: 'Subscription', icon: RefreshCw },
    { label: 'Digital Product', icon: Box },
    { label: 'Highlights', icon: Award },
  ];

  /**
   * Publishes the profile. Reached from "Launch My Profile" and from step 2's
   * "Skip for now" — skipping the offer step still publishes, it just publishes
   * without an offer attached. Offers are all optional here (each `newX` is
   * null when its title is blank), so the two paths are genuinely the same
   * write, and the expert can add offers from the dashboard afterwards.
   */
  const finishOnboarding = async () => {
    if (!currentUser) return notify('User not authenticated', 'error');
    // Step 1's "Skip for now" bypasses the check that normally runs on Continue,
    // so repeat it here — an impossible booking window would otherwise be
    // written to the doc and quietly produce a calendar with no slots on it.
    const check = validateBookingConfig(bookingConfig);
    if (!check.valid) {
      notify(check.reason, 'warn');
      setStep(0);
      return;
    }
    // The bio editor counts rather than blocks as you type, so the limit is
    // enforced at the one point it matters — and sends them back to the step
    // holding the field, the same way the booking-window check does.
    if (bioOverLimit) {
      notify(`Your bio is ${bioWords} words - the limit is ${BIO_MAX_WORDS}. Trim it to continue.`, 'warn');
      setStep(0);
      return;
    }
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

      // Per-item currency: every offer created here is stamped with the currency
      // chosen on this wizard. It seeds each item; the expert can later give any
      // one its own currency from the dashboard editors.
      // Subscriptions are now custom offerings with isSubscription set, so the
      // onboarding plan is written into customOfferingsList rather than its own
      // list. Legacy monthly billing.
      const newSub = subTitle
        ? { title: subTitle, type: 'Subscription', price: subPrice ? String(subPrice) : null, priceNum: Number(subPrice) || 0, desc: subDesc, currency, isSubscription: true, billingPeriod: 'month', link: '' }
        : null;
      // Every custom-offer row with a title becomes one custom offering. The
      // 1:1 Session tab was folded into this list, so onboarding no longer
      // writes a separate session.
      const newCustomOffers = customOffers
        .filter((o) => String(o.title || '').trim())
        .map((o) => ({ title: o.title, type: o.type || 'Custom', price: o.price ? String(o.price) : null, priceNum: Number(o.price) || 0, desc: o.desc, currency }));

      let newProduct = productTitle
        ? { title: productTitle, price: productPrice ? String(productPrice) : null, priceNum: Number(productPrice) || 0, desc: productDesc, currency }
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
      const prices = [subPrice, productPrice, ...customOffers.map((o) => o.price)]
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
          offers: [newSub, newProduct, ...newCustomOffers].filter(Boolean).map(o => o.title),
        }),
        categorySetManually: Boolean(categoryChoice),
        tags: tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [],
        bio: bio || '',
        // Written for every platform, present or not: a row the
        // expert removed has to clear the stored value, which
        // only happens if the field is sent as null.
        linkedin: socialValue('linkedin') || null,
        twitter: socialValue('twitter') || null,
        youtube: socialValue('youtube') || null,
        instagram: socialValue('instagram') || null,
        facebook: socialValue('facebook') || null,
        tiktok: socialValue('tiktok') || null,
        whatsapp: socialValue('whatsapp').replace(/\D/g, '') || null,
        website: socialValue('website') || null,
        rating: userData?.rating ?? 0,
        sessions: userData?.sessions ?? 0,
        startingPrice,
        // `verified` is deliberately NOT written here. It's the
        // blue tick, admin-only in firestore.rules — re-sending
        // even the same value from a stale userData would get the
        // whole profile write denied.
        // Onboarding no longer creates a 1:1 session directly — a session is a
        // custom offering now, and the dashboard's 1:1 Sessions tab still writes
        // this list for experts who want the dedicated type.
        sessionsList: [],
        subscriptionsList: [],
        productsList: newProduct ? [newProduct] : [],
        customOfferingsList: [newSub, ...newCustomOffers].filter(Boolean),
        highlightsList: newHighlight ? [newHighlight] : [],
        // Read server-side by getAvailableSlots to generate the
        // booking calendar. Every time here is wall-clock in
        // `timezone`, never UTC — see utils/bookingConfig.js.
        bookingConfig: toStoredBookingConfig(bookingConfig),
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
        ? "You're an expert now - your profile is live and your selling tools are in the sidebar."
        : 'Profile live! Your page is ready.');
      if (onDone) onDone(); else nav('dashboard');
    } catch (err) {
      console.error('Error saving profile:', err);
      notify('Failed to save profile: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={embedded
        ? { padding: '8px 0 24px' }
        : { minHeight: '100vh', background: 'var(--gmt)', padding: '80px 24px 40px' }}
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
      {!embedded && (
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 60% 40% at 50% 0%,rgba(25, 181, 166, 0.1) 0%,transparent 65%)', pointerEvents: 'none' }} />
      )}

      <div style={{ maxWidth: 1152, margin: '0 auto', position: 'relative' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          {!embedded && (
            <span style={{ fontFamily: 'var(--fb)', fontWeight: 700, fontSize: '1.3rem', color: '#0F172A', letterSpacing: '-0.04em' }}>
              mind<span style={{ color: 'var(--teal)' }}>G</span>igs
            </span>
          )}
          <p style={{ fontSize: '.82rem', color: 'var(--mu)', marginTop: 4 }}>
            {becomingExpert ? 'Become an Expert' : 'Expert Onboarding'} · Step {step + 1} of {steps.length}
          </p>
          {becomingExpert && (
            <p style={{ fontSize: '.8rem', color: 'var(--mu)', marginTop: 10, maxWidth: 460, marginLeft: 'auto', marginRight: 'auto' }}>
              You'll keep your account, bookings and referral code - this adds selling to it.
              Your selling tools appear in the sidebar the moment you finish.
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
            <div className="onb-grid">
              <div className="onb-full" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
                <div>
                  <div className="slabel">Step 01</div>
                  <h2 className="stitle" style={{ fontSize: '1.6rem' }}>Set Up Your Profile</h2>
                </div>
                {/* Nothing on this step is required to publish — the handle
                    comes from signup and the booking defaults are sane — so
                    let people who want to look around first get past it and
                    fill it in from Settings later. */}
                <button type="button" className="skip-link" onClick={() => setStep(1)}>
                  Skip for now →
                </button>
              </div>

              {/* Avatar */}
              <div className="onb-center">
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
              </div>

              <div className="field onb-bio">
                {/* Bio sits in the left column; the two short fields (headline +
                    handle) stack in the right column beside it — see .onb-pair. */}
                <label className="label">Bio (max {BIO_MAX_WORDS} words)</label>
                {/* Same editor and same stored syntax as the offer
                    descriptions below. The limit is counted rather than
                    enforced per keystroke — rejecting a change mid-type makes
                    the editor rewind its document and drop the caret. */}
                <RichTextEditor
                  value={bio}
                  onChange={setBio}
                  placeholder="Tell experts and visitors who you are and what you offer..."
                  minHeight={140}
                />
                <span style={{ fontSize: '.72rem', color: bioOverLimit ? '#e0554f' : 'var(--mu)', float: 'right' }}>
                  {bioWords}/{BIO_MAX_WORDS} words{bioOverLimit ? ' - too long to save' : ''}
                </span>
              </div>

              {/* Headline + handle stack in the right column beside the bio. */}
              <div className="onb-pair">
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
                    {suggestedCategory ? `Suggested - ${suggestedCategory}` : 'Suggest one from my bio and tags'}
                  </option>
                  {EXPERT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>
                  {categoryChoice
                    ? `Clients browsing ${categoryChoice} will find you here`
                    : suggestedCategory
                      ? `We'll list you under ${suggestedCategory} - pick another if that's not right`
                      : 'Add a headline, bio or tags and we\'ll suggest one'}
                </span>
              </div>

              {/* ── Socials & links ── */}
              <div className="field onb-full">
                <label className="label">Socials & links (optional)</label>

                {socials.map((s) => {
                  const opt = socialOption(s.key);
                  return (
                    <div key={s.key} style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: '.78rem', fontWeight: 600, color: 'var(--gd)' }}>{opt.label}</span>
                        <button
                          type="button"
                          onClick={() => removeSocial(s.key)}
                          aria-label={`Remove ${opt.label}`}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mu)', display: 'flex', padding: 2 }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <input
                        className="input"
                        placeholder={opt.placeholder}
                        value={s.value}
                        onChange={(e) => updateSocial(s.key, e.target.value)}
                      />
                    </div>
                  );
                })}

                {pickingSocial ? (
                  <div style={{ border: '1px solid rgba(0,0,0,0.08)', borderRadius: 'var(--rsm)', padding: 12, background: 'var(--gmt)' }}>
                    <div style={{ fontSize: '.76rem', color: 'var(--mu)', marginBottom: 8 }}>Which one would you like to add?</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {availableSocials.map((o) => (
                        <button
                          key={o.key}
                          type="button"
                          className="btn btn-gh btn-sm"
                          style={{ padding: '6px 14px', fontSize: '.78rem' }}
                          onClick={() => addSocial(o.key)}
                        >
                          {o.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPickingSocial(false)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mu)', fontSize: '.78rem', fontWeight: 600 }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : availableSocials.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-gh btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', fontSize: '.8rem' }}
                    onClick={() => setPickingSocial(true)}
                  >
                    <Plus size={14} /> {socials.length ? 'Add another' : 'Add socials'}
                  </button>
                ) : (
                  <span style={{ fontSize: '.75rem', color: 'var(--mu)' }}>All links added.</span>
                )}
              </div>

              {/* ── Booking availability ── */}
              <div className="onb-full" style={{ borderTop: '1px solid rgba(0,0,0,0.08)', margin: '28px 0 24px' }} />

              <div className="onb-full" style={{ marginBottom: 20 }}>
                <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)', marginBottom: 4 }}>
                  Booking availability
                </div>
                <p style={{ fontSize: '.8rem', color: 'var(--mu)', lineHeight: 1.5 }}>
                  When can clients book sessions with you? Slot length and buffers live in
                  Settings - the defaults work for most experts.
                </p>
              </div>

              {/* Google Calendar — one line and a button. The full
                  explanation (what's read, where the tab goes, that it's
                  optional) is real but not worth four lines of a wizard nobody
                  wants to be in, so it moves behind the help icon.

                  Opened in a new tab rather than redirecting: Google's consent
                  screen is a full page load, and nothing on this wizard is
                  saved yet, so a redirect would throw away everything typed
                  above. The connection is stored server-side against the uid,
                  so it lands either way. */}
              <div className="onb-full" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 20, position: 'relative' }}>
                {calendarConnected ? (
                  <>
                    <CheckCircle2 size={16} color="var(--teal)" />
                    <span style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--teal)' }}>
                      Google Calendar connected
                    </span>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn-gh btn-sm" onClick={handleConnectCalendar}>
                      Connect Google Calendar
                    </button>
                    <span style={{ fontSize: '.78rem', color: 'var(--mu)' }}>
                      Optional - hides your busy times from your booking page.
                    </span>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowCalendarHelp((v) => !v)}
                  aria-label="What does connecting my calendar do?"
                  aria-expanded={showCalendarHelp}
                  style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--mu)', display: 'flex' }}
                >
                  <HelpCircle size={15} />
                </button>

                {showCalendarHelp && (
                  <div
                    role="note"
                    style={{
                      flexBasis: '100%',
                      fontSize: '.76rem', color: 'var(--sl)', lineHeight: 1.6,
                      background: 'var(--gmt)', border: '1px solid rgba(0,0,0,0.08)',
                      borderRadius: 'var(--rsm)', padding: '10px 14px', marginTop: 2,
                    }}
                  >
                    Busy times on your own calendar are hidden from your booking page, so nobody
                    books over something you already have. mindGigs only reads free/busy - never
                    event details. The consent screen opens in a new tab, so you won't lose
                    anything you've entered here, and bookings work fine without it.
                  </div>
                )}
              </div>

              <div className="onb-full">
                <BookingConfigFields config={bookingConfig} onChange={setBookingField} showSessionRules={false} />
              </div>
            </div>
          )}

          {/* ── STEP 2: Offers ── */}
          {step === 1 && (
            <div className="onb-step2">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
                <div>
                  <div className="slabel">Step 02</div>
                  <h2 className="stitle" style={{ fontSize: '1.6rem' }}>Add Your First Offer</h2>
                </div>
                {/* Publishes without an offer rather than parking the profile
                    half-built: an expert with a live page and no offer can add
                    one from the dashboard in a minute, but one stuck in the
                    wizard has no page at all. */}
                <button
                  type="button"
                  className="skip-link"
                  disabled={isSubmitting}
                  onClick={finishOnboarding}
                >
                  Skip for now →
                </button>
              </div>
              <p style={{ fontSize: '.82rem', color: 'var(--mu)', marginBottom: 20 }}>
                You can fill in multiple offer types - all non-empty ones will be saved.
              </p>

              {/* Asked before any price is typed, so the numbers below mean what
                  the expert thinks they mean. Changeable later in Settings, but
                  changing it there only re-labels prices — it can't convert them. */}
              <div className="field" style={{ marginBottom: 20 }}>
                <label className="label">Currency</label>
                <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.symbol} - {c.label} ({c.code})</option>
                  ))}
                </select>
                <span style={{ display: 'block', marginTop: 6, fontSize: '.75rem', color: 'var(--mu)' }}>
                  Every price you set below is in this currency. Buyers can still pay in their
                  own - Stripe converts at checkout.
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
                    <AutoTextarea className="textarea" placeholder="Weekly Q&A, WhatsApp group access, monthly 1:1..." value={subDesc} onChange={e => setSubDesc(e.target.value)} />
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
                    <AutoTextarea className="textarea" placeholder="What's inside and who is it for?" value={productDesc} onChange={e => setProductDesc(e.target.value)} />
                  </div>
                  <label style={{ display: 'block', border: '2px dashed rgba(25, 181, 166, .2)', borderRadius: 'var(--rsm)', padding: 24, textAlign: 'center', cursor: 'pointer', background: 'var(--gmt)', marginBottom: 16, color: 'var(--teal)' }}>
                    <div style={{ marginBottom: 8 }}><Paperclip size={24} style={{ margin: '0 auto' }} /></div>
                    <div style={{ fontSize: '.82rem', color: 'var(--mu)' }}>{productFile ? productFile.name : 'Upload file (PDF, ZIP, DOC) - optional'}</div>
                    <input type="file" style={{ display: 'none' }} accept=".pdf,.zip,.doc,.docx" onChange={handleProductFileChange} ref={productFileInputRef} />
                  </label>
                </>
              )}

              {/* Custom Offerings — repeatable: an expert can add several here,
                  each one saved as its own offering. This tab absorbed the old
                  1:1 Session type. */}
              {offerTab === 0 && (
                <>
                  <div style={{ background: 'rgba(25,181,166,0.05)', border: '1px solid rgba(25,181,166,0.15)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: '.82rem', color: 'var(--sl)' }}>
                    Use this for anything you sell - 1:1 sessions, workshops, courses, consulting packages, group programs, and more. Add as many as you like.
                  </div>
                  {customOffers.map((offer, i) => (
                    <div
                      key={i}
                      style={{ border: '1px solid var(--card-border)', borderRadius: 'var(--rmd)', padding: 16, marginBottom: 16, background: 'var(--gmt)' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <span style={{ fontSize: '.8rem', fontWeight: 700, color: 'var(--sl)' }}>Offer {i + 1}</span>
                        {customOffers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCustomOffer(i)}
                            style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: 'var(--mu)', cursor: 'pointer', fontSize: '.78rem' }}
                          >
                            <Trash2 size={14} /> Remove
                          </button>
                        )}
                      </div>
                      <div className="field">
                        <label className="label">Offer Title</label>
                        <input className="input" placeholder="e.g. 60-min Strategy Call, 8-Week Bootcamp" value={offer.title} onChange={e => updateCustomOffer(i, 'title', e.target.value)} />
                      </div>
                      <div className="field">
                        <label className="label">Offer Type / Format</label>
                        <input className="input" placeholder="e.g. 1:1 Session, Online Course, Workshop, Group Program" value={offer.type} onChange={e => updateCustomOffer(i, 'type', e.target.value)} />
                      </div>
                      <div className="field">
                        <label className="label">Price ({currency})</label>
                        <PriceInput currency={currency} type="number" min="0" placeholder="e.g. 499 - leave blank if free or contact-based" value={offer.price} onChange={(v) => updateCustomOffer(i, 'price', v)} />
                      </div>
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label className="label">Description</label>
                        <AutoTextarea className="textarea" placeholder="What's included, how it works, who it's for..." value={offer.desc} onChange={e => updateCustomOffer(i, 'desc', e.target.value)} style={{ minHeight: 100 }} />
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={addCustomOffer}
                    className="btn btn-gh"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%' }}
                  >
                    <Plus size={16} /> Add another offer
                  </button>
                </>
              )}

              {/* Highlights */}
              {offerTab === 3 && (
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
                      <div style={{ fontSize: '.82rem', color: 'var(--mu)' }}>{highlightImageFile ? highlightImageFile.name : 'Upload image (PNG, JPG) - optional'}</div>
                      <input type="file" style={{ display: 'none' }} accept="image/png,image/jpeg" onChange={handleHighlightImageChange} ref={highlightImageInputRef} />
                    </label>
                  </div>
                </>
              )}
            </div>
          )}


          {/* Navigation */}
          <div className="onb-nav" style={{ display: 'flex', gap: 12, marginTop: 32 }}>
            {step > 0 && (
              <button className="btn btn-gh flex-1" onClick={() => setStep((s) => s - 1)}>
                ← Back
              </button>
            )}
            <button
              id="onboarding-submit-btn"
              className="btn btn-gr flex-1 btn-lg"
              disabled={isSubmitting}
              onClick={() => {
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
                  finishOnboarding();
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

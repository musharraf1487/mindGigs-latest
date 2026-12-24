import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db, auth } from '../../../../config/firebase';
import { storage } from '../../../../config/storage';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, deleteUser } from 'firebase/auth';
import { AlertCircle, Trash2, Key, Shield, User as UserIcon, Link as LinkIcon, Camera, CalendarClock, CheckCircle2, Download } from 'lucide-react';
import { generateBrandedQRCode, downloadQRCode } from '../../../../utils/qrCode';
import { ChangeEmailModal } from '../../../common/ChangeEmailModal';
import { claimHandle, normalizeHandle, validateHandleFormat, isHandleAvailable } from '../../../../services/handleService';
import { renamePostHandles } from '../../../../services/blogService';
import { EXPERT_CATEGORIES, detectCategory, normalizeCategory, offerTitlesFromProfile } from '../../../../data/categories';
import { BookingConfigFields } from '../../../common/BookingConfigFields';
import { normalizeBookingConfig, validateBookingConfig, toStoredBookingConfig } from '../../../../utils/bookingConfig';
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY, currencyOf } from '../../../../utils/currency';
import { formatOfferPrice } from '../../../../utils/price';
import { buildPriceConversion } from '../../../../utils/convertPrices';
import { useFxRates } from '../../../../hooks/useFxRates';
import { VerificationPanel } from '../VerificationPanel';
import { AutoTextarea } from '../../../common/AutoTextarea';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { toPlainText } from '../../../../utils/richTextSyntax';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

const BIO_MAX_WORDS = 1000;

// Counted on the PROSE, not the stored string. The bio is written in the
// formatting syntax now, and counting the raw value would charge the expert
// words for "**", "## " and the whole of every [label](https://…) URL.
function countWords(text) {
  const prose = toPlainText(text);
  return prose ? prose.split(/\s+/).length : 0;
}

/**
 * `section`:
 *   'all'     — the original standalone page (header, every card, danger zone).
 *   'profile' — only the seller-profile cards: verification, profile
 *               information, public URL, booking & calendar. This is what the
 *               unified Settings page mounts under its "Expert Profile" tab;
 *               General-account concerns (email, password, delete) live on the
 *               General tab for everyone, seller or not, so they are skipped
 *               here rather than shown twice.
 */
export function Settings({ user, notify, logout, nav, section = 'all' }) {
  const profileOnly = section === 'profile';
  const { currentUser, refreshUserData } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || ''); // We will make email read-only for now to simplify
  const [bio, setBio] = useState(user?.bio || '');
  const bioWords = countWords(bio);
  const bioOverLimit = bioWords > BIO_MAX_WORDS;
  const [headline, setHeadline] = useState(user?.headline || '');
  const [tags, setTags] = useState((user?.tags || []).join(', '));
  // '' means "let it be detected from my headline, tags and bio on save".
  const [category, setCategory] = useState(normalizeCategory(user?.category) || '');
  // The currency this expert prices in. An account that predates multi-currency
  // has no field at all and has always meant USD — currencyOf resolves that.
  const [currency, setCurrency] = useState(currencyOf(user).code);

  // ── Converting stored prices on a currency switch ───────────────────────────
  // Switching currency only re-labels by default, which quietly changes what the
  // expert charges by the exchange rate. The preview below turns that into a
  // deliberate choice: convert at today's rate, or knowingly just re-label.
  const fxRates = useFxRates();
  const [converting, setConverting] = useState(false);
  const currencyChanged = currency !== currencyOf(user).code;
  const conversion = useMemo(
    () => (currencyChanged
      ? buildPriceConversion(user, currencyOf(user).code, currency, fxRates)
      : { updates: {}, changes: [], skipped: [], ok: false }),
    [user, currency, currencyChanged, fxRates],
  );

  const handleConvertPrices = async () => {
    if (!currentUser || !conversion.ok) return;
    setConverting(true);
    try {
      // Currency and prices in ONE write. Split across two, a failure between
      // them would leave prices converted under the old label (or the reverse),
      // which is the exact mispricing this feature exists to prevent.
      await updateDoc(doc(db, 'users', currentUser.uid), {
        ...conversion.updates,
        currency,
      });
      await refreshUserData();
      notify(`Prices converted to ${currency}.`, 'success');
    } catch (err) {
      console.error('Failed to convert prices:', err);
      notify('Could not convert your prices. Nothing was changed.', 'error');
    } finally {
      setConverting(false);
    }
  };
  const [linkedin, setLinkedin] = useState(user?.linkedin || '');
  const [twitter, setTwitter] = useState(user?.twitter || '');
  const [youtube, setYoutube] = useState(user?.youtube || '');
  const [instagram, setInstagram] = useState(user?.instagram || '');
  const [facebook, setFacebook] = useState(user?.facebook || '');
  const [tiktok, setTiktok] = useState(user?.tiktok || '');
  const [whatsapp, setWhatsapp] = useState(user?.whatsapp || '');
  const [website, setWebsite] = useState(user?.website || '');
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');

  const handleAvatarChange = (e) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
    }
  };

  // Booking availability — normalized so an expert who onboarded before
  // bookingConfig existed still gets a fully controlled form rather than
  // blank selects.
  const [bookingConfig, setBookingConfig] = useState(() => normalizeBookingConfig(user?.bookingConfig));
  const [savingBooking, setSavingBooking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const setBookingField = (key, value) => setBookingConfig((prev) => ({ ...prev, [key]: value }));

  // Public profile URL / handle
  const [handle, setHandle] = useState(user?.handle || '');
  const [handleStatus, setHandleStatus] = useState(null); // null | 'checking' | 'available' | 'taken' | 'invalid'
  const [savingHandle, setSavingHandle] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState(null);

  // Keyed on the SAVED handle (user?.handle), never the `handle` input state —
  // otherwise every keystroke in the username field would render a QR for a URL
  // that isn't claimed yet. Regenerates once the claim goes through and
  // refreshUserData() lands the new handle.
  //
  // Generated at 320px and scaled into the 120px preview by CSS: the button
  // below hands this same PNG to a download, and a preview-sized code is what
  // the printer then has to upscale.
  useEffect(() => {
    const saved = user?.handle;
    if (!saved) { setQrDataUrl(null); return; }
    let cancelled = false;
    generateBrandedQRCode(`https://mindgigs.com/${saved}`, 320)
      .then((dataUrl) => { if (!cancelled) setQrDataUrl(dataUrl); });
    return () => { cancelled = true; };
  }, [user?.handle]);

  // Password Change State
  const [showPassModal, setShowPassModal] = useState(false);
  const [passForm, setPassForm] = useState({ current: '', newPass: '', confirm: '' });

  // Email Change State. The flow itself lives in common/ChangeEmailModal —
  // client Settings offers the same thing, and a duplicated reauthentication
  // path would only diverge.
  const [showEmailModal, setShowEmailModal] = useState(false);

  // Delete Account State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteForm, setDeleteForm] = useState({ password: '', confirmText: '' });

  // Update effect if user changes
  useEffect(() => {
    setName(user?.name || '');
    setEmail(user?.email || '');
    setBio(user?.bio || '');
    setHeadline(user?.headline || '');
    setTags((user?.tags || []).join(', '));
    setCategory(normalizeCategory(user?.category) || '');
    setCurrency(currencyOf(user).code);
    setLinkedin(user?.linkedin || '');
    setTwitter(user?.twitter || '');
    setYoutube(user?.youtube || '');
    setInstagram(user?.instagram || '');
    setFacebook(user?.facebook || '');
    setTiktok(user?.tiktok || '');
    setWhatsapp(user?.whatsapp || '');
    setWebsite(user?.website || '');
    setHandle(user?.handle || '');
    setBookingConfig(normalizeBookingConfig(user?.bookingConfig));
  }, [user]);

  // Debounced availability check as the expert edits their handle
  useEffect(() => {
    if (!handle || handle === user?.handle) { setHandleStatus(null); return; }
    const { valid, reason } = validateHandleFormat(handle);
    if (!valid) { setHandleStatus('invalid'); return; }
    setHandleStatus('checking');
    const t = setTimeout(async () => {
      try {
        const available = await isHandleAvailable(normalizeHandle(handle), currentUser?.uid);
        setHandleStatus(available ? 'available' : 'taken');
      } catch {
        setHandleStatus(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [handle, user?.handle, currentUser?.uid]);

  const handleSaveHandle = async () => {
    if (!currentUser) return;
    setSavingHandle(true);
    try {
      const claimed = await claimHandle({
        uid: currentUser.uid,
        role: 'expert',
        oldHandle: user?.handle || null,
        newHandle: handle,
      });
      setHandle(claimed);
      setHandleStatus(null);

      // Blog posts carry a denormalised copy of the handle so the public page
      // can query by URL. Left behind, they would disappear from the new blog
      // address while still sitting under an address this account no longer
      // owns. Not awaited inside the try for the same reason as the refresh
      // below — the handle is already claimed, and a failure here must not
      // report the rename as failed. Its own catch keeps a rejection from
      // surfacing as an unhandled promise.
      renamePostHandles(currentUser.uid, claimed)
        .then((moved) => { if (moved) notify(`Moved ${moved} blog post${moved === 1 ? '' : 's'} to the new URL.`); })
        .catch((err) => console.error('Failed to move blog posts to the new handle:', err));

      // Not awaited inside the try: the handle is already claimed at this
      // point, so a hiccup refreshing AuthContext must not report the change
      // as failed.
      refreshUserData();
      notify('Public profile URL updated!');
    } catch (err) {
      notify(err.message || 'Failed to update username', 'error');
    } finally {
      setSavingHandle(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!currentUser) {
      notify('Cannot update profile in demo mode', 'warn');
      return;
    }
    if (bioOverLimit) {
      notify(`Your bio is ${bioWords} words - the limit is ${BIO_MAX_WORDS}. Trim it and save again.`, 'warn');
      return;
    }
    setLoading(true);
    try {
      let photoUrl = user?.image || null;
      if (avatarFile) {
        const storageRef = ref(storage, `avatars/${currentUser.uid}`);
        await uploadBytes(storageRef, avatarFile);
        photoUrl = await getDownloadURL(storageRef);
      }

      const tagList = tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [];

      await updateDoc(doc(db, 'users', currentUser.uid), {
        name,
        bio,
        headline,
        tags: tagList,
        // Left on "detect" the category follows whatever they just wrote, so an
        // expert who pivots their headline doesn't stay filed under their old
        // field. An explicit pick is never overwritten.
        category: category || detectCategory({
          headline,
          tags: tagList,
          bio,
          offers: offerTitlesFromProfile(user),
        }),
        // Lets scripts/recategorizeExperts.js --keep-manual leave a curated
        // choice alone when the keyword lists are next tuned.
        categorySetManually: Boolean(category),
        // Re-labels existing prices rather than converting them — the warning
        // beside the picker says so. The server re-reads this on every checkout
        // (expertStripeCurrency), so it's what the buyer is actually charged in.
        currency,
        linkedin: linkedin || null,
        twitter: twitter || null,
        youtube: youtube || null,
        instagram: instagram || null,
        facebook: facebook || null,
        tiktok: tiktok || null,
        whatsapp: whatsapp.replace(/\D/g, '') || null,
        website: website || null,
        image: photoUrl,
        // An expert who skipped the onboarding wizard and filled their profile
        // in here instead used to keep `onboardingComplete: false` forever,
        // which quietly excluded them from coupon-code resolution (their handle
        // doubles as their coupon) and from the affiliate-facing expert list.
        // Saving a profile from the dashboard is the same "I'm set up" signal
        // as finishing the wizard, so mark it here too.
        onboardingComplete: true,
      });
      setAvatarFile(null);
      setAvatarPreview('');
      // The write has already succeeded — refreshing AuthContext is a
      // convenience, so it stays outside the try and can't turn a saved
      // profile into a "Failed to update profile" toast.
      refreshUserData();
      notify('Profile updated successfully!');
    } catch (err) {
      console.error(err);
      notify(`Failed to update profile: ${err?.message || 'please try again.'}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveBookingConfig = async () => {
    if (!currentUser) return;
    const check = validateBookingConfig(bookingConfig);
    if (!check.valid) {
      notify(check.reason, 'warn');
      return;
    }
    setSavingBooking(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        bookingConfig: toStoredBookingConfig(bookingConfig),
      });
      // Already saved — refreshing AuthContext is a convenience and must not be
      // able to turn a successful write into a failure toast.
      refreshUserData();
      notify('Booking settings saved. Your calendar updates immediately.');
    } catch (err) {
      console.error(err);
      notify(`Failed to save booking settings: ${err?.message || 'please try again.'}`, 'error');
    } finally {
      setSavingBooking(false);
    }
  };

  const handleConnectCalendar = () => {
    if (!FUNCTIONS_URL) {
      notify('Calendar connection is not configured. Please contact support.', 'error');
      return;
    }
    // Full redirect, not a popup: Google's consent screen refuses to render
    // inside an iframe, and the callback needs to land back on the app anyway.
    window.location.href = `${FUNCTIONS_URL}/googleCalendarAuth?uid=${currentUser.uid}`;
  };

  const handleDisconnectCalendar = async () => {
    if (!currentUser) return;
    setDisconnecting(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        googleCalendarTokens: null,
        googleCalendarEmail: null,
      });
      refreshUserData();
      notify('Google Calendar disconnected.');
    } catch (err) {
      console.error(err);
      notify('Failed to disconnect calendar.', 'error');
    } finally {
      setDisconnecting(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (passForm.newPass !== passForm.confirm) {
      return notify('New passwords do not match', 'error');
    }
    if (passForm.newPass.length < 6) {
      return notify('Password must be at least 6 characters', 'error');
    }
    setLoading(true);
    try {
      const cred = EmailAuthProvider.credential(currentUser.email, passForm.current);
      await reauthenticateWithCredential(currentUser, cred);
      await updatePassword(currentUser, passForm.newPass);
      notify('Password updated successfully!');
      setShowPassModal(false);
      setPassForm({ current: '', newPass: '', confirm: '' });
    } catch (err) {
      console.error(err);
      notify(err.message?.replace('Firebase: ', '') || 'Failed to update password', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (deleteForm.confirmText !== 'DELETE') {
      return notify('Please type DELETE to confirm', 'error');
    }
    setLoading(true);
    try {
      // 1. Re-auth
      const cred = EmailAuthProvider.credential(currentUser.email, deleteForm.password);
      await reauthenticateWithCredential(currentUser, cred);
      // 2. Delete Firestore doc
      await deleteDoc(doc(db, 'users', currentUser.uid));
      // 3. Delete Auth user
      await deleteUser(currentUser);
      // 4. Logout and redirect (will happen automatically, but just in case)
      logout();
      nav('home');
      notify('Account deleted permanently.', 'success');
    } catch (err) {
      console.error(err);
      notify(err.message?.replace('Firebase: ', '') || 'Failed to delete account', 'error');
      setLoading(false);
    }
  };

  return (
    <>
      {!profileOnly && (
        <div style={{ marginBottom: '30px' }}>
          <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '4px' }}>Account Settings</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Manage your profile, security, and notification preferences.</p>
        </div>
      )}

      {/* Verification — same panel the Overview banner uses. */}
      <VerificationPanel user={user} notify={notify} variant="card" />

      {/* Profile Settings */}
      <div className="card" style={{ marginBottom: '24px' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <UserIcon size={20} color="var(--teal)" />
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Profile Information</h3>
        </div>
        <div style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: '24px' }}>
            <div
              style={{ width: 72, height: 72, borderRadius: '50%', background: (avatarPreview || user?.image) ? `url(${avatarPreview || user.image}) top center/cover` : 'rgba(25, 181, 166, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', overflow: 'hidden', flexShrink: 0, color: 'var(--teal)', fontWeight: 700, fontSize: '1.3rem' }}
              onClick={() => fileInputRef.current?.click()}
            >
              {!(avatarPreview || user?.image) && (name?.charAt(0).toUpperCase() || <Camera size={24} />)}
            </div>
            <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept="image/*" onChange={handleAvatarChange} />
            <div>
              <button type="button" className="btn btn-gh btn-sm" onClick={() => fileInputRef.current?.click()}>
                {avatarPreview || user?.image ? 'Change Photo' : 'Upload Photo'}
              </button>
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 6 }}>Shown on your public profile and expert cards.</div>
            </div>
          </div>

          <div className="grid-2" style={{ gap: '24px', marginBottom: '24px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Full Name</label>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ width: '100%' }}
                placeholder="Your name"
              />
            </div>

            <div>
              {/* Still read-only HERE: the email is an Auth credential, not a
                  profile field, so it can't ride along with Save Changes —
                  changing it needs reauthentication and a confirmation link.
                  The Security section below owns that flow. */}
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Email Address</label>
              <input
                type="email"
                className="input"
                value={email}
                disabled
                style={{ width: '100%', background: 'rgba(0,0,0,0.02)', cursor: 'not-allowed' }}
              />
              <span style={{ display: 'block', marginTop: '6px', fontSize: '0.75rem', color: 'var(--mu)' }}>
                Change this under Security below.
              </span>
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Bio (max {BIO_MAX_WORDS} words)</label>
            {/* The limit is no longer enforced by refusing the keystroke:
                rejecting a change mid-type would make the editor rewind its own
                document and drop the caret to the top. It's counted here and
                blocked at save instead, which is also the only place it
                matters. */}
            <RichTextEditor
              value={bio}
              onChange={setBio}
              placeholder="Tell us about yourself..."
              minHeight={140}
            />
            <span style={{ fontSize: '.72rem', color: bioOverLimit ? '#e84444' : 'var(--mu)', float: 'right' }}>
              {bioWords}/{BIO_MAX_WORDS} words{bioOverLimit ? ' - too long to save' : ''}
            </span>
          </div>

          <div className="grid-2" style={{ gap: '24px', marginBottom: '24px', clear: 'both' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Professional Headline</label>
              <input
                type="text"
                className="input"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                style={{ width: '100%' }}
                placeholder="e.g. CMO · SaaS Advisor · Author"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Expertise Tags</label>
              <input
                type="text"
                className="input"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                style={{ width: '100%' }}
                placeholder="e.g. Product Strategy, SaaS, Fundraising"
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Category</label>
            <select
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{ width: '100%' }}
            >
              <option value="">Detect from my headline, tags and bio</option>
              {EXPERT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <span style={{ display: 'block', marginTop: '6px', fontSize: '0.75rem', color: 'var(--mu)' }}>
              Decides which filter clients find you under in the experts directory.
            </span>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Pricing currency</label>
            <div className="input" style={{ width: '100%', display: 'flex', alignItems: 'center', background: 'rgba(15,23,42,0.04)', color: 'var(--gd)' }}>
              $ - US Dollar (USD)
            </div>
            <span style={{ display: 'block', marginTop: '6px', fontSize: '0.75rem', color: 'var(--mu)' }}>
              Every price on mindGigs is set and charged in US dollars - the single base currency.
              Visitors browsing your profile see each price converted into their own local currency for
              guidance, with the US-dollar amount beside it; the charge is always taken in USD, and a
              card buyer may be converted by Stripe at their own rate at checkout.
            </span>
            {currencyChanged && (
              <div style={{ marginTop: '10px', padding: '12px 14px', borderRadius: 8, background: 'rgba(255,155,81,0.1)', border: '1px solid rgba(255,155,81,0.25)', fontSize: '0.78rem', color: 'var(--gd)' }}>
                <div style={{ marginBottom: conversion.ok ? 10 : 0 }}>
                  Saving on its own only changes your account/payout currency and the default for
                  new offers - your existing offers keep their own currency. Use this to{' '}
                  <strong>convert them all</strong> to {currencyOf(currency).code} at today's rate
                  ({formatOfferPrice('100', user?.currency)} → {formatOfferPrice('100', currency)} is
                  a different amount of money, so review each below).
                </div>

                {conversion.ok ? (
                  <>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                      Convert them instead, at today's rate:
                    </div>
                    <div style={{ maxHeight: 160, overflowY: 'auto', background: 'rgba(255,255,255,0.6)', borderRadius: 6, padding: '8px 10px', marginBottom: 8 }}>
                      {conversion.changes.map((c) => (
                        <div key={c.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0', fontVariantNumeric: 'tabular-nums' }}>
                          <span style={{ color: 'var(--mu)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.label}</span>
                          <span style={{ flexShrink: 0 }}>
                            <span style={{ color: 'var(--mu)' }}>{c.before}</span>
                            {' → '}
                            <strong>{c.after}</strong>
                          </span>
                        </div>
                      ))}
                    </div>
                    {conversion.skipped.length > 0 && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginBottom: 8 }}>
                        Left as-is (no number to convert): {conversion.skipped.join('; ')}
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn-gr btn-sm"
                      disabled={converting}
                      onClick={handleConvertPrices}
                    >
                      {converting ? 'Converting…' : `Convert prices & switch to ${currency}`}
                    </button>
                    <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 8 }}>
                      Rounded to whole price points, so these are close to but not exactly the
                      converted figures. Edit any of them afterwards.
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 6 }}>
                    {fxRates
                      ? 'No numeric prices to convert - just save to switch.'
                      : 'Exchange rates haven’t loaded, so prices can’t be converted automatically right now. Saving will re-label them and you can adjust by hand.'}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid-2" style={{ gap: '24px', marginBottom: '24px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>LinkedIn (optional)</label>
              <input
                type="text"
                className="input"
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://linkedin.com/in/yourname"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>X (optional)</label>
              <input
                type="text"
                className="input"
                value={twitter}
                onChange={(e) => setTwitter(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://x.com/yourhandle"
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: '24px', marginBottom: '24px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>YouTube (optional)</label>
              <input
                type="text"
                className="input"
                value={youtube}
                onChange={(e) => setYoutube(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://youtube.com/@yourchannel"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>WhatsApp (optional)</label>
              <input
                type="text"
                className="input"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                style={{ width: '100%' }}
                placeholder="e.g. 15551234567 (with country code, no + or spaces)"
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: '24px', marginBottom: '24px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Instagram (optional)</label>
              <input
                type="text"
                className="input"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://instagram.com/yourhandle"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Facebook (optional)</label>
              <input
                type="text"
                className="input"
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://facebook.com/yourpage"
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: '24px', marginBottom: '24px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>TikTok (optional)</label>
              <input
                type="text"
                className="input"
                value={tiktok}
                onChange={(e) => setTiktok(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://tiktok.com/@yourhandle"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Website (optional)</label>
              <input
                type="text"
                className="input"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                style={{ width: '100%' }}
                placeholder="https://yoursite.com"
              />
            </div>
          </div>

          <button className="btn btn-gr" style={{ padding: '10px 24px' }} onClick={handleSaveProfile} disabled={loading}>
            {loading ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Public Profile URL */}
      <div className="card" style={{ marginBottom: '24px' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <LinkIcon size={20} color="var(--teal)" />
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Public Profile URL</h3>
        </div>
        <div style={{ padding: '24px' }}>
          <p style={{ fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 16 }}>
            Share this link on social media or a business card - it shows your profile and also credits you as the referrer for anyone who signs up through it.
          </p>
          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', color: 'var(--gd)', marginBottom: '8px' }}>Username</label>
          <div style={{ position: 'relative', maxWidth: 420 }}>
            <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: '.85rem', color: 'var(--mu)' }}>
              mindgigs.com/
            </span>
            <input
              className="input"
              style={{ width: '100%', paddingLeft: 120 }}
              value={handle}
              onChange={(e) => setHandle(normalizeHandle(e.target.value))}
              placeholder="yourname"
            />
          </div>
          {handleStatus === 'checking' && <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 6 }}>Checking availability…</div>}
          {handleStatus === 'available' && <div style={{ fontSize: '0.78rem', color: 'var(--teal)', marginTop: 6 }}>✓ Available</div>}
          {handleStatus === 'taken' && <div style={{ fontSize: '0.78rem', color: '#e84444', marginTop: 6 }}>That username is taken.</div>}
          {handleStatus === 'invalid' && <div style={{ fontSize: '0.78rem', color: '#e84444', marginTop: 6 }}>Use 3-30 letters, numbers, or hyphens, starting with a letter.</div>}
          <div style={{ marginTop: 16 }}>
            <button
              className="btn btn-gr"
              style={{ padding: '10px 24px' }}
              onClick={handleSaveHandle}
              disabled={savingHandle || !handle || handle === user?.handle || handleStatus === 'taken' || handleStatus === 'invalid' || handleStatus === 'checking'}
            >
              {savingHandle ? 'Saving...' : 'Save Username'}
            </button>
          </div>

          {/* Quick access to the same QR code the Affiliate section offers —
              image and download only, no explainer copy. */}
          {qrDataUrl && (
            <div style={{ borderTop: '1px solid rgba(0,0,0,0.06)', marginTop: 24, paddingTop: 20, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <div style={{
                width: 120, height: 120, flexShrink: 0,
                borderRadius: 10, overflow: 'hidden', background: '#fff',
                border: '1px solid rgba(0,0,0,0.06)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <img src={qrDataUrl} alt="Profile QR Code" style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 6 }} />
              </div>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 8, fontSize: '0.9rem' }}>Profile QR Code</div>
                <button
                  className="btn btn-gh btn-sm"
                  onClick={() => downloadQRCode(qrDataUrl, `mindgigs-${user?.handle || 'qr'}.png`)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <Download size={14} /> Download PNG
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Security Settings — General-tab material, skipped in profile mode. */}
      {!profileOnly && (
      <div className="card" style={{ marginBottom: '24px' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Shield size={20} color="var(--teal)" />
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Security</h3>
        </div>
        <div style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 200 }}>
              <div style={{ fontWeight: '600', color: 'var(--gd)', marginBottom: '4px' }}>Email Address</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--mu)', overflowWrap: 'anywhere' }}>
                {currentUser?.email || user?.email || '-'} - used to sign in and to receive booking notifications.
              </div>
            </div>
            <button className="btn btn-gh btn-sm" onClick={() => setShowEmailModal(true)}>Change Email</button>
          </div>

          <div style={{ borderTop: '1px solid rgba(0,0,0,0.06)', marginTop: 20, paddingTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 200 }}>
              <div style={{ fontWeight: '600', color: 'var(--gd)', marginBottom: '4px' }}>Password</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>Update your password to keep your account secure.</div>
            </div>
            <button className="btn btn-gh btn-sm" onClick={() => setShowPassModal(true)}>Update Password</button>
          </div>
        </div>
      </div>
      )}

      {/* Booking & Calendar */}
      <div className="card" style={{ marginBottom: '24px' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CalendarClock size={20} color="var(--teal)" />
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--gd)' }}>Booking &amp; Calendar</h3>
        </div>
        <div style={{ padding: '24px' }}>
          <p style={{ fontSize: '0.82rem', color: 'var(--mu)', marginBottom: 20 }}>
            Clients can only book the days, hours and slot lengths you set here.
          </p>

          <BookingConfigFields config={bookingConfig} onChange={setBookingField} />

          <button
            className="btn btn-gr"
            style={{ padding: '10px 24px' }}
            onClick={handleSaveBookingConfig}
            disabled={savingBooking}
          >
            {savingBooking ? 'Saving...' : 'Save Booking Settings'}
          </button>

          {/* Google Calendar connection */}
          <div style={{ borderTop: '1px solid rgba(0,0,0,0.06)', marginTop: 28, paddingTop: 24 }}>
            <div style={{ fontWeight: 600, color: 'var(--gd)', marginBottom: 4 }}>Google Calendar</div>

            {user?.googleCalendarTokens ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0 6px' }}>
                  <CheckCircle2 size={16} color="var(--teal)" />
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--teal)' }}>
                    Connected to Google Calendar
                  </span>
                </div>
                {user?.googleCalendarEmail && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginBottom: 14 }}>
                    {user.googleCalendarEmail}
                  </div>
                )}
                <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginBottom: 14, lineHeight: 1.5 }}>
                  Busy times on this calendar are hidden from your booking page. mindGigs only
                  reads your free/busy times - it never sees event details.
                </div>
                <button
                  className="btn btn-gh btn-sm"
                  onClick={handleDisconnectCalendar}
                  disabled={disconnecting}
                >
                  {disconnecting ? 'Disconnecting...' : 'Disconnect'}
                </button>
              </>
            ) : (
              <>
                <div style={{ fontSize: '0.82rem', color: 'var(--mu)', margin: '6px 0 14px', lineHeight: 1.5 }}>
                  Your personal calendar is checked before showing slots. Busy times won't appear.
                </div>
                <button className="btn btn-gh btn-sm" onClick={handleConnectCalendar}>
                  Connect Google Calendar
                </button>
                <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 10 }}>
                  Optional - bookings work without it.
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Danger Zone — General-tab material, skipped in profile mode. */}
      {!profileOnly && (
      <div className="card" style={{ borderColor: 'rgba(232, 68, 68, 0.2)', backgroundColor: 'rgba(232, 68, 68, 0.015)' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(232, 68, 68, 0.1)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertCircle size={20} color="#e84444" />
          <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#e84444' }}>Danger Zone</h3>
        </div>
        <div style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: '600', color: 'var(--gd)', marginBottom: '4px' }}>Delete Account</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>Permanently erase all your data, offers, products, and bookings.</div>
            </div>
            <button className="btn btn-sm" style={{ padding: '8px 16px', background: 'rgba(232,68,68,0.08)', color: '#e84444', border: '1px solid rgba(232,68,68,0.2)', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }} onClick={() => setShowDeleteModal(true)}>
              Delete Account
            </button>
          </div>
        </div>
      </div>
      )}

      {/* MODALS */}
      {showEmailModal && (
        <ChangeEmailModal onClose={() => setShowEmailModal(false)} notify={notify} />
      )}

      {showPassModal && (
        <div className="mg-modal" onClick={e => e.target === e.currentTarget && setShowPassModal(false)}>
          <div className="mg-modal-panel is-narrow" style={{ padding: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(26,184,160,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Key size={18} color="var(--teal)" />
              </div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--gd)' }}>Change Password</h3>
            </div>
            <form onSubmit={handlePasswordChange}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Current Password</label>
                <input className="input" type="password" value={passForm.current} onChange={e => setPassForm(p => ({ ...p, current: e.target.value }))} required style={{ width: '100%' }} />
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>New Password</label>
                <input className="input" type="password" value={passForm.newPass} onChange={e => setPassForm(p => ({ ...p, newPass: e.target.value }))} required style={{ width: '100%' }} minLength={6} />
              </div>
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Confirm New Password</label>
                <input className="input" type="password" value={passForm.confirm} onChange={e => setPassForm(p => ({ ...p, confirm: e.target.value }))} required style={{ width: '100%' }} minLength={6} />
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button type="button" onClick={() => setShowPassModal(false)} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
                <button type="submit" className="btn btn-gr" style={{ flex: 1 }} disabled={loading}>{loading ? 'Updating...' : 'Update Password'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="mg-modal" onClick={e => e.target === e.currentTarget && setShowDeleteModal(false)}>
          <div className="mg-modal-panel is-narrow" style={{ padding: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(232,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Trash2 size={18} color="#e84444" />
              </div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--gd)' }}>Delete Account</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--mu)', marginBottom: 20 }}>
              This action <strong style={{ color: '#e84444' }}>cannot be undone</strong>. All your data, offers, products, and bookings will be permanently removed.
            </p>
            <form onSubmit={handleDeleteAccount}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Current Password</label>
                <input className="input" type="password" value={deleteForm.password} onChange={e => setDeleteForm(p => ({ ...p, password: e.target.value }))} required style={{ width: '100%' }} placeholder="Verify it's you" />
              </div>
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Type <span style={{ color: '#e84444', background: 'rgba(232,68,68,0.1)', padding: '2px 6px', borderRadius: 4 }}>DELETE</span> to confirm</label>
                <input className="input" type="text" value={deleteForm.confirmText} onChange={e => setDeleteForm(p => ({ ...p, confirmText: e.target.value }))} required style={{ width: '100%', borderColor: deleteForm.confirmText === 'DELETE' ? '#e84444' : undefined }} placeholder="DELETE" />
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button type="button" onClick={() => setShowDeleteModal(false)} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
                <button type="submit" className="btn" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.08)', color: '#e84444', fontWeight: 700, cursor: 'pointer', transition: 'background 0.15s' }} onMouseOver={e => e.currentTarget.style.background = 'rgba(232,68,68,0.18)'} onMouseOut={e => e.currentTarget.style.background = 'rgba(232,68,68,0.08)'} disabled={loading || deleteForm.confirmText !== 'DELETE'}>
                  {loading ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

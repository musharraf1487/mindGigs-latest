import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2, ArrowLeft, ArrowRight, ChevronLeft, ChevronRight,
  User, Calendar, Clock, Lock, Loader, Globe,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createBooking,
  confirmFreeBooking,
  createSlotHold,
  releaseSlotHold,
  HOLD_MINUTES,
} from '../../services/bookingService';
import { initiatePayment } from '../../services/stripeService';
import { validateCoupon, couponDiscountCents, discountPercentOf, couponRejectionMessage } from '../../services/affiliateService';
import { getStoredReferralCode } from '../../services/referralService';
import { savePendingIntent, peekPendingIntent, clearPendingIntent } from '../../services/pendingIntentService';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { formatOfferPrice } from '../../utils/price';
import { formatCents } from '../../utils/currency';
import { Price } from '../common/Price';
import { formatTime12hr } from '../../utils/bookingConfig';
import {
  getUserTimezone, convertTimezone, getTimezoneLabel, sameZone,
} from '../../utils/timezone';

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

const STEPS = ['Pick a time', 'Your details', 'Confirm & pay'];
// Display-only. The rate itself lives in affiliateService (mirrored server-side).
// Calendar renders Monday-first, so the JS day index (0 = Sunday) is rotated.
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const parsePriceCents = (priceStr) => {
  const num = parseFloat(String(priceStr ?? '').replace(/[^0-9.]/g, ''));
  return isNaN(num) ? 0 : Math.round(num * 100);
};

/** "2026-08-20" → "Thu, Aug 20, 2026" without going through a UTC shift. */
const formatDateLong = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
};

const toIsoDate = (year, monthIndex, day) =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Minutes from a duration that may be a number, "60", or "60 min". */
const parseDurationMinutes = (value, fallback = 60) => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const n = parseInt(String(value ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function StepIndicator({ step, signedOut }) {
  // A signed-out visitor's second step really is "create your account" — the
  // details form is on the far side of signup. Saying "Your details" there
  // makes the signup prompt look like an interruption rather than the step it
  // actually is.
  const labels = signedOut ? ['Pick a time', 'Sign up', 'Confirm & pay'] : STEPS;
  return (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 32, flexWrap: 'wrap' }}>
      {labels.map((label, i) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 28, height: 28, borderRadius: '50%',
              background: i <= step ? 'var(--gb)' : 'rgba(255,155,81,.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'var(--fu)', fontSize: '.78rem', fontWeight: 700,
              color: i <= step ? '#fff' : 'var(--mu)',
            }}
          >
            {i + 1}
          </div>
          <span style={{
            fontFamily: 'var(--fu)', fontSize: '.8rem', fontWeight: 600,
            color: i === step ? 'var(--gd)' : 'var(--mu)',
          }}>
            {label}
          </span>
          {i < labels.length - 1 && (
            <span style={{ color: 'var(--mu)', margin: '0 4px', display: 'flex', alignItems: 'center' }}>
              <ChevronRight size={14} />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function BookingFlow({ nav, notify, expert, session }) {
  const { currentUser, userData } = useAuth();

  const expertId = expert?.id || expert?.uid || null;
  const expertName = expert?.name || 'Expert';
  const sessionTitle = session?.title || '1:1 Session';
  // What this expert advertises off their own prices — drives the input hint
  // before any code is typed. The applied rate comes back from validateCoupon.
  const expertDiscount = discountPercentOf(expert);
  const isFreeCall = !!session?.freeCall;
  // A consultation the buyer already paid for through the product checkout. The
  // call is scheduled here with no second charge — the slot is confirmed via
  // the same free-booking path, but the price is still shown (and stored) so
  // the record reads as the paid session it is. `price` arrives in cents.
  const isPrepaid = !!session?.prepaid;
  const prepaidCents = isPrepaid ? (Number(session?.price) || 0) : 0;
  // No money moves on THIS screen for either case, so they share the confirm
  // button, the hidden coupon field, and the free-booking confirm path.
  const noChargeNow = isFreeCall || isPrepaid;
  const rawSessionPrice = session?.price;
  // Quote the SESSION's own currency (what the server charges, see
  // resolveItemCurrency), falling back to the expert's account currency.
  const sessionCurrency = session?.currency || expert;
  const sessionPrice = isFreeCall
    ? 'Free'
    : isPrepaid
      ? formatCents(prepaidCents, sessionCurrency)
      : formatOfferPrice(rawSessionPrice, sessionCurrency);

  const [step, setStep] = useState(0);

  // A slot this same visitor picked before being sent off to sign up. Read once
  // on mount; the actual restore waits for this month's availability to load
  // (see the effect below), and the parked copy is dropped as soon as it has
  // been applied so it can never re-apply on a later visit.
  //
  // A pure read, not a read-and-clear: under StrictMode React invokes state
  // initializers twice, and consuming here would let the second call find
  // nothing and lose the resume in development.
  const [resumeIntent] = useState(() => {
    const parked = peekPendingIntent('booking');
    if (!parked || String(parked.expertId) !== String(expertId)) return null;
    // Same expert, but they may have come back through a different offering.
    if (parked.session?.title && parked.session.title !== sessionTitle) return null;
    return parked;
  });
  const [resumeHandled, setResumeHandled] = useState(false);

  // Anything parked that this booking can't use is left over from an abandoned
  // detour — drop it now rather than letting it resume somewhere unexpected.
  useEffect(() => {
    if (!resumeIntent) clearPendingIntent();
    // Mount only: from here on the visitor may park a NEW intent (see
    // handleContinueFromCalendar), which this must not wipe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Slot data ──
  const [slots, setSlots] = useState({});
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [slotsError, setSlotsError] = useState(null);
  // The timezone the returned "14:30" strings are expressed in (the expert's).
  // Stored on the booking so a later move on their side can't shift sessions
  // already on the books.
  const [expertTimezone, setExpertTimezone] = useState(null);
  // Whoever is looking. Read once — a booking session is short and a device
  // does not change zone mid-flow.
  const clientTimezone = useMemo(() => getUserTimezone(), []);
  // Whether any conversion is actually visible. Two names for the same offset
  // (Asia/Karachi vs Asia/Tashkent) shouldn't produce "also 10:00 AM PKT" noise.
  const showsTwoZones = !!expertTimezone && !sameZone(clientTimezone, expertTimezone);
  const [slotDuration, setSlotDuration] = useState(null);
  const [currentMonth, setCurrentMonth] = useState(() => {
    // Open on the month of the slot being resumed — availability is fetched per
    // visible month, so landing on "this month" would fetch the wrong range and
    // the slot to restore would never appear in `slots`.
    if (resumeIntent?.date) {
      const [y, m] = resumeIntent.date.split('-').map(Number);
      if (y && m) return new Date(y, m - 1, 1);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedTime, setSelectedTime] = useState(null);

  // ── Details ──
  const [name, setName] = useState(userData?.name || '');
  const [email, setEmail] = useState(userData?.email || currentUser?.email || '');
  const [phone, setPhone] = useState(userData?.phone || '');
  // Pre-filled from a referral link (?a=CODE, captured in App.jsx) — for a
  // buyer this is the only place a referral pays out, so it needs to land here
  // without them typing it. Still editable and clearable.
  const [couponCode, setCouponCode] = useState(() => getStoredReferralCode() || '');
  // null | checking | valid | invalid | self | not-seller | no-discount
  const [couponStatus, setCouponStatus] = useState(null);
  const [couponOwnerName, setCouponOwnerName] = useState('');
  // What actually applied, returned by validateCoupon once a code checks out:
  // either a percentage or a flat amount (in this item's currency, minor units).
  const [couponPercent, setCouponPercent] = useState(0);
  const [couponType, setCouponType] = useState('percent');
  const [couponAmountCents, setCouponAmountCents] = useState(0);

  const [submitting, setSubmitting] = useState(false);

  // Auth arrives asynchronously, so pre-fill once it lands rather than only on
  // first render (a hard refresh straight onto this page has no userData yet).
  useEffect(() => {
    if (userData?.name) setName((prev) => prev || userData.name);
    const known = userData?.email || currentUser?.email;
    if (known) setEmail((prev) => prev || known);
  }, [userData?.name, userData?.email, currentUser?.email]);

  // ── Load available slots for the visible month ──
  useEffect(() => {
    if (!expertId) {
      setLoadingSlots(false);
      return;
    }
    // Showcase/demo experts have no Firestore doc to read a schedule from.
    if (String(expertId).startsWith('showcase-')) {
      setSlots({});
      setLoadingSlots(false);
      return;
    }
    if (!FUNCTIONS_URL) {
      setSlotsError('Booking is not configured. Please contact support.');
      setLoadingSlots(false);
      return;
    }

    let cancelled = false;
    setLoadingSlots(true);
    setSlotsError(null);

    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const startDate = toIsoDate(year, month, 1);
    const endDate = toIsoDate(year, month, new Date(year, month + 1, 0).getDate());

    fetch(`${FUNCTIONS_URL}/getAvailableSlots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expertId, startDate, endDate }),
    })
      .then(async (r) => {
        if (!r.ok) {
          const body = await r.json().catch(() => ({}));
          throw new Error(body.error || `Could not load availability (${r.status})`);
        }
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        setSlots(data.slots || {});
        // expertTimezone is the current field; `timezone` is the original name,
        // still sent, and still what an older deployed function returns.
        if (data.expertTimezone || data.timezone) setExpertTimezone(data.expertTimezone || data.timezone);
        if (data.sessionDuration) setSlotDuration(data.sessionDuration);
        // Changing month invalidates whatever was picked in the old one.
        setSelectedDate(null);
        setSelectedTime(null);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load slots:', err);
        setSlots({});
        setSlotsError(err.message || 'Could not load availability.');
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => { cancelled = true; };
  }, [currentMonth, expertId]);

  // ── Resume a booking that was interrupted by signup ──
  // Waits for availability rather than restoring on mount: the fetch above
  // clears the selection every time it lands, and a slot picked ten minutes ago
  // may well have been taken by someone else in the meantime. Re-checking it
  // against the live list is the difference between putting them back where
  // they were and walking them into a failure at checkout.
  useEffect(() => {
    if (!resumeIntent || resumeHandled || loadingSlots) return;
    // The account is what they went away to create — without it there's nothing
    // to resume into, so hold the intent until auth lands.
    if (!currentUser) return;
    setResumeHandled(true);
    clearPendingIntent();

    // Resuming skips step 0, and with it step 0's self-booking guard — so make
    // the same check here. (The expert signing in on their own booking link is
    // odd but reachable, and it would charge their card to pay themselves.)
    if (isOwnProfile) {
      notify("This is your own profile — you can't book a session with yourself.", 'warn');
      return;
    }

    // The parked intent holds EXPERT-zone strings (that is what was booked), so
    // re-derive the client-local day to open on the calendar — otherwise the
    // grid highlights nothing for anyone whose slot falls on another date.
    const local = expertTimezone
      ? convertTimezone(resumeIntent.date, resumeIntent.time, expertTimezone, clientTimezone)
      : null;
    const localDate = local?.date || resumeIntent.date;
    const localTime = local?.time || resumeIntent.time;

    const stillFree = (slots[resumeIntent.date] || []).includes(resumeIntent.time);
    if (!stillFree) {
      setSelectedLocalDate(localDate);
      notify('That time was taken while you were signing up — please pick another.', 'warn');
      return;
    }
    setSelectedLocalDate(localDate);
    setSelectedDate(resumeIntent.date);
    setSelectedTime(resumeIntent.time);
    setStep(1);
    notify(`Welcome back — ${formatDateLong(localDate)} at ${formatTime12hr(localTime)} ${getTimezoneLabel(clientTimezone)} is still yours.`);
  }, [resumeIntent, resumeHandled, loadingSlots, slots, currentUser, expertTimezone, clientTimezone]);

  // ── Calendar geometry ──
  const calendar = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Rotate so Monday is column 0.
    const leadingBlanks = (new Date(year, month, 1).getDay() + 6) % 7;
    return {
      year,
      month,
      daysInMonth,
      leadingBlanks,
      label: currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    };
  }, [currentMonth]);

  const thisMonthStart = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }, []);
  const canGoBack = currentMonth > thisMonthStart;

  const shiftMonth = (delta) => {
    setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  /**
   * The expert's slot map, regrouped by the CLIENT's calendar date.
   *
   * Converting only the clock face isn't enough: 09:00 in Karachi is the
   * previous evening in Los Angeles, so a slot genuinely belongs to a different
   * day for the person booking it. Leaving it under the expert's date would
   * show a US client "Aug 15" times that are really their Aug 14 night — the
   * exact class of confusion this whole change is about.
   *
   * Each entry keeps the expert-zone strings alongside the local ones. Those
   * are what get booked and stored; the local values are for display only.
   */
  const localSlots = useMemo(() => {
    const out = {};
    const push = (date, entry) => { (out[date] ||= []).push(entry); };

    for (const [expertDate, times] of Object.entries(slots || {})) {
      for (const expertTime of times) {
        if (!expertTimezone) {
          // No zone from the server (older deployment, or an expert with no
          // booking config) — show the times exactly as sent rather than
          // guessing a conversion.
          push(expertDate, { expertDate, expertTime, localDate: expertDate, localTime: expertTime });
          continue;
        }
        const c = convertTimezone(expertDate, expertTime, expertTimezone, clientTimezone);
        if (!c) continue;
        push(c.date, { expertDate, expertTime, localDate: c.date, localTime: c.time });
      }
    }

    // A day can gather slots from two of the expert's dates, so sort by the
    // local clock rather than trusting insertion order.
    for (const list of Object.values(out)) list.sort((a, b) => a.localTime.localeCompare(b.localTime));
    return out;
  }, [slots, expertTimezone, clientTimezone]);

  // The local day the client has open. selectedDate/selectedTime stay in the
  // EXPERT's zone throughout — they are what the hold, the booking doc and the
  // calendar invite are built from, and nothing downstream had to change.
  const [selectedLocalDate, setSelectedLocalDate] = useState(null);
  const timesForSelected = selectedLocalDate ? (localSlots[selectedLocalDate] || []) : [];

  /**
   * The chosen slot as the CLIENT reads it. Every message and the confirmation
   * summary go through this, so the client is never quoted the expert's clock
   * face — that mismatch is what sent a London client to a 10:00 AM session
   * that was really 06:00 for them.
   */
  const localSelection = useMemo(() => {
    if (!selectedDate || !selectedTime) return null;
    if (!expertTimezone) return { date: selectedDate, time: selectedTime };
    const c = convertTimezone(selectedDate, selectedTime, expertTimezone, clientTimezone);
    return c ? { date: c.date, time: c.time } : { date: selectedDate, time: selectedTime };
  }, [selectedDate, selectedTime, expertTimezone, clientTimezone]);
  const durationMinutes = parseDurationMinutes(
    slotDuration ?? session?.duration,
    60
  );
  const durationLabel = `${durationMinutes} min`;

  // A valid coupon takes 5% off what the buyer pays, funded by the platform —
  // the expert's cut is calculated from the full list price either way, so a
  // discount here never reduces what they earn.
  const listCents = parsePriceCents(sessionPrice);
  const discountCents = couponStatus === 'valid'
    ? couponDiscountCents(listCents, { discountType: couponType, percent: couponPercent, amountCents: couponAmountCents })
    : 0;
  const chargedCents = listCents - discountCents;
  // How the applied discount reads to the buyer: "20% off" or "£10.00 off".
  const discountLabel = couponType === 'amount'
    ? `${formatCents(discountCents, sessionCurrency)} off`
    : `${couponPercent}% off`;

  // ── Coupon validation ──
  const checkCoupon = async () => {
    if (!couponCode.trim()) {
      setCouponStatus(null);
      setCouponOwnerName('');
      return;
    }
    setCouponStatus('checking');
    try {
      const { status, ownerId, discountType, discountPercent, discountAmountCents } = await validateCoupon(couponCode, currentUser?.uid, expertId);
      if (status !== 'valid') {
        // 'self' is its own state — the buyer typed their own code, which gets
        // neither the discount nor a commission. Telling them "invalid" would
        // send them hunting for a typo in a code that's perfectly real.
        setCouponStatus(status === 'empty' ? null : status);
        setCouponOwnerName('');
        setCouponPercent(0);
        setCouponType('percent');
        setCouponAmountCents(0);
        return;
      }
      setCouponStatus('valid');
      setCouponPercent(discountPercent);
      setCouponType(discountType || 'percent');
      setCouponAmountCents(discountAmountCents || 0);
      // Best-effort display name. A generated code belongs to an account with
      // no public profile, and firestore.rules only opens a user doc to its
      // owner (and to sellers) — so this read is EXPECTED to be denied for
      // those. The code is already confirmed valid, so a missing name changes
      // nothing.
      try {
        const snap = await getDoc(doc(db, 'users', ownerId));
        setCouponOwnerName(snap.exists() ? (snap.data().name || '') : '');
      } catch {
        setCouponOwnerName('');
      }
    } catch (err) {
      console.error('Coupon lookup failed:', err);
      setCouponStatus(null);
      setCouponOwnerName('');
    }
  };

  // Backstop for the same self-dealing check PublicProfile makes before
  // sending anyone here. This screen is also reachable from history, a
  // bookmark, or a stale nav state, so the guard can't live only at the entry
  // point — booking yourself would charge your own card and pay yourself the
  // seller cut. Checked here rather than at render so the page still displays.
  const isOwnProfile = !!currentUser?.uid && String(expertId) === String(currentUser.uid);

  // ── Step 0 → 1 ──
  const handleContinueFromCalendar = () => {
    if (!selectedDate || !selectedTime) {
      notify('Please pick a date and a time.', 'warn');
      return;
    }
    if (!currentUser) {
      // Park the whole choice — expert, offering, day and time — so signup (or
      // a sign-in, if it turns out they already have an account) comes straight
      // back here with it, instead of dumping them on the dashboard to find
      // their way back to this calendar and pick the same slot again.
      savePendingIntent({
        type: 'booking',
        expertId,
        expert,
        session,
        date: selectedDate,
        time: selectedTime,
      });
      notify(`Create your account to lock in ${formatDateLong(localSelection?.date || selectedDate)} at ${formatTime12hr(localSelection?.time || selectedTime)} ${getTimezoneLabel(clientTimezone)}.`, 'warn');
      nav('signup', { role: 'client', expertId });
      return;
    }
    if (isOwnProfile) {
      notify("This is your own profile — you can't book a session with yourself.", 'warn');
      return;
    }
    setStep(1);
  };

  // ── Step 1 → 2 ──
  const handleContinueFromDetails = () => {
    if (!name.trim() || !email.trim()) {
      notify('Please enter your name and email.', 'warn');
      return;
    }
    // Any rejected code blocks — see the matching note in PublicProfile.
    const couponProblem = couponRejectionMessage(couponStatus);
    if (couponProblem) {
      notify(`${couponProblem} Clear it to continue.`, 'warn');
      return;
    }
    setStep(2);
  };

  /** Shared by both the paid and free paths: hold the slot, then write the booking. */
  const holdSlotAndCreateBooking = async (priceCents) => {
    const slotHoldId = await createSlotHold({
      expertId,
      date: selectedDate,
      time: selectedTime,
      heldBy: currentUser.uid,
    });

    try {
      const bookingId = await createBooking({
        expertId,
        clientId: currentUser.uid,
        expertName,
        expertEmail: expert?.email || '',
        clientName: name.trim(),
        clientEmail: email.trim(),
        clientPhone: phone.trim() || null,
        date: selectedDate,
        time: selectedTime,
        timezone: expertTimezone,
        // Display-only, never used to interpret date/time above — see the
        // schema note in bookingService.js.
        clientTimezone,
        sessionTitle,
        sessionDuration: durationMinutes,
        price: priceCents,
        couponCode: couponCode.trim() || null,
        slotHoldId,
        // Marks a paid consultation that was scheduled after checkout. The
        // buyer's My Purchases uses (expertId + sessionTitle) to tell a booked
        // consultation from one still waiting to be scheduled.
        consultation: isPrepaid,
        prepaid: isPrepaid,
      });
      return { bookingId, slotHoldId };
    } catch (err) {
      // The booking never got written, so nothing will ever promote this hold —
      // release it now rather than leaving the slot dark for 10 minutes.
      await releaseSlotHold(expertId, slotHoldId);
      throw err;
    }
  };

  /**
   * Backstop for the two confirm buttons: reaching them without a session
   * shouldn't happen (step 0 gates on auth), but a session can expire while the
   * page sits open. Park the choice on the way out so logging back in returns
   * here rather than to a dashboard.
   */
  const bounceToLogin = (message) => {
    savePendingIntent({ type: 'booking', expertId, expert, session, date: selectedDate, time: selectedTime });
    notify(message, 'warn');
    nav('login');
  };

  const handleConfirmAndPay = async () => {
    if (!currentUser) {
      bounceToLogin('Please log in to book a session.');
      return;
    }
    setSubmitting(true);
    let holdId = null;
    try {
      const priceCents = parsePriceCents(sessionPrice);
      const { bookingId, slotHoldId } = await holdSlotAndCreateBooking(priceCents);
      holdId = slotHoldId;
      // Redirects to Stripe — execution stops here on success. The webhook
      // confirms the booking, promotes the hold, and creates the Meet link.
      await initiatePayment(bookingId, priceCents, email.trim());
    } catch (err) {
      console.error('Booking/payment error:', err);
      if (holdId) await releaseSlotHold(expertId, holdId);
      notify(err?.message || 'Failed to start payment. Please try again.', 'error');
      setSubmitting(false);
    }
  };

  const handleConfirmFree = async () => {
    if (!currentUser) {
      bounceToLogin(isPrepaid ? 'Please log in to schedule your call.' : 'Please log in to book a call.');
      return;
    }
    setSubmitting(true);
    let holdId = null;
    try {
      // A prepaid consultation records the amount already charged; a free call is 0.
      const { bookingId, slotHoldId } = await holdSlotAndCreateBooking(isPrepaid ? prepaidCents : 0);
      holdId = slotHoldId;
      await confirmFreeBooking(bookingId);
      setStep(3);
    } catch (err) {
      console.error('Free call booking error:', err);
      if (holdId) await releaseSlotHold(expertId, holdId);
      notify(err?.message || 'Failed to book the call. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Success (free bookings only; paid ones return via Stripe → App.jsx) ──
  if (step === 3) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--gmt)', padding: 24 }}>
        <div className="card" style={{ padding: 48, maxWidth: 440, width: '100%', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20, animation: 'fl1 1s ease' }}>
            <CheckCircle2 size={64} color="var(--teal)" />
          </div>
          <h2 style={{ fontFamily: 'var(--fd)', fontSize: '2rem', color: 'var(--gd)', marginBottom: 12 }}>
            Booking Confirmed!
          </h2>
          <p style={{ fontSize: '.9rem', color: 'var(--sl)', lineHeight: 1.7, marginBottom: 24 }}>
            Your <strong>{sessionTitle}</strong> with <strong>{expertName}</strong> is confirmed for{' '}
            <strong>{formatDateLong(localSelection?.date || selectedDate)} at {formatTime12hr(localSelection?.time || selectedTime)} {getTimezoneLabel(clientTimezone)}</strong>.
            A Google Calendar invite with your Google Meet link is on its way to your email.
          </p>
          <div style={{ marginBottom: 24 }}>
            <span className="tag tag-gr" style={{ fontSize: '.78rem', padding: '6px 16px' }}>✓ Confirmed</span>
          </div>
          <button
            className="btn btn-gr btn-lg w-full"
            onClick={() => nav(userData && userData.role !== 'admin' ? 'dashboard' : 'home')}
          >
            {userData && userData.role !== 'admin' ? 'Go to Dashboard' : 'Back to Home'}
          </button>
          <button className="btn btn-gh w-full" style={{ marginTop: 10 }} onClick={() => nav('home')}>
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--gmt)', padding: '80px 24px 40px' }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        {/* Back to profile */}
        <div
          style={{ textAlign: 'center', marginBottom: 32, cursor: 'pointer' }}
          onClick={() => nav('public-profile', { expertId, expert })}
        >
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.3rem', color: 'var(--gd)' }}>
            <ArrowLeft size={20} /> Back to {expertName}'s Profile
          </span>
        </div>

        <StepIndicator step={step} signedOut={!currentUser} />

        {/* ── STEP 0 — Pick a time ── */}
        {step === 0 && (
          <div className="card" style={{ padding: 32 }}>
            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 4 }}>
              {sessionTitle} with {expertName}
            </div>
            <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Clock size={13} /> {durationLabel}
              </span>
              <span>·</span>
              <span style={{ fontWeight: 700, color: 'var(--gd)' }}>{sessionPrice}</span>
            </div>
            {expertTimezone && (
              <div style={{ fontSize: '.74rem', color: 'var(--mu)', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Globe size={12} />
                {showsTwoZones ? (
                  <span>
                    Times shown in <strong>your</strong> timezone, {clientTimezone.replace(/_/g, ' ')} ({getTimezoneLabel(clientTimezone)})
                    {' · '}{expertName} is in {expertTimezone.replace(/_/g, ' ')}
                  </span>
                ) : (
                  <span>Times shown in {clientTimezone.replace(/_/g, ' ')} ({getTimezoneLabel(clientTimezone)})</span>
                )}
              </div>
            )}

            {/* Month navigator */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                disabled={!canGoBack}
                aria-label="Previous month"
                style={{
                  width: 34, height: 34, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: '1px solid rgba(0,0,0,0.08)', background: '#fff',
                  color: canGoBack ? 'var(--gd)' : 'rgba(0,0,0,0.18)',
                  cursor: canGoBack ? 'pointer' : 'not-allowed',
                }}
              >
                <ChevronLeft size={18} />
              </button>
              <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '.95rem', color: 'var(--gd)' }}>
                {calendar.label}
              </div>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                style={{
                  width: 34, height: 34, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: '1px solid rgba(0,0,0,0.08)', background: '#fff', color: 'var(--gd)', cursor: 'pointer',
                }}
              >
                <ChevronRight size={18} />
              </button>
            </div>

            {/* Weekday header */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, marginBottom: 8 }}>
              {WEEKDAY_HEADERS.map((d) => (
                <div key={d} style={{ textAlign: 'center', fontFamily: 'var(--fu)', fontSize: '.65rem', fontWeight: 700, color: 'var(--mu)', padding: '8px 0' }}>
                  {d}
                </div>
              ))}
            </div>

            {loadingSlots ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--mu)', fontSize: '.85rem' }}>
                <Loader size={20} style={{ animation: 'spin 1s linear infinite', marginBottom: 10 }} />
                <div>Checking {expertName}'s calendar…</div>
              </div>
            ) : slotsError ? (
              <div style={{ padding: '32px 20px', textAlign: 'center', fontSize: '.85rem', color: '#e84444', background: 'rgba(232,68,68,0.04)', borderRadius: 10, border: '1px solid rgba(232,68,68,0.12)' }}>
                {slotsError}
              </div>
            ) : (
              <>
                <div className="cal-grid" style={{ marginBottom: 20 }}>
                  {Array.from({ length: calendar.leadingBlanks }).map((_, i) => (
                    <div key={`pad-${i}`} />
                  ))}
                  {Array.from({ length: calendar.daysInMonth }, (_, i) => i + 1).map((day) => {
                    const iso = toIsoDate(calendar.year, calendar.month, day);
                    const hasSlots = (localSlots[iso] || []).length > 0;
                    const isSelected = selectedLocalDate === iso;
                    return (
                      <button
                        key={day}
                        type="button"
                        className={`cal-day ${hasSlots ? 'available' : 'cal-past'} ${isSelected ? 'selected' : ''}`}
                        disabled={!hasSlots}
                        onClick={() => { setSelectedLocalDate(iso); setSelectedDate(null); setSelectedTime(null); }}
                        style={{ position: 'relative' }}
                      >
                        {day}
                        {hasSlots && !isSelected && (
                          <span style={{
                            position: 'absolute', bottom: 5, left: '50%', transform: 'translateX(-50%)',
                            width: 4, height: 4, borderRadius: '50%', background: 'var(--teal)',
                          }} />
                        )}
                      </button>
                    );
                  })}
                </div>

                {Object.keys(localSlots).length === 0 && (
                  <div style={{ padding: '24px 20px', textAlign: 'center', fontSize: '.85rem', color: 'var(--mu)', background: 'rgba(0,0,0,0.02)', borderRadius: 10 }}>
                    No open slots this month. Try the next month.
                  </div>
                )}

                {selectedLocalDate && (
                  <>
                    <div style={{ fontFamily: 'var(--fu)', fontSize: '.82rem', fontWeight: 700, color: 'var(--gd)', marginBottom: 12 }}>
                      Available times · {formatDateLong(selectedLocalDate)}
                      {showsTwoZones && (
                        <span style={{ fontWeight: 500, color: 'var(--mu)' }}> · your time ({getTimezoneLabel(clientTimezone)})</span>
                      )}
                    </div>
                    <div className="time-slots">
                      {timesForSelected.map((t) => (
                        <button
                          key={`${t.expertDate}T${t.expertTime}`}
                          type="button"
                          className={`time-slot ${selectedDate === t.expertDate && selectedTime === t.expertTime ? 'selected' : ''}`}
                          onClick={() => { setSelectedDate(t.expertDate); setSelectedTime(t.expertTime); }}
                          /* The expert's own clock, so a client who wants to
                             sanity-check against the label above can. */
                          title={showsTwoZones ? `${formatTime12hr(t.expertTime)} ${getTimezoneLabel(expertTimezone)} for ${expertName}` : undefined}
                        >
                          {formatTime12hr(t.localTime)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}

            <button
              className="btn btn-gr btn-lg w-full"
              style={{ marginTop: 24, opacity: selectedDate && selectedTime ? 1 : 0.55 }}
              disabled={!selectedDate || !selectedTime}
              onClick={handleContinueFromCalendar}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {currentUser ? 'Continue' : 'Continue to sign up'} <ArrowRight size={16} />
              </div>
            </button>

            {/* Signed-out visitors get this far without an account on purpose.
                Say what happens next, and give the returning-customer case its
                own door — both routes come back to this same slot. */}
            {!currentUser && (
              <p style={{ marginTop: 12, textAlign: 'center', fontSize: '.78rem', color: 'var(--mu)', lineHeight: 1.6 }}>
                You'll create your account next — we'll bring you straight back to this time.
                <br />
                Already have one?{' '}
                <span
                  style={{ color: 'var(--gb)', fontWeight: 600, cursor: 'pointer' }}
                  onClick={() => {
                    if (!selectedDate || !selectedTime) {
                      notify('Please pick a date and a time first.', 'warn');
                      return;
                    }
                    bounceToLogin('Sign in to finish your booking.');
                  }}
                >
                  Sign in
                </span>
              </p>
            )}
          </div>
        )}

        {/* ── STEP 1 — Your details ── */}
        {step === 1 && (
          <div className="card" style={{ padding: 32 }}>
            <button
              type="button"
              className="btn btn-gh btn-sm"
              style={{ marginBottom: 20 }}
              onClick={() => setStep(0)}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ArrowLeft size={14} /> Back</span>
            </button>

            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 20 }}>
              Your details
            </div>

            <div className="field">
              <label className="label">Your name</label>
              <input
                className="input"
                placeholder="Jane Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label">Your email</label>
              <input
                className="input"
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <span style={{ fontSize: '.72rem', color: 'var(--mu)' }}>
                Your Google Calendar invite and Meet link go here.
              </span>
            </div>

            <div className="field">
              <label className="label">Phone number (optional)</label>
              <input
                className="input"
                type="tel"
                placeholder="+1 (555) 000-0000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            {!noChargeNow && (
              <div className="field">
                <label className="label">Coupon code (optional)</label>
                {/* "up to", because an expert can run several codes at
                    different rates — expertDiscount is the best one going. */}
                <input
                  className="input"
                  placeholder={expertDiscount > 0 ? `Have a coupon code? Save up to ${expertDiscount}%` : 'Have a coupon code?'}
                  value={couponCode}
                  onChange={(e) => { setCouponCode(e.target.value); setCouponStatus(null); setCouponOwnerName(''); }}
                  onBlur={checkCoupon}
                />
                {couponStatus === 'checking' && (
                  <div style={{ fontSize: '.75rem', color: 'var(--mu)', marginTop: 6 }}>Checking code…</div>
                )}
                {couponStatus === 'valid' && (
                  <div style={{ fontSize: '.75rem', color: 'var(--teal)', marginTop: 6 }}>
                    ✓ Code applied — {discountLabel}{couponOwnerName ? ` (${couponOwnerName})` : ''}
                  </div>
                )}
                {couponRejectionMessage(couponStatus) && (
                  <div style={{ fontSize: '.75rem', color: '#e84444', marginTop: 6 }}>
                    {couponRejectionMessage(couponStatus)}
                  </div>
                )}
              </div>
            )}

            <button
              className="btn btn-gr btn-lg w-full"
              style={{ marginTop: 8, opacity: name.trim() && email.trim() ? 1 : 0.55 }}
              disabled={!name.trim() || !email.trim()}
              onClick={handleContinueFromDetails}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                Continue <ArrowRight size={16} />
              </div>
            </button>
          </div>
        )}

        {/* ── STEP 2 — Confirm & pay ── */}
        {step === 2 && (
          <div className="card" style={{ padding: 32 }}>
            <button
              type="button"
              className="btn btn-gh btn-sm"
              style={{ marginBottom: 20 }}
              onClick={() => setStep(1)}
              disabled={submitting}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ArrowLeft size={14} /> Back</span>
            </button>

            <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 20 }}>
              {noChargeNow ? 'Confirm your call' : 'Review & pay'}
            </div>

            {/* Summary */}
            <div style={{ border: '1px solid rgba(0,0,0,0.08)', borderRadius: 'var(--rsm)', padding: 20, marginBottom: 24 }}>
              {[
                ['Expert', expertName, <User key="u" size={13} color="var(--teal)" />],
                ['Session', sessionTitle, null],
                ['Duration', durationLabel, <Clock key="c" size={13} color="var(--teal)" />],
                ['Date', formatDateLong(localSelection?.date || selectedDate), <Calendar key="d" size={13} color="var(--teal)" />],
                // The client's own clock leads, with the expert's named after
                // it when they differ — both parties need to recognise the time
                // they were told, and this row is what the buyer screenshots.
                ['Time', `${formatTime12hr(localSelection?.time || selectedTime)} ${getTimezoneLabel(clientTimezone)}${
                  showsTwoZones ? ` · ${formatTime12hr(selectedTime)} ${getTimezoneLabel(expertTimezone)} for ${expertName}` : ''
                }`, null],
              ].map(([label, value, icon]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                  <span style={{ fontSize: '.82rem', color: 'var(--mu)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    {icon}{label}
                  </span>
                  <span style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--gd)', textAlign: 'right' }}>{value}</span>
                </div>
              ))}
              {discountCents > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                    <span style={{ fontSize: '.82rem', color: 'var(--mu)' }}>Subtotal</span>
                    <span style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--gd)' }}>{formatCents(listCents, sessionCurrency)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                    <span style={{ fontSize: '.82rem', color: 'var(--teal)' }}>
                      Coupon {couponCode.trim()} ({discountLabel})
                    </span>
                    <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--teal)' }}>
                      −{formatCents(discountCents, sessionCurrency)}
                    </span>
                  </div>
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, paddingTop: 14, alignItems: 'baseline' }}>
                <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)' }}>{isPrepaid ? 'Paid' : 'Total'}</span>
                <span style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.3rem', color: isPrepaid ? 'var(--teal)' : 'var(--gd)' }}>
                  {isFreeCall
                    ? 'Free'
                    : isPrepaid
                      ? <>✓ <Price amount={prepaidCents / 100} /></>
                      : (discountCents > 0 ? <Price amount={chargedCents / 100} /> : <Price amount={rawSessionPrice} />)}
                </span>
              </div>
              {/* Honesty line — only when a card charge happens on this flow. */}
              {!noChargeNow && (
                <div className="mg-price-note" style={{ marginTop: 10 }}>
                  Converted prices are indicative — your card is charged in US dollars,
                  and your bank or Stripe may convert at its own rate at checkout.
                </div>
              )}
            </div>

            {noChargeNow ? (
              <button
                className="btn btn-gr w-full btn-lg"
                onClick={handleConfirmFree}
                disabled={submitting}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {submitting
                    ? <><Loader size={16} style={{ animation: 'spin 1s linear infinite' }} /> Booking…</>
                    : (isPrepaid ? 'Confirm Your Time' : 'Confirm Booking')}
                </div>
              </button>
            ) : (
              <button
                className="btn w-full btn-lg"
                style={{
                  background: submitting ? '#8b85ff' : '#635bff',
                  color: '#fff', fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem',
                  opacity: submitting ? 0.8 : 1, cursor: submitting ? 'wait' : 'pointer',
                }}
                onClick={handleConfirmAndPay}
                disabled={submitting}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {submitting
                    ? <><Loader size={16} style={{ animation: 'spin 1s linear infinite' }} /> Processing…</>
                    : <><Lock size={16} /> Confirm & Pay</>}
                </div>
              </button>
            )}

            <p style={{ textAlign: 'center', fontSize: '.78rem', color: 'var(--mu)', marginTop: 12, lineHeight: 1.5 }}>
              {isPrepaid
                ? "You've already paid — this just locks in your time. No further charge."
                : <>Your time slot is held for {HOLD_MINUTES} minutes while you complete{isFreeCall ? ' booking.' : ' payment.'}</>}
            </p>
            {!noChargeNow && (
              <p style={{ textAlign: 'center', fontSize: '.72rem', color: 'var(--mu)', marginTop: 6 }}>
                Secured by Stripe · 256-bit encryption
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

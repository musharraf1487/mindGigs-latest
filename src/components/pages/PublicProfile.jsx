import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import {
  Share2,
  BookOpen,
  FileText,
  Clock,
  Check,
  User,
  Lock,
  ExternalLink,
  Mail,
  Copy,
  Download,
  X,
  Star,
  Twitter,
  Linkedin,
  Youtube,
  Instagram,
  Facebook,
  Globe,
  ChevronDown,
  ChevronUp,
  Play,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ProfileMenu } from '../common/ProfileMenu';
import { VerifiedBadge } from '../common/VerifiedBadge';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { initiateSubscriptionPayment, initiateProductPayment, confirmFreeProduct } from '../../services/stripeService';
import { validateCoupon, couponDiscountCents, couponRejectionMessage } from '../../services/affiliateService';
import { getStoredReferralCode, trackExpertVisit, buildPromoLink } from '../../services/referralService';
import { savePendingIntent, peekPendingIntent, clearPendingIntent } from '../../services/pendingIntentService';
import { subscribeToExpert } from '../../services/newsletterService';
import { getPublishedPosts } from '../../services/blogService';
import { getExpertReviews } from '../../services/reviewService';
import { trackProfileView } from '../../services/analyticsService';
import { safeExternalUrl } from '../../utils/externalUrl';
import { displayFirstName } from '../../utils/names';
import { spaClick, profilePath } from '../../utils/spaLink';
import { bookSlugOf, offerSlug } from '../../utils/slug';
import { offeringCategoryOf, orderedProfileTabs } from '../../data/categories';
import { formatOfferPrice, parsePriceCents } from '../../utils/price';
import { currencyOf, formatCents } from '../../utils/currency';
import { Price } from '../common/Price';
import { CurrencySwitcher } from '../common/CurrencySwitcher';
import { renderFormattedText } from '../../utils/richText';
import { parseRichText } from '../../utils/richTextSyntax';
import { getBookPurchaseFlags, getBookCustomLabel, getBookFile, buildBookRef } from '../../utils/book';
import { BookDownloadModal } from '../common/BookDownloadModal';
import { InstallmentModal } from '../common/InstallmentModal';
import { installmentsOffered, normalizeInstallments } from '../../utils/installments';
import { initiateInstallmentPlan } from '../../services/stripeService';
// LOCAL PROTOTYPE (branch local-profile-redesign): profile page restyle.
import '../../styles/profile-redesign.css';
import { ProfileBookShelf } from './ProfileBookShelf';
import { isVideoLink } from '../../utils/videoLink';
import { parseVideoUrl } from '../../utils/newsletterRenderer';
import { VideoModal } from '../common/VideoModal';

// Resolve a highlight's link to something we can play in the on-site popup:
// an iframe embed (YouTube/Vimeo/Loom, via parseVideoUrl) or a direct video
// file. Returns null when the link can't be embedded here (e.g. a TikTok or
// Facebook page), so that card falls back to opening in a new tab.
function playableVideo(link) {
  const raw = String(link || '').trim();
  if (!raw) return null;
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const info = parseVideoUrl(url);
  if (info?.embedUrl) return { embedUrl: info.embedUrl, watchUrl: info.watchUrl || url };
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url)) return { src: url };
  return null;
}

// The subscription plans an offering presents on its public card. A dual-plan
// subscription (billingPeriod === 'both') returns the monthly and the yearly
// plan — each shown with its own price and Subscribe button; every other
// subscription returns the single plan it has always had. Blank-priced plans
// are dropped so a half-filled "both" never renders an empty button.
function subscriptionPlans(o) {
  if (!o?.isSubscription) return [];
  if (o.billingPeriod === 'both') {
    const out = [];
    const m = String(o.monthlyPrice ?? '').trim();
    const y = String(o.yearlyPrice ?? '').trim();
    if (m) out.push({ period: 'month', price: m });
    if (y) out.push({ period: 'year', price: y });
    if (out.length) return out;
  }
  const p = String(o.price ?? '').trim();
  return p ? [{ period: o.billingPeriod === 'year' ? 'year' : 'month', price: p }] : [];
}

const BADGE_BG = 'rgba(25, 181, 166, 0.08)';
// One round icon-button shell for the profile's social links (hero left card).
const SOCIAL_ICON_BTN = {
  width: 36,
  height: 36,
  borderRadius: '50%',
  border: '1px solid rgba(15,23,42,0.08)',
  background: '#fff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textDecoration: 'none',
  boxShadow: '0 1px 3px rgba(15,23,42,0.06)',
  transition: 'transform .12s ease, box-shadow .12s ease',
};
// How many lines of the bio are visible before the "more" toggle. Line-based
// rather than character-based: a fixed character cut lands on a different
// number of lines at every viewport width, so the card's height jumped around.
const BIO_PREVIEW_LINES = 4;

function ExpandableBio({ bio, textStyle, learnMore = false, previewLines = BIO_PREVIEW_LINES }) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef(null);

  // A bio with a picture or video is never line-clamped: a four-line clamp
  // would slice an image or a player in half, and the negative-margin media
  // bleed doesn't survive a -webkit-box anyway. Those bios show in full.
  const hasMedia = useMemo(
    () => parseRichText(bio).some((b) => b.type === 'image' || b.type === 'video'),
    [bio],
  );
  const clamp = !expanded && !hasMedia;

  // Whether the toggle shows at all comes from measured overflow (scrollHeight
  // vs clientHeight while clamped), so a bio that already fits in four lines
  // never gets a pointless "more".
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || hasMedia) return;
    const measure = () => setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bio, expanded]);

  return (
    <div>
      {/* A div, not a p: the bio is written in the same formatting syntax as
          offer descriptions, so renderFormattedText returns paragraphs and
          lists — block elements a <p> may not legally contain, which browsers
          "fix" by splitting the paragraph apart mid-bio. `pre-wrap` is gone
          with it; line breaks are now blocks rather than raw newlines. */}
      <div
        ref={textRef}
        style={{
          fontSize: '.94rem',
          color: 'var(--sl)',
          lineHeight: 1.6,
          // Media bleeds out to the bio card's own 32px horizontal padding, so
          // a picture or player reaches the card edge (the "immersive" look).
          '--rt-bleed': '32px',
          // Caller-supplied typography overrides (e.g. a larger, airier About
          // block). Spread before the clamp so the line-clamp always wins.
          ...(textStyle || {}),
          ...(clamp
            ? {
                display: '-webkit-box',
                WebkitLineClamp: previewLines,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }
            : null),
        }}
      >
        {renderFormattedText(bio)}
      </div>
      {!hasMedia && (isOverflowing || expanded) && (
        learnMore ? (
          <span
            onClick={() => setExpanded((v) => !v)}
            style={{ color: 'var(--teal)', fontWeight: 700, cursor: 'pointer', fontSize: '.92rem', display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 12 }}
          >
            {expanded ? 'Show less' : 'Learn more'}
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </span>
        ) : (
          <span
            onClick={() => setExpanded((v) => !v)}
            style={{ color: 'var(--gd)', fontWeight: 600, cursor: 'pointer', fontSize: '.9rem', display: 'inline-block', marginTop: 4 }}
          >
            {expanded ? 'less' : 'more'}
          </span>
        )
      )}
    </div>
  );
}

// Custom offering descriptions can run long — clamp to a few lines by default
// so the section doesn't dominate the page, with a toggle to see the rest.
// Whether the toggle shows at all is based on measured overflow (scrollHeight
// vs clientHeight while clamped), not a character-count guess — a short desc
// in a wide card can fit in 3 lines even past a fixed character threshold.
function ExpandableOfferingDesc({ desc }) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef(null);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
  }, [desc]);

  return (
    <div>
      <div
        ref={textRef}
        style={
          expanded
            ? undefined
            : {
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }
        }
      >
        {renderFormattedText(desc, { fontSize: '.9rem', color: 'var(--sl)' })}
      </div>
      {isOverflowing && (
        <span
          onClick={() => setExpanded((v) => !v)}
          style={{ color: 'var(--teal)', fontWeight: 600, cursor: 'pointer', fontSize: '.82rem', display: 'inline-block', marginTop: 4, textDecoration: 'underline' }}
        >
          {expanded ? 'Read less' : 'Read more'}
        </span>
      )}
    </div>
  );
}

// Optional coupon-code affordance for products/subscriptions/custom offerings
// Confirmation step shown before any non-free purchase redirects to Stripe —
// styled to match the "Order Summary" step BookingFlow.jsx already shows for
// paid sessions, coupon field included. Zero-priced items skip this entirely
// (see isExplicitlyFree call sites) and grant access immediately, same as before.
export function OrderSummaryModal({
  pendingPurchase, expert, onConfirm, onClose, loading,
  couponCode, couponStatus, couponPercent = 0, couponType = 'percent', couponAmountCents = 0,
  onCouponChange, onCouponBlur, showCoupon = true,
  contactNumber = '', onContactNumberChange,
}) {
  if (!pendingPurchase) return null;
  const { type, item } = pendingPurchase;
  // A subscription recurs monthly or yearly; everything else is a one-off.
  const period = item?.billingPeriod === 'year' ? 'year' : 'month';
  const periodShort = period === 'year' ? '/yr' : '/mo';
  // The contact number is required for a subscription so the expert can always
  // reach the new subscriber — it's delivered to their Messages and by email.
  const needsContact = type === 'subscription';
  const contactMissing = needsContact && !String(contactNumber || '').trim();
  // Everything on this modal is quoted in the ITEM's own currency — that's what
  // the Stripe session is created in (the server resolves the same per-item
  // currency, see resolveItemCurrency). Showing the account currency here while
  // charging the item's would be the exact "shown one figure, billed another"
  // failure the whole multi-currency system guards against. Adaptive pricing may
  // show the buyer their own currency at Stripe, but we can't know that rate
  // here, so we don't guess. Falls back to the expert's account currency.
  const cur = currencyOf(item?.currency || expert);
  const priceLabel = type === 'subscription'
    ? (item.price ? `${formatOfferPrice(String(item.price).split('/')[0], cur)}${periodShort}` : `${cur.symbol}-`)
    : formatOfferPrice(item.price, cur);

  // A valid coupon takes 5% off what the buyer pays. Shown as its own line so
  // the discount is visible before they're sent to Stripe rather than being a
  // surprise on the payment page. For a subscription it applies to the first
  // month only — the recurring price stays put (see functions/index.js).
  const listCents = parsePriceCents(item.price);
  const discountCents = couponStatus === 'valid'
    ? couponDiscountCents(listCents, { discountType: couponType, percent: couponPercent, amountCents: couponAmountCents })
    : 0;
  const totalCents = listCents - discountCents;
  const fmt = (cents) => formatCents(cents, cur);
  // "20% off" or "£10.00 off", in this item's own currency.
  const discountLabel = couponType === 'amount' ? `${fmt(discountCents)} off` : `${couponPercent}% off`;
  const totalLabel = discountCents > 0
    ? `${fmt(totalCents)}${type === 'subscription' ? (period === 'year' ? ' first year' : ' first month') : ''}`
    : priceLabel;

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={(e) => e.target === e.currentTarget && !loading && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 480, padding: 32, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)', marginBottom: 20 }}>
          Order Summary
        </div>

        <div
          style={{
            background: 'var(--gmt)',
            borderRadius: 'var(--rsm)',
            padding: 20,
            marginBottom: 24,
            border: '1px solid rgba(255,155,81,.12)',
          }}
        >
          <div style={{ display: 'flex', gap: 14 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: 'rgba(26, 184, 160, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                border: '2px solid rgba(26, 184, 160, 0.2)',
              }}
            >
              <User size={24} color="var(--teal)" />
            </div>
            <div>
              <div style={{ fontFamily: 'var(--fu)', fontWeight: 700, color: 'var(--gd)' }}>
                {expert?.name || 'this expert'}
              </div>
              <div style={{ fontSize: '.82rem', color: 'var(--sl)', marginTop: 2 }}>
                {item.title}
              </div>
              {type === 'subscription' && (
                <div style={{ fontSize: '.78rem', color: 'var(--gb)', marginTop: 4, fontWeight: 600 }}>
                  {period === 'year' ? 'Billed yearly' : 'Billed monthly'}
                </div>
              )}
            </div>
            <div
              style={{
                marginLeft: 'auto',
                fontFamily: 'var(--fu)',
                fontSize: '1.3rem',
                fontWeight: 800,
                color: 'var(--gd)',
                whiteSpace: 'nowrap',
              }}
            >
              <Price
                amount={item.price}
                suffix={type === 'subscription' && item.price ? periodShort : undefined}
                fallback="-"
              />
            </div>
          </div>
        </div>

        {needsContact && (
          <div className="field">
            <label className="label">Contact Number <span style={{ color: '#e84444' }}>*</span></label>
            <input
              className="input"
              type="tel"
              placeholder="e.g. +1 555 123 4567"
              value={contactNumber}
              onChange={(e) => onContactNumberChange && onContactNumberChange(e.target.value)}
              required
            />
            <div style={{ fontSize: '.72rem', color: 'var(--mu)', marginTop: 6 }}>
              Shared with {expert?.name || 'the expert'} so they can welcome you and set up your access.
            </div>
          </div>
        )}

        {showCoupon && (
          <div className="field">
            <label className="label">Coupon Code (optional)</label>
            <input
              className="input"
              placeholder="Have a coupon code?"
              value={couponCode}
              onChange={(e) => onCouponChange(e.target.value)}
              onBlur={onCouponBlur}
            />
            {couponStatus === 'checking' && <div style={{ fontSize: '.75rem', color: 'var(--mu)', marginTop: 6 }}>Checking code…</div>}
            {couponStatus === 'valid' && <div style={{ fontSize: '.75rem', color: 'var(--teal)', marginTop: 6 }}>✓ Code applied - {discountLabel}</div>}
            {couponRejectionMessage(couponStatus) && (
              <div style={{ fontSize: '.75rem', color: '#e84444', marginTop: 6 }}>
                {couponRejectionMessage(couponStatus)}
              </div>
            )}
          </div>
        )}

        <div
          style={{
            borderTop: '1px solid rgba(255,155,81,.08)',
            paddingTop: 16,
            marginTop: showCoupon ? 4 : 0,
            marginBottom: 20,
          }}
        >
          {discountCents > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: '.85rem', color: 'var(--sl)' }}>Subtotal</span>
                <span style={{ fontSize: '.85rem', color: 'var(--sl)' }}>{fmt(listCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ fontSize: '.85rem', color: 'var(--teal)', fontWeight: 600 }}>
                  Coupon discount ({couponType === 'amount' ? discountLabel : `${couponPercent}%`})
                </span>
                <span style={{ fontSize: '.85rem', color: 'var(--teal)', fontWeight: 700 }}>−{fmt(discountCents)}</span>
              </div>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '1rem', color: 'var(--gd)' }}>
              Total
            </span>
            <span style={{ fontFamily: 'var(--fu)', fontWeight: 800, fontSize: '1.3rem', color: 'var(--gd)' }}>
              <Price
                amount={totalCents / 100}
                suffix={type === 'subscription' && discountCents === 0 ? periodShort : undefined}
                fallback="-"
              />
              {discountCents > 0 && type === 'subscription' && (
                <span style={{ fontSize: '.8rem', fontWeight: 600, color: 'var(--mu)' }}>
                  {period === 'year' ? ' first year' : ' first month'}
                </span>
              )}
            </span>
          </div>
          {discountCents > 0 && type === 'subscription' && (
            <div style={{ fontSize: '.75rem', color: 'var(--mu)', marginTop: 6, textAlign: 'right' }}>
              Then {priceLabel} - the discount applies to your first {period === 'year' ? 'year' : 'month'}.
            </div>
          )}
          {/* Honesty line: the converted figures above are a guide; the card is
              charged in the listing currency (USD). One sentence, muted. */}
          <div className="mg-price-note" style={{ marginTop: 10 }}>
            Converted prices are indicative - your card is charged in US dollars,
            and your bank or Stripe may convert at its own rate at checkout.
          </div>
        </div>

        <button
          className="btn w-full btn-lg"
          style={{
            background: loading ? '#8b85ff' : '#635bff',
            color: '#fff',
            fontFamily: 'var(--fu)',
            fontWeight: 700,
            fontSize: '1rem',
            opacity: (loading || contactMissing) ? 0.8 : 1,
            cursor: loading ? 'wait' : contactMissing ? 'not-allowed' : 'pointer',
          }}
          onClick={onConfirm}
          disabled={loading || contactMissing}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            {loading ? 'Processing...' : (<><Lock size={16} /> Continue to Payment</>)}
          </div>
        </button>
        {contactMissing && (
          <p style={{ textAlign: 'center', fontSize: '.72rem', color: '#e84444', marginTop: 8 }}>
            Enter a contact number to continue.
          </p>
        )}
        <p style={{ textAlign: 'center', fontSize: '.72rem', color: 'var(--mu)', marginTop: 12 }}>
          Secured by Stripe · 256-bit encryption
        </p>
        <button
          className="btn btn-gh w-full"
          style={{ marginTop: 10 }}
          onClick={onClose}
          disabled={loading}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// The nav links are buttons (they route through nav(), not href), so they need
// the anchor styling stripped back off to sit level with .lb-nav-link.
const NAV_LINK_BTN = { background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', fontWeight: 500 };

// A row of five stars for a rating. Rounds to the nearest whole star for the
// visual (a 4.3 shows four filled) while the numeric average carries the
// precision alongside it — half-star glyphs read as noise at this size.
const STAR_COLOR = '#F5A623';
function ReviewStars({ value = 0, size = 16 }) {
  const v = Math.max(0, Math.min(5, Number(value) || 0));
  const full = Math.round(v);
  return (
    <div
      style={{ display: 'inline-flex', gap: 2, lineHeight: 0 }}
      role="img"
      aria-label={`${v.toFixed(1)} out of 5 stars`}
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <Star
          key={i}
          size={size}
          fill={i < full ? STAR_COLOR : 'none'}
          stroke={i < full ? STAR_COLOR : 'var(--mu)'}
          strokeWidth={1.6}
        />
      ))}
    </div>
  );
}

// A client's review as written in their own words — the date, down to the
// month, so a profile doesn't look stale over a quiet month but also doesn't
// advertise exactly how long ago the last one came in.
function fmtReviewDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function SectionHeader({ icon, eyebrow, title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
      {icon && (
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            background: BADGE_BG,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
      )}
      <div>
        {eyebrow && (
          <div
            style={{
              fontFamily: 'var(--fu)',
              fontSize: '.68rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: 'var(--teal)',
              textTransform: 'uppercase',
            }}
          >
            {eyebrow}
          </div>
        )}
        <div className="pp2-h" style={{ fontFamily: 'var(--fu)', fontSize: '1.25rem', fontWeight: 700, color: 'var(--gd)', marginTop: 2 }}>
          {title}
        </div>
      </div>
    </div>
  );
}

const PRODUCT_GRADIENTS = [
  'linear-gradient(135deg, var(--gd), var(--teal))',
  'linear-gradient(135deg, var(--gb), var(--gd))',
  'linear-gradient(135deg, var(--teal), var(--gd))',
];

const BOOK_GRADIENTS = [
  'linear-gradient(160deg, var(--gd), var(--gb))',
  'linear-gradient(160deg, var(--teal), var(--gd))',
  'linear-gradient(160deg, var(--gb), var(--teal))',
];

export function PublicProfile({ nav, notify, expert: expertProp, focusOffer = null, experts = [] }) {
  const { currentUser, userData } = useAuth();
  const isLoggedIn = !!currentUser && !!userData?.role;
  // One dashboard for everyone since the single-login merge — which side it
  // opens on comes from the account's activeMode, not from a role lookup.
  const dashboardRoute = userData?.role === 'admin' ? 'admin-dashboard' : 'dashboard';
  const [checkoutLoading, setCheckoutLoading] = useState(null);
  const [bookDownload, setBookDownload] = useState(null);
  // The purchase awaiting confirmation in the Order Summary modal — every
  // non-free product/subscription/book pauses here before actually charging.
  const [pendingPurchase, setPendingPurchase] = useState(null); // { type: 'product'|'subscription', item, couponKey }
  // The custom offering whose installment plan the buyer is reading. Separate
  // from pendingPurchase: this flow has its own modal, its own agreement step
  // and its own checkout call, and mixing them would put a coupon field on a
  // signed agreement.
  const [pendingPlan, setPendingPlan] = useState(null);
  // Coupon entry lives on the modal itself (like BookingFlow's checkout step),
  // not on the card — one active field at a time, reset whenever a new
  // purchase is opened.
  // Opens pre-filled with a code if the buyer arrived via someone's link
  // (?a=CODE), so they don't have to have memorised a 6-char string.
  // Editable and clearable as always.
  //
  // Note this is the COUPON instrument — it discounts this purchase and pays
  // its owner. Lifetime attribution is a separate thing, set at signup from
  // users.referredById, and it pays here regardless of what's typed below.
  const [couponCode, setCouponCode] = useState(() => getStoredReferralCode() || '');
  // null | 'checking' | 'valid' | 'invalid' | 'self' | 'not-seller' | 'no-discount'
  const [couponStatus, setCouponStatus] = useState(null);
  // What validateCoupon returned — the modal needs it to show the discount line.
  // Either a percentage or a flat amount (this item's currency, minor units);
  // neither is a platform-wide constant any more.
  const [couponPercent, setCouponPercent] = useState(0);
  const [couponType, setCouponType] = useState('percent');
  const [couponAmountCents, setCouponAmountCents] = useState(0);
  // Buyer's contact number, collected on the Order Summary modal for a
  // subscription and handed to the expert (Messages + email) after checkout.
  const [contactNumber, setContactNumber] = useState('');
  // Active pill in the custom-offerings category tab bar. 'All' shows every
  // offering; otherwise only the offerings whose category matches.
  // The active profile section tab (sessions / a category / products / books /
  // highlights). null falls back to the first available tab each render.
  const [activeTab, setActiveTab] = useState(null);

  // ── Newsletter signup ───────────────────────────────────────────────────────
  // Open to signed-out visitors on purpose — an email address is the whole ask,
  // and making someone create an account first is exactly the friction that
  // stops a list ever growing. The write itself is server-side
  // (subscribeToNewsletter), so nothing here needs Firestore permissions.
  const [subEmail, setSubEmail] = useState('');
  // null | 'subscribed' | 'resubscribed' | 'already_subscribed'
  const [subStatus, setSubStatus] = useState(null);
  const [subLoading, setSubLoading] = useState(false);

  // Pre-fill the newsletter field for a signed-in visitor (they can still edit
  // it). Only fills an empty field, so it never clobbers what they're typing.
  useEffect(() => {
    if (currentUser?.email) setSubEmail((prev) => prev || currentUser.email);
  }, [currentUser]);

  const handleCouponBlur = async () => {
    if (!couponCode.trim()) { setCouponStatus(null); setCouponPercent(0); setCouponType('percent'); setCouponAmountCents(0); return; }
    setCouponStatus('checking');
    try {
      // Scoped to THIS expert — a code only discounts its own owner's items.
      const { status, discountType, discountPercent, discountAmountCents } = await validateCoupon(
        couponCode, currentUser?.uid, expert?.id || expert?.uid,
      );
      const valid = status === 'valid';
      setCouponStatus(status === 'empty' ? null : status);
      setCouponPercent(valid ? discountPercent : 0);
      setCouponType(valid ? (discountType || 'percent') : 'percent');
      setCouponAmountCents(valid ? (discountAmountCents || 0) : 0);
    } catch {
      setCouponStatus(null);
      setCouponPercent(0);
      setCouponType('percent');
      setCouponAmountCents(0);
    }
  };

  // Different entry points (Featured Experts carousel, ExpertsDirectory,
  // vanity URLs, etc.) have historically passed in different, sometimes
  // reduced, expert objects — causing this "same" page to render differently
  // depending on how you got here. This page is now the single source of
  // truth: it always re-fetches the full, live doc by ID, using whatever was
  // passed in only as an instant-paint placeholder while that load completes.
  const [expert, setExpert] = useState(expertProp);

  // A /{handle}/{offer-slug} deep link lands here with focusOffer set to that
  // slug. Once the expert — and so the offer cards — are in the DOM, scroll the
  // matching card into view and pulse a highlight ring on it, so a visitor who
  // followed a link to one specific offer sees exactly that offer in the
  // context of the full profile. Each card carries id `offer-${offerSlug(title)}`,
  // the same transform the router matched the URL on. getElementById (not
  // querySelector) is deliberate — the slug can contain a colon ("1:1session"),
  // which a CSS selector would choke on but a raw id lookup handles fine.
  // A deep link can target any section, but only the active tab's content is in
  // the DOM — so switch to the tab that holds the targeted item before the
  // scroll runs. Sessions and offerings carry `offer-{slug}` ids; products too.
  useEffect(() => {
    if (!focusOffer || !expert) return;
    const bySlug = (list) => (list || []).find((x) => offerSlug(x?.title || '') === focusOffer);
    if (bySlug(expert.sessionsList)) { setActiveTab('__sessions'); return; }
    const off = bySlug(expert.customOfferingsList);
    if (off) { setActiveTab(`cat:${offeringCategoryOf(off)}`); return; }
    if (bySlug(expert.productsList)) { setActiveTab('__products'); return; }
    if (bySlug(expert.booksList)) { setActiveTab('__books'); return; }
  }, [focusOffer, expert]);

  useEffect(() => {
    if (!focusOffer || !expert) return;
    let raf = 0;
    const timer = setTimeout(() => {
      raf = requestAnimationFrame(() => {
        const el = document.getElementById(`offer-${focusOffer}`);
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('offer-focus-flash');
        // Drop the class once the pulse has played so a Back/Forward that
        // re-targets the same card, or a later visit, can trigger it again.
        setTimeout(() => el.classList.remove('offer-focus-flash'), 2600);
      });
    }, 180);
    return () => { clearTimeout(timer); if (raf) cancelAnimationFrame(raf); };
  }, [focusOffer, expert]);

  // ── Share, as a promo link when there's an affiliate behind it ─────────────
  // A signed-in visitor looking at SOMEONE ELSE'S profile gets a Share button
  // that hands them `/{thatHandle}?a={theirOwnCode}` instead of the bare URL —
  // the one-click version of promoting another expert. Everyone else (signed
  // out, or looking at their own profile) gets the plain link, since there is
  // no one to credit.
  //
  // Handle before couponCode: an affiliate's own handle reads as theirs in a
  // link they are about to paste somewhere public, and resolves through the
  // same path. A client with no handle still has the generated code.
  const myPromoCode = userData?.handle || userData?.couponCode || null;
  const viewingSomeoneElse = !!expert?.handle
    && String(expert?.id || expert?.uid || '') !== String(currentUser?.uid || '\u0000');
  const promoLink = (isLoggedIn && viewingSomeoneElse && myPromoCode)
    ? buildPromoLink(expert.handle, myPromoCode)
    : null;
  // What Share actually hands over. Falls back to the bare vanity URL for a
  // signed-out visitor or someone looking at their own profile — there is no
  // affiliate to credit, and a `?a=` on your own profile is just noise.
  const shareLink = expert?.handle
    ? (promoLink || `https://www.mindgigs.com/${expert.handle}`)
    : null;

  const [shareOpen, setShareOpen] = useState(false);
  const shareRef = useRef(null);
  // The video the on-site player popup is showing, or null when closed.
  const [videoModal, setVideoModal] = useState(null);

  // Close on an outside click or Escape. Bound only while open, so the common
  // case — a visitor who never touches Share — costs nothing.
  useEffect(() => {
    if (!shareOpen) return;
    const onDown = (e) => {
      if (shareRef.current && !shareRef.current.contains(e.target)) setShareOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setShareOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [shareOpen]);

  // A profile change under an open panel would leave it showing the previous
  // expert's link.
  useEffect(() => { setShareOpen(false); }, [expert?.handle]);

  // Whether this expert has any published post, so the bio-side "Read the blog"
  // CTA only shows when there is a blog to read. A single-doc existence check
  // (limit 1), re-run per handle; a failure just hides the link rather than
  // breaking the profile.
  const [hasBlog, setHasBlog] = useState(false);
  useEffect(() => {
    const handle = expert?.handle;
    if (!handle) { setHasBlog(false); return; }
    let live = true;
    getPublishedPosts(handle, 1)
      .then((posts) => { if (live) setHasBlog((posts || []).length > 0); })
      .catch(() => { if (live) setHasBlog(false); });
    return () => { live = false; };
  }, [expert?.handle]);

  // Reviews clients have left after their sessions. The write side already
  // exists (the client dashboard's "Leave a Review" modal → reviewService), so
  // this only reads them back to render the social-proof section and, through
  // the denormalised rating on the expert doc, the aggregateRating schema. A
  // failed load just hides the section rather than breaking the profile.
  const [reviews, setReviews] = useState([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  useEffect(() => {
    const id = expert?.id || expert?.uid;
    if (!id) { setReviews([]); setReviewsLoaded(false); return; }
    let live = true;
    setShowAllReviews(false);
    getExpertReviews(id)
      .then((r) => { if (live) { setReviews(Array.isArray(r) ? r : []); setReviewsLoaded(true); } })
      .catch(() => { if (live) { setReviews([]); setReviewsLoaded(true); } });
    return () => { live = false; };
  }, [expert?.id, expert?.uid]);

  const ratingCount = reviews.length;
  const ratingAvg = ratingCount
    ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / ratingCount
    : 0;

  // A purchase this same visitor started before being sent off to sign up.
  // Read once on mount; the actual dispatch waits for the account and the live
  // expert doc (see the effect below the purchase handlers).
  //
  // A pure read, not a read-and-clear: StrictMode invokes state initializers
  // twice, and consuming here would let the second call find nothing and lose
  // the resume in development. Only the shape is checked here — which expert it
  // belongs to is checked at dispatch, against the loaded doc rather than the
  // placeholder, which may still be null on a deep link.
  const [resumeIntent] = useState(() => peekPendingIntent('purchase'));
  const [resumeHandled, setResumeHandled] = useState(false);

  useEffect(() => {
    setExpert(expertProp);
    const expertId = expertProp?.id || expertProp?.uid;
    if (!expertId || String(expertId).startsWith('showcase-')) return;
    const unsub = onSnapshot(
      doc(db, 'users', expertId),
      (snap) => {
        if (!snap.exists()) return;
        setExpert({ ...snap.data(), id: snap.id });

        // Auto-track referral — visiting an expert's profile sets them as the
        // referrer for 30 days. Shared with the blog pages via referralService
        // so the two entry points can't drift on window length or key names.
        trackExpertVisit(snap.id || expertProp?.id || expertProp?.uid, snap.data()?.handle);
      },
      (err) => console.error('PublicProfile: failed to load live expert data', err)
    );
    return () => unsub();
  }, [expertProp?.id, expertProp?.uid]);

  // Count this visit for the expert's Insights dashboard. Separate from the
  // live-data effect so it fires once per profile (not on every snapshot), and
  // skipped when the viewer is the expert themselves — the server rejects that
  // too, but checking here saves a pointless round trip. Fire-and-forget; the
  // service dedupes repeat loads per session, so a remount never double-counts.
  useEffect(() => {
    const expertId = expertProp?.id || expertProp?.uid;
    if (!expertId || String(expertId).startsWith('showcase-')) return;
    if (currentUser?.uid === expertId) return;
    trackProfileView(expertId);
  }, [expertProp?.id, expertProp?.uid, currentUser?.uid]);

  const goToSignup = () => nav('signup', { role: 'client', expertId: expert?.id || expert?.uid });

  /**
   * The auth wall in front of every paid thing on this page. Parks WHAT they
   * were buying before handing off to signup, so the trip back lands on the
   * order summary for that exact item instead of on a dashboard with the
   * choice thrown away — the same treatment booking already got.
   *
   * `kind` is what the resume needs to know to pick the right handler again;
   * everything else the handlers need is on `item`.
   */
  const bounceToSignup = (kind, item, message) => {
    savePendingIntent({
      type: 'purchase',
      kind,
      expertId: expert?.id || expert?.uid,
      expert,
      item,
    });
    notify(message, 'warn');
    goToSignup();
  };

  // A blank price (e.g. an unpriced "Custom" offering) is not the same as an
  // explicit "$0" — only the latter should skip checkout and grant free access.
  const isExplicitlyFree = (priceStr) => {
    const trimmed = String(priceStr ?? '').trim();
    return trimmed !== '' && parsePriceCents(trimmed) === 0;
  };

  // Since the single-login merge one account can sell AND buy, so a seller can
  // land on their own public profile while in client mode. Buying from
  // yourself would charge your own card, pay yourself the seller cut, and feed
  // a bogus sale into the commission split — so every purchase entry point
  // checks this first. Nothing stops them VIEWING the page; only transacting.
  const isOwnProfile = !!currentUser?.uid &&
    (expert?.id === currentUser.uid || expert?.uid === currentUser.uid);

  const blockSelfPurchase = () => {
    if (!isOwnProfile) return false;
    notify("This is your own profile - you can't buy from yourself.", 'warn');
    return true;
  };

  // Owner-only "Share this offer": copies the per-offer deep link
  // mindgigs.com/{handle}/{offerSlug(title)} so the expert can hand a client a
  // link that opens this profile scrolled to + highlighting this exact offer
  // (no checkout). Shown only on the owner's own profile, and only once a
  // handle exists — without one there is no clean public URL to build.
  const offerShareLink = (title) =>
    expert?.handle ? `${window.location.origin}/${expert.handle}/${offerSlug(title)}` : null;

  const handleShareOffer = async (title) => {
    const link = offerShareLink(title);
    if (!link) { notify('Set your profile handle first to get a shareable offer link.', 'warn'); return; }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      notify('Offer link copied - share it to send someone straight to this offer.', 'success');
    } catch {
      notify('Could not copy the link. Long-press it to copy manually.', 'error');
    }
  };

  // Rendered at the foot of an offer card, owner-only. flexBasis:100% drops it
  // onto its own row below the price/CTA, matching "a small button under each
  // offer".
  const renderOfferShare = (title) => (
    isOwnProfile && expert?.handle ? (
      <div style={{ flexBasis: '100%', display: 'flex', justifyContent: 'flex-end', marginTop: 2 }}>
        <button
          type="button"
          className="pp2-offer-share"
          onClick={() => handleShareOffer(title)}
          title="Copy a link that opens your profile scrolled to this offer"
        >
          <Share2 size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Share this offer
        </button>
      </div>
    ) : null
  );

  const handleSubscribe = async (sub) => {
    // An externally-sold plan is just an outbound link — no account needed, no
    // self-purchase to block, and nothing for Stripe to do. Checked before the
    // sign-in gate on purpose: making a visitor create an account only to be
    // sent to Substack would be pure friction.
    const externalUrl = safeExternalUrl(sub.link);
    if (externalUrl) {
      window.open(externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!currentUser) {
      bounceToSignup('subscription', sub, `Create your account to subscribe to ${sub.title}.`);
      return;
    }
    if (blockSelfPurchase()) return;
    if (!String(sub.price ?? '').trim()) { notify('Invalid subscription price.', 'error'); return; }
    if (isExplicitlyFree(sub.price)) {
      notify("You're subscribed - no payment required!", 'success');
      return;
    }
    // Non-free — pause on the Order Summary modal rather than charging immediately.
    setCouponCode(getStoredReferralCode() || '');
    setCouponStatus(null);
    setContactNumber('');
    setPendingPurchase({ type: 'subscription', item: sub });
  };

  const handleBuyNow = async (product) => {
    // A consultation with no price to charge behaves like the free "Book a
    // Call": open the calendar straight away (signed-out visitors included —
    // BookingFlow asks for the account once a slot is picked). A priced
    // consultation falls through to the normal paid checkout below, which is
    // flagged to return the buyer to this calendar after payment.
    if (product.isConsultation) {
      const chargeable = String(product.price ?? '').trim() !== '' && !isExplicitlyFree(product.price);
      if (!chargeable) {
        if (currentUser && blockSelfPurchase()) return;
        nav('booking', {
          expertId: expert?.id || expert?.uid,
          expert,
          session: { title: product.title, duration: product.duration || 'Flexible', freeCall: true },
        });
        return;
      }
    }
    if (!currentUser) {
      bounceToSignup('product', product, `Create your account to get ${product.title}.`);
      return;
    }
    if (blockSelfPurchase()) return;
    if (!String(product.price ?? '').trim()) { notify('Invalid product price.', 'error'); return; }
    if (isExplicitlyFree(product.price)) {
      const couponKey = `prod-${product.title}`;
      setCheckoutLoading(couponKey);
      try {
        await confirmFreeProduct(
          expert?.id || expert?.uid || '',
          product.title,
          currentUser.email,
          product.deliveryLink || product.fileUrl || null,
          currentUser.uid
        );
        notify('You now have access - check your email for the details.', 'success');
      } catch (err) {
        notify(err.message || 'Failed to complete your free purchase. Please try again.', 'error');
      } finally {
        setCheckoutLoading(null);
      }
      return;
    }
    // Non-free — pause on the Order Summary modal rather than charging immediately.
    // Covers products, custom offerings, and books' internal "Buy Now" alike
    // (they all funnel through this same handler).
    setCouponCode(getStoredReferralCode() || '');
    setCouponStatus(null);
    setPendingPurchase({ type: 'product', item: product });
  };

  // Fires from the Order Summary modal's "Continue to Payment" — the actual
  // Stripe redirect only happens after this explicit confirmation. Mirrors
  // BookingFlow.jsx's handlePayment: blocks only on a confirmed-invalid
  // coupon, otherwise sends whatever's typed (the webhook re-validates).
  const confirmPendingPurchase = async () => {
    if (!pendingPurchase) return;
    // Any rejected code blocks, not just the two we used to name — expired,
    // fully-redeemed and wrong-expert codes must not silently fall through and
    // charge full price after the buyer was told a discount applied.
    const couponProblem = couponRejectionMessage(couponStatus);
    if (couponProblem) {
      notify(`${couponProblem} Clear it to continue.`, 'warn');
      return;
    }
    const { type, item } = pendingPurchase;
    // A subscription can't start without a contact number for the expert.
    if (type === 'subscription' && !String(contactNumber || '').trim()) {
      notify('Please enter a contact number to continue.', 'warn');
      return;
    }
    const appliedCoupon = couponCode.trim() || null;
    const amount = parsePriceCents(item.price);
    const loadingKey = `${type === 'subscription' ? 'sub' : 'prod'}-${item.title}`;
    setCheckoutLoading(loadingKey);
    try {
      if (type === 'subscription') {
        await initiateSubscriptionPayment(
          expert?.id || expert?.uid || '',
          item.title,
          amount,
          currentUser.email,
          currentUser.uid,
          appliedCoupon,
          item.billingPeriod === 'year' ? 'year' : 'month',
          contactNumber.trim()
        );
      } else {
        await initiateProductPayment(
          expert?.id || expert?.uid || '',
          item.title,
          amount,
          currentUser.email,
          item.deliveryLink || item.fileUrl || null,
          currentUser.uid,
          appliedCoupon,
          // Only a book carries a filePath. Sending the ref is what brings the
          // buyer back from Stripe onto their download rather than the landing page.
          getBookFile(item) ? buildBookRef(expert?.id || expert?.uid || '', item) : null,
          // A consultation returns the buyer to this expert's calendar after
          // payment instead of to the plain success toast (see App.jsx consult=1).
          Boolean(item.isConsultation)
        );
      }
      // On success, initiate*Payment redirects the browser away — nothing left to do here.
    } catch (err) {
      notify(err.message || 'Failed to start checkout. Please try again.', 'error');
      setCheckoutLoading(null);
    }
  };

  // Books whose PDF is hosted here take their own free path: the file is put in
  // front of the reader immediately instead of being described in an email.
  // Everything else — priced books, books that only have external buy buttons —
  // falls through to the shared product handler.
  const handleBuyBookNow = async (book) => {
    const ref = getBookFile(book) ? buildBookRef(expert?.id || expert?.uid || '', book) : null;
    if (!ref || !isExplicitlyFree(book.price)) return handleBuyNow(book);
    if (!currentUser) {
      bounceToSignup('product', book, `Create your account to read ${book.title}.`);
      return;
    }
    if (blockSelfPurchase()) return;

    setCheckoutLoading(`prod-${book.title}`);
    try {
      await confirmFreeProduct(
        expert?.id || expert?.uid || '',
        book.title,
        currentUser.email,
        null,
        currentUser.uid,
        ref
      );
      setBookDownload({ ref, title: book.title });
    } catch (err) {
      notify(err.message || 'Failed to complete your free purchase. Please try again.', 'error');
    } finally {
      setCheckoutLoading(null);
    }
  };

  /**
   * Picks the parked purchase back up on the way in from signup or login.
   *
   * Waits for both the account and the live expert doc: the handlers price the
   * item off `expert`, which arrives a tick after the placeholder. Matching on
   * the loaded doc also means an intent parked on someone else's profile stays
   * parked rather than firing against the wrong seller.
   */
  useEffect(() => {
    if (!resumeIntent?.item || resumeHandled) return;
    if (!currentUser) return;
    const here = String(expert?.id || expert?.uid || '');
    if (!here || String(resumeIntent.expertId) !== here) return;

    setResumeHandled(true);
    // Cleared before dispatching, not after: these handlers can navigate away
    // to Stripe, and an intent left parked would fire again on the next visit
    // to this profile — charging for something they already bought.
    clearPendingIntent();

    // handleBuyBookNow is the safe superset for everything that isn't a
    // subscription: a product or custom offering has no filePath, so
    // getBookFile returns null and it falls straight through to handleBuyNow.
    if (resumeIntent.kind === 'subscription') handleSubscribe(resumeIntent.item);
    else handleBuyBookNow(resumeIntent.item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeIntent, resumeHandled, currentUser, expert?.id, expert?.uid]);

  /**
   * Opens the installment agreement for a custom offering.
   *
   * Same auth wall as every other paid thing on this page — the agreement names
   * the buyer, so there is no version of it worth showing to someone who isn't
   * signed in yet. The parked intent brings them back to the offering, and they
   * reopen the plan from there.
   */
  const handlePayInInstallments = (offering) => {
    if (!currentUser) {
      bounceToSignup('product', offering, `Create your account to set up a payment plan for ${offering.title}.`);
      return;
    }
    if (blockSelfPurchase()) return;
    setPendingPlan(offering);
  };

  /**
   * Accepted — hand the plan to Stripe.
   *
   * The accepted agreement travels with the request rather than being rebuilt
   * server-side from the offering: the offering could be edited between the
   * buyer reading it and the webhook landing, and what gets stored has to be
   * the text they actually agreed to. The server still recomputes the SCHEDULE
   * from the offering and refuses anything that doesn't match, so this cannot
   * be used to invent cheaper terms.
   */
  const confirmInstallmentPlan = async ({ count, schedule, agreement, startedAt }) => {
    if (!pendingPlan) return;
    const loadingKey = `plan-${pendingPlan.title}`;
    setCheckoutLoading(loadingKey);
    try {
      await initiateInstallmentPlan({
        expertId: expert?.id || expert?.uid || '',
        title: pendingPlan.title,
        amount: parsePriceCents(pendingPlan.price),
        email: currentUser.email,
        buyerId: currentUser.uid,
        buyerName: userData?.name || '',
        installmentCount: count,
        acceptedAt: new Date().toISOString(),
        scheduleStartedAt: startedAt instanceof Date ? startedAt.toISOString() : String(startedAt),
        agreementVersion: agreement.version,
        agreementText: agreement.plainText,
        depositCents: schedule.depositCents,
      });
      // On success the browser is redirected to Stripe — nothing left to do.
    } catch (err) {
      notify(err.message || 'Could not start your payment plan. Please try again.', 'error');
      setCheckoutLoading(null);
    }
  };

  const handleBuyBookAmazon = (book) => {
    if (!book.link) return;
    window.open(book.link, '_blank', 'noopener,noreferrer');
  };

  const handleBuyBookCustom = (book) => {
    if (!book.customLink) return;
    window.open(book.customLink, '_blank', 'noopener,noreferrer');
  };

  const handleOpenBook = (book) => {
    nav('book-detail', { book, expertId: expert?.id || expert?.uid, expert });
  };

  const handleBookCall = (c) => {
    // Deliberately open to signed-out visitors. Booking asks for an account
    // AFTER a time is picked (BookingFlow parks the choice and resumes on the
    // way back), so demanding one before the calendar has even been seen only
    // costs the expert bookings — the visitor is asked to commit to signing up
    // before they know whether the expert has a slot that works for them.
    if (currentUser && blockSelfPurchase()) return;
    // A free scheduling call — BookingFlow skips checkout entirely for
    // freeCall sessions and confirms the meeting right after date/email entry.
    nav('booking', { expertId: expert?.id || expert?.uid, expert, session: { title: c.title, duration: c.duration || 'Flexible', freeCall: true } });
  };

  const handleNewsletterSubscribe = async () => {
    const expertId = expert?.id || expert?.uid;
    if (!expertId) return;
    setSubLoading(true);
    try {
      const result = await subscribeToExpert(
        expertId,
        subEmail,
        // Only sent for a signed-in visitor — there's no name field on the
        // form, and asking for one halves the signups.
        userData?.name || null,
        'profile',
      );
      setSubStatus(result);
      if (result === 'already_subscribed') {
        notify("You're already on this list.", 'success');
      }
    } catch (err) {
      notify(err.message || 'Failed to subscribe.', 'error');
    } finally {
      setSubLoading(false);
    }
  };

  if (!expert) return null;

  const initials = (expert.name || 'E')
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  // Keep the honorific + real name ("Dr. Manzoor"), never a bare title ("Dr.").
  const firstName = displayFirstName(expert.name, 'this expert');

  // Each dashboard section (Sessions/Subscriptions/Products/Books/CustomOfferings)
  // has a "Listed for Sale" toggle that writes `active`; only listed items should
  // ever reach the public profile.
  const isListed = (item) => item.active !== false;
  const sessions = (expert.sessionsList || []).filter(isListed);
  const products = (expert.productsList || []).filter(isListed);
  const books = (expert.booksList || []).filter(isListed);
  const customOfferings = (expert.customOfferingsList || []).filter(isListed);
  const highlights = (expert.highlightsList || []).filter(isListed);

  // ── Unified section tab-bar ─────────────────────────────────────────────────
  // Every content section becomes a pill tab: 1:1 Sessions, each custom-offering
  // category, Digital Products, Books — arranged by the expert's saved order
  // (Custom Offerings → "Profile tab order"), defaulting to that left-to-right
  // order. Clicking a tab shows only that section; an empty section gets no tab.
  // Built via the shared helper so this bar and the dashboard's reorder control
  // can never drift.
  // Highlights are intentionally NOT a tab: they render as the "Watch" video
  // row near the foot of the page instead, so `highlights: []` is passed here.
  const profileTabs = orderedProfileTabs(
    { sessions, customOfferings, products, books, highlights: [] },
    expert.offeringCategoryOrder
  );
  // Ordered list of the custom-offering category names present on this profile,
  // derived from the unified tab-bar so it can never drift from the tab order.
  const offeringCategories = profileTabs
    .filter((t) => t.kind === 'category')
    .map((t) => t.cat);
  // Fall back to the first tab when nothing's selected or the selection no longer
  // exists (e.g. a category was renamed/removed between renders).
  const activeTabKey = profileTabs.some((t) => t.key === activeTab) ? activeTab : (profileTabs[0]?.key || null);
  const activeTabObj = profileTabs.find((t) => t.key === activeTabKey) || null;
  // The offerings shown when a category tab is active.
  const visibleOfferings = activeTabObj?.kind === 'category'
    ? customOfferings.filter((o) => offeringCategoryOf(o) === activeTabObj.cat)
    : [];

  // ── Summary-card "Book Consultation" CTA ────────────────────────────────────
  // A coaching/consultation offering category, if the expert has one — the
  // "Book Consultation" button jumps to it; otherwise it falls back to the 1:1
  // Sessions section (booking a call IS the consultation).
  const consultCategory = offeringCategories.find(
    (c) => /consult|coaching/i.test(c)
  );
  const hasBookable = sessions.length > 0 || customOfferings.length > 0;

  // Smooth-scroll the section tab-bar into view (id on the bar below).
  const scrollToTabs = () => {
    requestAnimationFrame(() => {
      const el = document.getElementById('profile-sections');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleBookConsultation = () => {
    // Select the consultation/coaching tab if there is one, else 1:1 Sessions,
    // else the first category, then scroll the tabs into view.
    if (consultCategory) setActiveTab(`cat:${consultCategory}`);
    else if (sessions.length > 0) setActiveTab('__sessions');
    else if (offeringCategories.length > 0) setActiveTab(`cat:${offeringCategories[0]}`);
    scrollToTabs();
  };

  return (
    <div className="lb-nav-offset" style={{ background: 'var(--cr)', minHeight: '100vh' }}>
      <OrderSummaryModal
        pendingPurchase={pendingPurchase}
        expert={expert}
        couponCode={couponCode}
        couponStatus={couponStatus}
        couponPercent={couponPercent}
        couponType={couponType}
        couponAmountCents={couponAmountCents}
        onCouponChange={(v) => { setCouponCode(v); setCouponStatus(null); }}
        onCouponBlur={handleCouponBlur}
        contactNumber={contactNumber}
        onContactNumberChange={setContactNumber}
        onConfirm={confirmPendingPurchase}
        onClose={() => setPendingPurchase(null)}
        loading={
          !!pendingPurchase &&
          checkoutLoading === `${pendingPurchase.type === 'subscription' ? 'sub' : 'prod'}-${pendingPurchase.item.title}`
        }
      />
      {bookDownload && (
        <BookDownloadModal
          bookRef={bookDownload.ref}
          title={bookDownload.title}
          nav={nav}
          onClose={() => setBookDownload(null)}
        />
      )}
      {pendingPlan && (
        <InstallmentModal
          offering={pendingPlan}
          expert={expert}
          buyer={{ name: userData?.name || '', email: currentUser?.email || '' }}
          onConfirm={confirmInstallmentPlan}
          onClose={() => setPendingPlan(null)}
          loading={checkoutLoading === `plan-${pendingPlan.title}`}
        />
      )}
      {/* Nav — the shared floating navbar, in its compact size (see
          `.lb-nav-sm` in pages.css). A profile is a public landing page for a
          stranger, so it gets the same way back into the site as the directory
          and landing pages rather than a bar of its own. The two controls that
          only exist here — Share, and the expertId-carrying signup CTA — ride
          along in the actions slot. */}
      <nav className="lb-nav lb-nav-sm">
        <div className="lb-nav-inner" style={{ maxWidth: 1080 }}>
          <button
            className="lb-brand"
            style={{ color: '#fff', fontWeight: 800 }}
            onClick={() => nav('landingboard')}
          >
            mind<span style={{ color: 'var(--teal)' }}>G</span>igs
          </button>

          <div className="lb-nav-links">
            <button onClick={() => nav('landingboard')} className="lb-nav-link" style={NAV_LINK_BTN}>Home</button>
            <button onClick={() => nav('experts')} className="lb-nav-link" style={NAV_LINK_BTN}>Experts</button>
            <button onClick={() => nav('makemoney')} className="lb-nav-link" style={NAV_LINK_BTN}>Make Money</button>
            <button onClick={() => nav('info')} className="lb-nav-link" style={NAV_LINK_BTN}>Help</button>
            <a href="/#lb-faqs" className="lb-nav-link">FAQs</a>
          </div>

          <div className="lb-nav-actions">
            <CurrencySwitcher variant="dark" className="lb-hidden-sm" />
            {/* Share opens a panel rather than copying straight to the
                clipboard. A silent copy can only ever hand over one thing, and
                there are two worth having here — the link and a QR of it — plus
                nothing on screen to show WHICH link was copied. That mattered
                once Share started handing a signed-in affiliate their own promo
                link instead of the bare URL: a toast saying "copied" is a poor
                place to learn that the thing on your clipboard has your
                referral code welded to it. */}
            <div style={{ position: 'relative' }} ref={shareRef}>
              <button
                className="lb-btn-login"
                onClick={() => {
                  if (!expert?.handle) { notify('This profile has no public link yet.', 'warn'); return; }
                  setShareOpen((v) => !v);
                }}
                aria-expanded={shareOpen}
                aria-haspopup="dialog"
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Share2 size={14} /> Share
              </button>
              {shareOpen && (
                <SharePanel
                  link={shareLink}
                  isPromo={!!promoLink}
                  expertName={expert?.name || expert?.handle}
                  handle={expert?.handle}
                  myCode={myPromoCode}
                  notify={notify}
                  onClose={() => setShareOpen(false)}
                />
              )}
            </div>
            {isLoggedIn ? (
              <ProfileMenu nav={nav} notify={notify} dark />
            ) : (
              // Carries the expert through. Without it SignupPage has no uid to
              // check the stored visit against, so the referral field rendered
              // blank while the banner beside it promised this expert credit.
              <button
                className="lb-btn-join"
                onClick={() => nav('signup', { expertId: expert?.id || expert?.uid })}
              >
                Create Your Profile
              </button>
            )}
          </div>
        </div>
      </nav>

      <div className="pp2" style={{ maxWidth: 1040, margin: '0 auto', padding: '40px 24px 64px' }}>
        {/* Profile Header — two-column hero (layout experiment per reference
            mockup): a sticky summary card on the left, identity + specialties +
            about on the right. */}
        <div className="profile-hero-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(210px, 240px) 1fr', gap: 22, alignItems: 'start' }}>

          {/* LEFT — summary card */}
          <div className="card profile-hero-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 14 }}>
            <div className="pp2-photo" style={{ position: 'relative', width: '100%', maxWidth: 190, aspectRatio: '1 / 1' }}>
              <div style={{ position: 'absolute', inset: -10, borderRadius: '50%', background: 'radial-gradient(circle, rgba(25,148,136,0.18) 0%, rgba(15,23,42,0.08) 60%, rgba(15,23,42,0) 78%)', filter: 'blur(2px)' }} />
              <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: '50%', background: 'linear-gradient(135deg, var(--gd), var(--teal))', boxShadow: '0 10px 28px rgba(15,23,42,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', border: '4px solid #fff' }}>
                {expert.image ? (
                  <img src={expert.imageThumb || expert.image} alt={expert.name} decoding="async" fetchpriority="high" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
                ) : (
                  <span style={{ fontFamily: 'var(--fu)', fontSize: 64, fontWeight: 700, color: '#fff' }}>{initials}</span>
                )}
              </div>
            </div>

            {/* WhatsApp — standard green logo + green label, directly under the
                photo. Separate from the round social-icon row above. */}
            {expert.whatsapp && (
              <a
                className="pp2-wa"
                href={`https://wa.me/${expert.whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                title="WhatsApp"
                aria-label="WhatsApp"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, textDecoration: 'none', color: '#25D366', fontWeight: 700, fontSize: '0.9rem' }}
              >
                <svg viewBox="0 0 24 24" width={20} height={20} fill="#25D366" aria-hidden="true">
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                </svg>
                WhatsApp
              </a>
            )}

            {reviewsLoaded && ratingCount > 0 && (
              <div className="pp2-rating" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--teal)', color: '#fff', fontWeight: 700, fontSize: '.82rem', padding: '5px 12px', borderRadius: 99 }}>
                <Star size={13} fill="#fff" color="#fff" /> {ratingAvg.toFixed(1)}
              </div>
            )}

            {/* Social links — recognisable round icon buttons, each rendered
                only when the expert filled that field in. */}
            {(hasBlog || expert.twitter || expert.linkedin || expert.youtube || expert.instagram || expert.facebook || expert.tiktok || expert.website) && (
              <div className="pp2-social" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 168 }}>
                {hasBlog && (
                  <a href={`/${expert.handle}/blog`} onClick={(e) => { e.preventDefault(); nav('blog', { expertId: expert?.id || expert?.uid, expert }); }} title="Blog" aria-label="Blog" style={SOCIAL_ICON_BTN}>
                    <FileText size={18} color="var(--teal)" />
                  </a>
                )}
                {expert.twitter && (
                  <a href={expert.twitter.startsWith('http') ? expert.twitter : `https://${expert.twitter}`} target="_blank" rel="noopener noreferrer" title="Twitter (X)" aria-label="Twitter" style={SOCIAL_ICON_BTN}>
                    <Twitter size={18} color="var(--gd)" />
                  </a>
                )}
                {expert.linkedin && (
                  <a href={expert.linkedin.startsWith('http') ? expert.linkedin : `https://${expert.linkedin}`} target="_blank" rel="noopener noreferrer" title="LinkedIn" aria-label="LinkedIn" style={SOCIAL_ICON_BTN}>
                    <Linkedin size={18} color="#0A66C2" />
                  </a>
                )}
                {expert.instagram && (
                  <a href={expert.instagram.startsWith('http') ? expert.instagram : `https://${expert.instagram}`} target="_blank" rel="noopener noreferrer" title="Instagram" aria-label="Instagram" style={SOCIAL_ICON_BTN}>
                    <Instagram size={18} color="#E4405F" />
                  </a>
                )}
                {expert.facebook && (
                  <a href={expert.facebook.startsWith('http') ? expert.facebook : `https://${expert.facebook}`} target="_blank" rel="noopener noreferrer" title="Facebook" aria-label="Facebook" style={SOCIAL_ICON_BTN}>
                    <Facebook size={18} color="#1877F2" />
                  </a>
                )}
                {expert.tiktok && (
                  <a href={expert.tiktok.startsWith('http') ? expert.tiktok : `https://${expert.tiktok}`} target="_blank" rel="noopener noreferrer" title="TikTok" aria-label="TikTok" style={SOCIAL_ICON_BTN}>
                    <svg viewBox="0 0 24 24" width={18} height={18} fill="var(--gd)" aria-hidden="true">
                      <path d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.34-1.48z" />
                    </svg>
                  </a>
                )}
                {expert.youtube && (
                  <a href={expert.youtube.startsWith('http') ? expert.youtube : `https://${expert.youtube}`} target="_blank" rel="noopener noreferrer" title="YouTube" aria-label="YouTube" style={SOCIAL_ICON_BTN}>
                    <Youtube size={18} color="#FF0000" />
                  </a>
                )}
                {expert.website && (
                  <a href={expert.website.startsWith('http') ? expert.website : `https://${expert.website}`} target="_blank" rel="noopener noreferrer" title="Website" aria-label="Website" style={SOCIAL_ICON_BTN}>
                    <Globe size={18} color="var(--teal)" />
                  </a>
                )}
              </div>
            )}


            {/* Primary CTA — jumps to the consultation offerings / sessions below. */}
            {hasBookable && (
              <div className="pp2-cta" style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, marginTop: 2 }}>
                <button className="btn btn-gr" style={{ width: '100%' }} onClick={handleBookConsultation}>
                  Book Consultation
                </button>
              </div>
            )}

            {/* Newsletter signup — the email field and Subscribe button are
                shown up front (no reveal-first step). Only on a finished
                profile, never on your own. */}
            {expert.onboardingComplete && !isOwnProfile && (
              <div className="pp2-news" style={{ width: '100%', marginTop: 4 }}>
                {subStatus === 'subscribed' || subStatus === 'resubscribed' ? (
                  <div style={{
                    padding: '14px 16px', borderRadius: 12,
                    background: 'rgba(25,181,166,0.06)', border: '1px solid rgba(25,181,166,0.15)',
                  }}>
                    <p style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--teal)', margin: 0, lineHeight: 1.5 }}>
                      ✓ Subscribed to {firstName}'s newsletter - check your inbox for a confirmation.
                    </p>
                  </div>
                ) : (
                  <div style={{
                    padding: '14px 16px', borderRadius: 12,
                    border: '1px solid rgba(25,181,166,0.22)', background: '#fff', textAlign: 'left',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                      <Mail size={16} color="var(--teal)" />
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--gd)' }}>
                        {firstName}'s newsletter
                      </div>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--mu)', marginBottom: 9, lineHeight: 1.5 }}>
                      Straight to your inbox. Unsubscribe any time.
                    </div>
                    <input
                      className="input"
                      placeholder="Your email"
                      type="email"
                      value={subEmail}
                      onChange={(e) => { setSubEmail(e.target.value); setSubStatus(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter' && subEmail.trim() && subEmail.includes('@') && !subLoading) handleNewsletterSubscribe(); }}
                      style={{ width: '100%', fontSize: '0.84rem' }}
                    />
                    <button
                      className="btn btn-gr btn-sm"
                      disabled={subLoading || !subEmail.trim() || !subEmail.includes('@')}
                      onClick={handleNewsletterSubscribe}
                      style={{ width: '100%', marginTop: 8 }}
                    >
                      {subLoading ? '…' : 'Subscribe'}
                    </button>
                    {subStatus === 'already_subscribed' && (
                      <p style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 8, lineHeight: 1.5 }}>
                        You're already subscribed to this newsletter.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT — identity, specialties, about, and all the selling sections.
              minWidth:0 is essential: grid items default to min-width:auto, so
              without it a horizontally-scrolling child (the offer-category pill
              bar) would force this column wider than the page and overflow the
              About text off the right edge. */}
          <div className="profile-hero-main" style={{ minWidth: 0 }}>
          <div className="pp2-id">
            {/* An <h1>, not a <div>: this is the page's subject, and an expert
                profile is the single most common way a visitor arrives from
                search. `margin: 0` cancels the UA stylesheet's heading margin. */}
            <h1 className="pp2-name" style={{ margin: 0, fontFamily: 'var(--fu)', fontSize: '2.4rem', fontWeight: 800, color: 'var(--gd)', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 10, lineHeight: 1.1 }}>
              {expert.name}
              {expert.verified && <VerifiedBadge size={26} />}
            </h1>
            {expert.headline && (
              <div className="pp2-headline" style={{ fontSize: '1rem', color: 'var(--sl)', fontWeight: 500, marginTop: 8 }}>{expert.headline}</div>
            )}
          </div>

          {expert.tags?.length > 0 && (
            <div className="pp2-tags" style={{ marginTop: 20 }}>
              <div style={{ fontSize: '.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--mu)', marginBottom: 8 }}>
                Specialties
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {expert.tags.map((t) => (
                  <span key={t} className="tag tag-gr">{t}</span>
                ))}
              </div>
            </div>
          )}

          {/* LOCAL PROTOTYPE: the books as part of the hero, right under the
              navy band. Each cover opens the book's own page. */}
          <ProfileBookShelf
            expert={expert}
            books={books}
            onOpen={handleOpenBook}
            onSeeAll={() => {
              setActiveTab('__books');
              setTimeout(() => document.getElementById('profile-sections')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
            }}
          />

          {expert.bio && (
            <div className="pp2-about" style={{ marginTop: 24, width: '100%' }}>
              {/* Reference-style About: a plain bold heading, muted body copy,
                  and a "Learn more ⌄" toggle. */}
              <div className="pp2-h" style={{ fontFamily: 'var(--fu)', fontSize: '1.3rem', fontWeight: 800, color: 'var(--gd)', marginBottom: 12 }}>
                About
              </div>
              <ExpandableBio
                bio={expert.bio}
                learnMore
                previewLines={10}
                textStyle={{ fontSize: '0.92rem', lineHeight: 1.7, color: 'var(--sl)', fontWeight: 400 }}
              />
            </div>
          )}

          </div>{/* /profile-hero-main */}
        </div>{/* /profile-hero-grid */}

        {/* Unified section tabs — 1:1 Sessions, each offering category, Digital
            Products, Books, then Highlights (rightmost). Only one section's
            content shows at a time; the pill-bar styling lives in components.css
            (.profile-tabs / .profile-tab). */}
        {profileTabs.length > 0 && (
          <div id="profile-sections" className="profile-tabs" role="tablist" aria-label="Profile sections" style={{ marginTop: 40 }}>
            {profileTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={activeTabKey === t.key}
                className={`profile-tab${activeTabKey === t.key ? ' is-active' : ''}`}
                onClick={() => setActiveTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* 1:1 Sessions */}
        {sessions.length > 0 && activeTabKey === '__sessions' && (
        <div id="profile-sessions" style={{ marginTop: 28 }}>
          <SectionHeader
            eyebrow="1:1 Sessions"
            title={`Book time with ${firstName}`}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {sessions.map((s) => (
              <div
                key={s.title}
                id={`offer-${offerSlug(s.title)}`}
                className="card pp2-offer"
                style={{
                  padding: '28px 32px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  gap: 20,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ fontFamily: 'var(--fu)', fontSize: '1.05rem', fontWeight: 600, color: 'var(--gd)' }}>
                    {s.title}
                  </div>
                  <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={13} /> {s.duration}
                  </div>
                  {s.desc && (
                    <div style={{ marginTop: 10, maxWidth: 480 }}>
                      <ExpandableOfferingDesc desc={s.desc} />
                    </div>
                  )}
                </div>
                <div className="pp2-offer-side" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 12, minWidth: 120 }}>
                  <div style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 800, color: 'var(--gd)', fontVariantNumeric: 'tabular-nums' }}>
                    <Price amount={s.price} />
                  </div>
                  {/* No auth gate here — see handleBookCall: the calendar is
                      public and BookingFlow asks for the account once a slot is
                      chosen, then returns to this exact booking. */}
                  <button className="btn btn-gr btn-sm" onClick={() => { if (currentUser && blockSelfPurchase()) return; nav('booking', { expertId: expert?.id || expert?.uid, expert, session: s }); }}>
                    Book Now
                  </button>
                  <a href="#" className="affiliate-link" style={{ display: 'block', fontSize: '0.68rem' }} onClick={(e) => { e.preventDefault(); nav('signup', { role: 'client', expertId: expert?.id || expert?.uid }); }}>
                    Start earning referral commissions
                  </a>
                </div>
                {renderOfferShare(s.title)}
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Custom offerings for the active category tab — the tab label already
            names the category, so no section header here. */}
        {activeTabObj?.kind === 'category' && (
          <div id="profile-offerings" style={{ marginTop: 28 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {visibleOfferings.map((c) => {
                // A dual-plan subscription shows a monthly AND a yearly option,
                // each with its own price and Subscribe button; everything else
                // keeps the single price + single CTA below.
                const subPlans = subscriptionPlans(c);
                const dualSub = c.isSubscription && subPlans.length > 1;
                return (
                <div key={c.title} id={`offer-${offerSlug(c.title)}`} className="card pp2-offer" style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ fontFamily: 'var(--fu)', fontWeight: 600, color: 'var(--gd)', fontSize: '1.05rem', marginBottom: 4 }}>{c.title}</div>
                    {c.type && (
                      <span className="pp2-offer-type" style={{ display: 'inline-block', background: BADGE_BG, color: 'var(--teal)', fontSize: '.72rem', fontWeight: 700, padding: '2px 10px', borderRadius: 99, marginBottom: 6 }}>
                        {c.type}
                      </span>
                    )}
                    {c.desc && <ExpandableOfferingDesc desc={c.desc} />}
                  </div>
                  <div className="pp2-offer-side" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 12, minWidth: 120 }}>
                    {/* Single price, hidden for a dual-plan subscription whose two
                        prices are shown on their own rows below instead. */}
                    {c.price && !dualSub && (
                      <div style={{ fontFamily: 'var(--fu)', fontSize: '1.35rem', fontWeight: 800, color: 'var(--gd)', fontVariantNumeric: 'tabular-nums' }}>
                        <Price amount={c.price} suffix={c.isSubscription ? (c.billingPeriod === 'year' ? '/yr' : '/mo') : undefined} />
                      </div>
                    )}
                    {/* Opt-in free scheduling button — only when the expert turned
                        it on (showBookCall). Kept above the plan(s) for a dual
                        subscription so the two Subscribe rows stay together. */}
                    {c.showBookCall && (
                      <button className="btn btn-gh btn-sm" onClick={() => handleBookCall(c)}>
                        Book a Call
                      </button>
                    )}
                    {dualSub ? (
                      // Both plans, stacked: the monthly plan reads as the primary
                      // (larger, bolder price) and the yearly sits just under it in
                      // a smaller type so the card stays compact and uninterrupted.
                      // Each row carries its own Subscribe button and passes the
                      // chosen plan's price + period straight through handleSubscribe.
                      <div className="pp2-plan-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
                        {subPlans.map((pl, idx) => {
                          const external = safeExternalUrl(c.link);
                          const primary = idx === 0;
                          return (
                            <div key={pl.period} className="pp2-plan-row" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div className="pp2-plan-price" style={{
                                fontFamily: 'var(--fu)',
                                fontSize: primary ? '1.3rem' : '0.95rem',
                                fontWeight: primary ? 800 : 700,
                                color: primary ? 'var(--gd)' : 'var(--sl)',
                                fontVariantNumeric: 'tabular-nums',
                                whiteSpace: 'nowrap',
                              }}>
                                <Price amount={pl.price} suffix={pl.period === 'year' ? '/yr' : '/mo'} />
                              </div>
                              <button
                                className={`btn ${primary ? 'btn-gr' : 'btn-gh'} btn-sm`}
                                disabled={checkoutLoading === `sub-${c.title}`}
                                onClick={() => handleSubscribe({ ...c, price: pl.price, billingPeriod: pl.period })}
                                style={external ? { display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' } : { whiteSpace: 'nowrap' }}
                              >
                                {external
                                  ? (<>{pl.period === 'year' ? 'Yearly' : 'Monthly'} <ExternalLink size={14} /></>)
                                  : (pl.period === 'year' ? 'Subscribe yearly' : 'Subscribe monthly')}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="pp2-offer-btns" style={{ display: 'flex', gap: 8 }}>
                        {c.isSubscription ? (
                          <button
                            className="btn btn-gr btn-sm"
                            disabled={checkoutLoading === `sub-${c.title}`}
                            onClick={() => handleSubscribe(c)}
                            style={safeExternalUrl(c.link) ? { display: 'flex', alignItems: 'center', gap: 6 } : undefined}
                          >
                            {safeExternalUrl(c.link)
                              ? (<>Subscribe <ExternalLink size={14} /></>)
                              : checkoutLoading === `sub-${c.title}` ? '...' : 'Subscribe'}
                          </button>
                        ) : (
                          <button
                            className="btn btn-gr btn-sm"
                            disabled={checkoutLoading === `prod-${c.title}`}
                            onClick={() => handleBuyNow(c)}
                          >
                            {checkoutLoading === `prod-${c.title}` ? '...' : 'Buy Now'}
                          </button>
                        )}
                      </div>
                    )}
                    {/* Deliberately quiet, and under the two real buttons: paying
                        in full is still the default and should stay the loudest
                        thing here. This is the line that stops a high price from
                        ending the visit — it only has to be findable, not sold.
                        Rendered only when the plan would genuinely work, so it
                        can never open a modal that refuses to charge. Never shown
                        for a subscription — a recurring plan has no installments. */}
                    {!c.isSubscription && installmentsOffered(normalizeInstallments(c.installments), parsePriceCents(c.price)) && (
                      <button
                        type="button"
                        onClick={() => handlePayInInstallments(c)}
                        disabled={checkoutLoading === `plan-${c.title}`}
                        style={{
                          background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                          fontFamily: 'var(--fb)', fontSize: '0.72rem', fontWeight: 600,
                          color: 'var(--teal)', textDecoration: 'underline', textUnderlineOffset: 2,
                        }}
                      >
                        {checkoutLoading === `plan-${c.title}`
                          ? 'Opening…'
                          : `or pay in ${normalizeInstallments(c.installments).plans.join(' / ')} installments`}
                      </button>
                    )}
                  </div>
                  {renderOfferShare(c.title)}
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Digital Products */}
        {products.length > 0 && activeTabKey === '__products' && (
        <div style={{ marginTop: 28 }}>
          <SectionHeader
            eyebrow="Digital Products"
            title="Templates & guides"
          />
          <div className="grid-3">
            {products.map((p, i) => (
              <div key={p.title} id={`offer-${offerSlug(p.title)}`} className="card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    position: 'relative',
                    aspectRatio: '16/9',
                    background: p.imageUrl ? '#eef1f4' : PRODUCT_GRADIENTS[i % PRODUCT_GRADIENTS.length],
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.title} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <FileText size={30} color="#fff" opacity={0.9} />
                  )}
                  {p.sold && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 10,
                        right: 10,
                        background: 'rgba(255,255,255,0.92)',
                        color: 'var(--gd)',
                        fontSize: '.68rem',
                        fontWeight: 700,
                        padding: '4px 10px',
                        borderRadius: 999,
                      }}
                    >
                      {p.sold} sold
                    </span>
                  )}
                </div>
                <div style={{ padding: '22px 22px 24px', display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
                  <div>
                    <div style={{ fontFamily: 'var(--fu)', fontWeight: 600, color: 'var(--gd)', fontSize: '1rem' }}>{p.title}</div>
                    <div style={{ fontSize: '.86rem', color: 'var(--sl)', marginTop: 6, lineHeight: 1.5 }}>{p.description}</div>
                  </div>
                  <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: 'var(--fu)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--gd)', fontVariantNumeric: 'tabular-nums' }}>
                      <Price amount={p.price} />
                    </span>
                    <button
                      className="btn btn-pr btn-sm"
                      disabled={checkoutLoading === `prod-${p.title}`}
                      onClick={() => handleBuyNow(p)}
                    >
                      {checkoutLoading === `prod-${p.title}` ? '...' : 'Buy Now'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Books — a 4-up responsive grid, shown on the Books tab */}
        {books.length > 0 && activeTabKey === '__books' && (
        <div style={{ marginTop: 28 }}>
          <SectionHeader
            eyebrow="Books"
            title="Published work"
          />
          <div className="grid-4" style={{ gap: 20 }}>
            {books.map((b, i) => (
              <div key={b.title} className="card pp2-book" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  className="pp2-book-cover"
                  onClick={() => handleOpenBook(b)}
                  style={{
                    width: 88,
                    aspectRatio: '2/3',
                    borderRadius: 6,
                    overflow: 'hidden',
                    background: b.coverUrl ? '#eef1f4' : BOOK_GRADIENTS[i % BOOK_GRADIENTS.length],
                    boxShadow: '0 4px 12px rgba(15,23,42,0.18)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    cursor: 'pointer',
                  }}
                >
                  {b.coverUrl ? (
                    <img src={b.coverThumb || b.coverUrl} alt={b.title} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <BookOpen size={22} color="#fff" opacity={0.85} />
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  <div>
                    {/* A link so the book page is reachable by crawling —
                        the same /{handle}/{slug} App.jsx resolves. */}
                    <a
                      href={profilePath(expert) && bookSlugOf(b) ? `${profilePath(expert)}/${bookSlugOf(b)}` : undefined}
                      onClick={spaClick(() => handleOpenBook(b))}
                      className="pp2-book-title"
                      style={{ display: 'block', textDecoration: 'none', fontFamily: 'var(--fu)', fontSize: '1rem', fontWeight: 700, color: 'var(--gd)', lineHeight: 1.3, cursor: 'pointer' }}
                    >
                      {b.title}
                    </a>
                    {b.author && (
                      <div style={{ fontSize: '.78rem', color: 'var(--mu)', marginTop: 3 }}>by {b.author}</div>
                    )}
                  </div>
                  <div className="pp2-book-tag" style={{ fontSize: '.84rem', color: 'var(--sl)', lineHeight: 1.5 }}>{b.tagline}</div>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        background: 'rgba(15,23,42,0.05)',
                        color: 'var(--sl)',
                        fontSize: '.72rem',
                        fontWeight: 600,
                        padding: '4px 11px',
                        borderRadius: 999,
                      }}
                    >
                      {b.format}
                    </span>
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: 6 }}>
                    <div className="pp2-book-price" style={{ fontFamily: 'var(--fu)', fontSize: '1.1rem', fontWeight: 800, color: 'var(--gd)', fontVariantNumeric: 'tabular-nums', marginBottom: 8 }}>
                      <Price amount={b.price} />
                    </div>
                    {(() => {
                      const { buyNow, amazon, custom } = getBookPurchaseFlags(b);
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {buyNow && (
                            <button className="btn btn-pr btn-sm" style={{ width: '100%' }} onClick={() => handleBuyBookNow(b)}>
                              {checkoutLoading === `prod-${b.title}`
                                ? '...'
                                : (getBookFile(b) && isExplicitlyFree(b.price) ? 'Download Free' : 'Buy Now')}
                            </button>
                          )}
                          {amazon && (
                            <button className="btn btn-gh btn-sm" style={{ width: '100%' }} onClick={() => handleBuyBookAmazon(b)}>
                              Buy on Amazon
                            </button>
                          )}
                          {custom && (
                            <button className="btn btn-gh btn-sm" style={{ width: '100%' }} onClick={() => handleBuyBookCustom(b)}>
                              {getBookCustomLabel(b)}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Highlights no longer render as a tab/section here — they appear as
            the "Watch {firstName}" video row near the foot of the page. */}

        {/* Reviews — social proof from clients who've had sessions. Shown only
            when there's at least one, and it's the visible content the
            aggregateRating schema is allowed to describe (see utils/seo.js). */}
        {reviewsLoaded && ratingCount > 0 && (
        <div style={{ marginTop: 56 }} id="reviews">
          <SectionHeader icon={<Star size={18} color="#fff" fill="#fff" />} title="Reviews" />

          <div
            className="card"
            style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '18px 22px', marginBottom: 18, flexWrap: 'wrap' }}
          >
            <div style={{ textAlign: 'center', minWidth: 96 }}>
              <div style={{ fontFamily: 'var(--fu)', fontSize: '2.5rem', fontWeight: 800, color: 'var(--gd)', lineHeight: 1 }}>
                {ratingAvg.toFixed(1)}
              </div>
              <div style={{ marginTop: 6 }}><ReviewStars value={ratingAvg} size={16} /></div>
              <div style={{ fontSize: '.78rem', color: 'var(--mu)', marginTop: 5 }}>
                {ratingCount} review{ratingCount === 1 ? '' : 's'}
              </div>
            </div>
            <div style={{ fontSize: '.92rem', color: 'var(--mu)', flex: 1, minWidth: 180, lineHeight: 1.5 }}>
              What clients say after working with {firstName}.
            </div>
          </div>

          <div className="grid-2" style={{ gap: 16 }}>
            {(showAllReviews ? reviews : reviews.slice(0, 6)).map((r) => (
              <div
                key={r.id}
                className="card"
                style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 9, height: '100%' }}
              >
                <ReviewStars value={r.rating} size={15} />
                {r.text && (
                  <div style={{ fontSize: '.9rem', color: 'var(--gd)', lineHeight: 1.55 }}>
                    {r.text}
                  </div>
                )}
                <div style={{ fontSize: '.8rem', color: 'var(--mu)', marginTop: 'auto', paddingTop: 2 }}>
                  {r.clientName || 'Verified client'}
                  {r.createdAt && fmtReviewDate(r.createdAt) ? ` · ${fmtReviewDate(r.createdAt)}` : ''}
                </div>
              </div>
            ))}
          </div>

          {reviews.length > 6 && (
            <div style={{ textAlign: 'center', marginTop: 18 }}>
              <button
                type="button"
                onClick={() => setShowAllReviews((v) => !v)}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--bd, rgba(0,0,0,0.12))',
                  borderRadius: 10,
                  padding: '9px 18px',
                  fontSize: '.85rem',
                  fontWeight: 600,
                  color: 'var(--gd)',
                  cursor: 'pointer',
                }}
              >
                {showAllReviews ? 'Show fewer' : `Show all ${reviews.length} reviews`}
              </button>
            </div>
          )}
        </div>
        )}

        {sessions.length === 0 && products.length === 0 && books.length === 0 && customOfferings.length === 0 && highlights.length === 0 && (
          <div style={{ marginTop: 56, textAlign: 'center', padding: '48px 24px', color: 'var(--mu)' }}>
            <div style={{ fontSize: '.95rem' }}>{firstName} hasn't published any offerings yet. Check back soon!</div>
          </div>
        )}

        {/* Highlights — shown as a "Watch" video row. The expert's Highlights
            (title + thumbnail + optional link) render as cards: the first is
            the lead, the rest smaller. This replaces the old Highlights tab;
            each card opens the highlight's link in a new tab. */}
        {highlights.length > 0 && (
        <div className="pp2-videos">
          <div className="pp2-videos-head">
            <div>
              <div className="pp2-eyebrow">Highlights</div>
              <div className="pp2-h">{highlights.some((h) => isVideoLink(h.link)) ? `Watch ${firstName}` : `More from ${firstName}`}</div>
            </div>
          </div>
          <div className="pp2-video-grid" data-count={Math.min(highlights.length, 5)}>
            {highlights.map((h, i) => {
              const cls = `pp2-video${i === 0 ? ' is-lead' : ''}`;
              // A YouTube/Vimeo/Loom link or a direct video file plays in the
              // on-site popup; anything else (a TikTok page, a website) opens in
              // a new tab as before.
              const playable = playableVideo(h.link);
              const inner = (
                <>
                  <div
                    className="pp2-video-thumb"
                    style={!h.imageUrl ? { background: PRODUCT_GRADIENTS[i % PRODUCT_GRADIENTS.length] } : undefined}
                  >
                    {h.imageUrl && <img src={h.imageUrl} alt={h.title || ''} loading="lazy" />}
                    {/* Play only where a click plays something; other links get an arrow. */}
                    {isVideoLink(h.link) ? (
                      <span className="pp2-video-play" aria-hidden="true"><Play size={22} fill="#fff" color="#fff" /></span>
                    ) : h.link ? (
                      <span className="pp2-video-go" aria-hidden="true"><ExternalLink size={15} /></span>
                    ) : null}
                  </div>
                  {h.title && <div className="pp2-video-title">{h.title}</div>}
                </>
              );
              if (playable) {
                return (
                  <button
                    key={h.link || h.title || i}
                    type="button"
                    className={cls}
                    onClick={() => setVideoModal({ ...playable, title: h.title || '' })}
                    style={{ cursor: 'pointer', textAlign: 'left', background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit' }}
                  >
                    {inner}
                  </button>
                );
              }
              return h.link ? (
                <a
                  key={h.link || h.title || i}
                  className={cls}
                  href={h.link}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {inner}
                </a>
              ) : (
                <div key={h.title || i} className={cls}>{inner}</div>
              );
            })}
          </div>
        </div>
        )}

      </div>

      {videoModal && (
        <VideoModal
          embedUrl={videoModal.embedUrl}
          src={videoModal.src}
          title={videoModal.title}
          watchUrl={videoModal.watchUrl}
          onClose={() => setVideoModal(null)}
        />
      )}
    </div>
  );
}

/**
 * The Share panel — the link to this profile, and a QR of that same link,
 * side by side with a Copy and a Download.
 *
 * The point of the panel is that for a signed-in affiliate both of those carry
 * THEIR code: `mindgigs.com/manzoorahmed?a=ahmedrauf999` opens Manzoor's profile
 * and credits Ahmed for anyone who signs up off it. See `buildPromoLink` in
 * referralService for why landing on Manzoor's page doesn't overwrite Ahmed —
 * the short version is that the `?a=` code outranks the profile visit at
 * signup, in the form and in AuthContext both.
 *
 * The QR encodes the SAME string the link box shows, `?a=` included. That is
 * the opposite of the expert's own profile QR in the dashboard (see qrCode.js),
 * which deliberately encodes a bare URL because landing on your own profile is
 * itself the attribution. That reasoning inverts the moment the profile isn't
 * yours: a bare code printed on a flyer would credit the expert, not the person
 * who printed it, because nothing else on that page identifies them.
 *
 * Rendered inside the fixed nav, so it rides along when the bar hides on
 * scroll rather than being left floating over the page.
 */
function SharePanel({ link, isPromo, expertName, handle, myCode, notify, onClose }) {
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [qrLoading, setQrLoading] = useState(true);
  const saveRef = useRef(null);

  // Generated on open, not on page load, and behind a dynamic import.
  //
  // The `qrcode` package is ~30kB of the public-profile bundle, on a page whose
  // whole job is loading fast for a stranger who arrived from a search result
  // and has never heard of us. Almost none of them open Share. Importing it
  // here keeps it in its own chunk, fetched on the click.
  useEffect(() => {
    if (!link) return;
    let cancelled = false;
    setQrLoading(true);
    import('../../utils/qrCode')
      .then((mod) => {
        saveRef.current = mod.downloadQRCode;
        return mod.generateBrandedQRCode(link, 260);
      })
      .then((dataUrl) => { if (!cancelled) setQrDataUrl(dataUrl); })
      .catch((err) => { console.error('Share QR failed to load', err); })
      .finally(() => { if (!cancelled) setQrLoading(false); });
    return () => { cancelled = true; };
  }, [link]);

  const copy = () => {
    navigator.clipboard.writeText(link);
    notify(isPromo
      ? 'Promo link copied - anyone who signs up through it is credited to you.'
      : 'Profile link copied!');
  };

  return (
    <div
      role="dialog"
      aria-label="Share this profile"
      style={{
        position: 'absolute', top: 'calc(100% + 12px)', right: 0, zIndex: 60,
        width: 320, maxWidth: 'calc(100vw - 48px)',
        background: '#fff', borderRadius: 14,
        border: '1px solid rgba(15,23,42,0.08)',
        boxShadow: '0 18px 48px rgba(15,23,42,0.28)',
        padding: 18, textAlign: 'left',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontFamily: 'var(--fu)', fontWeight: 700,
            fontSize: '0.92rem', color: 'var(--gd)',
          }}>
            {isPromo ? 'Your promo link' : 'Share this profile'}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--mu)', marginTop: 3, lineHeight: 1.45 }}>
            {isPromo
              ? <>Opens {expertName}'s profile. Anyone who signs up through it is yours for life - you earn 7.5% of everything they buy or sell.</>
              : <>Send anyone straight to {expertName}'s profile.</>}
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--mu)', display: 'flex', padding: 2, flexShrink: 0 }}
        >
          <X size={16} />
        </button>
      </div>

      {/* QR */}
      <div style={{
        width: '100%', aspectRatio: '1 / 1', maxWidth: 200, margin: '0 auto 14px',
        borderRadius: 12, overflow: 'hidden', background: '#fff',
        border: '1px solid rgba(15,23,42,0.07)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {qrLoading ? (
          <span style={{ fontSize: '0.8rem', color: 'var(--mu)' }}>Generating…</span>
        ) : qrDataUrl ? (
          <img src={qrDataUrl} alt={`QR code for ${link}`} loading="lazy" decoding="async"
            style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 8 }} />
        ) : (
          <span style={{ fontSize: '0.8rem', color: 'var(--mu)' }}>QR unavailable</span>
        )}
      </div>

      {/* The link itself, in full. Shown rather than merely copied so it is
          visible that a referral code is riding along on it. */}
      <div style={{
        background: 'rgba(15,23,42,0.03)', padding: '10px 12px', borderRadius: 8,
        border: '1px solid rgba(15,23,42,0.06)', wordBreak: 'break-all',
        fontSize: '0.8rem', color: 'var(--gd)', lineHeight: 1.45, marginBottom: 12,
      }}>
        {link}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-gr btn-sm" onClick={copy}
          style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Copy size={14} /> Copy Link
        </button>
        <button className="btn btn-gh btn-sm" disabled={!qrDataUrl}
          onClick={() => saveRef.current?.(
            qrDataUrl,
            // The filename carries who it promotes AND who gets paid, because
            // an affiliate printing several of these ends up with a folder of
            // otherwise identical PNGs.
            isPromo ? `mindgigs-${handle}-${myCode}.png` : `mindgigs-${handle}.png`,
          )}
          style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Download size={14} /> Download QR
        </button>
      </div>
    </div>
  );
}

import React, { useState, useEffect, useMemo } from 'react';
import { BookOpen, Share2, Globe, Download, ChevronRight, ShieldCheck, Zap, RefreshCw } from 'lucide-react';
import { BookReviews, Stars } from './BookReviews';
import { listBookReviews, summarize } from '../../services/bookReviewService';
import '../../styles/book-page.css';
import { useAuth } from '../../context/AuthContext';
import { savePendingIntent, peekPendingIntent, clearPendingIntent } from '../../services/pendingIntentService';
import { initiateProductPayment, confirmFreeProduct } from '../../services/stripeService';
import { formatOfferPrice, parsePriceCents, parsePriceParts } from '../../utils/price';
import { Price } from '../common/Price';
import { renderFormattedText } from '../../utils/richText';
import { bookSlugOf } from '../../utils/slug';
import { displayFirstName } from '../../utils/names';
import { spaClick, profilePath } from '../../utils/spaLink';
import { getBookPurchaseFlags, getBookCustomLabel, getBookFile, buildBookRef, bookHasDownload } from '../../utils/book';
import { BookDownloadModal } from '../common/BookDownloadModal';
import { OrderSummaryModal } from './PublicProfile';

export function BookDetailPage({ nav, notify, expert, book }) {
  const { currentUser } = useAuth();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [pendingBuy, setPendingBuy] = useState(false);
  const [downloadRef, setDownloadRef] = useState(null);

  // A buy this visitor started before being sent off to sign up. Peeked rather
  // than consumed — StrictMode invokes state initializers twice, and taking it
  // here would leave the second call with nothing to resume.
  //
  // These sit above the `!book` bail-out below because hooks can't run behind a
  // conditional return; the bail-out moved down to just before the JSX for the
  // same reason. Everything between is null-safe.
  const [resumeIntent] = useState(() => peekPendingIntent('book'));
  const [resumeHandled, setResumeHandled] = useState(false);

  const expertId = expert?.id || expert?.uid || '';
  const bookFile = getBookFile(book);
  const bookRef = bookFile ? buildBookRef(expertId, book) : null;

  const goToSignup = () => nav('signup', { role: 'client', expertId: expert?.id || expert?.uid });

  const handleBuyBookAmazon = () => {
    if (!book.link) return;
    window.open(book.link, '_blank', 'noopener,noreferrer');
  };

  const handleBuyBookCustom = () => {
    if (!book.customLink) return;
    window.open(book.customLink, '_blank', 'noopener,noreferrer');
  };

  const handleBuyBookNow = async () => {
    if (!currentUser) {
      // Park the book before handing off to signup, so the trip back lands on
      // this page mid-purchase instead of on a dashboard with nothing to show
      // for the click.
      savePendingIntent({ type: 'book', expertId, expert, book });
      notify(`Create your account to get ${book.title}.`, 'warn');
      goToSignup();
      return;
    }
    const priceStr = String(book.price ?? '').trim();
    if (!priceStr) { notify('Invalid product price.', 'error'); return; }
    const amount = parsePriceCents(book.price);
    if (amount === 0) {
      setCheckoutLoading(true);
      try {
        await confirmFreeProduct(
          expertId,
          book.title,
          currentUser.email,
          book.deliveryLink || null,
          currentUser.uid,
          bookRef
        );
        // A free book is still recorded as a purchase (and still emailed), but
        // nobody wants to go to their inbox for something they just clicked —
        // the PDF is put in front of them right here.
        if (bookRef) setDownloadRef(bookRef);
        else notify('You now have access — check your email for the details.', 'success');
      } catch (err) {
        notify(err.message || 'Failed to complete your free purchase. Please try again.', 'error');
      } finally {
        setCheckoutLoading(false);
      }
      return;
    }
    // Non-free — pause on the Order Summary modal rather than charging immediately.
    setPendingBuy(true);
  };

  const confirmBuyBook = async () => {
    const amount = parsePriceCents(book.price);
    setCheckoutLoading(true);
    try {
      await initiateProductPayment(
        expertId,
        book.title,
        amount,
        currentUser.email,
        book.deliveryLink || null,
        currentUser.uid,
        null,
        bookRef
      );
      // On success, initiateProductPayment redirects the browser away — nothing left to do here.
    } catch (err) {
      notify(err.message || 'Failed to start checkout. Please try again.', 'error');
      setCheckoutLoading(false);
    }
  };

  // The optional website the expert attached to the book. Normalised to an
  // absolute URL so a value typed without a scheme ("example.com") opens the
  // site rather than being treated as a path under mindgigs.com.
  const websiteUrl = (() => {
    const raw = String(book?.websiteUrl || '').trim();
    if (!raw) return null;
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  })();

  const handleVisitWebsite = () => {
    if (!websiteUrl) return;
    window.open(websiteUrl, '_blank', 'noopener,noreferrer');
  };

  const handleShare = () => {
    if (!expert?.handle) { notify('This profile has no public link yet.', 'warn'); return; }
    const url = `https://mindgigs.com/${expert.handle}/${bookSlugOf(book)}`;
    navigator.clipboard.writeText(url);
    notify('Book link copied!');
  };

  /**
   * Picks the parked buy back up on the way in from signup or login.
   *
   * Matched on both the seller and the title: an intent parked on a different
   * book stays parked rather than charging for whichever one this page happens
   * to be showing.
   */
  useEffect(() => {
    if (!book || !resumeIntent || resumeHandled) return;
    if (!currentUser || !expertId) return;
    if (String(resumeIntent.expertId) !== String(expertId)) return;
    if (resumeIntent.book?.title !== book.title) return;

    setResumeHandled(true);
    // Cleared before dispatching, not after: a priced book redirects to Stripe,
    // and an intent left parked would fire again on the next visit.
    clearPendingIntent();
    handleBuyBookNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, resumeIntent, resumeHandled, currentUser, expertId]);


  // Reviews: loaded here (not only in BookReviews) so the rating sits under
  // the title, the way a reader expects to see it before scrolling.
  const [reviews, setReviews] = useState(null);
  const [cover, setCover] = useState('front');
  const [overviewOpen, setOverviewOpen] = useState(false);
  useEffect(() => {
    let live = true;
    setReviews(null);
    setCover('front');
    setOverviewOpen(false);
    if (!book || !expertId) return undefined;
    listBookReviews(expertId, book)
      .then((r) => { if (live) setReviews(r); })
      .catch(() => { if (live) setReviews([]); });
    return () => { live = false; };
  }, [book, expertId]);
  const summary = useMemo(() => summarize(reviews || []), [reviews]);

  // Other listed books by the same author, for the shelf at the bottom.
  const moreBooks = useMemo(
    () => (expert?.booksList || []).filter((b) => b.active !== false && b.title !== book?.title),
    [expert, book]
  );
  const openBook = (b) => {
    nav('book-detail', { book: b, expertId, expert });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!book) return null;

  const { buyNow, amazon, custom } = getBookPurchaseFlags(book);
  // Explicitly free ("0"), not merely unpriced.
  const free = parsePriceParts(book.price).amount === 0;
  const instantFile = bookHasDownload(book);
  const mainLabel = bookFile && free ? 'Download free' : 'Buy now';
  const firstName = displayFirstName(expert?.name, 'the author');
  const shownCover = cover === 'back' && book.backCoverUrl ? book.backCoverUrl : book.coverUrl;
  const longOverview = String(book.overview || '').length > 700;

  return (
    <div className="bk2">
      <OrderSummaryModal
        pendingPurchase={pendingBuy ? { type: 'product', item: book } : null}
        expert={expert}
        showCoupon={false}
        onConfirm={confirmBuyBook}
        onClose={() => setPendingBuy(false)}
        loading={checkoutLoading}
      />
      {downloadRef && (
        <BookDownloadModal
          bookRef={downloadRef}
          title={book.title}
          nav={nav}
          onClose={() => setDownloadRef(null)}
        />
      )}

      <div className="bk2-wrap">
        {/* Breadcrumb + page actions */}
        <div className="bk2-top">
          <nav className="bk2-crumbs" aria-label="Breadcrumb">
            <a href={profilePath(expert)} onClick={spaClick(() => nav('public-profile'))}>{expert?.name || 'Profile'}</a>
            <ChevronRight size={14} />
            <a href={profilePath(expert)} onClick={spaClick(() => nav('public-profile'))}>Books</a>
            <ChevronRight size={14} />
            <span aria-current="page">{book.title}</span>
          </nav>
          <div className="bk2-top-actions">
            {websiteUrl && (
              <button className="bk2-chip" onClick={handleVisitWebsite}><Globe size={14} /> Website</button>
            )}
            <button className="bk2-chip" onClick={handleShare}><Share2 size={14} /> Share</button>
          </div>
        </div>

        {/* Hero: cover | details | buy box */}
        <section className="bk2-hero">
          <div className="bk2-gallery">
            <div className="bk2-stage">
              <div className={`bk2-book${shownCover ? '' : ' is-empty'}`}>
                {shownCover
                  ? <img src={shownCover} alt={`${book.title} ${cover === 'back' ? 'back' : 'front'} cover`} decoding="async" fetchpriority="high" />
                  : <BookOpen size={46} color="#fff" opacity={0.85} />}
              </div>
            </div>
            {book.backCoverUrl && (
              <div className="bk2-thumbs" role="tablist" aria-label="Covers">
                {[['front', book.coverThumb || book.coverUrl, 'Front'], ['back', book.backCoverThumb || book.backCoverUrl, 'Back']].map(([key, url, label]) => (
                  <button key={key} role="tab" aria-selected={cover === key} className={`bk2-thumb${cover === key ? ' is-on' : ''}`} onClick={() => setCover(key)}>
                    {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <BookOpen size={16} />}
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bk2-info">
            <div className="bk2-eyebrow">
              {book.format && <span className="bk2-pill">{book.format}</span>}
              {free && <span className="bk2-pill is-teal">Free</span>}
            </div>
            {/* An <h1>: the book is this page's subject, and /{handle}/{slug}
                is a shareable URL that lands here cold. */}
            <h1 className="bk2-title">{book.title}</h1>
            {book.tagline && <p className="bk2-tagline">{book.tagline}</p>}
            <div className="bk2-byline">
              by{' '}
              {book.author
                ? <span>{book.author}</span>
                : <a href={profilePath(expert)} onClick={spaClick(() => nav('public-profile'))}>{expert?.name}</a>}
            </div>
            <a className="bk2-rating" href="#reviews" onClick={(e) => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' }); }}>
              {summary.count > 0 ? (
                <>
                  <Stars value={summary.average} size={17} />
                  <strong>{summary.average.toFixed(1)}</strong>
                  <span>{summary.count} {summary.count === 1 ? 'review' : 'reviews'} from readers</span>
                </>
              ) : (
                <>
                  <Stars value={0} size={17} />
                  <span>{reviews === null ? 'Loading reviews…' : 'No reviews yet. Be the first reader to review it.'}</span>
                </>
              )}
            </a>

            {(book.overview || book.tagline) && (
              <div className="bk2-overview">
                <div className="bk2-label">About this book</div>
                <div className={`bk2-overview-body${longOverview && !overviewOpen ? ' is-clamped' : ''}`}>
                  {book.overview
                    ? renderFormattedText(book.overview, { fontSize: '1rem', color: 'var(--sl)', lineHeight: 1.75 })
                    : <p>{book.tagline}</p>}
                </div>
                {longOverview && (
                  <button className="bk2-more" onClick={() => setOverviewOpen((v) => !v)}>
                    {overviewOpen ? 'Show less' : 'Read more'}
                  </button>
                )}
              </div>
            )}

            <dl className="bk2-facts">
              <div><dt>Format</dt><dd>{book.format || 'Ebook'}</dd></div>
              <div><dt>Author</dt><dd>{book.author || expert?.name}</dd></div>
              <div><dt>Delivery</dt><dd>{instantFile ? 'Instant download' : (amazon ? 'From Amazon' : 'Online')}</dd></div>
              <div><dt>Sold by</dt><dd>{expert?.name} on mindGigs</dd></div>
            </dl>
          </div>

          <aside className="bk2-buy" aria-label="Get this book">
            <div className="bk2-price">
              {free ? <span>Free</span> : <Price amount={book.price} />}
            </div>
            {free && <div className="bk2-price-note">No payment needed. Sign in and it is yours.</div>}
            <div className="bk2-buy-btns">
              {buyNow && (
                <button className="bk2-btn is-primary" disabled={checkoutLoading} onClick={handleBuyBookNow}>
                  {checkoutLoading ? '…' : (<>{bookFile && free ? <Download size={16} /> : null} {mainLabel}</>)}
                </button>
              )}
              {amazon && <button className="bk2-btn" onClick={handleBuyBookAmazon}>Buy on Amazon</button>}
              {custom && <button className="bk2-btn" onClick={handleBuyBookCustom}>{getBookCustomLabel(book)}</button>}
            </div>
            <ul className="bk2-trust">
              {instantFile && <li><Zap size={15} /> Instant PDF, straight after {free ? 'you sign in' : 'checkout'}</li>}
              <li><RefreshCw size={15} /> Download it again any time from your account</li>
              {!free && <li><ShieldCheck size={15} /> Secure checkout by Stripe</li>}
            </ul>
            <div className="bk2-buy-foot">
              Every review on this page is from a reader who bought or downloaded the book.
            </div>
          </aside>
        </section>

        {/* The author: the thing Amazon can't give you */}
        <section className="bk2-author">
          <div className="bk2-author-photo">
            {expert?.image ? <img src={expert.imageThumb || expert.image} alt={expert?.name} loading="lazy" decoding="async" /> : <span>{(expert?.name || '?').slice(0, 1)}</span>}
          </div>
          <div className="bk2-author-text">
            <div className="bk2-label">About the author</div>
            <div className="bk2-author-name">{expert?.name}</div>
            {expert?.headline && <div className="bk2-author-head">{expert.headline}</div>}
            <p>Questions about the book? {firstName} is on mindGigs: book a one-to-one call and ask the author directly.</p>
          </div>
          <a className="bk2-btn is-primary bk2-author-cta" href={profilePath(expert)} onClick={spaClick(() => nav('public-profile'))}>
            Talk to {firstName}
          </a>
        </section>

        <BookReviews
          nav={nav}
          notify={notify}
          expert={expert}
          expertId={expertId}
          book={book}
          reviews={reviews}
          setReviews={setReviews}
          summary={summary}
          onGetBook={handleBuyBookNow}
          canGetBook={buyNow}
        />

        {moreBooks.length > 0 && (
          <section className="bk2-more-books">
            <div className="bk2-section-head">
              <div className="bk2-label">More from {firstName}</div>
              <h2>Keep reading</h2>
            </div>
            <div className="bk2-shelf">
              {moreBooks.map((b) => (
                <a
                  key={b.title}
                  className="bk2-shelf-item"
                  href={profilePath(expert) && bookSlugOf(b) ? `${profilePath(expert)}/${bookSlugOf(b)}` : undefined}
                  onClick={spaClick(() => openBook(b))}
                >
                  <div className="bk2-shelf-cover">
                    {b.coverUrl ? <img src={b.coverThumb || b.coverUrl} alt={b.title} loading="lazy" /> : <BookOpen size={22} color="#fff" />}
                  </div>
                  <div className="bk2-shelf-title">{b.title}</div>
                  <div className="bk2-shelf-price">{parsePriceParts(b.price).amount === 0 ? 'Free' : <Price amount={b.price} />}</div>
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

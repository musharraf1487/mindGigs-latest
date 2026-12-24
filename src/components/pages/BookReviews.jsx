import React, { useEffect, useMemo, useState } from 'react';
import { Star, BadgeCheck, PenLine, Lock, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  REVIEWS_LOCAL, findReviewablePurchase, localPreviewPurchase, saveBookReview, deleteBookReview,
} from '../../services/bookReviewService';

/** Read-only stars, with partial fill for averages like 4.3. */
export function Stars({ value = 0, size = 16 }) {
  return (
    <span className="bk2-stars" style={{ '--s': `${size}px` }} aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="bk2-star">
            <Star size={size} className="bk2-star-bg" />
            <span className="bk2-star-fg" style={{ width: `${fill * 100}%` }}><Star size={size} /></span>
          </span>
        );
      })}
    </span>
  );
}

function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const words = ['', 'Did not like it', 'It was OK', 'Liked it', 'Really liked it', 'Loved it'];
  const shown = hover || value;
  return (
    <div className="bk2-picker" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          className={n <= shown ? 'is-on' : ''}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
        >
          <Star size={30} />
        </button>
      ))}
      <span className="bk2-picker-word">{words[shown] || 'Tap a star'}</span>
    </div>
  );
}

const fmtDate = (iso) => {
  try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; }
};
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export function BookReviews({ nav, notify, expert, expertId, book, reviews, setReviews, summary, onGetBook, canGetBook }) {
  const { currentUser, userData } = useAuth();
  const [purchase, setPurchase] = useState(undefined); // undefined = checking, null = none
  const [formOpen, setFormOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [headline, setHeadline] = useState('');
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState(0);
  const [sort, setSort] = useState('recent');

  // Is the signed-in visitor a reader of this book?
  useEffect(() => {
    let live = true;
    setPurchase(undefined);
    setFormOpen(false);
    if (!currentUser) { setPurchase(null); return undefined; }
    findReviewablePurchase(currentUser.uid, expertId, book)
      .then((p) => { if (live) setPurchase(p); })
      .catch(() => { if (live) setPurchase(null); });
    return () => { live = false; };
  }, [currentUser, expertId, book]);

  const mine = useMemo(
    () => (purchase && reviews ? reviews.find((r) => r.id === purchase.id) : null),
    [purchase, reviews]
  );

  const openForm = (p = purchase) => {
    if (p && p !== purchase) setPurchase(p);
    const existing = p && reviews ? reviews.find((r) => r.id === p.id) : null;
    setRating(existing?.rating || 0);
    setHeadline(existing?.headline || '');
    setText(existing?.text || '');
    setName(existing?.buyerName || userData?.name || currentUser?.displayName || '');
    setFormOpen(true);
    setTimeout(() => document.getElementById('bk2-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { notify('Choose a star rating first.', 'warn'); return; }
    if (text.trim().length < 20) { notify('Please write at least a sentence or two (20 characters).', 'warn'); return; }
    setSaving(true);
    try {
      const saved = await saveBookReview({
        purchase, expertId, book, user: currentUser, buyerName: name, rating, headline, text, existing: mine,
      });
      setReviews((list) => [saved, ...(list || []).filter((r) => r.id !== saved.id)]);
      setFormOpen(false);
      notify(mine ? 'Your review is updated.' : 'Thank you! Your review is live.', 'success');
    } catch (err) {
      notify(err.message || 'Could not save your review. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!mine) return;
    await deleteBookReview(mine.id);
    setReviews((list) => (list || []).filter((r) => r.id !== mine.id));
    notify('Your review is removed.');
  };

  const shown = useMemo(() => {
    const list = (reviews || []).filter((r) => !filter || Math.round(r.rating) === filter);
    const sorted = [...list];
    if (sort === 'high') sorted.sort((a, b) => b.rating - a.rating || String(b.createdAt).localeCompare(String(a.createdAt)));
    else if (sort === 'low') sorted.sort((a, b) => a.rating - b.rating || String(b.createdAt).localeCompare(String(a.createdAt)));
    // Your own review first, so you can see it landed.
    if (mine) {
      const i = sorted.findIndex((r) => r.id === mine.id);
      if (i > 0) sorted.unshift(sorted.splice(i, 1)[0]);
    }
    return sorted;
  }, [reviews, filter, sort, mine]);

  // What the "write a review" box says, by who is looking.
  let gate;
  if (!currentUser && !purchase?.preview) {
    gate = (
      <>
        <p>Read it? Sign in with the account you used to get the book, then share what you thought.</p>
        <button className="bk2-btn is-primary" onClick={() => nav('login')}>Sign in to review</button>
      </>
    );
  } else if (purchase === undefined) {
    gate = <p className="bk2-muted">Checking your library…</p>;
  } else if (purchase && mine) {
    gate = (
      <>
        <p>Thanks for reviewing this book.</p>
        <div className="bk2-gate-row">
          <button className="bk2-btn" onClick={() => openForm()}><PenLine size={15} /> Edit your review</button>
          <button className="bk2-btn is-quiet" onClick={remove}><Trash2 size={15} /> Remove</button>
        </div>
      </>
    );
  } else if (purchase) {
    gate = (
      <>
        <p>You have this book. How was it? Your review helps other readers decide.</p>
        <button className="bk2-btn is-primary" onClick={() => openForm()}><PenLine size={15} /> Write a review</button>
      </>
    );
  } else {
    gate = (
      <>
        <p className="bk2-lock"><Lock size={15} /> Only readers who bought or downloaded this book can review it.</p>
        {canGetBook && <button className="bk2-btn is-primary" onClick={onGetBook}>Get the book</button>}
      </>
    );
  }

  const hasReviews = summary.count > 0;

  // A book with no reviews yet should not advertise that it has none. Keep the
  // section visible only for someone who can actually post the first review — a
  // verified reader (or the local-preview tester) — and hide it from everyone
  // else. Once a single review lands, the full section shows normally.
  if (!hasReviews && !purchase && !REVIEWS_LOCAL) return null;

  return (
    <section className="bk2-reviews" id="reviews">
      <div className="bk2-section-head">
        <div className="bk2-label">{hasReviews ? 'Reader reviews' : 'Reviews'}</div>
        <h2>{hasReviews ? 'What readers say' : 'Review this book'}</h2>
      </div>

      <div className="bk2-reviews-grid">
        <div className="bk2-reviews-side">
          {hasReviews && (
            <div className="bk2-score">
              <div className="bk2-score-num">{summary.average.toFixed(1)}</div>
              <div>
                <Stars value={summary.average} size={20} />
                <div className="bk2-muted">{summary.count} {summary.count === 1 ? 'verified review' : 'verified reviews'}</div>
              </div>
            </div>
          )}
          {hasReviews && (
            <div className="bk2-histo">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = summary.histogram[n];
                const pct = summary.count ? Math.round((c / summary.count) * 100) : 0;
                return (
                  <button key={n} className={`bk2-histo-row${filter === n ? ' is-on' : ''}`} onClick={() => setFilter(filter === n ? 0 : n)} disabled={!c}>
                    <span>{n} star</span>
                    <span className="bk2-bar"><span style={{ width: `${pct}%` }} /></span>
                    <span className="bk2-histo-pct">{pct}%</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="bk2-gate">
            <div className="bk2-gate-title">Review this book</div>
            {gate}
            {REVIEWS_LOCAL && !purchase && (
              <button className="bk2-preview-btn" onClick={() => openForm(localPreviewPurchase(book))}>
                Local preview: try the form as a reader
              </button>
            )}
          </div>
        </div>

        <div className="bk2-reviews-main">
          {formOpen && purchase && (
            <form id="bk2-form" className="bk2-form" onSubmit={submit}>
              <div className="bk2-form-title">{mine ? 'Edit your review' : `Review “${book.title}”`}</div>
              <StarPicker value={rating} onChange={setRating} />
              <label>
                <span>Headline</span>
                <input value={headline} maxLength={140} onChange={(e) => setHeadline(e.target.value)} placeholder="What's most important to know?" />
              </label>
              <label>
                <span>Your review</span>
                <textarea value={text} maxLength={4000} rows={5} onChange={(e) => setText(e.target.value)} placeholder="What did you like or not? What did it help you do?" />
              </label>
              <label>
                <span>Name shown with your review</span>
                <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sana K." />
              </label>
              <div className="bk2-form-foot">
                <span className="bk2-verified"><BadgeCheck size={15} /> Shown as a verified {purchase.verified === 'purchase' ? 'purchase' : 'download'}</span>
                <div className="bk2-gate-row">
                  <button type="button" className="bk2-btn is-quiet" onClick={() => setFormOpen(false)}>Cancel</button>
                  <button type="submit" className="bk2-btn is-primary" disabled={saving}>{saving ? 'Saving…' : (mine ? 'Save changes' : 'Post review')}</button>
                </div>
              </div>
            </form>
          )}

          {hasReviews && (
            <div className="bk2-list-head">
              <span className="bk2-muted">
                {filter ? `${shown.length} with ${filter} star${filter > 1 ? 's' : ''}` : `${shown.length} ${shown.length === 1 ? 'review' : 'reviews'}`}
                {filter ? <button className="bk2-link" onClick={() => setFilter(0)}>Show all</button> : null}
              </span>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort reviews">
                <option value="recent">Most recent</option>
                <option value="high">Highest rated</option>
                <option value="low">Lowest rated</option>
              </select>
            </div>
          )}

          <ul className="bk2-list">
            {shown.map((r) => (
              <li key={r.id} className={`bk2-review${mine && r.id === mine.id ? ' is-mine' : ''}`}>
                <div className="bk2-review-who">
                  <span className="bk2-avatar">{initials(r.buyerName)}</span>
                  <div>
                    <div className="bk2-review-name">
                      {r.buyerName}
                      {mine && r.id === mine.id && <span className="bk2-tag">You</span>}
                      {r.sample && <span className="bk2-tag is-sample">Sample (local preview)</span>}
                    </div>
                    <div className="bk2-verified"><BadgeCheck size={14} /> Verified {r.verified === 'purchase' ? 'purchase' : 'download'}</div>
                  </div>
                </div>
                <div className="bk2-review-top">
                  <Stars value={Number(r.rating) || 0} size={15} />
                  {r.headline && <strong>{r.headline}</strong>}
                </div>
                <div className="bk2-review-date">Reviewed {fmtDate(r.createdAt)}{r.updatedAt && r.updatedAt !== r.createdAt ? ' · edited' : ''}</div>
                <p className="bk2-review-text">{r.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

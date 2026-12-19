import React from 'react';
import { BookOpen, ArrowRight } from 'lucide-react';
import { Price } from '../common/Price';
import { bookSlugOf } from '../../utils/slug';
import { spaClick, profilePath } from '../../utils/spaLink';
import { parsePriceParts } from '../../utils/price';
import { displayFirstName } from '../../utils/names';

/**
 * The expert's books as part of the profile hero: one featured book (the first
 * in the expert's own order) and a shelf of the rest. Every cover opens the
 * book's own page, /{handle}/{book-slug}.
 *
 * Adopted from the "books prototype" profile restyle (layers 1+2). The reader-
 * review ratings that the prototype showed here are deliberately left out: they
 * belong to the separate reviews system, which is not part of this change.
 */
export function ProfileBookShelf({ expert, books, onOpen, onSeeAll }) {
  if (!books?.length) return null;
  const [lead, ...rest] = books;
  const href = (b) => (profilePath(expert) && bookSlugOf(b) ? `${profilePath(expert)}/${bookSlugOf(b)}` : undefined);
  const priceOf = (b) => (parsePriceParts(b.price).amount === 0 ? 'Free' : <Price amount={b.price} />);
  const firstName = displayFirstName(expert?.name, 'this author');

  return (
    <section className="pp2-shelf" aria-label={`Books by ${expert?.name || 'this author'}`}>
      <div className="pp2-shelf-head">
        <div>
          <div className="pp2-eyebrow">Books</div>
          <div className="pp2-shelf-h">{books.length} {books.length === 1 ? 'book' : 'books'} by {firstName}</div>
        </div>
        {rest.length > 0 && (
          <button type="button" className="pp2-shelf-all" onClick={onSeeAll}>
            See all books <ArrowRight size={15} />
          </button>
        )}
      </div>

      <div className={`pp2-shelf-body${rest.length ? '' : ' is-single'}`}>
        {/* Featured book */}
        <a className="pp2-feature" href={href(lead)} onClick={spaClick(() => onOpen(lead))}>
          <div className="pp2-feature-cover">
            {lead.coverUrl ? <img src={lead.coverThumb || lead.coverUrl} alt={lead.title} loading="lazy" decoding="async" /> : <BookOpen size={34} color="#fff" />}
          </div>
          <div className="pp2-feature-text">
            <span className="pp2-feature-tag">Featured book</span>
            <div className="pp2-feature-title">{lead.title}</div>
            {lead.tagline && <div className="pp2-feature-tagline">{lead.tagline}</div>}
            <div className="pp2-feature-foot">
              <span className="pp2-feature-price">{priceOf(lead)}</span>
              <span className="pp2-feature-cta">View book <ArrowRight size={15} /></span>
            </div>
          </div>
        </a>

        {/* The rest, on a shelf */}
        {rest.length > 0 && (
          <div className="pp2-rack">
            <div className="pp2-rack-row">
              {rest.map((b) => (
                <a key={b.title} className="pp2-rack-item" href={href(b)} onClick={spaClick(() => onOpen(b))} title={b.title}>
                  <div className="pp2-rack-cover">
                    {b.coverUrl ? <img src={b.coverThumb || b.coverUrl} alt={b.title} loading="lazy" /> : <BookOpen size={20} color="#fff" />}
                  </div>
                  <div className="pp2-rack-title">{b.title}</div>
                  <div className="pp2-rack-meta">
                    <span>{priceOf(b)}</span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

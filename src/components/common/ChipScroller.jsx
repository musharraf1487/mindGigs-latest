import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * A single-line, horizontally scrollable row of chips with edge arrows.
 *
 * Replaces `flexWrap: 'wrap'` on the category filter. Wrapping is fine for four
 * chips and falls apart at fourteen: on a phone the row became five ragged
 * centred lines that pushed the actual results below the fold, and on a laptop
 * it was a block of text where the eye expects a control.
 *
 * What it does NOT do is hide anything. The arrows and the edge fade exist to
 * say "there is more to the right" — the failure mode of a scroller with no
 * affordance is that people don't know the rest is there, which is worse than
 * the mess it replaced.
 *
 * Children are chips. Mark the selected one `data-active="true"` and it will be
 * scrolled into view on mount, which is what makes a deep link to
 * /experts/{some-slug} land with its own filter visible rather than off-screen.
 */

/** A page of scrolling, not the whole width — keeping a chip or two visible
 *  preserves the sense of place that a full-width jump destroys. */
const SCROLL_FRACTION = 0.8;

/** Sub-pixel layout leaves scrollLeft a hair short of the true maximum on
 *  fractional-DPI and zoomed displays. Without the slack the right arrow never
 *  goes away and clicking it does nothing. */
const EDGE_SLACK = 2;

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function ChipScroller({ children, label = 'Categories' }) {
  const trackRef = useRef(null);
  const [edges, setEdges] = useState({ overflowing: false, left: false, right: false });

  const glide = useCallback((left) => {
    trackRef.current?.scrollTo({
      left,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, []);

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const overflowing = max > EDGE_SLACK;
    setEdges({
      overflowing,
      left: overflowing && el.scrollLeft > EDGE_SLACK,
      right: overflowing && el.scrollLeft < max - EDGE_SLACK,
    });
  }, []);

  // Layout effects throughout, not plain effects: measuring after paint shows
  // one frame with the arrows in the wrong state, which reads as a flicker.
  //
  // The observer is set up once. Keying it on `children` as well meant tearing
  // it down and rebuilding it on every scroll frame.
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // Re-measure when the chips themselves change — a category filtered out of
  // the roster changes scrollWidth without changing the container's size, so
  // the ResizeObserver never hears about it.
  useLayoutEffect(measure, [measure, children]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    let frame = 0;
    const onScroll = () => {
      // Scroll fires far faster than paint; coalescing to a frame keeps a
      // flung touch-scroll from queueing hundreds of setStates.
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; measure(); });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [measure]);

  // Bring the selected chip into view. Done with scrollTo rather than
  // scrollIntoView because the latter also scrolls every ancestor, and on a
  // deep link that yanks the whole page down to the filter bar.
  const lastActiveRef = useRef(null);
  useEffect(() => {
    const el = trackRef.current;
    const active = el?.querySelector('[data-active="true"]');
    if (!el || !active) return;
    // Only on a CHANGE of selection. React keeps the same DOM node for a given
    // chip across re-renders, so identity is the test — without it this fires
    // on every scroll frame and drags the row back to wherever the selected
    // chip happens to be, which makes the track feel broken.
    if (lastActiveRef.current === active) return;
    lastActiveRef.current = active;
    const start = active.offsetLeft;
    const end = start + active.offsetWidth;
    // The 20px keeps the chip clear of the edge fade, where it would be
    // half-transparent and read as cut off rather than selected.
    if (start < el.scrollLeft) glide(start - 20);
    else if (end > el.scrollLeft + el.clientWidth) glide(end - el.clientWidth + 20);
  }, [children, glide]);

  const nudge = (direction) => {
    const el = trackRef.current;
    if (!el) return;
    glide(el.scrollLeft + direction * el.clientWidth * SCROLL_FRACTION);
  };

  const fade = edges.left && edges.right ? 'fade-both'
    : edges.right ? 'fade-right'
      : edges.left ? 'fade-left' : '';

  return (
    <div className="chip-scroller">
      <button
        type="button"
        className="chip-scroller-arrow is-left"
        // Hidden rather than unmounted: removing it re-flows the row and the
        // chips jump sideways under the pointer mid-scroll.
        hidden={!edges.left}
        aria-label={`Scroll ${label.toLowerCase()} left`}
        onClick={() => nudge(-1)}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      </button>

      <div
        ref={trackRef}
        className={`chip-scroller-track ${fade} ${edges.overflowing ? '' : 'is-centered'}`}
        role="group"
        aria-label={label}
      >
        {children}
      </div>

      <button
        type="button"
        className="chip-scroller-arrow is-right"
        hidden={!edges.right}
        aria-label={`Scroll ${label.toLowerCase()} right`}
        onClick={() => nudge(1)}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
      </button>
    </div>
  );
}

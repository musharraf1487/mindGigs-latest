import React, { useRef, useCallback, useLayoutEffect, useEffect } from 'react';

/**
 * A textarea that grows to fit what's in it.
 *
 * Drop-in for `<textarea>`: same props, same className conventions. The height
 * is measured from the content on every change, so the field never scrolls
 * internally and never hides text behind a fixed window — which matters most in
 * the places these are used, where the box already sits inside a scrolling
 * modal and an inner scrollbar means two nested scroll regions fighting each
 * other over the same wheel gesture.
 *
 * Manual drag-resize is switched off deliberately: a handle that fights an
 * auto-computed height is a control that appears not to work.
 */
export function AutoTextarea({ value, style, minHeight, ...rest }) {
  const ref = useRef(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    // Collapse first, then measure: without this the box can only ever grow,
    // because scrollHeight of an over-tall element is its current height.
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  // Layout effect, not effect: resizing after paint shows one frame at the old
  // height, which reads as a flicker while typing.
  useLayoutEffect(resize, [value, resize]);

  // A narrower window rewraps the text and changes how tall it needs to be.
  useEffect(() => {
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [resize]);

  return (
    <textarea
      ref={ref}
      value={value}
      {...rest}
      style={{
        minHeight,
        ...style,
        overflowY: 'hidden',
        resize: 'none',
      }}
    />
  );
}

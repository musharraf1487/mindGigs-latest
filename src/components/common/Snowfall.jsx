import React, { useRef, useEffect } from 'react';

/**
 * Snowfall — a canvas particle field, used as a page background.
 *
 * Ported from the Originkit/Framer `custom-style-2` preset. Framer-only pieces
 * are gone (the TypeScript prop types, the `@framerIntrinsic*` annotations, the
 * preset-props indirection); the defaults below are that preset's baked-in
 * values, so it renders as configured with no props.
 *
 * Two things were added, because this runs on a public marketing page rather
 * than on a design canvas:
 *
 *   • prefers-reduced-motion draws ONE frame and stops. A permanently animating
 *     background is exactly what that setting exists to switch off, and the
 *     field still reads as intentional when it's static.
 *   • The loop stops while the tab is hidden. requestAnimationFrame is already
 *     throttled in a background tab, but a field of particles has no business
 *     holding a frame callback open on a tab nobody is looking at.
 *
 * `aria-hidden` + `pointer-events: none`: it is decoration, it must never take a
 * click meant for the content above it, and it has nothing to announce.
 */

/* The `custom-style-2` preset: a slower, smaller, fainter field than the first
   pass. `count` is not in that preset, so it falls back to the component's own
   default of 160 — roughly a third of the previous density.

   sizeMin > sizeMax is intentional and comes from the preset as written; the
   effect normalises the pair with Math.min/max below, so it reads as 0.5–1.5. */
const DEFAULTS = {
  count: 160,
  speedMin: 0.1,
  speedMax: 0.5,
  wind: 0,
  windVariation: 0.8,
  sizeMin: 1.5,
  sizeMax: 0.5,
  opacityMin: 34,
  opacityMax: 43,
  direction: 'down',
  color: '#19B5A6',
};

export function Snowfall(props) {
  const {
    count, speedMin, speedMax, wind, windVariation,
    sizeMin, sizeMax, opacityMin, opacityMax, direction, color, style,
  } = { ...DEFAULTS, ...props };

  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  // Read live by the loop so a colour/wind tweak doesn't re-scatter the field.
  const cfg = useRef({ color, wind, windVariation });
  cfg.current = { color, wind, windVariation };

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const cv = canvasRef.current;
    const box = containerRef.current;
    if (!cv || !box) return undefined;
    const g = cv.getContext('2d');
    if (!g) return undefined;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    let raf = 0;
    let W = 0;
    let H = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let flakes = [];
    const rand = (a, b) => a + Math.random() * (b - a);
    const dirSign = direction === 'up' ? -1 : 1;
    const sLo = Math.min(speedMin, speedMax);
    const sHi = Math.max(speedMin, speedMax);
    const rLo = Math.min(sizeMin, sizeMax);
    const rHi = Math.max(sizeMin, sizeMax);
    const oLo = Math.min(opacityMin, opacityMax) / 100;
    const oHi = Math.max(opacityMin, opacityMax) / 100;

    function build(entry) {
      // contentRect first, then the layout box, then getBoundingClientRect —
      // the last can read 0 during setup, which collapses the field into the
      // top-left corner instead of filling the frame.
      const cr = entry?.contentRect;
      const rw = cr?.width || box.clientWidth || box.getBoundingClientRect().width;
      const rh = cr?.height || box.clientHeight || box.getBoundingClientRect().height;
      W = Math.max(1, Math.floor(rw) || 1);
      H = Math.max(1, Math.floor(rh) || 1);
      cv.width = Math.floor(W * dpr);
      cv.height = Math.floor(H * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(0, Math.round(count));
      flakes = new Array(n);
      for (let i = 0; i < n; i += 1) {
        flakes[i] = {
          x: Math.random() * W,
          y: Math.random() * H,
          r: rand(rLo, rHi),
          vy: rand(sLo, sHi),
          vx: rand(-1, 1),
          phase: Math.random() * Math.PI * 2,
          sway: rand(0.2, 0.9),
          alpha: rand(oLo, oHi),
        };
      }
    }

    function draw() {
      g.clearRect(0, 0, W, H);
      g.fillStyle = cfg.current.color;
      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        g.globalAlpha = f.alpha;
        g.beginPath();
        g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    function loop(t) {
      const { wind: wBase, windVariation: wVar } = cfg.current;
      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.y += f.vy * dirSign;
        f.x += wBase + f.vx * wVar + Math.sin(t * 0.0012 + f.phase) * f.sway;
        if (dirSign > 0 && f.y - f.r > H) {
          f.y = -f.r;
          f.x = Math.random() * W;
        } else if (dirSign < 0 && f.y + f.r < 0) {
          f.y = H + f.r;
          f.x = Math.random() * W;
        }
        if (f.x < -f.r) f.x = W + f.r;
        else if (f.x > W + f.r) f.x = -f.r;
      }
      draw();
      raf = requestAnimationFrame(loop);
    }

    build();
    draw();

    const start = () => {
      if (reduceMotion || raf) return;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    start();
    document.addEventListener('visibilitychange', onVisibility);

    const ro = new ResizeObserver((entries) => {
      build(entries[0]);
      draw();
    });
    ro.observe(box);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
    };
  }, [count, speedMin, speedMax, sizeMin, sizeMax, opacityMin, opacityMax, direction]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{
        ...style,
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: 'transparent',
        pointerEvents: 'none',
      }}
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, display: 'block' }} />
    </div>
  );
}

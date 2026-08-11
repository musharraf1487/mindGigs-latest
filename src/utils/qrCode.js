/**
 * qrCode.js
 * QR codes for an expert's public profile URL and for individual book pages.
 *
 * Encodes the bare vanity URL (mindgigs.com/{handle}) with NO ?ref= parameter:
 * loading the profile is itself what sets the referral (see PublicProfile's
 * onSnapshot tracker), so a scanned code attributes the visitor without the
 * URL having to carry anything. That also keeps the printed link short, which
 * keeps the QR's module count — and so its scannability at business-card size
 * — low.
 *
 * Rendered through the bundled `qrcode` package rather than a CDN script. This
 * runs inside the signed-in dashboard, where an externally-hosted script would
 * execute same-origin alongside the user's Firebase session and payout
 * controls; bundling keeps that surface closed and means QR generation works
 * offline and behind a strict CSP.
 */

import QRCode from 'qrcode';

/**
 * Renders `url` to a PNG data URL with the mindGigs "MG" wordmark punched into
 * the middle, so a printed code is recognisably ours on a card, a back cover or
 * a flyer. The payload is a PNG rather than an SVG because every consumer
 * (<img>, <a download>, the print window) wants a raster it can take as-is.
 *
 * Two things make the centre mark safe to add rather than a way to break the
 * scan: error correction is raised to H (~30% of the code recoverable), and the
 * mark covers 26% of the width — under 7% of the code's area, well inside what
 * H can reconstruct. Lowering the level or growing the badge trades directly
 * against scannability, so they move together or not at all.
 *
 * Resolves null when the code itself can't be generated — every caller treats
 * a null as "QR unavailable" rather than breaking the page around it. A failure
 * to stamp the mark is different: that resolves the plain code, so the caller
 * still has something to print.
 */
export function generateBrandedQRCode(url, size = 320) {
  if (!url) return Promise.resolve(null);
  return QRCode.toDataURL(url, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#0F172A', light: '#ffffff' },
  })
    .then((dataUrl) => stampBrandMark(dataUrl, size))
    .catch((e) => {
      console.error('QR generation failed:', e);
      return null;
    });
}

// Draws the QR onto a canvas and stamps the MG badge over the centre.
// Waits on document.fonts before measuring: the badge centres the two glyphs
// off their measured widths, and measuring before Inter loads centres them off
// the fallback's metrics — the letters then sit visibly off-centre once Inter
// swaps in.
function stampBrandMark(dataUrl, size) {
  const fontsReady = (typeof document !== 'undefined' && document.fonts?.ready)
    ? document.fonts.ready.catch(() => {})
    : Promise.resolve();

  return fontsReady.then(() => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(dataUrl); return; }
        ctx.drawImage(img, 0, 0, size, size);

        const badge = Math.round(size * 0.26);
        const x = Math.round((size - badge) / 2);
        const y = x;
        const radius = badge * 0.24;

        // Opaque white plate — the modules underneath have to be hidden
        // outright, not tinted, or the scanner reads noise instead of a quiet
        // region it can correct away.
        ctx.fillStyle = '#ffffff';
        traceRoundedRect(ctx, x, y, badge, badge, radius);
        ctx.fill();
        ctx.strokeStyle = 'rgba(15,23,42,0.10)';
        ctx.lineWidth = Math.max(1, size * 0.004);
        traceRoundedRect(ctx, x, y, badge, badge, radius);
        ctx.stroke();

        // "MG" in the wordmark's two tones — dark M, teal G — matching
        // mind<G>igs in the site header.
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.font = `800 ${Math.round(badge * 0.44)}px 'Inter', ui-sans-serif, system-ui, sans-serif`;
        const wM = ctx.measureText('M').width;
        const wG = ctx.measureText('G').width;
        const left = size / 2 - (wM + wG) / 2;
        ctx.fillStyle = '#0F172A';
        ctx.fillText('M', left, size / 2);
        ctx.fillStyle = '#19b5a6';
        ctx.fillText('G', left + wM, size / 2);

        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        console.error('QR brand mark failed:', e);
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  }));
}

// ctx.roundRect is unavailable on older Safari, where it throws mid-draw and
// would leave a half-stamped code behind.
function traceRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function downloadQRCode(dataUrl, filename) {
  if (!dataUrl) return;
  const link = document.createElement('a');
  link.download = filename || 'mindgigs-qr.png';
  link.href = dataUrl;
  link.click();
}

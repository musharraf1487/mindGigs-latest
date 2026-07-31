/**
 * qrCode.js
 * QR codes for an expert's public profile URL.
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
 * Renders `url` to a PNG data URL. Resolves null on failure — every caller
 * treats a null as "QR unavailable" rather than breaking the page around it.
 *
 * Named ...SVG for the call sites; the payload is a PNG data URL because both
 * consumers (download, print) want a raster image they can hand to an <img>,
 * an <a download>, and a print dialog without further conversion.
 */
export function generateQRCodeSVG(url, size = 200) {
  if (!url) return Promise.resolve(null);
  return QRCode.toDataURL(url, {
    width: size,
    margin: 2,
    // Error correction M — recovers ~15% of a damaged/obscured code, which is
    // the usual pick for print. Higher levels add modules and shrink each one.
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#ffffff' },
  }).catch((e) => {
    console.error('QR generation failed:', e);
    return null;
  });
}

export function downloadQRCode(dataUrl, filename) {
  if (!dataUrl) return;
  const link = document.createElement('a');
  link.download = filename || 'mindgigs-qr.png';
  link.href = dataUrl;
  link.click();
}

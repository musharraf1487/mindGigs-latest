import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Copy, Download, Printer, X, Megaphone } from 'lucide-react';
import { db } from '../../../config/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { buildPromoLink } from '../../../services/referralService';
import { generateBrandedQRCode, downloadQRCode } from '../../../utils/qrCode';

/**
 * PromoLinkBuilder
 * "Promote anyone" — pick any expert on the platform and get a link, and a QR,
 * that opens THEIR profile while crediting YOU for whoever signs up off it.
 *
 *     https://www.mindgigs.com/manzoorahmed?a=amiranzur
 *
 * The affiliate link an expert already has only works for their own profile,
 * which is the wrong shape for the actual pitch: an affiliate's best material
 * is usually somebody else's profile — a name their audience will recognise —
 * not their own. This turns "share my link" into "share the link to the person
 * I'm actually recommending."
 *
 * Why it credits the sharer and not the expert whose page it opens: see the
 * precedence note on `buildPromoLink` in referralService. Short version — the
 * `?a=` code outranks the profile visit at signup, in the form and in
 * AuthContext both, so landing on Manzoor's page does not overwrite Amir.
 *
 * The QR carries the `?a=` param, unlike the expert's own profile QR (see
 * qrCode.js, which deliberately encodes a bare URL). A bare code here would
 * scan straight into the target's profile and credit the target, which is the
 * whole thing this component exists to avoid — a printed promo code has to
 * carry the affiliate with it because nothing else on that page identifies them.
 */
export function PromoLinkBuilder({ myCode, myUid, notify }) {
  const [experts, setExperts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const searchRef = useRef(null);

  // One read, not a live subscription: this is a picker over a slow-moving list
  // and the screen it sits on already holds four commission listeners. An
  // expert who publishes while the page is open shows up on the next visit.
  useEffect(() => {
    let cancelled = false;
    getDocs(query(collection(db, 'users'), where('isExpert', '==', true)))
      .then((snap) => {
        if (cancelled) return;
        const rows = snap.docs
          .map((d) => ({
            id: d.id,
            handle: d.data()?.handle || null,
            name: d.data()?.name || '',
            image: d.data()?.image || null,
            profileActive: d.data()?.profileActive,
          }))
          // Same visibility rule the public directory uses: an admin-hidden
          // profile must not be promotable, or an affiliate would print a QR
          // that lands on a dead page. A handle is required because it IS the
          // URL — an expert who never picked one has nothing to link to.
          .filter((e) => e.handle && e.profileActive !== false && e.id !== myUid)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setExperts(rows);
      })
      .catch((err) => {
        console.error('PromoLinkBuilder: failed to load experts', err);
        if (!cancelled) setFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [myUid]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return experts
      .filter((e) => e.name.toLowerCase().includes(q) || e.handle.toLowerCase().includes(q))
      .slice(0, 6);
  }, [experts, search]);

  const promoLink = selected ? buildPromoLink(selected.handle, myCode) : null;

  // Regenerated per selection. Keyed on the link rather than the handle so a
  // code that arrives late (a freshly minted account) still redraws the QR
  // instead of leaving one that encodes a null param.
  useEffect(() => {
    if (!promoLink) { setQrDataUrl(null); setQrLoading(false); return; }
    let cancelled = false;
    setQrLoading(true);
    generateBrandedQRCode(promoLink, 280)
      .then((dataUrl) => { if (!cancelled) setQrDataUrl(dataUrl); })
      .finally(() => { if (!cancelled) setQrLoading(false); });
    return () => { cancelled = true; };
  }, [promoLink]);

  const copyLink = () => {
    if (!promoLink) return;
    navigator.clipboard.writeText(promoLink);
    notify?.(`Promo link for ${selected.name || selected.handle} copied.`, 'success');
  };

  // Mirrors Affiliate's own print window, including the popup-blocker guard and
  // the wait-for-decode before print() — printing a data URL that hasn't
  // painted yet gives a blank sheet.
  const printQR = () => {
    if (!qrDataUrl) return;
    const w = window.open('', '_blank');
    if (!w) {
      notify?.('Your browser blocked the print window — allow popups for mindgigs.com and try again.', 'warn');
      return;
    }
    w.document.write(`
      <html>
      <head><title>mindGigs QR — ${selected.handle}</title></head>
      <body style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fff;">
        <div style="text-align:center;">
          <img src="${qrDataUrl}" style="width:300px;height:300px;" />
          <p style="font-family:sans-serif;font-size:14px;color:#64748B;margin-top:16px;">
            mindgigs.com/${selected.handle}
          </p>
        </div>
      </body></html>
    `);
    w.document.close();
    const img = w.document.querySelector('img');
    if (img && !img.complete) {
      img.onload = () => w.print();
      img.onerror = () => w.print();
    } else {
      w.print();
    }
  };

  const pick = (e) => {
    setSelected(e);
    setSearch('');
    searchRef.current?.blur();
  };

  // No code means no link worth building — the field would render `?a=null`.
  // Every account gets one minted at signup, so this is the brand-new-account
  // window rather than a state anyone sits in.
  if (!myCode) return null;

  return (
    <div className="card" style={{ marginBottom: 28, padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Megaphone size={16} color="var(--teal)" />
        <span style={{ fontFamily: 'var(--fu)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gd)' }}>
          Promote Another Expert
        </span>
      </div>
      <p style={{ fontSize: '0.82rem', color: 'var(--sl)', lineHeight: 1.55, marginBottom: 18 }}>
        Recommending someone specific? Build a link that opens <strong>their</strong> profile
        and still credits <strong>you</strong>. Anyone who signs up through it is yours for
        life — you earn 7.5% of everything they buy or sell, the same as your own link.
      </p>

      {/* Search */}
      <div style={{ position: 'relative', marginBottom: selected ? 18 : 0 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          background: '#fff', padding: '11px 14px', borderRadius: 8,
          border: '1px solid rgba(0,0,0,0.08)',
        }}>
          <Search size={15} color="var(--mu)" style={{ flexShrink: 0 }} />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={loading ? 'Loading experts…' : 'Search experts by name or username'}
            disabled={loading || failed}
            style={{
              flex: 1, border: 'none', outline: 'none', background: 'transparent',
              fontSize: '0.9rem', color: 'var(--gd)', minWidth: 0,
            }}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              aria-label="Clear search"
              style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--mu)', display: 'flex', padding: 0 }}
            >
              <X size={15} />
            </button>
          )}
        </div>

        {failed && (
          <div style={{ fontSize: '0.78rem', color: 'var(--mu)', marginTop: 10 }}>
            Couldn't load the expert list. Refresh the page to try again.
          </div>
        )}

        {/* Results */}
        {!!search.trim() && !loading && (
          <div style={{
            position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20,
            marginTop: 6, background: '#fff', borderRadius: 10,
            border: '1px solid rgba(0,0,0,0.08)',
            boxShadow: '0 10px 30px rgba(15,23,42,0.12)',
            overflow: 'hidden',
          }}>
            {matches.length === 0 ? (
              <div style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--mu)' }}>
                No expert matches "{search.trim()}".
              </div>
            ) : matches.map((e) => (
              <button
                key={e.id}
                onClick={() => pick(e)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                  padding: '10px 14px', border: 'none', background: 'none',
                  cursor: 'pointer', textAlign: 'left',
                }}
              >
                <Avatar expert={e} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', color: 'var(--gd)' }}>
                    {e.name || e.handle}
                  </span>
                  <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--mu)' }}>
                    mindgigs.com/{e.handle}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* The built link + its QR */}
      {selected && (
        <div style={{
          display: 'flex', gap: 22, alignItems: 'flex-start', flexWrap: 'wrap',
          padding: 18, borderRadius: 12,
          background: 'linear-gradient(135deg, rgba(26,184,160,0.07), rgba(84,119,146,0.04))',
          border: '1.5px solid rgba(26,184,160,0.18)',
        }}>
          <div style={{
            width: 150, height: 150, flexShrink: 0,
            borderRadius: 12, overflow: 'hidden', background: '#fff',
            border: '1px solid rgba(0,0,0,0.06)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {qrLoading ? (
              <span style={{ fontSize: '0.8rem', color: 'var(--mu)' }}>Generating…</span>
            ) : qrDataUrl ? (
              <img src={qrDataUrl} alt={`Promo QR for ${selected.name || selected.handle}`}
                style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 8 }} />
            ) : (
              <span style={{ fontSize: '0.8rem', color: 'var(--mu)' }}>QR unavailable</span>
            )}
          </div>

          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Avatar expert={selected} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: '0.9rem', color: 'var(--gd)' }}>
                  Promoting {selected.name || selected.handle}
                </span>
                <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--mu)' }}>
                  Credited to your code · {myCode}
                </span>
              </span>
              <button
                onClick={() => setSelected(null)}
                aria-label="Clear selection"
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--mu)', display: 'flex', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{
              background: '#fff', padding: '11px 14px', borderRadius: 8,
              border: '1px solid rgba(0,0,0,0.06)', wordBreak: 'break-all',
              fontSize: '0.88rem', color: 'var(--gd)', marginBottom: 12,
            }}>
              {promoLink}
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-gr btn-sm" onClick={copyLink}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Copy size={14} /> Copy Link
              </button>
              <button className="btn btn-gh btn-sm" disabled={!qrDataUrl}
                onClick={() => downloadQRCode(qrDataUrl, `mindgigs-${selected.handle}-${myCode}.png`)}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Download size={14} /> Download QR
              </button>
              <button className="btn btn-gh btn-sm" disabled={!qrDataUrl} onClick={printQR}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Printer size={14} /> Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Photo when there is one, a coloured initial when there isn't — the same
// fallback the experts directory draws, so a picker row and a directory card
// show the same person the same way.
function Avatar({ expert }) {
  const base = {
    width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
    overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
  };
  if (expert.image) {
    return (
      <span style={base}>
        <img src={expert.image} alt={expert.name || expert.handle}
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
      </span>
    );
  }
  const label = (expert.name || expert.handle || 'E').charAt(0).toUpperCase();
  return (
    <span style={{
      ...base,
      background: `hsl(${((expert.name?.charCodeAt(0) || 65) * 67 + 160) % 360}, 40%, 38%)`,
      color: '#fff', fontWeight: 700, fontSize: '0.85rem',
    }}>
      {label}
    </span>
  );
}

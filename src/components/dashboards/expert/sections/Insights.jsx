import React, { useState, useEffect, useMemo } from 'react';
import { Eye, Download, TrendingUp, BookOpen } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { getExpertStats } from '../../../../services/analyticsService';
import { bookSlugOf } from '../../../../utils/slug';

const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

const SERIES = {
  views: { key: 'views', label: 'Profile views', color: 'var(--teal)', Icon: Eye },
  downloads: { key: 'downloads', label: 'Book downloads', color: 'var(--gold)', Icon: Download },
};

/** "2026-12-26" -> "26 Dec", parsed as UTC so the label matches the bucket's day. */
function shortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/**
 * A dependency-free bar chart. One series at a time (toggled above it), drawn in
 * a responsive SVG with a viewBox so it scales to any width. Each bar carries a
 * <title> for hover, and the whole chart an aria-label summary for screen
 * readers — the day-by-day "progress" an expert opens the dashboard to see.
 */
function BarChart({ data, series }) {
  const W = 720, H = 220, padL = 36, padR = 12, padT = 12, padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = data.length;
  const max = Math.max(1, ...data.map((d) => d[series.key]));
  const gap = n > 45 ? 1 : 3;
  const bw = Math.max(1, plotW / n - gap);
  const total = data.reduce((s, d) => s + d[series.key], 0);

  // Up to ~6 x-axis labels, evenly spaced, so a 90-day range doesn't smear.
  const labelStep = Math.max(1, Math.ceil(n / 6));

  // A couple of horizontal gridlines with value labels on the left.
  const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label={`${series.label} per day: ${total} in total over the last ${n} days, peak ${max} in a day.`}
      style={{ display: 'block' }}
    >
      {ticks.map((t, i) => {
        const y = padT + plotH - (t / max) * plotH;
        return (
          <g key={i}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--card-border)" strokeWidth="1" />
            <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--mu)">{t}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const v = d[series.key];
        const h = (v / max) * plotH;
        const x = padL + i * (plotW / n) + gap / 2;
        const y = padT + plotH - h;
        return (
          <g key={d.date}>
            <rect x={x} y={y} width={bw} height={Math.max(0, h)} rx={bw > 4 ? 2 : 0} fill={series.color} opacity={v ? 0.95 : 0.25}>
              <title>{`${shortDate(d.date)}: ${v} ${series.label.toLowerCase()}`}</title>
            </rect>
            {i % labelStep === 0 && (
              <text x={x + bw / 2} y={H - 10} textAnchor="middle" fontSize="10" fill="var(--mu)">{shortDate(d.date)}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function StatCard({ Icon, label, value, sub, color }) {
  return (
    <div className="stat-card" style={{ padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--mu)', marginBottom: '12px' }}>
        <Icon size={18} style={{ color }} />
        <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{label}</span>
      </div>
      <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--gd)', lineHeight: 1 }}>
        {value.toLocaleString()}
      </div>
      {sub && <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: '8px' }}>{sub}</div>}
    </div>
  );
}

// Self-tracked analytics — profile views and book downloads, counted by the
// platform's own Cloud Functions (no Google Analytics). See analyticsService
// and functions/index.js (trackProfileView, getBookDownload).
export function Insights({ user, notify }) {
  const { currentUser } = useAuth();
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('views');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) { setLoading(false); return; }
    setLoading(true);
    getExpertStats(currentUser.uid, days)
      .then(setStats)
      .catch((e) => { console.error(e); notify?.('Could not load your insights', 'warn'); })
      .finally(() => setLoading(false));
  }, [currentUser, days]);

  // Map each book's slug back to its title for the per-book breakdown. The
  // counter keys on slug (stable), the dashboard shows the title (readable).
  const bookTitleBySlug = useMemo(() => {
    const map = {};
    for (const b of (user?.booksList || [])) {
      const slug = bookSlugOf(b);
      if (slug) map[slug] = b.title || slug;
    }
    return map;
  }, [user?.booksList]);

  if (loading) {
    return (
      <div className="grid-3" style={{ gap: '24px' }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="stat-card" style={{ padding: '24px', height: '120px', opacity: 0.5 }} />
        ))}
      </div>
    );
  }

  const daily = stats?.daily || [];
  const totals = stats?.totals || { views: 0, downloads: 0, downloadsByBook: {} };
  const windowViews = daily.reduce((s, d) => s + d.views, 0);
  const windowDownloads = daily.reduce((s, d) => s + d.downloads, 0);
  const busiest = daily.reduce((best, d) => (d.views > (best?.views ?? -1) ? d : best), null);

  const perBook = Object.entries(totals.downloadsByBook || {})
    .map(([slug, count]) => ({ slug, title: bookTitleBySlug[slug] || slug, count: Number(count) || 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);

  const neverAny = totals.views === 0 && totals.downloads === 0;
  const activeSeries = SERIES[metric];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: 'var(--gd)' }}>Insights</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--mu)', fontSize: '0.9rem' }}>
            How your profile is doing - updated live, no tracking cookies.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {RANGES.map((r) => (
            <button
              key={r.days}
              className={`btn btn-sm ${days === r.days ? 'btn-gr' : 'btn-gh'}`}
              onClick={() => setDays(r.days)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-3" style={{ gap: '24px', marginBottom: '32px' }}>
        <StatCard
          Icon={Eye}
          label="Profile views"
          value={totals.views}
          color="var(--teal)"
          sub={`${windowViews.toLocaleString()} in the last ${days} days`}
        />
        <StatCard
          Icon={Download}
          label="Book downloads"
          value={totals.downloads}
          color="var(--gold)"
          sub={`${windowDownloads.toLocaleString()} in the last ${days} days`}
        />
        <StatCard
          Icon={TrendingUp}
          label="Busiest day"
          value={busiest?.views || 0}
          color="var(--purp)"
          sub={busiest && busiest.views ? `views on ${shortDate(busiest.date)}` : 'no views yet in this range'}
        />
      </div>

      {neverAny ? (
        <div className="card" style={{ padding: '40px 24px', textAlign: 'center' }}>
          <TrendingUp size={32} style={{ color: 'var(--mu)', marginBottom: '12px' }} />
          <div style={{ fontWeight: 700, color: 'var(--gd)', marginBottom: '6px' }}>No activity to show yet</div>
          <div style={{ color: 'var(--mu)', fontSize: '0.9rem', maxWidth: '420px', margin: '0 auto' }}>
            Share your profile link to start seeing visits here. Every view and book download will be counted and charted from now on.
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: '24px', marginBottom: '30px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div style={{ fontWeight: 700, color: 'var(--gd)' }}>{activeSeries.label} - last {days} days</div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {Object.values(SERIES).map((s) => (
                <button
                  key={s.key}
                  className={`btn btn-sm ${metric === s.key ? 'btn-gr' : 'btn-gh'}`}
                  onClick={() => setMetric(s.key)}
                >
                  <s.Icon size={14} style={{ marginRight: '6px', verticalAlign: '-2px' }} />
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <BarChart data={daily} series={activeSeries} />
        </div>
      )}

      {perBook.length > 0 && (
        <div className="card" style={{ marginBottom: '30px', overflow: 'hidden' }}>
          <div style={{ padding: '18px 24px', fontWeight: 700, color: 'var(--gd)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BookOpen size={18} style={{ color: 'var(--gold)' }} /> Downloads by book
          </div>
          <div className="table-scroll">
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr><th style={{ textAlign: 'left' }}>Book</th><th style={{ textAlign: 'right' }}>Downloads</th></tr>
              </thead>
              <tbody>
                {perBook.map((r) => (
                  <tr key={r.slug}>
                    <td>{r.title}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{r.count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p style={{ color: 'var(--mu)', fontSize: '0.78rem', marginTop: '8px' }}>
        Views count unique visits per browser session and exclude you and automated bots. Downloads are counted when a buyer actually downloads a book.
      </p>
    </div>
  );
}

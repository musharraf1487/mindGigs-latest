import React from 'react';
import { parseRichText } from './richTextSyntax';
import { parseVideoUrl } from './newsletterRenderer';
import { safeExternalUrl } from './externalUrl';

// Renders the mini formatting syntax experts type into descriptions — see
// utils/richTextSyntax.js for the format and the parser, which the editor
// shares so the two can never disagree about what a description looks like.
//
// Everything here becomes plain React elements; the stored text is never
// injected as raw HTML, so rendering user-submitted content this way is always
// safe. Link hrefs additionally go through safeExternalUrl: an expert types
// them and the public clicks them, so `javascript:` and friends must not
// survive the trip.

function renderSpans(spans, keyPrefix) {
  return spans.map((span, i) => {
    const key = `${keyPrefix}-${i}`;
    let node = span.text;
    if (span.bold) node = <strong key={`${key}b`}>{node}</strong>;
    if (span.italic) node = <em key={`${key}i`}>{node}</em>;
    if (span.underline) node = <u key={`${key}u`}>{node}</u>;
    if (span.strike) node = <s key={`${key}s`}>{node}</s>;
    if (span.href) {
      const safe = safeExternalUrl(span.href);
      // An unsafe or unparseable link keeps its text and loses the anchor,
      // rather than rendering a dead or dangerous one.
      node = safe ? (
        <a
          key={`${key}a`}
          href={safe}
          target="_blank"
          rel="noopener noreferrer nofollow"
          style={{ color: 'var(--teal)', textDecoration: 'underline' }}
        >
          {node}
        </a>
      ) : (
        node
      );
    }
    return <React.Fragment key={key}>{node}</React.Fragment>;
  });
}

const LIST_STYLE = {
  // listStyle is set inline because globals.css resets every `ul` to
  // `list-style: none` — without it these render as unmarked, indented lines
  // and read as broken formatting.
  margin: '6px 0',
  paddingLeft: 22,
  textAlign: 'left',
};

// Renders formatted, justified text — bullet and numbered lines become real
// lists, headings and quotes get their own treatment, blank lines are spacing.
export function renderFormattedText(text, style) {
  if (!text) return null;
  const blocks = parseRichText(text);

  return (
    <div style={{ textAlign: 'justify', ...style }}>
      {blocks.map((block, bi) => {
        const key = `b-${bi}`;
        switch (block.type) {
          case 'heading':
            return (
              <div
                key={key}
                style={{
                  fontWeight: 700,
                  color: 'var(--gd)',
                  fontSize: block.level === 2 ? '1.08em' : '1em',
                  margin: bi === 0 ? '0 0 6px' : '14px 0 6px',
                  textAlign: 'left',
                  lineHeight: 1.4,
                }}
              >
                {renderSpans(block.spans, key)}
              </div>
            );
          case 'quote':
            return (
              <blockquote
                key={key}
                style={{
                  margin: '8px 0',
                  padding: '2px 0 2px 14px',
                  borderLeft: '3px solid var(--teal)',
                  color: 'var(--mu)',
                  fontStyle: 'italic',
                  textAlign: 'left',
                }}
              >
                {renderSpans(block.spans, key)}
              </blockquote>
            );
          case 'bullets':
            return (
              <ul key={key} style={{ ...LIST_STYLE, listStyle: 'disc outside' }}>
                {block.items.map((item, ii) => (
                  <li key={ii}>{renderSpans(item, `${key}-${ii}`)}</li>
                ))}
              </ul>
            );
          case 'ordered':
            return (
              <ol key={key} style={{ ...LIST_STYLE, listStyle: 'decimal outside' }}>
                {block.items.map((item, ii) => (
                  <li key={ii}>{renderSpans(item, `${key}-${ii}`)}</li>
                ))}
              </ol>
            );
          case 'image': {
            // An unsafe or unparseable src drops the whole figure rather than
            // rendering a broken or dangerous image.
            const safe = safeExternalUrl(block.src);
            if (!safe) return null;
            return (
              <figure key={key} className="rt-fig">
                <img src={safe} alt={block.alt || ''} loading="lazy" />
                {block.alt ? <figcaption className="rt-cap">{block.alt}</figcaption> : null}
              </figure>
            );
          }
          case 'video': {
            // parseVideoUrl is the one place a crafted URL is turned into an
            // iframe src — it only ever yields embeds for YouTube, Vimeo and
            // Loom, so no other host can be framed on the page.
            const info = parseVideoUrl(block.url);
            if (!info) return null;
            if (info.embedUrl) {
              return (
                <figure key={key} className="rt-fig">
                  <div className="rt-embed">
                    <iframe
                      src={info.embedUrl}
                      title={`${info.label} video`}
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </figure>
              );
            }
            // A video link with no player we can embed (a bare https URL) still
            // becomes a clear "watch" affordance rather than disappearing.
            const watch = safeExternalUrl(info.watchUrl);
            if (!watch) return null;
            return (
              <figure key={key} className="rt-fig">
                <a className="rt-watch" href={watch} target="_blank" rel="noopener noreferrer nofollow">
                  ▶&nbsp; Watch {info.label !== 'video' ? `on ${info.label}` : 'video'}
                </a>
              </figure>
            );
          }
          case 'blank':
            return <div key={key} style={{ height: 8 }} />;
          default:
            return (
              <p key={key} style={{ margin: '0 0 6px' }}>
                {renderSpans(block.spans, key)}
              </p>
            );
        }
      })}
    </div>
  );
}

import { WORDMARK, WORDMARK_PATH } from './wordmark';

// ZeroWaste Hub logo (approved 7 Dec 2026). The leaf is real impasto paint taken from the
// campaign poster; the wordmark is Gloock (SIL OFL), outlined as SVG with the exact spacing of
// the logo sheet. Sources, the sheet and the usage rules live in the project's brand/ folder.
// Proportions follow the sheet: leaf height = 2.0 x cap height (2.05 with the tagline),
// gap = 0.34 x cap height; stacked: leaf = 2.6 x cap height.

const LEAF_RATIO = 534 / 360; // width / height of /brand/leaf.webp
export const TAGLINE = 'Good food deserves a second chance.';

export function LeafMark({ height = 34, className = '' }) {
  return (
    <img
      src="/brand/leaf.webp"
      alt=""
      width={Math.round(height * LEAF_RATIO)}
      height={height}
      className={`leaf-mark ${className}`.trim()}
      draggable="false"
      decoding="async"
    />
  );
}

// cap = capital height in px. Colour follows CSS `color` (currentColor).
export function Wordmark({ cap = 16, className = '', label = 'ZeroWaste Hub', style }) {
  const scale = cap / WORDMARK.cap;
  return (
    <svg
      className={`wordmark ${className}`.trim()}
      viewBox={WORDMARK.viewBox}
      width={Math.round(WORDMARK.width * scale)}
      height={Math.round(WORDMARK.height * scale)}
      role="img"
      aria-label={label}
      focusable="false"
      style={style}
    >
      <path d={WORDMARK_PATH} fill="currentColor" stroke="currentColor" strokeWidth={WORDMARK.stroke} strokeLinejoin="round" />
    </svg>
  );
}

// size = leaf height in px. tone="light" for dark backgrounds.
export default function Logo({ size = 34, tagline = false, stacked = false, tone = 'dark', className = '' }) {
  const classes = `logo logo-${tone}${stacked ? ' logo-stacked' : ''} ${className}`.trim();
  if (stacked) {
    const cap = size / 2.6;
    return (
      <span className={classes}>
        <LeafMark height={size} />
        <Wordmark cap={cap} style={{ marginTop: cap * 0.42 }} />
        {tagline && (
          <span className="logo-tagline" style={{ fontSize: cap * WORDMARK.tagSizePerCap * 0.96, marginTop: cap * 0.26 }}>{TAGLINE}</span>
        )}
      </span>
    );
  }
  const cap = size / (tagline ? 2.05 : 2.0);
  return (
    <span className={classes} style={{ gap: Math.round(cap * 0.34) }}>
      <LeafMark height={size} />
      <span className="logo-text">
        <Wordmark cap={cap} />
        {tagline && (
          <span className="logo-tagline" style={{ fontSize: cap * WORDMARK.tagSizePerCap, marginTop: cap * 0.3 }}>{TAGLINE}</span>
        )}
      </span>
    </span>
  );
}

import Icon from './Icon';
import { daysLeftText } from './format';

export function Skeleton({ height = 16, width = '100%', style }) {
  return <div className="skeleton" style={{ height, width, ...style }} aria-hidden="true" />;
}

export function EmptyState({ icon = 'leaf', title, children, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={icon} size={26} /></div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div style={{ marginTop: '1rem' }}>{action}</div>}
    </div>
  );
}

// Marks views that include the simulated history created by Reseed.
export function DemoBadge({ show = true }) {
  if (!show) return null;
  return (
    <span className="pill pill-demo" title="Includes simulated demo history created by Reseed. Not real usage data.">
      <Icon name="database" size={12} /> Demo data
    </span>
  );
}

export function StockBar({ remaining, initial, showText = true }) {
  const share = initial > 0 ? remaining / initial : 0;
  return (
    <div className="stock-cell">
      {showText && (
        <div className="top"><span><strong>{remaining}</strong> of {initial} left</span><span>{Math.round((1 - share) * 100)}% sold</span></div>
      )}
      <div className={`stockbar${share <= 0.25 ? ' low' : ''}`} role="img" aria-label={`${remaining} of ${initial} left`}>
        <span style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
      </div>
    </div>
  );
}

export function ExpiryBadge({ daysLeft, onDark = false }) {
  const urgent = daysLeft !== null && daysLeft <= 1;
  return (
    <span className={`expiry-badge${urgent ? ' urgent' : ''}`} style={onDark ? undefined : undefined}>
      <Icon name="clock" size={12} strokeWidth={2.5} /> {daysLeftText(daysLeft)}
    </span>
  );
}

export function DiscountBadge({ percent }) {
  if (!percent) return null;
  return <span className={`discount-badge t${percent}`}>−{percent}%</span>;
}

const STATE_PILL = {
  on_sale: ['pill-good', 'On sale'],
  expiring: ['pill-deal', 'Expiring'],
  sold_out: ['pill-neutral', 'Sold out'],
  expired: ['pill-bad', 'Expired'],
};
export function StatePill({ state }) {
  const [cls, text] = STATE_PILL[state] || ['pill-neutral', state];
  return <span className={`pill ${cls}`}>{text}</span>;
}

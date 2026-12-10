import Icon from './ui/Icon';

// Progress through ordering: cart → review and confirm → collect and pay at the market.
const STEPS = ['Cart', 'Review and confirm', 'Collect and pay'];

export default function CheckoutSteps({ current = 0 }) {
  return (
    <ol className="flow-steps" aria-label="Order progress">
      {STEPS.map((label, i) => (
        <li key={label} className={i < current ? 'done' : i === current ? 'current' : undefined} aria-current={i === current ? 'step' : undefined}>
          <span className="flow-dot" aria-hidden="true">{i < current ? <Icon name="check" size={12} strokeWidth={3} /> : i + 1}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

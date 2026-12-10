import Icon from './Icon';

// Order lifecycle shared by the Host Market and customer pages. Customers pay at pickup, so
// "completed" means collected and paid. Status colour always comes with its text label.
export const ORDER_FLOW = ['pending', 'preparing', 'ready', 'completed'];

export const ORDER_STATUS = {
  pending:   { label: 'New', step: 'Placed', pill: 'pill-warn', action: 'Start preparing', done: 'is being prepared' },
  preparing: { label: 'Preparing', step: 'Preparing', pill: 'pill-info', action: 'Mark ready', done: 'is ready for pickup' },
  ready:     { label: 'Ready for pickup', step: 'Ready', pill: 'pill-good', action: 'Mark collected', done: 'was collected' },
  completed: { label: 'Collected', step: 'Collected', pill: 'pill-neutral' },
};

export const isActiveOrder = (order) => order.status !== 'completed' && order.status !== 'cancelled';

export function nextStatus(status) {
  const i = ORDER_FLOW.indexOf(status);
  return i >= 0 && i < ORDER_FLOW.length - 1 ? ORDER_FLOW[i + 1] : null;
}

export const orderCode = (id = '') => `#${id.slice(-8).toUpperCase()}`;

export function OrderStatusPill({ status }) {
  const s = ORDER_STATUS[status] || { label: status, pill: 'pill-neutral' };
  return <span className={`pill ${s.pill}`}>{s.label}</span>;
}

// Four-step progress: Placed → Preparing → Ready → Collected.
export function OrderStepper({ status, compact = false }) {
  const at = ORDER_FLOW.indexOf(status);
  const finished = status === 'completed';
  return (
    <ol className={`stepper${compact ? ' compact' : ''}`} aria-label={`Order progress: ${ORDER_STATUS[status]?.label || status}`}>
      {ORDER_FLOW.map((st, i) => {
        const state = i < at || (finished && i === at) ? 'done' : i === at ? 'current' : 'todo';
        return (
          <li key={st} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="dot" aria-hidden="true">{state === 'done' && <Icon name="check" size={11} strokeWidth={3} />}</span>
            <span className="step-label">{ORDER_STATUS[st].step}</span>
          </li>
        );
      })}
    </ol>
  );
}

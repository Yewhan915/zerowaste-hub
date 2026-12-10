import { useEffect, useMemo, useState } from 'react';
import { onSnapshot, doc, collection } from 'firebase/firestore';
import { db } from '../firebase/config';
import { resolveCommissionRate } from '../utils/ledger';

// Live Firestore query: { data, loading, error }. makeQuery returns a query, or null to skip.
// While a new query loads, the previous data is kept (charts hold their frame, no flash).
export function useLive(makeQuery, deps) {
  const [state, setState] = useState({ data: [], loading: true, error: null });
  useEffect(() => {
    const q = makeQuery();
    if (!q) { setState({ data: [], loading: false, error: null }); return undefined; }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      q,
      (snap) => setState({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() })), loading: false, error: null }),
      (error) => { console.error(error); setState({ data: [], loading: false, error }); },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

// settings/platform: the commission rate (15% until the admin saves one) and saved assumptions.
export function usePlatformSettings() {
  const [state, setState] = useState({ settings: null, rate: resolveCommissionRate(undefined), loading: true });
  useEffect(() => onSnapshot(
    doc(db, 'settings', 'platform'),
    (snap) => {
      const settings = snap.exists() ? snap.data() : null;
      setState({ settings, rate: resolveCommissionRate(settings || undefined), loading: false });
    },
    () => setState((s) => ({ ...s, loading: false })),
  ), []);
  return state;
}

// Host market id → display name (hostMarkets is readable by every signed-in user).
export function useMarketNames() {
  const { data } = useLive(() => collection(db, 'hostMarkets'), []);
  return useMemo(() => Object.fromEntries(data.map((m) => [m.id, m.name || 'Host market'])), [data]);
}

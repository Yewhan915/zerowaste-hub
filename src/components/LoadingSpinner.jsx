export default function LoadingSpinner({ fullPage = false }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      style={{ display: 'grid', placeItems: 'center', ...(fullPage ? { height: '100vh', background: 'var(--cream)' } : { padding: '4rem' }) }}
    >
      <div className="spinner" />
    </div>
  );
}

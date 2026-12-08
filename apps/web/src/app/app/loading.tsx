export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="skeleton mb-3 h-10 w-64" />
      <div className="skeleton mb-8 h-4 w-96 max-w-full" />
      <div className="skeleton mb-6 h-48" />
      <div className="space-y-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-16" />
        ))}
      </div>
    </div>
  );
}

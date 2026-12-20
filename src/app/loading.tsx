// Shown instantly on navigation while a page loads its data.
export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-10" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-8 w-48" />
      <div className="skeleton mt-6 h-28 !rounded-2xl" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton h-40 !rounded-2xl" />
        ))}
      </div>
    </main>
  );
}

"use client";

// Shown when a page or a save fails (bad signal in the store, a server hiccup)
// instead of the framework's bare error screen.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-sm flex-col justify-center px-6 py-12">
      <h1 className="page-title">That didn&apos;t go through</h1>
      <p className="mt-1.5 text-ink2">Nothing was lost. Check your signal and try again.</p>
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={reset} className="btn btn-primary">Try again</button>
        {/* a full reload, on purpose: it clears whatever state broke */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn">Go home</a>
      </div>
    </main>
  );
}

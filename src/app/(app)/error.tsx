"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mx-auto mt-12 max-w-md text-center">
      <h1 className="h1">Something went wrong</h1>
      <p className="muted mt-2">The error has been logged. Try again, and tell support if it keeps happening.</p>
      <button className="btn mt-4" onClick={reset}>Try again</button>
    </div>
  );
}

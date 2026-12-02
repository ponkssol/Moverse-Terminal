"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-full flex-col justify-center bg-background px-6 py-24 text-foreground">
      <p className="micro text-quiet">Moverse</p>
      <h1 className="mt-3 max-w-lg text-4xl font-normal tracking-[-0.04em]">
        The page failed before the scan.
      </h1>
      <button
        type="button"
        onClick={reset}
        className="mt-8 h-10 bg-primary px-4 text-sm font-medium text-primary-foreground"
      >
        Try again
      </button>
    </main>
  );
}

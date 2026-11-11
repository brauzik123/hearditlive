// The Collection grid's shape while it loads: the heading and a few empty
// tiles, so the page doesn't jump when the artists arrive.
export default function Loading() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 md:py-10" aria-busy="true">
      <div className="flex flex-col gap-2">
        <div className="h-12 w-48 animate-pulse rounded-lg bg-surface" />
        <div className="h-4 w-72 max-w-full animate-pulse rounded bg-surface" />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="aspect-square animate-pulse rounded-xl bg-surface" />
            <div className="h-6 w-3/4 animate-pulse rounded bg-surface" />
          </div>
        ))}
      </div>
    </main>
  );
}

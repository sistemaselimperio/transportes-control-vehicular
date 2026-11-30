/** Enturnamientos: header, jornada card with the status summary, new request card and request cards. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="skeleton h-8 w-48" />
          <div className="skeleton h-4 w-72 max-w-full" />
        </div>
        <div className="skeleton h-11 w-40 md:h-9" />
      </div>
      <div className="space-y-3 rounded-2xl border bg-card p-4">
        <div className="skeleton h-6 w-64 max-w-full" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="skeleton h-11 rounded-lg" />
          ))}
        </div>
      </div>
      <div className="skeleton h-28 w-full rounded-2xl" />
      <div className="skeleton h-11 w-full max-w-xl rounded-lg" />
      <div className="grid gap-3 xl:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-44 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

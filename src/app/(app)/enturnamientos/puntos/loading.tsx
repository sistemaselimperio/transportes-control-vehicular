/** Puntos: header, search and the list of points. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="skeleton h-8 w-32" />
          <div className="skeleton h-4 w-72 max-w-full" />
        </div>
        <div className="skeleton h-11 w-40 md:h-9" />
      </div>
      <div className="skeleton h-11 w-full max-w-md rounded-lg md:h-9" />
      <div className="skeleton h-72 w-full rounded-xl" />
    </div>
  );
}

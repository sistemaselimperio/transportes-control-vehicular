/** Reportes: nav, filters and the table. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <div className="skeleton h-11 w-full" />
      <div className="space-y-2">
        <div className="skeleton h-8 w-56" />
        <div className="skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="skeleton h-16 w-full" />
      <div className="skeleton h-64 w-full" />
    </div>
  );
}

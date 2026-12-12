/** Ficha de empleado: header and the groups of data. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <div className="skeleton h-8 w-28" />
      <div className="space-y-2">
        <div className="skeleton h-8 w-64 max-w-full" />
        <div className="skeleton h-4 w-48" />
      </div>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="skeleton h-40 rounded-2xl" />
      ))}
    </div>
  );
}

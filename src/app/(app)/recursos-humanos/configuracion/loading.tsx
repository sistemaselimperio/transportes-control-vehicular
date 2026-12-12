/** Configuración: header, companies and holidays panels. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <div className="space-y-2">
        <div className="skeleton h-8 w-48" />
        <div className="skeleton h-4 w-72 max-w-full" />
      </div>
      <div className="panel">
        <div className="divide-y">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-4">
              <div className="skeleton size-12" />
              <div className="skeleton h-4 flex-1" />
              <div className="skeleton h-4 w-28" />
            </div>
          ))}
        </div>
      </div>
      <div className="skeleton h-64 w-full" />
    </div>
  );
}

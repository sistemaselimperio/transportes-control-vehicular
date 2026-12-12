export default function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4" aria-busy="true">
      <p className="text-sm text-muted-foreground">Cargando documento…</p>
    </main>
  );
}

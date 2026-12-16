export default function Loading() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/50 px-4" aria-busy="true">
      <p className="text-sm text-muted-foreground">Cargando documento…</p>
    </main>
  );
}

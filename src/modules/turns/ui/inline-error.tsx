import { AlertTriangle } from "lucide-react";

/** An action error next to what failed; announced to screen readers. */
export function InlineError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex w-full items-start gap-2 rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{error}</span>
    </p>
  );
}

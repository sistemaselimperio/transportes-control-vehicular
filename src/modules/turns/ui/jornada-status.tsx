import { CalendarX, CircleCheck, Clock, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JornadaTone } from "./turn-view-model";

const TONES: Record<JornadaTone, { Icon: typeof Clock; icon: string; title: string }> = {
  open: { Icon: CircleCheck, icon: "bg-ok text-ok-foreground", title: "text-ok-foreground" },
  closed: { Icon: Lock, icon: "bg-danger text-danger-foreground", title: "text-danger-foreground" },
  pending: { Icon: Clock, icon: "bg-warn text-warn-foreground", title: "text-warn-foreground" },
  none: { Icon: CalendarX, icon: "bg-muted text-muted-foreground", title: "text-foreground" },
};

/**
 * The state of the requests: a tinted icon, the state in its color ("Recibiendo pedidos") and, under it, the day
 * and one line per window ("Para mañana: hasta las 5:00 p. m."). The text carries the meaning; color and icon only
 * reinforce it.
 */
export function JornadaStatus({
  summary: { tone, title, detail, lines },
  className,
}: {
  summary: { tone: JornadaTone; title: string; detail: string; lines: readonly string[] };
  className?: string;
}) {
  const { Icon, icon, title: titleColor } = TONES[tone];
  return (
    <div className={cn("flex min-h-11 items-center gap-2.5 md:min-h-9", className)}>
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", icon)}>
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0 leading-tight">
        <p className={cn("text-sm font-semibold", titleColor)}>
          <span className="sr-only">Pedidos: </span>
          {title}
        </p>
        <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{detail}</p>
        {lines.map((line) => (
          <p key={line} className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

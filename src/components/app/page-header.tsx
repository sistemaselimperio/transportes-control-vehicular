import type { ReactNode } from "react";
import { FestiveSign, SantaHat } from "@/components/app/christmas-decor";

/** The title as plain text; in season a Santa hat sits tilted on its first letter (absolutely placed, so no layout shift). */
function TitleInitial({ title }: { title: string }) {
  const [first = "", ...rest] = Array.from(title);
  if (!first) return null;
  return (
    <>
      <span className="relative">
        <SantaHat className="absolute -top-[0.7em] -left-[0.35em] w-[1.1em] -rotate-[14deg]" />
        {first}
      </span>
      {rest.join("")}
    </>
  );
}

/** Title row shared by every screen: a noun, one finding line, optional actions. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="xmas-header flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="page-title">
          <TitleInitial title={title} />
        </h1>
        {description && <p className="page-desc">{description}</p>}
      </div>
      <FestiveSign />
      {actions && <div className="xmas-header-actions flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

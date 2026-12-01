import { Garland, SidebarGarlandFrame } from "@/components/app/christmas-decor";

/*
 * Loading placeholders for the app shell. They share the real sidebar's wrapper, aside and garland
 * classes (including the season gates), so the swap to the real thing changes no geometry, in or out
 * of season. Sizes follow `sidebar.tsx`: brand block, nav rows (h-9), owner filter, account footer.
 */

function NavRows({ label, rows }: { label: string; rows: number }) {
  return (
    <div className="flex flex-col gap-0.5 not-first:mt-2">
      <span className="micro-label px-3 pt-1 pb-1.5">
        <span className="skeleton block h-2.5 w-20" />
      </span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={`${label}-${i}`} className="flex h-9 items-center gap-3 rounded-lg px-3">
          <span className="skeleton size-[1.125rem] shrink-0" />
          <span className="skeleton h-3.5 flex-1" style={{ maxWidth: `${55 + ((i * 37) % 35)}%` }} />
        </div>
      ))}
    </div>
  );
}

/** Desktop sidebar placeholder: same wrapper, aside and garland frame as the real one. */
export function SidebarSkeleton() {
  return (
    <div className="xmas-wrap sticky top-0 hidden h-dvh w-60 shrink-0 md:block print:hidden!">
      <aside aria-hidden className="xmas-aside flex h-full w-full flex-col overflow-y-auto border-r bg-sidebar">
        <div className="xmas-brand flex flex-col items-center gap-2 border-b px-4 pt-4 pb-3.5 text-center">
          <div className="skeleton h-44 w-40 rounded-2xl" />
          <span className="flex flex-col items-center leading-tight">
            <span className="skeleton block h-5 w-44" />
            <span className="skeleton mt-2 block h-3 w-28" />
          </span>
        </div>
        <nav className="flex flex-col gap-0.5 p-3 md:py-2">
          <NavRows label="operacion" rows={6} />
          <NavRows label="administracion" rows={5} />
        </nav>
        <div className="border-t p-3 md:py-2">
          <span className="micro-label block px-2 pb-1.5">
            <span className="skeleton block h-2.5 w-20" />
          </span>
          <div className="grid grid-cols-2 gap-1">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex min-h-8 items-center gap-1.5 px-2">
                <span className="skeleton size-1.5 shrink-0" />
                <span className="skeleton h-3 w-14" />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-auto flex flex-col gap-3 bg-muted px-4 pt-4 pb-3">
          <div className="h-8 rounded-md bg-background/70" />
          <div className="h-10 rounded-sm bg-foreground/15" />
        </div>
      </aside>
      <SidebarGarlandFrame />
    </div>
  );
}

/** Phone top bar placeholder: the 26px garland strip (season only) above the 56px row, like the real bar. */
export function MobileTopBarSkeleton() {
  return (
    <div aria-hidden className="sticky top-0 z-40 border-b bg-background md:hidden print:hidden!">
      <Garland className="h-[26px]" />
      <div className="flex h-14 items-center gap-2 px-2">
        <div className="skeleton size-11 rounded-lg" />
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="skeleton h-10 w-10 rounded-md" />
          <span className="flex flex-col leading-tight">
            <span className="skeleton block h-3.5 w-36" />
            <span className="skeleton mt-1 block h-2.5 w-24" />
          </span>
        </div>
      </div>
    </div>
  );
}

/** Both placeholders, in the order the real `Sidebar` renders them. */
export function ShellNavSkeleton() {
  return (
    <>
      <MobileTopBarSkeleton />
      <SidebarSkeleton />
    </>
  );
}

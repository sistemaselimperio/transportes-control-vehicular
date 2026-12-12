import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ChristmasScene, ContentGarland } from "@/components/app/christmas-decor";
import { Sidebar } from "@/components/app/sidebar";
import { ShellNavSkeleton } from "@/components/app/shell-skeletons";
import { canUseCoteroPayments, canUseHumanResources, dailyCashAccess, canUsePettyCash, canUseTurns, canViewSection, parseRole } from "@/lib/permissions";
import { getRequestSession } from "@/lib/session";
import { getExpiredVehicleCounts } from "@/modules/dashboard/application/dashboard-queries";

/**
 * The frame (skip link, skeletons) prerenders as the fallback; the themed shell needs the session
 * and streams in behind the outer boundary. The pages sit behind `SessionGate`, so no page renders
 * — or reads data — for a request whose session is not valid.
 */
export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <Frame>
          <ShellNavSkeleton />
          <Main>
            <ContentSkeleton />
          </Main>
        </Frame>
      }
    >
      <ThemedShell>{children}</ThemedShell>
    </Suspense>
  );
}

/** The color theme is per browser (localStorage), applied on <html> by the root layout's head script. */
async function ThemedShell({ children }: { children: React.ReactNode }) {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  return (
    <Frame>
      {/* useSearchParams in the sidebar needs a boundary, and the counts stream in here. */}
      <Suspense fallback={<ShellNavSkeleton />}>
        <SessionSidebar />
      </Suspense>
      <Main>
        <Suspense fallback={<ContentSkeleton />}>
          <SessionGate>{children}</SessionGate>
        </Suspense>
      </Main>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex min-h-dvh flex-1 flex-col bg-background text-foreground md:flex-row"
    >
      <a
        href="#contenido"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-[60] focus-visible:rounded-lg focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-semibold focus-visible:text-primary-foreground focus-visible:shadow-soft"
      >
        Saltar al contenido
      </a>
      {children}
      <ContentGarland />
      <ChristmasScene />
    </div>
  );
}

function Main({ children }: { children: React.ReactNode }) {
  return (
    <main id="contenido" className="xmas-main min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8 print:p-0!">
      <div className="mx-auto w-full max-w-[96rem]">{children}</div>
    </main>
  );
}

async function SessionSidebar() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  const role = parseRole(session.user.role);
  // The counts only feed the alerts entry, which only some roles can open.
  const canSeeToday = canViewSection(role, "today");
  const expiredCounts = canSeeToday ? await getExpiredVehicleCounts() : null;
  return <Sidebar userName={session.user.name} role={role} hasPettyCash={canUsePettyCash(session.user.hasPettyCash)} hasCoteroPayments={canUseCoteroPayments(session.user.hasCoteroPayments)} hasDailyCash={dailyCashAccess({ id: session.user.id, hasDailyCash: session.user.hasDailyCash, dailyCashMemberOf: session.user.dailyCashMemberOf }) !== null} hasTurns={canUseTurns(session.user.canAdminTurns, session.user.canEnturn)} hasHumanResources={canUseHumanResources(session.user.hasHumanResources)} expiredCounts={expiredCounts} />;
}

/** Renders the page only once the session is confirmed; the proxy alone just checks the cookie. */
async function SessionGate({ children }: { children: React.ReactNode }) {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  return children;
}

function ContentSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Cargando">
      <div className="skeleton h-8 w-40" />
      <div className="skeleton h-4 w-64" />
    </div>
  );
}

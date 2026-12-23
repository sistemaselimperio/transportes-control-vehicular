"use client";

import {
  Bell,
  Banknote,
  Calculator,
  HardHat,
  IdCard,
  Hourglass,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Container,
  Contact,
  FileText,
  LayoutDashboard,
  ListOrdered,
  Loader2,
  Lock,
  LogOut,
  Menu,
  NotebookText,
  Receipt,
  Settings,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { brandFor, type Brand } from "@/components/app/brand";
import { BrandMark } from "@/components/app/brand-mark";
import { Garland, SidebarGarlandFrame } from "@/components/app/christmas-decor";
import { ConnectedApps } from "@/components/app/connected-apps";
import { SlideOver } from "@/components/app/slide-over";
import { ThemePicker } from "@/components/app/theme-picker";
import { authClient } from "@/lib/auth-client";
import { canUseCoteroPayments, canUseDailyCash, canUseHumanResources, canUsePettyCash, canViewSection, sectionOfPath, type Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { ExpiredVehicleCounts } from "@/modules/dashboard/application/dashboard-queries";
import { parseGroupParam, type OwnerGroup } from "@/modules/dashboard/domain/dashboard-metrics";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shows the expired-vehicle count after the label. */
  badge?: "expired";
  /** Outside the role matrix: only users flagged with petty-cash access see it at all. */
  requiresPettyCash?: boolean;
  /** Same for the cotero payments flag. */
  requiresCoteroPayments?: boolean;
  /** Same for the daily cash flag. */
  requiresDailyCash?: boolean;
  /** Same for the enturnamientos flags (either one). */
  requiresTurns?: boolean;
  /** Same for the human-resources flag. */
  requiresHumanResources?: boolean;
  /** Active only on this exact path, not on the paths under it. */
  exact?: boolean;
};

const PETTY_CASH_PATH = "/caja";
const COTERO_PAYMENTS_PATH = "/pagos-coteros";
// Not /caja-menor: next.config.ts permanently redirects that old path to the petty-cash /caja.
const DAILY_CASH_PATH = "/caja-diaria";
const TURNS_PATH = "/enturnamientos";
const HUMAN_RESOURCES_PATH = "/recursos-humanos";

/** A group only renders for a role that can open at least one of its entries. */
type NavGroup = { label: string; items: ReadonlyArray<NavItem> };

const SECTIONS: ReadonlyArray<NavGroup> = [
  {
    label: "Operación",
    items: [
      { href: "/", label: "Alertas", icon: Bell, badge: "expired" },
      { href: "/flota", label: "Flota", icon: Truck },
      { href: "/conductores", label: "Conductores", icon: Users },
      { href: "/preoperacionales", label: "Preoperacionales", icon: ClipboardCheck },
      { href: "/parte-diario", label: "Parte diario", icon: ClipboardList },
      { href: "/bitacora", label: "Bitácora", icon: NotebookText },
    ],
  },
  {
    label: "Administración",
    items: [
      { href: "/propietarios", label: "Propietarios", icon: Building2 },
      { href: "/ventas", label: "Ventas", icon: Receipt },
      { href: PETTY_CASH_PATH, label: "Caja", icon: Banknote, requiresPettyCash: true },
      { href: COTERO_PAYMENTS_PATH, label: "Pagos a coteros", icon: HardHat, requiresCoteroPayments: true },
      { href: DAILY_CASH_PATH, label: "Caja menor", icon: Calculator, requiresDailyCash: true },
    ],
  },
  {
    label: "Recursos humanos",
    items: [
      { href: HUMAN_RESOURCES_PATH, label: "Principal", icon: LayoutDashboard, requiresHumanResources: true, exact: true },
      { href: `${HUMAN_RESOURCES_PATH}/empleados`, label: "Empleados", icon: IdCard, requiresHumanResources: true },
      { href: `${HUMAN_RESOURCES_PATH}/novedades`, label: "Novedades", icon: CalendarClock, requiresHumanResources: true },
      { href: `${HUMAN_RESOURCES_PATH}/documentos`, label: "Documentos", icon: FileText, requiresHumanResources: true },
      { href: `${HUMAN_RESOURCES_PATH}/configuracion`, label: "Configuración", icon: Settings, requiresHumanResources: true },
    ],
  },
  {
    label: "Comercial",
    items: [
      { href: "/clientes", label: "Clientes", icon: Contact },
      { href: "/pedidos", label: "Pedidos", icon: ListOrdered },
      { href: "/cargues", label: "Cargues", icon: Container },
    ],
  },
  {
    label: "Despacho",
    items: [{ href: TURNS_PATH, label: "Enturnamientos", icon: Hourglass, requiresTurns: true }],
  },
];

/** Roles whose locked entries are hidden instead of shown disabled with a lock. */
const HIDES_LOCKED_ENTRIES: ReadonlySet<Role> = new Set<Role>(["staff", "assistant", "hr", "enturner"]);

/**
 * Whether the user can open at least one entry of the group. A group with no open entry is hidden
 * whole, so a role never sees a block of locked items from another domain.
 */
function groupVisible(group: NavGroup, role: Role, hasPettyCash: boolean, hasCoteroPayments: boolean, hasDailyCash: boolean, hasTurns: boolean, hasHumanResources: boolean): boolean {
  return group.items.some((item) => {
    if (item.requiresPettyCash) return canUsePettyCash(hasPettyCash);
    if (item.requiresCoteroPayments) return canUseCoteroPayments(hasCoteroPayments);
    if (item.requiresDailyCash) return canUseDailyCash(hasDailyCash);
    if (item.requiresTurns) return hasTurns;
    if (item.requiresHumanResources) return canUseHumanResources(hasHumanResources);
    const target = sectionOfPath(item.href);
    return target !== null && canViewSection(role, target);
  });
}

const GROUPS: ReadonlyArray<{
  value: OwnerGroup | null;
  label: string;
  /** Fits a half-width chip; the full label goes in the tooltip. */
  short: string;
  code: string;
}> = [
  { value: null, label: "Todos", short: "Todos", code: "ALL" },
  { value: "PAEZ", label: "Fabián Páez", short: "Fabián P.", code: "PAE" },
  { value: "IMPERIO", label: "Transportes El Imperio", short: "Transportes", code: "IMP" },
  { value: "THIRD_PARTY", label: "Terceros", short: "Terceros", code: "TER" },
];

interface BodyProps {
  pathname: string;
  role: Role;
  hasPettyCash: boolean;
  hasCoteroPayments: boolean;
  hasDailyCash: boolean;
  hasTurns: boolean;
  hasHumanResources: boolean;
  grupo: OwnerGroup | null;
  /** Query string of the current page, kept when only the group changes. */
  currentQuery: string;
  userName: string;
  /** Expired vehicles for the active owner group. */
  expiredVehicles: number;
  onNavigate?: () => void;
}

function navHref(path: string, grupo: OwnerGroup | null) {
  return grupo ? `${path}?grupo=${grupo}` : path;
}

function groupHref(pathname: string, currentQuery: string, value: OwnerGroup | null) {
  // On a vehicle file the group means nothing: go back to the list instead.
  const path = pathname.startsWith("/flota/") ? "/flota" : pathname;
  const params = new URLSearchParams(pathname.startsWith("/flota/") ? "" : currentQuery);
  if (value) params.set("grupo", value);
  else params.delete("grupo");
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function SidebarBody({ pathname, role, hasPettyCash, hasCoteroPayments, hasDailyCash, hasTurns, hasHumanResources, grupo, currentQuery, userName, expiredVehicles, onNavigate }: BodyProps) {
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
      // A full load, not a client navigation: the router keeps visited screens (and this button's
      // "signing out" state) alive in memory, so they would come back for the next user who signs in.
      window.location.replace("/login");
    } catch {
      setSigningOut(false);
    }
  }

  const focus =
    "outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-1 focus-visible:ring-offset-sidebar";

  return (
    <>
      <nav aria-label="Principal" className="flex flex-col gap-1 p-3 md:gap-0.5 md:py-2">
        {SECTIONS.filter((section) => groupVisible(section, role, hasPettyCash, hasCoteroPayments, hasDailyCash, hasTurns, hasHumanResources)).map((section) => (
          <div key={section.label} className="flex flex-col gap-1 not-first:mt-3 md:gap-0.5 md:not-first:mt-2">
            <span className="micro-label px-3 pt-1 pb-2 md:pb-1.5">{section.label}</span>
            {section.items.filter((item) => (!item.requiresPettyCash || canUsePettyCash(hasPettyCash)) && (!item.requiresCoteroPayments || canUseCoteroPayments(hasCoteroPayments)) && (!item.requiresDailyCash || canUseDailyCash(hasDailyCash)) && (!item.requiresTurns || hasTurns) && (!item.requiresHumanResources || canUseHumanResources(hasHumanResources))).map((item) => {
              const target = sectionOfPath(item.href);
              const Icon = item.icon;
              // Inside a visible group, the entries the role cannot open stay in place, disabled.
              // Petty cash is not a role section: its entry only renders for users that have access.
              if (!item.requiresPettyCash && !item.requiresCoteroPayments && !item.requiresDailyCash && !item.requiresTurns && !item.requiresHumanResources && (target == null || !canViewSection(role, target))) {
                // Staff (Leidy) and the assistant (Gabriella) do not see what they cannot open at all.
                if (HIDES_LOCKED_ENTRIES.has(role)) return null;
                return (
                  <div
                    key={item.href}
                    aria-disabled="true"
                    title="Sin acceso"
                    className="flex h-11 cursor-not-allowed items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground/50 select-none md:h-9"
                  >
                    <Icon className="size-[1.125rem] shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">
                      {item.label}
                      <span className="sr-only"> (sin acceso)</span>
                    </span>
                    <Lock className="size-3.5 shrink-0" aria-hidden />
                  </div>
                );
              }
              const active = item.href === "/" || item.exact ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={navHref(item.href, grupo)}
                  aria-current={active ? "page" : undefined}
                  onClick={onNavigate}
                  className={cn(
                    "relative flex h-11 items-center gap-3 md:h-9 rounded-lg px-3 text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground active:scale-[0.99]",
                    focus,
                    active &&
                      "bg-primary font-semibold text-primary-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground),transparent_85%)] hover:bg-primary hover:text-primary-foreground",
                  )}
                >
                  <Icon className="size-[1.125rem] shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.badge === "expired" && (
                    <span
                      className={cn(
                        "num text-xs font-medium tabular-nums",
                        active ? "text-primary-foreground" : expiredVehicles > 0 ? "text-danger-foreground" : "text-muted-foreground",
                      )}
                    >
                      {expiredVehicles}
                      <span className="sr-only"> {expiredVehicles === 1 ? "vehículo con alerta" : "vehículos con alertas"}</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* The owner group only filters fleet data: roles without the fleet never see it. */}
      {canViewSection(role, "fleet") && (
      <nav aria-label="Filtrar por propietario" className="border-t p-3 md:py-2">
        <span className="micro-label block px-2 pb-2 md:pb-1.5">Propietario</span>
        <div className="grid grid-cols-2 gap-1">
          {GROUPS.map((g) => {
            const selected = g.value === grupo;
            return (
              <Link
                key={g.code}
                href={groupHref(pathname, currentQuery, g.value)}
                aria-current={selected ? "true" : undefined}
                aria-label={g.label}
                title={g.label}
                onClick={onNavigate}
                className={cn(
                  "flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground active:scale-[0.99] md:min-h-8",
                  focus,
                  selected && "bg-secondary font-medium text-foreground hover:bg-secondary",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 shrink-0 border border-muted-foreground/50",
                    selected && "border-brand bg-brand",
                  )}
                />
                <span className="min-w-0 truncate leading-tight">{g.short}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      )}

      {/* Account: a tone-step field at the foot, the name set as text and one flat, square sign-out bar. */}
      <div className="mt-auto flex flex-col gap-3 bg-muted px-4 pt-4 pb-4 md:pb-3">
        {/* The signed-in user as one card: avatar in the theme's brand color and the name. */}
        <div className="flex min-w-0 items-center gap-3 rounded-lg bg-background p-2 pl-2.5">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold tracking-tight text-primary-foreground"
          >
            {initialsOf(userName)}
          </span>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground" title={userName}>
            <span className="sr-only">Sesión de </span>
            {userName}
          </p>
          <ThemePicker />
        </div>
        <ConnectedApps
          className={cn("h-11 rounded-sm px-3.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-background hover:text-foreground md:h-9", focus)}
        />
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          aria-busy={signingOut}
          className={cn(
            "group flex h-11 cursor-pointer rounded-sm items-center justify-between bg-foreground px-3.5 text-sm font-semibold text-background transition-colors duration-150 hover:bg-danger-foreground active:translate-y-px disabled:pointer-events-none disabled:opacity-70 motion-reduce:transition-none md:h-10",
            focus,
          )}
        >
          {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          {signingOut ? (
            <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
          ) : (
            <LogOut className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
          )}
        </button>
      </div>
    </>
  );
}

/** First letters of the first two words of a name, e.g. "Sandra Gómez" → "SG". */
function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase("es-CO"))
    .join("");
}

/** Compact lockup for the phone top bar: logo beside the name. */
function BrandInline({ brand }: { brand: Brand }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark decorative variant={brand.variant} className="h-10" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-bold tracking-tight">{brand.name}</span>
        <span className="micro-label mt-1 block">{brand.slogan}</span>
      </span>
    </div>
  );
}

/** Stacked lockup for the desktop sidebar: the logo leads, the name sits under it. */
function BrandStacked({ brand }: { brand: Brand }) {
  return (
    <div className="xmas-brand flex flex-col items-center gap-2 border-b px-4 pt-4 pb-3.5 text-center">
      <BrandMark decorative variant={brand.variant} className="h-44 drop-shadow-sm" />
      <span className="leading-tight">
        <span className="xmas-brand-name block text-base font-bold tracking-tight text-balance">{brand.name}</span>
        <span className="mt-2 flex items-center justify-center gap-2">
          <span aria-hidden className="xmas-brand-dash h-px w-4 bg-brand" />
          <span className="micro-label xmas-brand-slogan">{brand.slogan}</span>
          <span aria-hidden className="xmas-brand-dash h-px w-4 bg-brand" />
        </span>
      </span>
    </div>
  );
}

/**
 * Navigation shell: a fixed sidebar from `md`, an off-canvas drawer on
 * phones. The owner-group filter lives here and travels in `?grupo=`.
 */
export function Sidebar({
  userName,
  role,
  hasPettyCash,
  hasCoteroPayments,
  hasDailyCash,
  hasTurns,
  hasHumanResources,
  expiredCounts,
}: {
  userName: string;
  role: Role;
  hasPettyCash: boolean;
  hasCoteroPayments: boolean;
  hasDailyCash: boolean;
  hasTurns: boolean;
  hasHumanResources: boolean;
  /** Only the roles that can open the alerts page get the counts. */
  expiredCounts: ExpiredVehicleCounts | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const grupo = parseGroupParam(searchParams.get("grupo") ?? undefined);
  const currentQuery = searchParams.toString();
  const brand = brandFor(role);
  const shared = {
    pathname,
    role,
    hasPettyCash,
    hasCoteroPayments,
    hasDailyCash,
    hasTurns,
    hasHumanResources,
    grupo,
    currentQuery,
    userName,
    expiredVehicles: expiredCounts?.[grupo ?? "ALL"] ?? 0,
  };

  return (
    <>
      <div className="sticky top-0 z-40 border-b bg-background md:hidden print:hidden!">
        <Garland className="h-[26px]" />
        <div className="flex h-14 items-center gap-2 px-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={drawerOpen}
            className="flex size-11 items-center justify-center rounded-lg text-foreground outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/70"
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <BrandInline brand={brand} />
        </div>
      </div>

      <SlideOver
        side="left"
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Menú"
        bodyClassName="flex flex-col p-0"
      >
        <SidebarBody {...shared} onNavigate={() => setDrawerOpen(false)} />
      </SlideOver>

      {/* The wrapper does not scroll, so the seasonal garland on the border stays put while the aside scrolls. */}
      <div className="xmas-wrap sticky top-0 hidden h-dvh w-60 shrink-0 md:block print:hidden!">
        <aside className="xmas-aside flex h-full w-full flex-col overflow-y-auto border-r bg-sidebar">
          <BrandStacked brand={brand} />
          <SidebarBody {...shared} />
        </aside>
        <SidebarGarlandFrame />
      </div>
    </>
  );
}

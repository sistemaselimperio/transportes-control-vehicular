import Link from "next/link";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/recursos-humanos", label: "Principal" },
  { href: "/recursos-humanos/empleados", label: "Empleados" },
  { href: "/recursos-humanos/novedades", label: "Novedades" },
  { href: "/recursos-humanos/reportes", label: "Reportes" },
  { href: "/recursos-humanos/documentos", label: "Documentos" },
  { href: "/recursos-humanos/configuracion", label: "Configuración" },
] as const;

/** Links between the screens of the human-resources section (the sidebar has a single entry for it). */
export function HrSectionNav({ current }: { current: (typeof ITEMS)[number]["href"] }) {
  return (
    <nav aria-label="Recursos humanos" className="flex gap-1 border-b-2 border-border">
      {ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.href === current ? "page" : undefined}
          className={cn(
            "-mb-0.5 flex h-11 items-center border-b-2 px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset",
            item.href === current ? "border-brand font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

import { FileSpreadsheet } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import type { ReportView } from "../application/report-queries";
import { periodLabelLong } from "../domain/period-labels";
import { HrSectionNav } from "./hr-section-nav";

const PATH = "/recursos-humanos/reportes";
const EXPORT = "/api/recursos-humanos/reportes/novedades";

/** Reportes de nómina: the novelties and worked days of a quincena, with one Excel sheet per company. */
export function ReportsView({ view }: { view: ReportView }) {
  const { params, report, companies, periodOptions } = view;
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const sheets = report.sheets.length;
  const query = new URLSearchParams({ periodo: params.periodKey, empresa: params.companyId, estado: params.status }).toString();

  return (
    <section className="space-y-5">
      <HrSectionNav current="/recursos-humanos/reportes" />
      <PageHeader
        title="Reportes de nómina"
        description="Novedades y días trabajados por quincena, con una pestaña de Excel por empresa."
        actions={
          sheets > 0 ? (
            <a href={`${EXPORT}?${query}`} download className={buttonVariants({ className: "h-11 gap-2 px-4 md:h-10" })}>
              <FileSpreadsheet aria-hidden /> Generar reporte
            </a>
          ) : undefined
        }
      />

      {/* A plain GET form: the filters live in the URL, and the Excel link above reads the same ones. */}
      <form method="get" action={PATH} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]" role="search">
        <label className="block space-y-1.5">
          <span className="micro-label">1. Quincena</span>
          <NativeSelect name="periodo" defaultValue={params.periodKey} className="h-11 md:h-10">
            {periodOptions.map((key) => (
              <option key={key} value={key}>
                {periodLabelLong(key)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="block space-y-1.5">
          <span className="micro-label">2. Empresa</span>
          <NativeSelect name="empresa" defaultValue={params.companyId} className="h-11 md:h-10">
            <option value="">Todas las empresas</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="block space-y-1.5">
          <span className="micro-label">3. Estado</span>
          <NativeSelect name="estado" defaultValue={params.status} className="h-11 md:h-10">
            <option value="todos">Todos</option>
            <option value="activo">Activos</option>
            <option value="retirado">Retirados</option>
          </NativeSelect>
        </label>
        <div className="flex items-end">
          <Button type="submit" variant="secondary" className="h-11 px-4 md:h-10">
            Filtrar
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span>
          {formatDisplayDate(report.bounds.start)} → {formatDisplayDate(report.bounds.end)} · {report.rows.length} empleados · {sheets} pestaña{sheets === 1 ? "" : "s"}
        </span>
        <span className="ml-auto">
          Días trabajados totales: <strong className="num text-foreground">{Math.round(report.totals.worked * 10) / 10}</strong>
        </span>
      </div>

      {report.rows.length === 0 ? (
        <div className="panel p-6 text-center text-sm text-muted-foreground md:p-10">No hay empleados con los filtros seleccionados.</div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Días de la quincena por empleado</caption>
            <thead>
              <tr className="border-b bg-muted/60 text-left">
                {["Nombre", "Empresa", "Base", "Permisos", "Incapacidad", "Vacaciones", "Trabajados"].map((h) => (
                  <th key={h} scope="col" className="micro-label px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {report.rows.map(({ employee, row }) => (
                <tr key={employee.id}>
                  <td className="px-4 py-3 font-medium">{employee.fullName}</td>
                  <td className="px-4 py-3">{(employee.companyId && companyName.get(employee.companyId)) || "—"}</td>
                  <td className="num px-4 py-3">{row.baseDays}</td>
                  <td className="num px-4 py-3">{row.leaveDays}</td>
                  <td className="num px-4 py-3">{row.incapacityDays}</td>
                  <td className="num px-4 py-3">{row.vacationDays}</td>
                  <td className="num px-4 py-3 font-semibold">{row.workedDays}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

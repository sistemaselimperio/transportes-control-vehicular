/**
 * Read-only queries of human resources, for the holders of `hasHumanResources`.
 *
 * The answers go to third-party AI providers, so they are data-minimized: every one is built field by
 * field (never by spreading a row), and never carries identity numbers, contact, health, bank or social
 * security data, amounts, free-text reasons or notes, or document contents. Do not add a field here
 * without the owner's decision.
 */
import { EMPLOYEE_STATUSES } from "@/modules/human-resources/domain/employee";
import { buildDashboard } from "@/modules/human-resources/domain/dashboard";
import type { EntitlementRecord, HolidayRecord, LeaveRecord, VacationRecord } from "@/modules/human-resources/domain/novelty";
import { buildVacationSummary } from "@/modules/human-resources/domain/vacation";
import { workingDaysInclusive, type HolidaySet } from "@/modules/human-resources/domain/workdays";
import { daysBetween, todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { matchesQuery } from "@/modules/shared/domain/search-key";
import { assertAllowed, assertDate, McpQueryError, pageOf, type McpUser } from "./mcp-access";

export const ABSENCE_CATEGORIES = ["incapacidad", "permiso", "licencia", "vacaciones"] as const;
export type AbsenceCategory = (typeof ABSENCE_CATEGORIES)[number];

/** Longest date range of the absences query, counting both ends. */
export const MAX_ABSENCE_DAYS = 62;

export interface HrEmployeeRow {
  id: string;
  fullName: string;
  companyId: string | null;
  position: string | null;
  hireDate: IsoDate | null;
  contractStartDate: IsoDate | null;
  contractEndDate: IsoDate | null;
  contractType: string;
  exitDate: IsoDate | null;
  status: string;
}

export interface HrAbsenceRow {
  employeeId: string;
  category: AbsenceCategory;
  /** Only of a leave: tells whether it discounts vacation. It is used in the balance, never answered. */
  leaveType: string | null;
  /** Only of a vacation period: the year it is charged to. */
  year: number | null;
  startDate: IsoDate;
  endDate: IsoDate;
  /** Null for an incapacity, which stores no day count. */
  days: number | null;
}

export interface HrTerminationRow {
  employeeId: string;
  type: string;
  exitDate: IsoDate;
}

/** A row of the history ("historial") or a link sent to be signed ("firma"); they are not linked to each other. */
export interface HrDocumentRow {
  origin: "historial" | "firma";
  kind: string | null;
  employeeName: string;
  createdAt: Date;
  updatedAt: Date | null;
  signedAt: Date | null;
}

export interface HrAbsenceScope {
  employeeId?: string;
  /** Only absences that overlap [from, to], both included. */
  overlapping?: { from: IsoDate; to: IsoDate };
}

export interface HrMcpRepository {
  loadHrCompanies(): Promise<Array<{ id: string; name: string }>>;
  /** Every employee, or the one of `id`. */
  loadHrEmployees(id?: string): Promise<HrEmployeeRow[]>;
  loadHrAbsences(scope: HrAbsenceScope): Promise<HrAbsenceRow[]>;
  loadHrHolidays(): Promise<Array<Pick<HolidayRecord, "date">>>;
  loadHrEntitlements(employeeId: string): Promise<EntitlementRecord[]>;
  loadHrTerminations(range: { from?: IsoDate; to?: IsoDate }): Promise<HrTerminationRow[]>;
  loadHrDocuments(): Promise<HrDocumentRow[]>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const byName = (a: string, b: string) => a.localeCompare(b, "es");

function describeEmployee(e: HrEmployeeRow, companies: ReadonlyMap<string, string>) {
  return {
    id: e.id,
    nombre: e.fullName,
    cargo: e.position,
    empresa: (e.companyId && companies.get(e.companyId)) || null,
    estado: e.status,
    fecha_ingreso: e.hireDate,
    fecha_retiro: e.exitDate,
    contrato: { tipo: e.contractType, inicio: e.contractStartDate, fin: e.contractEndDate },
  };
}

const absenceDays = (a: HrAbsenceRow, holidays: HolidaySet) => a.days ?? workingDaysInclusive(a.startDate, a.endDate, holidays);

export function createHrMcpQueries(repository: HrMcpRepository, now: () => Date) {
  const companyNames = async () => new Map((await repository.loadHrCompanies()).map((c) => [c.id, c.name]));
  const holidaySet = async () => new Set((await repository.loadHrHolidays()).map((h) => h.date));
  const employeeNames = async () => new Map((await repository.loadHrEmployees()).map((e) => [e.id, e.fullName]));

  async function findEmployee(id: string): Promise<HrEmployeeRow> {
    // The database rejects anything that is not a uuid with an error that says nothing to the user.
    const [found] = UUID.test(id) ? await repository.loadHrEmployees(id) : [];
    if (!found) throw new McpQueryError(`No existe un empleado con id "${id}".`);
    return found;
  }

  /** The balances of an employee and the periods taken. */
  async function vacationsOf(employee: HrEmployeeRow, absences: readonly HrAbsenceRow[]) {
    const [entitlements, holidays] = await Promise.all([repository.loadHrEntitlements(employee.id), holidaySet()]);
    const blank = { employeeId: employee.id, notes: null };
    const leaves: LeaveRecord[] = absences
      .filter((a) => a.category === "permiso")
      .map((a) => ({ ...blank, id: "", type: a.leaveType ?? "", startDate: a.startDate, endDate: a.endDate, days: a.days ?? 0, reason: "" }));
    const periods = absences.filter((a) => a.category === "vacaciones");
    const vacations: VacationRecord[] = periods.map((a) => ({
      ...blank,
      id: "",
      year: a.year ?? Number(a.startDate.slice(0, 4)),
      startDate: a.startDate,
      endDate: a.endDate,
      days: a.days ?? 0,
      destination: null,
    }));
    const summary = buildVacationSummary({
      employee: { hireDate: employee.hireDate, exitDate: employee.exitDate },
      entitlements,
      leaves,
      vacations,
      today: todayInBogota(now()),
      holidays,
    });
    return {
      resumen: { causados: summary.totalEntitled, tomados: summary.totalUsed, disponibles: summary.available },
      periodos: vacations
        .toSorted((a, b) => b.startDate.localeCompare(a.startDate))
        .map((v) => ({ año: v.year, inicio: v.startDate, fin: v.endDate, dias: v.days })),
    };
  }

  return {
    async employees(user: McpUser, input: { buscar?: string; empresa?: string; estado?: string; pagina?: number }) {
      assertAllowed(user, "empleados");
      const status = input.estado?.trim().toLowerCase();
      if (status !== undefined && !(EMPLOYEE_STATUSES as readonly string[]).includes(status)) {
        throw new McpQueryError(`Estado inválido: "${input.estado}". Usa ${EMPLOYEE_STATUSES.join(", ")}.`);
      }
      const [rows, companies] = await Promise.all([repository.loadHrEmployees(), companyNames()]);
      const matching = rows
        .filter((e) => status === undefined || e.status === status)
        // Never by cédula: a match would confirm it.
        .filter((e) => matchesQuery([e.fullName], input.buscar ?? ""))
        .filter((e) => !input.empresa?.trim() || matchesQuery([(e.companyId && companies.get(e.companyId)) || null], input.empresa))
        .sort((a, b) => byName(a.fullName, b.fullName));
      const { page, paging } = pageOf(matching, input.pagina);
      return { ...paging, empleados: page.map((e) => describeEmployee(e, companies)) };
    },

    async employee(user: McpUser, input: { id: string }) {
      assertAllowed(user, "empleado");
      const employee = await findEmployee(input.id);
      const [companies, absences] = await Promise.all([companyNames(), repository.loadHrAbsences({ employeeId: employee.id })]);
      const year = Number(todayInBogota(now()).slice(0, 4));
      const thisYear = absences.filter((a) => a.startDate <= `${year}-12-31` && a.endDate >= `${year}-01-01`);
      const count = (category: AbsenceCategory) => thisYear.filter((a) => a.category === category).length;
      return {
        empleado: describeEmployee(employee, companies),
        vacaciones: (await vacationsOf(employee, absences)).resumen,
        novedades_del_año: {
          año: year,
          incapacidad: count("incapacidad"),
          permiso: count("permiso"),
          licencia: count("licencia"),
          vacaciones: count("vacaciones"),
        },
      };
    },

    async employeeVacations(user: McpUser, input: { id: string }) {
      assertAllowed(user, "vacaciones_empleado");
      const employee = await findEmployee(input.id);
      const { resumen, periodos } = await vacationsOf(employee, await repository.loadHrAbsences({ employeeId: employee.id }));
      return { empleado_id: employee.id, nombre: employee.fullName, ...resumen, periodos };
    },

    async absences(user: McpUser, input: { desde: string; hasta?: string; tipo?: AbsenceCategory; pagina?: number }) {
      assertAllowed(user, "novedades_rrhh");
      const from = assertDate(input.desde);
      const to = assertDate(input.hasta ?? input.desde);
      if (to < from) throw new McpQueryError("La fecha final es anterior a la inicial.");
      if (daysBetween(from, to) >= MAX_ABSENCE_DAYS) throw new McpQueryError(`El rango máximo es de ${MAX_ABSENCE_DAYS} días.`);
      const [rows, names, holidays] = await Promise.all([repository.loadHrAbsences({ overlapping: { from, to } }), employeeNames(), holidaySet()]);
      const matching = rows
        .filter((a) => input.tipo === undefined || a.category === input.tipo)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || byName(names.get(a.employeeId) ?? "", names.get(b.employeeId) ?? ""));
      const { page, paging } = pageOf(matching, input.pagina);
      return {
        desde: from,
        hasta: to,
        ...paging,
        novedades: page.map((a) => ({
          empleado_id: a.employeeId,
          empleado: names.get(a.employeeId) ?? null,
          tipo: a.category,
          inicio: a.startDate,
          fin: a.endDate,
          dias: absenceDays(a, holidays),
        })),
      };
    },

    async terminations(user: McpUser, input: { desde?: string; hasta?: string; pagina?: number }) {
      assertAllowed(user, "retiros");
      const from = input.desde === undefined ? undefined : assertDate(input.desde);
      const to = input.hasta === undefined ? undefined : assertDate(input.hasta);
      if (from && to && to < from) throw new McpQueryError("La fecha final es anterior a la inicial.");
      const [rows, names] = await Promise.all([repository.loadHrTerminations({ from, to }), employeeNames()]);
      const { page, paging } = pageOf(
        rows.toSorted((a, b) => b.exitDate.localeCompare(a.exitDate)),
        input.pagina,
      );
      return {
        ...paging,
        retiros: page.map((t) => ({ empleado_id: t.employeeId, empleado: names.get(t.employeeId) ?? null, fecha: t.exitDate, tipo: t.type })),
      };
    },

    async summary(user: McpUser) {
      assertAllowed(user, "resumen_rrhh");
      const [employees, companies] = await Promise.all([repository.loadHrEmployees(), companyNames()]);
      const today = todayInBogota(now());
      // Only the headcount of the dashboard: the cédula and the notes it can carry are left blank.
      const countOf = (rows: readonly HrEmployeeRow[]) => {
        const { active, retired } = buildDashboard({
          today,
          employees: rows.map((e) => ({ ...e, cedula: "", contractNote: null })),
          incapacities: [],
          vacations: [],
        });
        return { activos: active, retirados: retired };
      };
      const groups = Map.groupBy(employees, (e) => (e.companyId && companies.get(e.companyId)) || "Sin empresa");
      return {
        ...countOf(employees),
        empresas: [...groups].sort(([a], [b]) => byName(a, b)).map(([empresa, rows]) => ({ empresa, ...countOf(rows) })),
      };
    },

    async documents(user: McpUser, input: { buscar?: string; pagina?: number }) {
      assertAllowed(user, "documentos_rrhh");
      const matching = (await repository.loadHrDocuments())
        .filter((d) => matchesQuery([d.kind ?? "texto", d.employeeName], input.buscar ?? ""))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const { page, paging } = pageOf(matching, input.pagina);
      return {
        ...paging,
        documentos: page.map((d) => ({
          tipo: d.kind ?? "texto",
          empleado: d.employeeName,
          creado: todayInBogota(d.createdAt),
          origen: d.origin === "firma" ? "enviado_a_firma" : "historial",
          // A link sent to be signed keeps no edit date, so it cannot tell.
          editada: d.origin === "firma" ? null : d.updatedAt !== null,
          // Only a link sent to be signed can tell.
          firmado: d.origin === "firma" ? d.signedAt !== null : null,
        })),
      };
    },
  };
}

export type HrMcpQueries = ReturnType<typeof createHrMcpQueries>;

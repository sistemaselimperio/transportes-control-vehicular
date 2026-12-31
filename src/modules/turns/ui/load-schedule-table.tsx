import type { ReactNode } from "react";
import { PlateText } from "@/components/app/plate-text";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { cn } from "@/lib/utils";
import type { ScheduleRow } from "../application/load-schedule-queries";
import { previousPlate } from "../domain/load-schedule";
import { muleKey, muleScheduleWarning, type MuleGroup } from "../domain/mule-allotment";
import { formatBogotaClock } from "../domain/turn-window";
import { CapacityWarning } from "./load-schedule-form";
import { ScheduleStatusBadge } from "./load-schedule-status-badge";
import { capacityWarning } from "./load-schedule-view-model";
import { MuleWarning } from "./mule-warning";

const TH = "px-3 py-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";
const TD = "px-3 py-2.5 align-middle";

/**
 * The scheduled trips: from `md` a table, on phones compact rows like the requests'. `action` is the last cell
 * of a row and `confirmation` an in-page question shown under it.
 */
export function ScheduleTable({
  rows,
  showDate,
  action,
  confirmation,
  muleGroups,
}: {
  rows: readonly ScheduleRow[];
  showDate: boolean;
  action: (row: ScheduleRow) => ReactNode;
  confirmation: (row: ScheduleRow) => ReactNode;
  muleGroups: Readonly<Record<string, MuleGroup>>;
}) {
  return (
    <>
      <ul aria-label="Viajes programados" className="divide-y rounded-xl border bg-card md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <div className="flex items-center gap-2 pr-2">
              <div className="min-h-14 min-w-0 flex-1 space-y-1 px-3 py-2.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {showDate && <span className="text-muted-foreground">{formatShortDate(row.date)}</span>}
                  <Plate row={row} />
                  <span className="ml-auto">
                    <ScheduleStatusBadge status={row.status} />
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                  <span>{row.supplier}</span>
                  <span aria-hidden>·</span>
                  <span className="num">{formatCapacityTons(row.weightTons)}</span>
                  <TripTimes row={row} />
                </span>
                <span className="block text-sm break-words whitespace-pre-line">{row.destinations}</span>
                <Warning row={row} />
                <Mule row={row} groups={muleGroups} />
              </div>
              {action(row)}
            </div>
            <Confirmation>{confirmation(row)}</Confirmation>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Viajes programados</caption>
          <thead className="border-b bg-muted/50">
            <tr>
              {showDate && <th scope="col" className={TH}>Fecha</th>}
              <th scope="col" className={TH}>Vehículo</th>
              <th scope="col" className={TH}>Proveedor</th>
              <th scope="col" className={TH}>Destinos</th>
              <th scope="col" className={TH}>Peso</th>
              <th scope="col" className={TH}>Estado</th>
              <th scope="col" className={TH}>
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          {rows.map((row) => {
            const question = confirmation(row);
            return (
              <tbody key={row.id} className="border-t first-of-type:border-t-0">
                <tr>
                  {showDate && <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}>{formatShortDate(row.date)}</td>}
                  <td className={cn(TD, "min-w-40")}>
                    <Plate row={row} />
                    <Warning row={row} />
                    <Mule row={row} groups={muleGroups} />
                  </td>
                  <td className={cn(TD, "whitespace-nowrap")}>{row.supplier}</td>
                  <td className={cn(TD, "max-w-72 min-w-40 break-words whitespace-pre-line")}>{row.destinations}</td>
                  <td className={cn(TD, "num whitespace-nowrap")}>{formatCapacityTons(row.weightTons)}</td>
                  <td className={TD}>
                    <span className="inline-flex flex-col items-start gap-1">
                      <ScheduleStatusBadge status={row.status} />
                      <span className="text-xs text-muted-foreground">
                        <TripTimes row={row} />
                      </span>
                    </span>
                  </td>
                  <td className={cn(TD, "text-right whitespace-nowrap")}>{action(row)}</td>
                </tr>
                {question && (
                  <tr>
                    <td colSpan={showDate ? 7 : 6} className="px-3 pb-3">
                      {question}
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>
    </>
  );
}

/** The plate with the vehicle's capacity and, when the admin changed it, the one first proposed. */
function Plate({ row }: { row: ScheduleRow }) {
  const before = previousPlate(row);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span className="num font-semibold">
        <PlateText plate={row.plate} />
      </span>
      <span className="num text-xs text-muted-foreground">{row.capacity === null ? "sin capacidad" : formatCapacityTons(row.capacity)}</span>
      {before && <span className="text-xs text-muted-foreground">antes {before}</span>}
    </span>
  );
}

function Warning({ row }: { row: ScheduleRow }) {
  const warning = capacityWarning(row);
  return warning ? <CapacityWarning>{warning}</CapacityWarning> : null;
}

/** Unconfirmed trips on a mula of another group say so. */
function Mule({ row, groups }: { row: ScheduleRow; groups: Readonly<Record<string, MuleGroup>> }) {
  const warning = row.status === "por_confirmar" && row.vehicleId !== null ? muleScheduleWarning(groups[muleKey(row.date, row.vehicleId)]) : null;
  return warning ? <MuleWarning>{warning}</MuleWarning> : null;
}

function TripTimes({ row }: { row: ScheduleRow }) {
  return (
    <>
      {row.departedAt && <span className="num">Salió {formatBogotaClock(row.departedAt)}</span>}
      {row.arrivedAt && <span className="num"> · Llegó {formatBogotaClock(row.arrivedAt)}</span>}
    </>
  );
}

function Confirmation({ children }: { children: ReactNode }) {
  return children ? <div className="px-3 pb-3">{children}</div> : null;
}

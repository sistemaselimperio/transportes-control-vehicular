import { notFound } from "next/navigation";
import { currentDay } from "@/lib/current-day";
import { canAssignDrivers, canChangeVehicleStatus, canEditVehicleCapacity, canEditVehicles, canManageSection, canRenewVehicleDocuments, canManageVehicleFiles, canTransferVehicles, canViewSection } from "@/lib/permissions";
import { requireSectionAccess } from "@/lib/session";
import { listTrailerTireEvents } from "@/modules/trailer-tires/infrastructure/tire-event-repository";
import { isTrailerClass } from "@/modules/vehicles/domain/trailer";
import { listVehicleDailyReports, listVehicleInspections } from "@/modules/inspections/infrastructure/inspection-repository";
import { getVehicleDetail } from "@/modules/vehicles/application/vehicle-queries";
import { loadVehicleLogbook } from "@/modules/logbook/infrastructure/logbook-repository";
import { HISTORY_LIMIT, parseHistorySearch, parseHistoryTab } from "@/modules/vehicles/domain/history-tab";
import { normalizePlate } from "@/modules/vehicles/domain/plate";
import { VehicleDetailView } from "@/modules/vehicles/ui/vehicle-detail-view";

function canonicalPlate(raw: string): string {
  try {
    return normalizePlate(raw);
  } catch {
    return raw.toUpperCase();
  }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ placa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const role = await requireSectionAccess("fleet");
  const [{ placa }, query] = await Promise.all([params, searchParams]);
  // Normalized, so links saved with an older format ("EMS44E") still open the file ("EMS-44E").
  const detail = await getVehicleDetail(canonicalPlate(decodeURIComponent(placa)), await currentDay());
  if (!detail) notFound();
  // Inspections arrive from a public form, so no write path of the app expires them: read per request.
  // Tire events of a trailer are read per request too, so an edit shows up at once.
  // The text search narrows only the open tab (changing tab drops it), over the vehicle's whole history.
  const historyTab = parseHistoryTab(query.historial);
  const search = parseHistorySearch(query.buscar);
  const [inspections, dailyReports, tireEvents, searchedLogbook] = await Promise.all([
    listVehicleInspections(detail.row.id, HISTORY_LIMIT, historyTab === "preoperacionales" ? search : ""),
    listVehicleDailyReports(detail.row.id, HISTORY_LIMIT, historyTab === "parte-diario" ? search : ""),
    isTrailerClass(detail.row.className ?? "") ? listTrailerTireEvents(detail.row.id) : Promise.resolve([]),
    // The file's cached logbook is the unfiltered one; a search reads its own, per request.
    search && historyTab === "bitacora" ? loadVehicleLogbook(detail.row.id, HISTORY_LIMIT, search) : Promise.resolve(null),
  ]);
  return (
    <VehicleDetailView
      detail={detail}
      readOnly={!canEditVehicles(role)}
      canChangeStatus={canChangeVehicleStatus(role)}
      filesReadOnly={!canManageVehicleFiles(role)}
      canOpenLogbook={canViewSection(role, "logbook")}
      allowed={[...(canAssignDrivers(role) ? (["driver"] as const) : []), ...(canEditVehicleCapacity(role) ? (["capacity"] as const) : []), ...(canRenewVehicleDocuments(role) ? (["document", "tax"] as const) : [])]}
      denied={canTransferVehicles(role) ? [] : ["owner", "sell"]}
      inspections={inspections}
      dailyReports={dailyReports}
      historyTab={historyTab}
      historySearch={search}
      searchedLogbook={searchedLogbook}
      tireEvents={tireEvents}
      canEditTires={canManageSection(role, "logbook")}
    />
  );
}

"use client";

import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStoredString } from "@/lib/use-stored-state";
import { cn } from "@/lib/utils";
import {
  columnVisibility,
  parseHiddenGroups,
  serializeHiddenGroups,
  toggleGroup,
  type ColumnGroupKey,
} from "../domain/column-groups";
import {
  countByView,
  filtersForView,
  parseViewParam,
  type FleetView,
} from "../domain/fleet-views";
import {
  applyFleetParams,
  filterVehicleRows,
  ownerOptions,
  parseFilterParams,
  type FleetParamsPatch,
  type GroupFilter,
  type VehicleFilters,
} from "../domain/vehicle-filters";
import type { VehicleGridRow } from "../domain/vehicle-row";
import { classNeedsCapacity } from "../domain/capacity";
import type { CapacityEditing } from "./capacity-input";
import { ColumnGroupToggles } from "./column-group-toggles";
import { FleetBulkBar } from "./fleet-bulk-bar";
import { FleetViewTabs } from "./fleet-view-tabs";
import { VehicleCards } from "./vehicle-cards";
import { vehicleColumns } from "./vehicle-columns";
import { VehicleFiltersBar } from "./vehicle-filters-bar";
import { VehicleTable, type FleetSelection } from "./vehicle-table";

const STORAGE_KEY = "fleet.hiddenColumnGroups";

/** Search and owner are per-visit; classes and the capacity mode live in the URL. */
type LocalFilters = Pick<VehicleFilters, "search" | "owner">;
const NO_LOCAL_FILTERS: LocalFilters = { search: "", owner: "" };

const sortToValue = (s: SortingState) =>
  s[0] ? `${s[0].id}:${s[0].desc ? "desc" : "asc"}` : "status:desc";

/** Interactive fleet list: owns view, filter and sort state; receives all rows as props. */
export function VehicleGrid({
  rows: serverRows,
  group,
  canChangeStatus = false,
  canEditCapacity = false,
}: {
  rows: VehicleGridRow[];
  /** Whether the user may change statuses: turns on the multi-select. */
  canChangeStatus?: boolean;
  /** Whether the user may use the "Editar capacidades" mode. */
  canEditCapacity?: boolean;
  /** Owner group from the sidebar (`?grupo=`). */
  group: GroupFilter;
}) {
  // The URL (`?vista=`, `?clase=`, `?capacidades=`, `?sincap=`) is the single source of truth for those filters.
  const searchParams = useSearchParams();
  const view = parseViewParam(searchParams.get("vista") ?? undefined);
  const urlFilters = useMemo(() => parseFilterParams(searchParams), [searchParams]);
  const { classNames } = urlFilters;
  const editCapacity = canEditCapacity && urlFilters.editCapacity;
  const onlyNoCapacity = editCapacity && urlFilters.onlyNoCapacity;

  const [local, setLocal] = useState<LocalFilters>(NO_LOCAL_FILTERS);
  const [sorting, setSorting] = useState<SortingState>([{ id: "plate", desc: false }]);
  const [storedHidden, setStoredHidden] = useStoredString(STORAGE_KEY);
  const hidden = useMemo(() => parseHiddenGroups(storedHidden), [storedHidden]);

  // Capacities saved in this visit, shown without reloading; those rows stay listed under "Solo sin capacidad".
  const [saved, setSaved] = useState<Readonly<Record<string, number | null>>>({});
  const [edited, setEdited] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo(
    () =>
      Object.keys(saved).length === 0
        ? serverRows
        : serverRows.map((r) =>
            r.plate in saved
              ? { ...r, capacity: saved[r.plate], technical: { ...r.technical, capacity: saved[r.plate] } }
              : r,
          ),
    [serverRows, saved],
  );

  const owners = useMemo(() => ownerOptions(rows), [rows]);
  const classes = useMemo(
    () =>
      [...new Set(rows.map((r) => r.className))]
        .filter((c) => !editCapacity || classNeedsCapacity(c))
        .sort(),
    [rows, editCapacity],
  );
  const counts = useMemo(() => countByView(rows, group), [rows, group]);
  const filtered = useMemo(
    () =>
      filterVehicleRows(
        rows,
        { ...filtersForView(view), group, ...local, classNames, onlyNoCapacity, editCapacity },
        { keepPlates: edited },
      ),
    [rows, view, group, local, classNames, onlyNoCapacity, editCapacity, edited],
  );

  const capacityEditing: CapacityEditing | undefined = editCapacity
    ? {
        onSaved: (plate, tons) => {
          setSaved((prev) => ({ ...prev, [plate]: tons }));
          setEdited((prev) => new Set(prev).add(plate));
        },
      }
    : undefined;

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table v8 is not memoizable by the React Compiler
  const table = useReactTable({
    data: filtered,
    columns: vehicleColumns,
    state: {
      sorting,
      // The capacity input must be reachable even when the read-only column is hidden.
      columnVisibility: { ...columnVisibility(hidden), ...(editCapacity ? { capacity: true } : {}) },
    },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const visible = table.getRowModel().rows.map((r) => r.original);

  // Only what is on screen counts: a plate hidden by a filter or a tab is not changed behind the user's back.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const selectable = visible.filter((r) => r.vehicleStatus !== "SOLD").map((r) => r.plate);
  const selectedPlates = selectable.filter((p) => picked.has(p));
  const selection: FleetSelection | undefined = canChangeStatus
    ? {
        selected: picked,
        selectable,
        onToggle: (plate) =>
          setPicked((prev) => {
            const next = new Set(prev);
            if (!next.delete(plate)) next.add(plate);
            return next;
          }),
        onToggleAll: () =>
          setPicked((prev) => {
            const next = new Set(prev);
            const all = selectable.length > 0 && selectable.every((p) => next.has(p));
            for (const p of selectable) {
              if (all) next.delete(p);
              else next.add(p);
            }
            return next;
          }),
      }
    : undefined;

  function updateUrl(change: (params: URLSearchParams) => void) {
    // history.replaceState feeds useSearchParams without re-running the server page.
    try {
      const url = new URL(window.location.href);
      change(url.searchParams);
      window.history.replaceState(null, "", url);
    } catch {
      // The URL is a convenience; the filter still applies on the next navigation.
    }
  }

  const selectView = (next: FleetView) => updateUrl((p) => p.set("vista", next));

  function updateFleetParams(patch: FleetParamsPatch) {
    // Entering the mode or re-applying the "sin capacidad" filter forgets the rows kept visible.
    if (patch.editCapacity !== undefined || patch.onlyNoCapacity !== undefined) setEdited(new Set());
    updateUrl((p) => applyFleetParams(p, patch));
  }

  function toggleClass(name: string) {
    const next = new Set(classNames);
    if (!next.delete(name)) next.add(name);
    updateFleetParams({ classNames: classes.filter((c) => next.has(c)) });
  }

  function toggle(key: ColumnGroupKey) {
    setStoredHidden(serializeHiddenGroups(toggleGroup(hidden, key)));
  }

  const clear = () => {
    setLocal(NO_LOCAL_FILTERS);
    if (classNames.length > 0) updateFleetParams({ classNames: [] });
  };

  return (
    <div className="space-y-4 md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-4 md:space-y-0">
      <FleetViewTabs active={view} counts={counts} onSelect={selectView} />

      <div
        id="fleet-panel"
        role="tabpanel"
        aria-labelledby={`fleet-tab-${view}`}
        className="space-y-3 md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-3 md:space-y-0"
      >
        <VehicleFiltersBar
          filters={local}
          onChange={(next) => setLocal((prev) => ({ ...prev, ...next }))}
          onClear={clear}
          owners={owners}
          classes={classes}
          classNames={classNames}
          onToggleClass={toggleClass}
          onClearClasses={() => updateFleetParams({ classNames: [] })}
          sortValue={sortToValue(sorting)}
          onSortChange={(value) => {
            const [id, dir] = value.split(":");
            setSorting([{ id, desc: dir === "desc" }]);
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p aria-live="polite" className="num text-sm text-muted-foreground">
            {visible.length} de {counts[view]} vehículos
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {canEditCapacity && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant={editCapacity ? "default" : "outline"}
                  aria-pressed={editCapacity}
                  className="h-9 px-3"
                  onClick={() => updateFleetParams({ editCapacity: !editCapacity })}
                >
                  <Weight aria-hidden />
                  Editar capacidades
                </Button>
                {editCapacity && (
                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={onlyNoCapacity}
                    className={cn("h-9 px-3", onlyNoCapacity && "border-brand bg-secondary text-secondary-foreground")}
                    onClick={() => updateFleetParams({ onlyNoCapacity: !onlyNoCapacity })}
                  >
                    <Check className={cn("size-3.5", !onlyNoCapacity && "opacity-0")} aria-hidden />
                    Solo sin capacidad
                  </Button>
                )}
              </div>
            )}
            <div className="hidden md:block">
              <ColumnGroupToggles hidden={hidden} onToggle={toggle} />
            </div>
          </div>
        </div>

        {canChangeStatus && <FleetBulkBar plates={selectedPlates} onClear={() => setPicked(new Set())} />}

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {onlyNoCapacity
                ? "No hay vehículos sin capacidad en esta vista con estos filtros."
                : "No hay vehículos en esta vista con estos filtros."}
            </p>
            {(local.search || local.owner || classNames.length > 0) && (
              <Button type="button" variant="outline" className="mt-4 h-11" onClick={clear}>
                Limpiar filtros
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Fills the remaining viewport so both scrollbars stay on screen. */}
            <div className="hidden md:flex md:min-h-0 md:flex-1 md:flex-col">
              <VehicleTable table={table} selection={selection} capacityEditing={capacityEditing} />
            </div>
            <div className="md:hidden">
              <VehicleCards rows={visible} selection={selection} capacityEditing={capacityEditing} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

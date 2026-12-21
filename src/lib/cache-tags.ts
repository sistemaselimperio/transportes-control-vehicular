/**
 * Cache tags of the shared reads (`'use cache'`) and the writes that expire them.
 *
 * Everything cached here is company-wide data, never session-derived. A read lists the entities
 * whose rows it shows (`READ_DEPENDENCIES`); a write lists the entities it changes (`changeTags`).
 * Keeping both sides in this one module is what stops a mutation from leaving a stale view behind.
 */

export const CACHE_TAGS = {
  /** Vehicles, documents, taxes, oil changes and the current owner / driver links. */
  fleet: "fleet",
  owners: "owners",
  drivers: "drivers",
  sales: "sales",
  /** Service, tire and fuel records. */
  logbook: "logbook",
  /** Pre-operational inspections; only reads derived from them are cached (who has inspections). */
  inspections: "inspections",
  /** Dashboard figures; derived from the fleet and its owners. */
  dashboard: "dashboard",
  /** Expired-vehicle counts of the nav; derived from the fleet and its owners. */
  expiredCounts: "expired-counts",
  /** Which file categories each vehicle has (the fleet list's documents indicator). */
  files: "fleet-files",
  /** Commercial area (schema `comercial`). */
  clients: "clients",
  loads: "loads",
  /** Concentrate orders, their lines, the reference catalog and the kg-per-bag setting. */
  orders: "orders",
  /** Enturnamientos (turns and their stops). Only the reads derived from them are cached (the clients' arrivals); the turn pages read live. */
  turns: "turns",
  /** Cotero payments: receipts, settlements, tariffs and cotero profiles (flag-gated, company-wide). */
  coteroPayments: "cotero-payments",
} as const;

type EntityTag =
  | typeof CACHE_TAGS.fleet
  | typeof CACHE_TAGS.owners
  | typeof CACHE_TAGS.drivers
  | typeof CACHE_TAGS.sales
  | typeof CACHE_TAGS.logbook
  | typeof CACHE_TAGS.inspections
  | typeof CACHE_TAGS.clients
  | typeof CACHE_TAGS.loads
  | typeof CACHE_TAGS.orders
  | typeof CACHE_TAGS.turns
  | typeof CACHE_TAGS.coteroPayments;

/** Files attached to one vehicle (listed on its detail page; the bytes are served by a route). */
export const vehicleFilesTag = (plate: string) => `vehicle-files:${plate}`;

const {
  fleet,
  owners,
  drivers,
  sales,
  logbook,
  inspections,
  dashboard,
  expiredCounts,
  files,
  clients,
  loads,
  orders,
  turns,
  coteroPayments,
} = CACHE_TAGS;

export type ReadName =
  | "fleetRows"
  | "fleetPlates"
  | "vehicleFormOptions"
  | "vehicleDetail"
  | "dashboard"
  | "expiredCounts"
  | "logbookPage"
  | "driverRows"
  | "driverOptions"
  | "ownerRows"
  | "saleRows"
  | "clientRows"
  | "loadRows"
  | "orderRows"
  | "orderReferences"
  | "kgPerBag"
  | "coteroReceipts"
  | "coteroSettlements"
  | "coteroTariffs"
  | "coteroProfiles"
  | "coteroFleet";

/** Tags each cached read is stored under; a write that changes any of them expires the read. */
export const READ_DEPENDENCIES: Record<ReadName, readonly string[]> = {
  fleetRows: [fleet, owners, drivers, files],
  fleetPlates: [fleet],
  vehicleFormOptions: [fleet, owners, drivers],
  vehicleDetail: [fleet, owners, drivers, sales, logbook],
  dashboard: [dashboard, fleet, owners],
  expiredCounts: [expiredCounts, fleet, owners],
  logbookPage: [logbook, fleet, owners, drivers],
  /** Inspections because each row says whether the driver has any. */
  driverRows: [drivers, fleet, inspections],
  driverOptions: [drivers],
  ownerRows: [owners, fleet],
  saleRows: [sales, fleet, owners],
  /** Each client row carries its fincas and its number of arrivals (fulfilled turns); deleting a vehicle deletes its turns. */
  clientRows: [clients, turns, fleet],
  /** Deleting a vehicle unlinks its loads; each load lists its orders, with client and finca names. */
  loadRows: [loads, fleet, orders, clients],
  /** Rows carry the client and finca names. */
  orderRows: [orders, clients],
  orderReferences: [orders],
  kgPerBag: [orders],
  /** Receipts, settlements, tariffs and profiles all change together with any cotero-payment write. */
  coteroReceipts: [coteroPayments],
  coteroSettlements: [coteroPayments],
  coteroTariffs: [coteroPayments],
  coteroProfiles: [coteroPayments],
  /** The active vehicles and drivers a receipt may name; the drivers section writes them. */
  coteroFleet: [fleet, drivers],
};

/** The tags to hand to `cacheTag` for a read. The vehicle detail also needs its plate. */
export function readTags(read: ReadName, plate?: string): string[] {
  const tags = [...READ_DEPENDENCIES[read]];
  if (read === "vehicleDetail" && plate) tags.push(vehicleFilesTag(plate));
  return tags;
}

/** What a write changed. */
export type Change =
  /** Any vehicle command: it can also create an owner, a driver or a sale. */
  | { kind: "vehicle" }
  | { kind: "owner" }
  | { kind: "driver" }
  | { kind: "sale" }
  | { kind: "logbook" }
  /** Logbook writes that also change oil changes or the odometer (bulk delete, Excel import). */
  | { kind: "logbook-with-oil" }
  /** An inspection submitted or deleted. */
  | { kind: "inspection" }
  | { kind: "client" }
  | { kind: "load" }
  | { kind: "order" }
  /** Any enturnamiento write: it can change a client's arrivals. */
  | { kind: "turn" }
  | { kind: "cotero-payments" }
  | { kind: "vehicle-file"; plate: string };

const WRITTEN_ENTITIES: Record<Exclude<Change["kind"], "vehicle-file">, EntityTag[]> = {
  vehicle: [fleet, owners, drivers, sales],
  owner: [owners],
  driver: [drivers],
  sale: [sales],
  logbook: [logbook],
  "logbook-with-oil": [logbook, fleet],
  inspection: [inspections],
  client: [clients],
  /** A load links and unlinks orders, so it also changes their status. */
  load: [loads, orders],
  order: [orders],
  turn: [turns],
  "cotero-payments": [coteroPayments],
};

/** The tags a write must expire so every read that shows what it changed is recomputed. */
export function changeTags(change: Change): string[] {
  if (change.kind === "vehicle-file") return [vehicleFilesTag(change.plate), files];

  const tags: string[] = [...WRITTEN_ENTITIES[change.kind]];
  // The dashboard and the nav counts are computed from the fleet and its owners.
  if (tags.includes(fleet) || tags.includes(owners)) tags.push(dashboard, expiredCounts);
  return tags;
}

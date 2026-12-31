/**
 * PostgreSQL schema, isolated in the `transportes` schema of the shared Supabase
 * project (other apps own `public`).
 * Only standard Postgres features: no provider-specific extensions or RLS.
 * Calendar dates use `date` in string mode ("YYYY-MM-DD") to match the domain.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// The human-resources tables live in their own schema (see `hr-schema.ts`); re-exported so `db.query`
// and drizzle-kit see them through this one entry point.
export * from "./hr-schema";

export const transportes = pgSchema("transportes");
/** The commercial area (clients, loads, orders) lives in its own schema of the shared project. */
export const comercial = pgSchema("comercial");

/* ------------------------------ Enums ------------------------------ */

export const ownerGroupEnum = transportes.enum("owner_group", [
  "IMPERIO",
  "PAEZ",
  "THIRD_PARTY",
]);
export const serviceTypeEnum = transportes.enum("service_type", [
  "PARTICULAR",
  "PUBLICO",
]);
export const vehicleStatusEnum = transportes.enum("vehicle_status", [
  "ACTIVE",
  "IDLE",
  "IN_WORKSHOP",
  "SOLD",
]);
export const driverStatusEnum = transportes.enum("driver_status", [
  "ACTIVE",
  "IN_WORKSHOP",
  "INACTIVE",
]);
export const oilModeEnum = transportes.enum("oil_mode", ["date", "km", "both"]);
export const documentTypeEnum = transportes.enum("document_type", [
  "SOAT",
  "TECNO",
  "POLICY",
]);
export const exitDecisionEnum = transportes.enum("exit_decision", ["APTO", "NO_APTO"]);
export const policyKindEnum = transportes.enum("policy_kind", ["TR", "RC"]);
export const taxKindEnum = transportes.enum("tax_kind", [
  "PAID_YEAR",
  "EXEMPT",
  "EXEMPT_LOW_DISPLACEMENT",
  "UNKNOWN",
]);

export const serviceKindEnum = transportes.enum("service_kind", ["PREVENTIVE", "CORRECTIVE"]);
export const trailerTireEventTypeEnum = transportes.enum("trailer_tire_event_type", [
  "CHANGE",
  "REPAIR",
  "ROTATION",
  "INSPECTION",
]);
export const tireConditionEnum = transportes.enum("tire_condition", ["GOOD", "FAIR", "BAD"]);

export const fileCategoryEnum = transportes.enum("file_category", [
  "POLICY",
  "SOAT",
  "TECNO",
  "TAX",
  "LOGBOOK",
  "OWNERSHIP_CARD",
  "OTHER",
]);
export const tripStatusEnum = transportes.enum("trip_status", ["programado", "entregado"]);
export const tripAreaEnum = transportes.enum("trip_area", [
  "Traslados",
  "Cemento",
  "Ganadería",
  "Ruta Ricaurte",
  "Abono",
  "Concentrado",
  "Combustible",
  "Trasolicar",
]);

/* ---------------------------- Fleet domain ---------------------------- */

export const owners = transportes.table(
  "owners",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    documentNumber: text("document_number"),
    group: ownerGroupEnum().notNull(),
  },
  // The app already refuses a repeated document; the index closes the race between check and insert.
  (t) => [uniqueIndex("owners_document_number_uq").on(t.documentNumber).where(sql`document_number is not null`)],
);

export const vehicleClasses = transportes.table("vehicle_classes", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  /** Null means the class has no oil change (e.g. trailers). */
  oilIntervalKm: integer("oil_interval_km"),
  oilIntervalMonths: integer("oil_interval_months"),
  /** New vehicles of this class start with SOAT/TECNO flagged as not applicable. */
  documentsDefaultNotApplicable: boolean("documents_default_not_applicable")
    .notNull()
    .default(false),
});

export const vehicles = transportes.table(
  "vehicles",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Normalized by the domain `normalizePlate`. */
    plate: text().notNull(),
    classId: integer("class_id")
      .notNull()
      .references(() => vehicleClasses.id),
    brandLine: text("brand_line"),
    notes: text(),
    municipality: text(),
    serviceType: serviceTypeEnum("service_type").notNull().default("PARTICULAR"),
    status: vehicleStatusEnum().notNull().default("ACTIVE"),
    oilMode: oilModeEnum("oil_mode").notNull().default("both"),
    odometerWorking: boolean("odometer_working").notNull().default(true),
    currentKm: integer("current_km"),
    currentKmAt: date("current_km_at", { mode: "string" }),
    /** For trailers (Remolque): the tractor unit pulling it. */
    towingVehicleId: integer("towing_vehicle_id").references(
      (): AnyPgColumn => vehicles.id,
    ),
    /** "Datos generales" of the registration sheet; all optional. */
    registrationDate: date("registration_date", { mode: "string" }),
    modelYear: integer("model_year"),
    engineNumber: text("engine_number"),
    chassisNumber: text("chassis_number"),
    serialNumber: text("serial_number"),
    bodyType: text("body_type"),
    fuelType: text("fuel_type"),
    /** Total cargo capacity in tons. */
    capacity: numeric("capacity", { precision: 8, scale: 2, mode: "number" }),
    engineDisplacement: integer("engine_displacement"),
    grossWeightKg: integer("gross_weight_kg"),
    color: text(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("vehicles_plate_uq").on(t.plate)],
);

export const ownerships = transportes.table(
  "ownerships",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    ownerId: integer("owner_id")
      .notNull()
      .references(() => owners.id),
    fromDate: date("from_date", { mode: "string" }).notNull(),
    toDate: date("to_date", { mode: "string" }),
  },
  (t) => [
    index("ownerships_vehicle_idx").on(t.vehicleId),
    // A vehicle has one current owner: a new ownership always closes the open one first.
    uniqueIndex("ownerships_vehicle_open_uq").on(t.vehicleId).where(sql`to_date is null`),
  ],
);

export const drivers = transportes.table(
  "drivers",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    nationalId: text("national_id"),
    phone: text(),
    /** Company the driver works for (same groups as vehicle owners). */
    company: ownerGroupEnum(),
    status: driverStatusEnum().notNull().default("ACTIVE"),
  },
  // The app already refuses a repeated national ID; the index closes the race between check and insert.
  (t) => [uniqueIndex("drivers_national_id_uq").on(t.nationalId).where(sql`national_id is not null`)],
);

export const driverAssignments = transportes.table(
  "driver_assignments",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    driverId: integer("driver_id")
      .notNull()
      .references(() => drivers.id),
    fromDate: date("from_date", { mode: "string" }).notNull(),
    toDate: date("to_date", { mode: "string" }),
  },
  (t) => [
    index("driver_assignments_vehicle_idx").on(t.vehicleId),
    // A vehicle has one current driver: a new assignment always closes the open one first.
    uniqueIndex("driver_assignments_vehicle_open_uq").on(t.vehicleId).where(sql`to_date is null`),
  ],
);

/** Renewal history: the latest row per (vehicle, type[, policy_kind]) is the current one. */
export const vehicleDocuments = transportes.table(
  "vehicle_documents",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    type: documentTypeEnum().notNull(),
    /** Only for POLICY rows: TR (todo riesgo) or RC (responsabilidad civil). */
    policyKind: policyKindEnum("policy_kind"),
    expiresOn: date("expires_on", { mode: "string" }),
    notApplicable: boolean("not_applicable").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("vehicle_documents_vehicle_idx").on(t.vehicleId)],
);

export const vehicleTaxes = transportes.table(
  "vehicle_taxes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    kind: taxKindEnum().notNull(),
    year: integer(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("vehicle_taxes_vehicle_idx").on(t.vehicleId)],
);

export const oilChanges = transportes.table(
  "oil_changes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    date: date({ mode: "string" }).notNull(),
    km: integer(),
    /** Interval used for this change (defaults come from the class, editable). */
    intervalMonths: integer("interval_months"),
    intervalKm: integer("interval_km"),
    nextDate: date("next_date", { mode: "string" }),
    nextKm: integer("next_km"),
    /** Total cost in whole pesos (COP); null when unknown. */
    price: integer(),
    notes: text(),
  },
  (t) => [index("oil_changes_vehicle_idx").on(t.vehicleId)],
);

/** Supplies used in an oil change ("48" x "CUARTOS DELO 15W40"); read in insertion order. */
export const oilChangeItems = transportes.table(
  "oil_change_items",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    oilChangeId: integer("oil_change_id")
      .notNull()
      .references(() => oilChanges.id, { onDelete: "cascade" }),
    quantity: numeric({ precision: 8, scale: 2, mode: "number" }).notNull(),
    detail: text().notNull(),
  },
  (t) => [index("oil_change_items_oil_change_idx").on(t.oilChangeId)],
);

/** Logbook: workshop services and repairs. */
export const vehicleServices = transportes.table(
  "vehicle_services",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    date: date({ mode: "string" }).notNull(),
    kind: serviceKindEnum().notNull(),
    description: text().notNull(),
    /** Free text; the forms suggest the providers already used. */
    provider: text(),
    km: integer(),
    /** Whole pesos (COP); null when unknown. */
    price: integer(),
    notes: text(),
    /**
     * The petty-cash expense this entry was sent from; null for entries typed in the logbook. The
     * expense is the source of truth and deleting it (or its ledger) removes the entry.
     */
    pettyCashExpenseId: integer("petty_cash_expense_id").references(() => pettyCashExpenses.id, { onDelete: "cascade" }),
  },
  (t) => [
    index("vehicle_services_vehicle_date_idx").on(t.vehicleId, t.date),
    // One entry per vehicle of an expense: an expense shared by several vehicles has one entry each (nulls do not collide).
    uniqueIndex("vehicle_services_petty_cash_expense_uq").on(t.pettyCashExpenseId, t.vehicleId),
  ],
);

/** Logbook: tire changes. */
export const tireChanges = transportes.table(
  "tire_changes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    date: date({ mode: "string" }).notNull(),
    quantity: integer().notNull(),
    reference: text().notNull(),
    provider: text(),
    price: integer(),
    notes: text(),
  },
  (t) => [index("tire_changes_vehicle_date_idx").on(t.vehicleId, t.date)],
);

/**
 * Events on the tire positions of a trailer (12 fixed positions, see the `trailer-tires` module).
 * The position, not the physical tire, is the identity. A rotation is one row: `position` and
 * `counterpart_position` swap, and it shows in the history of both.
 */
export const trailerTireEvents = transportes.table(
  "trailer_tire_events",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    /** Position code `E{1..3}-{I|D}-{INT|EXT}`; validated by the domain. */
    position: text().notNull(),
    type: trailerTireEventTypeEnum().notNull(),
    date: date({ mode: "string" }).notNull(),
    /** Change: the tire reference. */
    reference: text(),
    provider: text(),
    /** Whole pesos (COP); null when unknown. */
    price: integer(),
    /** A repair's description, or any free note. */
    notes: text(),
    /** Rotation: the other position of the swap. */
    counterpartPosition: text("counterpart_position"),
    /** Inspection: tread depth in millimetres. */
    treadDepthMm: numeric("tread_depth_mm", { precision: 4, scale: 1, mode: "number" }),
    /** Inspection: pressure in psi. */
    pressurePsi: numeric("pressure_psi", { precision: 5, scale: 1, mode: "number" }),
    condition: tireConditionEnum(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("trailer_tire_events_vehicle_position_date_idx").on(t.vehicleId, t.position, t.date),
    check(
      "trailer_tire_events_rotation_differs_check",
      sql`counterpart_position is null or counterpart_position <> position`,
    ),
  ],
);

/** Logbook: fuel fills. `provider` is the station. */
export const fuelFills = transportes.table(
  "fuel_fills",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    date: date({ mode: "string" }).notNull(),
    /** Fuel gallons; null on a urea-only fill. */
    gallons: numeric({ precision: 8, scale: 2, mode: "number" }),
    /** Urea (DEF) gallons; null when the fill has none. */
    urea: numeric({ precision: 8, scale: 2, mode: "number" }),
    /** Amount paid, whole pesos (COP); null when unknown. */
    amount: integer(),
    provider: text(),
  },
  (t) => [
    index("fuel_fills_vehicle_date_idx").on(t.vehicleId, t.date),
    // Unqualified column names on purpose: the generated DDL stays plain.
    check("fuel_fills_has_product_check", sql`coalesce(gallons, 0) > 0 or coalesce(urea, 0) > 0`),
  ],
);

export const sales = transportes.table("sales", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  vehicleId: integer("vehicle_id")
    .notNull()
    .references(() => vehicles.id, { onDelete: "cascade" }),
  /** Null when the sale date is unknown (e.g. imported from the old Excel). */
  date: date({ mode: "string" }),
  buyer: text(),
  price: integer(),
  notes: text(),
});

/**
 * Scanned papers (PDF / images) of a vehicle. The bytes live in Supabase Storage at `storage_path`.
 */
export const vehicleFiles = transportes.table(
  "vehicle_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    category: fileCategoryEnum().notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storagePath: text("storage_path").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("vehicle_files_vehicle_category_idx").on(t.vehicleId, t.category)],
);

/**
 * Daily pre-operational inspections (form FO-PESV-016), submitted from the public form. The header
 * is free text on purpose (the fleet data is incomplete); the ids below are soft links, filled in when
 * the typed plate / national id matches a registered record and null otherwise.
 */
export const preoperationalInspections = transportes.table(
  "preoperational_inspections",
  {
    id: uuid().primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Colombia calendar date and local time as typed on the form. */
    inspectionDate: date("inspection_date", { mode: "string" }).notNull(),
    inspectionTime: text("inspection_time").notNull(),
    plate: text().notNull(),
    trailerPlate: text("trailer_plate"),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    trailerVehicleId: integer("trailer_vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    driverId: integer("driver_id").references(() => drivers.id, { onDelete: "set null" }),
    driverName: text("driver_name").notNull(),
    driverNationalId: text("driver_national_id").notNull(),
    odometer: text().notNull(),
    route: text().notNull(),
    /**
     * "Parte diario" tab of the public form. Nullable because rows saved before the tab existed have
     * none; new submissions must carry all four (the domain validation requires them).
     */
    restHours: text("rest_hours"),
    location: text(),
    fuel: text(),
    pendingMaintenance: text("pending_maintenance"),
    /** Legacy: superseded by `notApplicableSections`; still written (true when "mule" is skipped) for compatibility. */
    muleNotApplicable: boolean("mule_not_applicable").notNull().default(false),
    /** Ids of the checklist sections marked "no aplica": their items were not asked. */
    notApplicableSections: jsonb("not_applicable_sections").$type<string[]>().notNull().default([]),
    /** Checklist item id to `{ status: "BIEN" | "MAL", note? }`; ids live in the domain checklist. */
    answers: jsonb().$type<Record<string, { status: "BIEN" | "MAL"; note?: string }>>().notNull(),
    /** Computed server-side: some critical point (★) is MAL. */
    hasCriticalFailure: boolean("has_critical_failure").notNull().default(false),
    /** PNG data URL of the drawn signature. */
    signature: text().notNull(),
    /** Decision of the maintenance chief; null while pending. Overwritten when she changes it. */
    exitDecision: exitDecisionEnum("exit_decision"),
    /** HH:MM, Colombia local time; only set with APTO. */
    exitAuthorizedTime: text("exit_authorized_time"),
    exitDecidedAt: timestamp("exit_decided_at", { withTimezone: true }),
    exitDecidedBy: text("exit_decided_by").references(() => user.id, { onDelete: "set null" }),
    /** Novelty closure, only for inspections with some item MAL. */
    closureDate: date("closure_date", { mode: "string" }),
    closureWorkOrder: text("closure_work_order"),
    closureAction: text("closure_action"),
    closureResponsible: text("closure_responsible"),
    closureRecordedAt: timestamp("closure_recorded_at", { withTimezone: true }),
    closureRecordedBy: text("closure_recorded_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    index("preoperational_inspections_exit_decision_idx").on(t.exitDecision),
    index("preoperational_inspections_date_idx").on(t.inspectionDate, t.createdAt),
    index("preoperational_inspections_plate_idx").on(t.plate),
    index("preoperational_inspections_vehicle_idx").on(t.vehicleId),
    index("preoperational_inspections_trailer_vehicle_idx").on(t.trailerVehicleId),
    index("preoperational_inspections_driver_idx").on(t.driverId),
  ],
);

/**
 * Trips of the fleet. `plate` is a snapshot of the vehicle's plate; `vehicleId` is a soft link
 * that goes null when the vehicle is deleted, so trips never depend on the fleet.
 */
export const trips = transportes.table(
  "trips",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Start instant; the date and hour are typed in Colombia local time. */
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    /** Municipality label; null on trips saved before the origin existed. */
    origin: text(),
    destination: text().notNull(),
    plate: text().notNull(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    area: tripAreaEnum().notNull(),
    status: tripStatusEnum().notNull().default("programado"),
    /** Free-text remark about the trip. */
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("trips_start_at_idx").on(t.startAt),
    index("trips_vehicle_idx").on(t.vehicleId),
    index("trips_status_idx").on(t.status),
  ],
);

/* ------------------------ Comercial (commercial area) ------------------------ */

export const loadSupplierEnum = comercial.enum("load_supplier", ["Finca", "Italcol", "Contegral"]);
export const orderStatusEnum = comercial.enum("order_status", ["pendiente", "cargado", "anulado"]);

/**
 * Customers of the commercial area. Names keep the casing typed; `nameKey` (see `searchKey`) makes
 * them unique regardless of case, accents and spaces. Where a client receives goods lives in
 * `clientLocations` (fincas).
 */
export const clients = comercial.table(
  "clients",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    /** `searchKey(name)`: the unique, case/accent/space-insensitive identity of the name. */
    nameKey: text("name_key").notNull(),
    /** Digits only (see `normalizeNit`); unique when present. */
    nit: text(),
    phone: text(),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("clients_nit_uq").on(t.nit).where(sql`nit is not null`),
    uniqueIndex("clients_name_key_uq").on(t.nameKey),
  ],
);

/** A place of a client where goods are delivered (a "finca"). Its name is unique per client. */
export const clientLocations = comercial.table(
  "client_locations",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** `searchKey(name)`; unique together with the client. */
    nameKey: text("name_key").notNull(),
    address: text(),
    /** The link as pasted from Google Maps. */
    mapsUrl: text("maps_url"),
    /** Parsed from `mapsUrl` when the link carries coordinates; null for short links. */
    latitude: numeric({ precision: 10, scale: 7, mode: "number" }),
    longitude: numeric({ precision: 10, scale: 7, mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("client_locations_client_name_uq").on(t.clientId, t.nameKey)],
);

/**
 * Supplier loads received at the yard: the header of a load (one supplier, one truck). Its products,
 * with tons, cost and SIESA number each, are the `load_lines`. Not linked to clients. `plate` is a
 * fleet snapshot, like trips.
 */
export const loads = comercial.table(
  "loads",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    date: date({ mode: "string" }).notNull(),
    supplier: loadSupplierEnum().notNull(),
    plate: text().notNull(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("loads_date_idx").on(t.date), index("loads_supplier_idx").on(t.supplier)],
);

/**
 * A product of a load, with its tons and its share of the cost. Every line takes its product from exactly
 * one order (`order_id`): an order is loaded in parts, one load per supplier. The SIESA number and the
 * supplier's order number belong to the order inside the load, so they repeat on every line of it (the
 * order's cost is split across them); a SIESA number belongs to exactly one (load, order), which the
 * application enforces because no unique index can express it. The tons of the lines of an
 * (order, product) must add up to bags x kg per bag; the application enforces it as well.
 * `reference_id` is null only for lines migrated from the single-product loads. `order_id` is null only on a
 * free load (a load made without an order), whose lines also have no product.
 */
export const loadLines = comercial.table(
  "load_lines",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    loadId: integer("load_id")
      .notNull()
      .references(() => loads.id, { onDelete: "cascade" }),
    /** The order the product is taken from. Orders are annulled, never deleted. */
    orderId: integer("order_id").references(() => orders.id, { onDelete: "restrict" }),
    referenceId: integer("reference_id").references(() => orderReferences.id, { onDelete: "restrict" }),
    tons: numeric({ precision: 10, scale: 3, mode: "number" }).notNull(),
    /** Whole pesos (COP). */
    cost: numeric({ precision: 14, scale: 2, mode: "number" }).notNull(),
    siesaNumber: text("siesa_number").notNull(),
    /** The supplier's order number. */
    orderNumber: text("order_number").notNull(),
    /** Order of the line inside its load. */
    position: integer().notNull().default(0),
  },
  (t) => [
    index("load_lines_load_idx").on(t.loadId),
    index("load_lines_order_idx").on(t.orderId),
    index("load_lines_siesa_idx").on(t.siesaNumber),
    check("load_lines_tons_positive", sql`${t.tons} > 0`),
    check("load_lines_cost_non_negative", sql`${t.cost} >= 0`),
  ],
);

/**
 * The bags of an order that a load left behind ("carga incompleta"): the load still records the whole
 * purchase (tons, cost, SIESA), but the truck carried only part of the bags. Their carriage is transport
 * only, so it holds no SIESA, cost or tons. One balance per (load, order); `scheduled_date` and `plate`
 * say when and with which truck the rest is planned. `plate` is a fleet snapshot, like loads.
 */
export const loadBalances = comercial.table(
  "load_balances",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    loadId: integer("load_id")
      .notNull()
      .references(() => loads.id, { onDelete: "cascade" }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    bags: integer().notNull(),
    scheduledDate: date("scheduled_date", { mode: "string" }).notNull(),
    plate: text(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("load_balances_load_order_uq").on(t.loadId, t.orderId),
    index("load_balances_order_idx").on(t.orderId),
    check("load_balances_bags_positive", sql`${t.bags} > 0`),
  ],
);

/** A trip that carried part of a balance. What is left is the balance's bags minus the bags of its trips. */
export const loadBalanceTrips = comercial.table(
  "load_balance_trips",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    balanceId: integer("balance_id")
      .notNull()
      .references(() => loadBalances.id, { onDelete: "cascade" }),
    date: date({ mode: "string" }).notNull(),
    plate: text().notNull(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    bags: integer().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("load_balance_trips_balance_idx").on(t.balanceId), check("load_balance_trips_bags_positive", sql`${t.bags} > 0`)],
);

/** Key/value settings of the commercial area (today only the kilograms per bag, `kg_per_bag`). */
export const comercialSettings = comercial.table("settings", {
  key: text().primaryKey(),
  value: text().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Catalog of the products of the concentrate orders and loads. A catalog product has a supplier and the
 * supplier's own code, unique together (names repeat, and so do codes across suppliers). Rows without
 * `code`/`supplier` are legacy products typed inline before the catalog: they keep showing on the old
 * orders and loads that point to them but are never offered again.
 */
export const orderReferences = comercial.table(
  "order_references",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    code: text(),
    supplier: loadSupplierEnum(),
    /**
     * Deprecated: identity of the products typed inline before the catalog. Kept nullable and unique only
     * so the previous deployment keeps working until this one is live; drop it in a later migration.
     */
    nameKey: text("name_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("order_references_supplier_code_uq").on(t.supplier, t.code),
    uniqueIndex("order_references_name_key_uq").on(t.nameKey),
  ],
);

/**
 * A concentrate order ("pedido"): the bags several clients asked for, to be delivered on a day. Only
 * bags are stored; kg and tons are derived with the current kg per bag. It may hold products of several
 * suppliers and is loaded in parts, one load per supplier (the `load_lines` point back at it). Whether it
 * is loaded, partially loaded or pending is derived from those loads: the persisted `status` only
 * distinguishes an annulled order (`anulado`) from the rest. Only an order no load has touched can be
 * edited or annulled.
 */
export const orders = comercial.table(
  "orders",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    deliveryDate: date("delivery_date", { mode: "string" }).notNull(),
    /** Free text, e.g. "7–11 a.m.". */
    timeWindow: text("time_window"),
    note: text(),
    status: orderStatusEnum().notNull().default("pendiente"),
    /** The day the order was delivered (Colombia ISO day); null while it is not. "Entregado" is derived from it. */
    deliveredAt: date("delivered_at", { mode: "string" }),
    /** Who marked it as delivered; null once the user is deleted or the delivery is undone. */
    deliveredBy: text("delivered_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("orders_delivery_date_idx").on(t.deliveryDate),
    index("orders_status_idx").on(t.status),
  ],
);

export const orderLines = comercial.table(
  "order_lines",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    /** Optional finca of the client; goes null when the finca is deleted. */
    locationId: integer("location_id").references(() => clientLocations.id, { onDelete: "set null" }),
    referenceId: integer("reference_id")
      .notNull()
      .references(() => orderReferences.id, { onDelete: "restrict" }),
    bags: integer().notNull(),
    /** Order of the line inside its order. */
    position: integer().notNull().default(0),
  },
  (t) => [
    index("order_lines_order_idx").on(t.orderId),
    index("order_lines_client_idx").on(t.clientId),
    check("order_lines_bags_positive", sql`${t.bags} > 0`),
  ],
);

/* ------------------- Better Auth (username plugin) ------------------- */

export const user = transportes.table("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  username: text().unique(),
  displayUsername: text("display_username"),
  /** Access per section depends on the role (see `src/lib/permissions.ts`). */
  role: text().notNull().default("staff"),
  /** "yellow" (brand default) or "sky": the palette the app shell renders in (see `src/lib/theme.ts`). */
  theme: text().notNull().default("yellow"),
  /** Only users with this flag see and use the petty-cash ledgers (see `src/modules/petty-cash`). */
  hasPettyCash: boolean("has_petty_cash").notNull().default(false),
  /** Only users with this flag see and use the cotero payments (see `src/modules/cotero-payments`). */
  hasCoteroPayments: boolean("has_cotero_payments").notNull().default(false),
  /** Only users with this flag see and use the daily cash box (see `src/modules/daily-cash`). */
  hasDailyCash: boolean("has_daily_cash").notNull().default(false),
  /** Member of the daily cash chain of this user (the owner): sees every box, creates boxes and edits her own; null for everyone else. */
  dailyCashMemberOf: text("daily_cash_member_of").references((): AnyPgColumn => user.id, { onDelete: "set null" }),
  /** Only users with this flag see and use the human-resources section (see `src/modules/human-resources`). */
  hasHumanResources: boolean("has_human_resources").notNull().default(false),
  /** Administers the enturnamientos: jornadas, window, order and any turn (see `src/modules/turns`). */
  canAdminTurns: boolean("can_admin_turns").notNull().default(false),
  /** Enturns vehicles (and cancels own turns) while a jornada window is open. */
  canEnturn: boolean("can_enturn").notNull().default(false),
  /** Every stop of this user's turn requests must pick a client and finca of the clients catalog (see `src/modules/turns`). */
  requiresClientLocation: boolean("requires_client_location").notNull().default(false),
  /** Every stop of this user's turn requests must pick a company point (see `src/modules/turns`). */
  requiresCompanyPoint: boolean("requires_company_point").notNull().default(false),
  /** Only users with this flag are warned on "Hoy" (and in the nav badge) about a trip programmed on a parked vehicle. */
  receivesParkedTripAlerts: boolean("receives_parked_trip_alerts").notNull().default(false),
});

export const session = transportes.table("session", {
  id: text().primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text().notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

// OAuth authorization server of the MCP endpoint (better-auth `jwt` and `mcp` plugins). The export names
// and properties are the plugins' model and field names: the drizzle adapter looks them up by name.

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** Signing keys of the access tokens; the private key is stored encrypted with BETTER_AUTH_SECRET. */
export const jwks = transportes.table("jwks", {
  id: text().primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  expiresAt: timestamptz("expires_at"),
  alg: text(),
  crv: text(),
});

export const oauthClient = transportes.table(
  "oauth_client",
  {
    id: text().primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean().default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text().array(),
    clientCredentialsScopes: text("client_credentials_scopes").array(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamptz("created_at"),
    updatedAt: timestamptz("updated_at"),
    name: text(),
    uri: text(),
    icon: text(),
    contacts: text().array(),
    tos: text(),
    policy: text(),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text(),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: text("reference_id"),
    metadata: jsonb(),
  },
  (t) => [index("oauth_client_user_id_idx").on(t.userId)],
);

export const oauthResource = transportes.table("oauth_resource", {
  id: text().primaryKey(),
  identifier: text().notNull().unique(),
  name: text().notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean().default(false),
  createdAt: timestamptz("created_at"),
  updatedAt: timestamptz("updated_at"),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb(),
});

export const oauthClientResource = transportes.table(
  "oauth_client_resource",
  {
    id: text().primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: jsonb(),
    createdAt: timestamptz("created_at"),
  },
  (t) => [index("oauth_client_resource_client_id_idx").on(t.clientId), index("oauth_client_resource_resource_id_idx").on(t.resourceId)],
);

export const oauthRefreshToken = transportes.table(
  "oauth_refresh_token",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text().array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: timestamptz("expires_at").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    revoked: timestamptz("revoked"),
    rotatedAt: timestamptz("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamptz("rotation_replay_expires_at"),
    authTime: timestamptz("auth_time"),
    confirmation: jsonb(),
    scopes: text().array().notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_id_idx").on(t.clientId),
    index("oauth_refresh_token_session_id_idx").on(t.sessionId),
    index("oauth_refresh_token_user_id_idx").on(t.userId),
    index("oauth_refresh_token_code_id_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = transportes.table(
  "oauth_access_token",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text().array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: timestamptz("expires_at").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    revoked: timestamptz("revoked"),
    confirmation: jsonb(),
    scopes: text().array().notNull(),
  },
  (t) => [
    index("oauth_access_token_client_id_idx").on(t.clientId),
    index("oauth_access_token_session_id_idx").on(t.sessionId),
    index("oauth_access_token_user_id_idx").on(t.userId),
    index("oauth_access_token_code_id_idx").on(t.authorizationCodeId),
    index("oauth_access_token_refresh_id_idx").on(t.refreshId),
  ],
);

export const oauthConsent = transportes.table(
  "oauth_consent",
  {
    id: text().primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text().array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text().array().notNull(),
    createdAt: timestamptz("created_at").notNull(),
    updatedAt: timestamptz("updated_at").notNull(),
  },
  (t) => [index("oauth_consent_client_id_idx").on(t.clientId), index("oauth_consent_user_id_idx").on(t.userId)],
);

/** Ids of already used client assertions (single use). */
export const oauthClientAssertion = transportes.table("oauth_client_assertion", {
  id: text().primaryKey(),
  expiresAt: timestamptz("expires_at").notNull(),
});

export const account = transportes.table("account", {
  id: text().primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text(),
  password: text(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const verification = transportes.table("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/* ------------------------- Petty cash (caja menor) ------------------------- */

export const pettyCashResponsibilityEnum = transportes.enum("petty_cash_responsibility", [
  "none_active",
  "electronic_invoicer",
]);

/**
 * The opening balance of a user's very first ledger, typed by hand. Every later opening balance
 * is derived on read from the previous closing balance, so nothing else is stored.
 */
export const pettyCashAccounts = transportes.table("petty_cash_accounts", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  initialBalance: integer("initial_balance").notNull().default(0),
});

/** One cut per cash injection ("compense"). Amounts are whole pesos. */
export const pettyCashLedgers = transportes.table(
  "petty_cash_ledgers",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The user's own consecutive number ("Planilla 12"): permanent, never reused or renumbered. */
    number: integer().notNull(),
    date: date({ mode: "string" }).notNull(),
    compenseAmount: integer("compense_amount").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("petty_cash_ledgers_user_date_idx").on(t.userId, t.date),
    uniqueIndex("petty_cash_ledgers_user_number_uq").on(t.userId, t.number),
  ],
);

/**
 * An expense of a ledger. `nit` and `supplierName` identify the supplier that issued the invoice;
 * `company` is the party the invoice is billed to (an owner when `ownerId` links one: a soft link
 * that goes null if the owner is deleted, `company` keeps the text). `vehicleLabel` is the plate of
 * the fleet vehicle when `vehicleId` links one (also a soft link), else free text.
 * Expenses read by the AI import start with `needsReview` and may lack the NIT, the vehicle or the
 * value (a null value counts as zero in the totals) until someone completes them.
 * The attachment bytes live in Supabase Storage at `attachmentPath`.
 */
export const pettyCashExpenses = transportes.table(
  "petty_cash_expenses",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    ledgerId: integer("ledger_id")
      .notNull()
      .references(() => pettyCashLedgers.id, { onDelete: "cascade" }),
    detail: text().notNull(),
    invoiceNumber: text("invoice_number"),
    efk: text(),
    /** Where `efk` came from: typed or confirmed by a person ("manual") or linked from SysCafé ("syscafe"); null on legacy rows and when there is no EFK. */
    efkSource: text("efk_source", { enum: ["manual", "syscafe"] }),
    nit: text(),
    supplierName: text("supplier_name"),
    company: text(),
    ownerId: integer("owner_id").references(() => owners.id, { onDelete: "set null" }),
    responsibilityType: pettyCashResponsibilityEnum("responsibility_type"),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    vehicleLabel: text("vehicle_label"),
    value: integer(),
    needsReview: boolean("needs_review").notNull().default(false),
    /** Another expense of the same user has the same supplier NIT and invoice number. */
    possibleDuplicate: boolean("possible_duplicate").notNull().default(false),
    attachmentPath: text("attachment_path"),
    attachmentName: text("attachment_name"),
    attachmentMime: text("attachment_mime"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("petty_cash_expenses_ledger_idx").on(t.ledgerId),
    check("petty_cash_expenses_value_positive", sql`${t.value} > 0`),
  ],
);

/**
 * The other fleet vehicles a petty-cash expense is for, besides its primary one (`vehicleId`/`vehicleLabel`
 * on the expense). The value is not split: the full value belongs to the expense. `position` keeps the order
 * the plates were chosen in. `vehicleId` is a soft link like the expense's own (it goes null if the vehicle
 * is deleted); `vehicleLabel` keeps the plate. Deleting the expense removes its rows.
 */
export const pettyCashExpenseVehicles = transportes.table(
  "petty_cash_expense_vehicles",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    expenseId: integer("expense_id")
      .notNull()
      .references(() => pettyCashExpenses.id, { onDelete: "cascade" }),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    vehicleLabel: text("vehicle_label").notNull(),
    position: integer().notNull(),
  },
  (t) => [
    // Also serves the lookup by expense; a vehicle appears once per expense (nulls do not collide).
    uniqueIndex("petty_cash_expense_vehicles_expense_vehicle_uq").on(t.expenseId, t.vehicleId),
  ],
);

/** Issuing suppliers by NIT (digits only), shared by every petty-cash user, to complete new expenses. */
export const pettyCashSuppliers = transportes.table("petty_cash_suppliers", {
  nit: text().primaryKey(),
  supplierName: text("supplier_name"),
  responsibilityType: pettyCashResponsibilityEnum("responsibility_type"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The EFK vouchers of SysCafé (the accounting system, read-only for this app), posted by a local agent.
 * The office creates an EFK after the user registered the expense, so an expense gets its `efk` from
 * here. `number` is the voucher number without leading zeros ("3659"); `nit` is digits only; `plates`
 * are parsed from `detail`. `autoLinkBlocked`: a person unlinked it, so the sync never links it again.
 */
export const syscafeEfk = transportes.table(
  "syscafe_efk",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    number: text().notNull(),
    date: date({ mode: "string" }).notNull(),
    nit: text().notNull(),
    /** Whole pesos. */
    value: integer().notNull(),
    detail: text().notNull(),
    plates: text().array().notNull().default(sql`'{}'::text[]`),
    annulled: boolean().notNull().default(false),
    autoLinkBlocked: boolean("auto_link_blocked").notNull().default(false),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("syscafe_efk_number_uq").on(t.number),
    index("syscafe_efk_date_idx").on(t.date),
    check("syscafe_efk_value_non_negative", sql`${t.value} >= 0`),
  ],
);

/* ---------------- Cotero payments (pagos a coteros) ---------------- */

export const coteroReceiptStatusEnum = transportes.enum("cotero_receipt_status", ["pending", "settled", "paid"]);
export const coteroSettlementStatusEnum = transportes.enum("cotero_settlement_status", ["open", "paid", "annulled"]);

/** Price per ton paid to coteros, with history: the tariff of a receipt is the latest `validFrom` on or before its date. */
export const coteroTariffs = transportes.table(
  "cotero_tariffs",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    /** Whole pesos per ton. */
    pricePerTon: integer("price_per_ton").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cotero_tariffs_valid_from_uq").on(t.validFrom), check("cotero_tariffs_price_positive", sql`${t.pricePerTon} > 0`)],
);

/**
 * The global price per bag ("bulto") with its history, parallel to `coteroTariffs` (per ton): a receipt
 * paid per bag is priced with the tariff in force on its date.
 */
export const coteroBagTariffs = transportes.table(
  "cotero_bag_tariffs",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    /** Whole pesos per bag. */
    pricePerBag: integer("price_per_bag").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cotero_bag_tariffs_valid_from_uq").on(t.validFrom), check("cotero_bag_tariffs_price_positive", sql`${t.pricePerBag} > 0`)],
);

/**
 * What is remembered about a cotero, keyed by the grouping key (`doc:<cédula>` or `name:<search key>`):
 * the cédula / NIT and how they are paid, written once and offered again on the next settlement.
 */
export const coteroProfiles = transportes.table(
  "cotero_profiles",
  {
    key: text().primaryKey(),
    name: text().notNull(),
    document: text(),
    /** One of efectivo, transferencia, nequi, daviplata, otro. */
    paymentMethod: text("payment_method"),
    /** Account or phone number the payment goes to. */
    paymentAccount: text("payment_account"),
    /** What the cotero is paid by, "ton" or "bag": new receipts take it; the ones saved keep their own. */
    payUnit: text("pay_unit").notNull().default("ton"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("cotero_profiles_pay_unit_valid", sql`${t.payUnit} in ('ton', 'bag')`)],
);

/**
 * A settlement (liquidación) of the pending receipts of one cotero. Name, cédula and payment method are
 * snapshots. `number` is permanent and sequential: an annulled settlement keeps its row and its number.
 * `paymentMethod` starts as the planned one and becomes the real one when the settlement is paid.
 */
export const coteroSettlements = transportes.table(
  "cotero_settlements",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    number: integer().notNull(),
    date: date({ mode: "string" }).notNull(),
    coteroKey: text("cotero_key").notNull(),
    coteroName: text("cotero_name").notNull(),
    coteroDocument: text("cotero_document"),
    paymentMethod: text("payment_method"),
    paymentAccount: text("payment_account"),
    /** Sum of the written amounts of its receipts, in whole pesos. */
    total: integer().notNull(),
    status: coteroSettlementStatusEnum().notNull().default("open"),
    paidAt: date("paid_at", { mode: "string" }),
    /** Storage path of the proof of payment (comprobante), when one was uploaded. */
    proofPath: text("proof_path"),
    annulledAt: timestamp("annulled_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cotero_settlements_number_uq").on(t.number), index("cotero_settlements_cotero_idx").on(t.coteroKey)],
);

/**
 * One row per paper receipt ("recibo de caja menor"). `amount` is the value written on the receipt and
 * is what gets paid; `tariffPerTon` and `expectedAmount` are a snapshot of the tariff in force on the
 * receipt's date (never recalculated when tariffs change). The original file lives in Supabase Storage
 * at `filePath`, `pageNumber` being its page in a multi-page file. Standalone: no link to loads or orders.
 */
export const coteroReceipts = transportes.table(
  "cotero_receipts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Normalized ("T-0248"); unique. */
    receiptNumber: text("receipt_number").notNull(),
    date: date({ mode: "string" }).notNull(),
    destination: text().notNull().default(""),
    /** Informational remission numbers as written. */
    remissions: text().array().notNull().default(sql`'{}'::text[]`),
    /** Required when paid per ton; optional information when paid per bag. */
    tons: numeric({ precision: 10, scale: 3, mode: "number" }),
    /** What the receipt was paid by when it was saved ("ton", "bag" or "fixed": a flat amount with no quantity); only an edit of the receipt changes it. */
    payUnit: text("pay_unit").notNull().default("ton"),
    /** Bags with at most one decimal (half bags exist), required when paid per bag. */
    bags: numeric({ precision: 10, scale: 1, mode: "number" }),
    /** Normalized: uppercase, no hyphen ("ABC123"). */
    vehiclePlate: text("vehicle_plate").notNull(),
    trailerPlate: text("trailer_plate"),
    crew: text(),
    /** Grouping key of the cotero (see `cotero-identity`). */
    coteroKey: text("cotero_key").notNull(),
    coteroName: text("cotero_name").notNull(),
    coteroDocument: text("cotero_document"),
    driverName: text("driver_name").notNull().default(""),
    /** The fleet entries the receipt names; the plate and driver text above are their snapshot. */
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    trailerId: integer("trailer_id").references(() => vehicles.id, { onDelete: "set null" }),
    driverId: integer("driver_id").references(() => drivers.id, { onDelete: "set null" }),
    /** A vehicle outside the company fleet: no fleet references, free-text trailer and driver. */
    privateVehicle: boolean("private_vehicle").notNull().default(false),
    amount: integer().notNull(),
    tariffPerTon: integer("tariff_per_ton"),
    /** The per-bag tariff in force on the receipt's date, for a receipt paid per bag. */
    tariffPerBag: integer("tariff_per_bag"),
    expectedAmount: integer("expected_amount"),
    amountMismatch: boolean("amount_mismatch").notNull().default(false),
    filePath: text("file_path"),
    pageNumber: integer("page_number"),
    status: coteroReceiptStatusEnum().notNull().default("pending"),
    settlementId: integer("settlement_id").references(() => coteroSettlements.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cotero_receipts_number_uq").on(t.receiptNumber),
    index("cotero_receipts_cotero_status_idx").on(t.coteroKey, t.status),
    index("cotero_receipts_date_idx").on(t.date),
    index("cotero_receipts_settlement_idx").on(t.settlementId),
    check("cotero_receipts_amount_positive", sql`${t.amount} > 0`),
    check("cotero_receipts_tons_positive", sql`${t.tons} > 0`),
    check("cotero_receipts_pay_unit_valid", sql`${t.payUnit} in ('ton', 'bag', 'fixed')`),
    check("cotero_receipts_bags_positive", sql`${t.bags} > 0`),
    check(
      "cotero_receipts_quantity_present",
      sql`(${t.payUnit} = 'ton' and ${t.tons} is not null) or (${t.payUnit} = 'bag' and ${t.bags} is not null) or ${t.payUnit} = 'fixed'`,
    ),
  ],
);

/* ------------------- Enturnamientos (vehicle turn queue) ------------------- */

/**
 * One jornada per calendar day (Monday to Saturday) with two windows (Bogotá instants) in which enturnadoras may
 * enturn: the "anticipada" one (`early_*`, on the previous working day) and the "del día" one (`opens_at` /
 * `closes_at`, on its own date), which can be switched off.
 */
export const turnDays = transportes.table(
  "turn_days",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** The Bogotá day the queue is for. */
    date: date({ mode: "string" }).notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    /** The anticipada window: opens and closes on the previous working day. */
    earlyOpensAt: timestamp("early_opens_at", { withTimezone: true }).notNull(),
    earlyClosesAt: timestamp("early_closes_at", { withTimezone: true }).notNull(),
    /** When false the same-day window (`opens_at` / `closes_at`) never opens. */
    dayWindowEnabled: boolean("day_window_enabled").notNull().default(true),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("turn_days_date_uq").on(t.date),
    check("turn_days_window_valid", sql`${t.opensAt} < ${t.closesAt}`),
    check("turn_days_early_window_valid", sql`${t.earlyOpensAt} < ${t.earlyClosesAt}`),
  ],
);

/**
 * A request of a jornada: one vehicle with N ordered stops (`turnStops`: remission, place and weight each) and
 * the needed hour; an admin assigns the vehicle later and follows the trip. `status` is explicit (see the
 * domain state machine); cancelling keeps the row (soft).
 *
 * LEGACY: `remissionNumber`, `destination`, `weightTons` and `filePath` held the single remission of the
 * request before the stops existed (migration 0057 copied them into one stop per request). New code neither
 * reads nor writes them; they stay (and `destination` is nullable) only so the previously deployed code keeps
 * working until this release is live. Drop them, and `turns_remission_active_uq`, in a later migration.
 */
export const turns = transportes.table(
  "turns",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    turnDayId: integer("turn_day_id")
      .notNull()
      .references(() => turnDays.id, { onDelete: "cascade" }),
    /** pendiente, asignado, en_camino, cumplido, no_cumplido or cancelado. */
    status: text().notNull().default("pendiente"),
    /** The window the request was made in: "anticipada" (the day before) or "del_dia". */
    origin: text().notNull().default("del_dia"),
    /** Set when an admin assigns a vehicle; kept after the trip ends (history). */
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "cascade" }),
    /** Old requests only: the free-text product the form used to ask for. */
    product: text(),
    /** LEGACY (see above): moved to `turnStops`. */
    remissionNumber: text("remission_number"),
    /** LEGACY (see above): moved to `turnStops`; nullable now, new requests leave it empty. */
    destination: text(),
    /** LEGACY (see above): moved to `turnStops`. */
    weightTons: numeric("weight_tons", { precision: 9, scale: 3, mode: "number" }),
    /** LEGACY (see above): moved to `turnStops`. */
    filePath: text("file_path"),
    /** The instant the request is needed (Bogotá wall-clock on the jornada's date); null when no hour was given. */
    neededAt: timestamp("needed_at", { withTimezone: true }),
    /** Minutes the trip was expected to take when the vehicle was assigned. */
    estimatedDurationMinutes: integer("estimated_duration_minutes"),
    departedAt: timestamp("departed_at", { withTimezone: true }),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }),
    notFulfilledReason: text("not_fulfilled_reason"),
    /** Optional free-text note ("Observación") of the request, visible to everyone; null when none. */
    notes: text(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    index("turns_day_idx").on(t.turnDayId),
    index("turns_vehicle_status_idx").on(t.vehicleId, t.status),
    check("turns_origin_valid", sql`${t.origin} in ('anticipada', 'del_dia')`),
    check("turns_status_valid", sql`${t.status} in ('pendiente', 'asignado', 'en_camino', 'cumplido', 'no_cumplido', 'cancelado')`),
    check("turns_weight_positive", sql`${t.weightTons} is null or ${t.weightTons} > 0`),
    check("turns_estimated_duration_positive", sql`${t.estimatedDurationMinutes} is null or ${t.estimatedDurationMinutes} > 0`),
    // LEGACY: the rule moved to `turn_stops_remission_active_uq`; kept for the previously deployed code.
    uniqueIndex("turns_remission_active_uq")
      .on(t.remissionNumber)
      .where(sql`remission_number is not null and status not in ('cancelado', 'no_cumplido')`),
  ],
);

/**
 * A trip of the loading schedule ("Programación"): typed by hand by the loader and confirmed by the admin, with
 * no link to orders. Several rows per vehicle and date are fine. `plate` is a fleet snapshot, like loads, so
 * history survives a deleted vehicle. `proposedVehicleId` / `proposedPlate` keep what the loader asked for (null
 * on rows the admin made). `version` grows on every change: writes are refused when it moved since it was read.
 */
export const loadSchedules = transportes.table(
  "load_schedules",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** The Bogotá day of the trip. */
    date: date({ mode: "string" }).notNull(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    plate: text().notNull(),
    proposedVehicleId: integer("proposed_vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    proposedPlate: text("proposed_plate"),
    supplier: loadSupplierEnum().notNull(),
    destinations: text().notNull(),
    weightTons: numeric("weight_tons", { precision: 9, scale: 3, mode: "number" }).notNull(),
    /** por_confirmar, confirmado, en_camino, cumplido or cancelado. */
    status: text().notNull().default("por_confirmar"),
    version: integer().notNull().default(1),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    confirmedBy: text("confirmed_by").references(() => user.id, { onDelete: "set null" }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    departedAt: timestamp("departed_at", { withTimezone: true }),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by").references(() => user.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("load_schedules_date_idx").on(t.date),
    index("load_schedules_status_date_idx").on(t.status, t.date),
    check("load_schedules_status_valid", sql`${t.status} in ('por_confirmar', 'confirmado', 'en_camino', 'cumplido', 'cancelado')`),
    check("load_schedules_weight_positive", sql`${t.weightTons} > 0`),
    check("load_schedules_destinations_length", sql`char_length(${t.destinations}) between 1 and 300`),
  ],
);

/**
 * The daily allotment of tractor units ("Mulas"): one group per vehicle and day. `plate` is a fleet snapshot, so
 * history survives a deleted vehicle. `version` grows on every change: writes are refused when it moved.
 */
export const muleAllotments = transportes.table(
  "mule_allotments",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** The Bogotá day. */
    date: date({ mode: "string" }).notNull(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    plate: text().notNull(),
    /** esperanza, maria or yohana. */
    group: text("group_key").notNull(),
    /** pendiente or confirmada. */
    status: text().notNull().default("pendiente"),
    /** What to know about this mula this day; empty when there is nothing. */
    comment: text().notNull().default(""),
    version: integer().notNull().default(1),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("mule_allotments_date_vehicle_uq").on(t.date, t.vehicleId),
    index("mule_allotments_date_idx").on(t.date),
    check("mule_allotments_group_valid", sql`${t.group} in ('esperanza', 'maria', 'yohana')`),
    check("mule_allotments_status_valid", sql`${t.status} in ('pendiente', 'confirmada')`),
    check("mule_allotments_comment_length", sql`char_length(${t.comment}) <= 120`),
  ],
);

/** Append-only log of the allotment. `vehicleId` has no foreign key: deleting a vehicle must not rewrite it. */
export const muleAllotmentChanges = transportes.table(
  "mule_allotment_changes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    date: date({ mode: "string" }).notNull(),
    vehicleId: integer("vehicle_id"),
    plate: text().notNull(),
    /** assign, move, confirm, unconfirm, comment or remove. */
    action: text().notNull(),
    fromGroup: text("from_group"),
    toGroup: text("to_group"),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    changedBy: text("changed_by").references(() => user.id, { onDelete: "set null" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mule_allotment_changes_date_vehicle_idx").on(t.date, t.vehicleId),
    check("mule_allotment_changes_action_valid", sql`${t.action} in ('assign', 'move', 'confirm', 'unconfirm', 'comment', 'remove')`),
  ],
);

/**
 * The Ministry of Transport bulletins with the cargo traffic restrictions. `id` is the number of the publication on
 * its site. Read again while it is current, so its corrections arrive.
 */
export const cargoBulletins = transportes.table(
  "cargo_bulletins",
  {
    id: integer().primaryKey(),
    url: text().notNull(),
    /** Its latest day; null when no day could be read. */
    lastDate: date("last_date", { mode: "string" }),
    days: jsonb().notNull(),
    roads: jsonb().notNull(),
    exemptRoads: jsonb("exempt_roads").notNull(),
    problems: jsonb().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cargo_bulletins_last_date_idx").on(t.lastDate)],
);

/** One row: how far the search for new bulletins has gone. */
export const cargoBulletinSync = transportes.table(
  "cargo_bulletin_sync",
  {
    id: integer().primaryKey().default(1),
    /** The highest publication number seen on the site. */
    lastPublication: integer("last_publication").notNull(),
    /** The last time a reading started: nobody else starts one for a while. */
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull(),
    /** The last time the site was read without failures; null until it happens. */
    succeededAt: timestamp("succeeded_at", { withTimezone: true }),
  },
  (t) => [check("cargo_bulletin_sync_single_row", sql`${t.id} = 1`)],
);

/** The optional note of a day of the allotment. */
export const muleDayNotes = transportes.table(
  "mule_day_notes",
  {
    date: date({ mode: "string" }).primaryKey(),
    note: text().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("mule_day_notes_length", sql`char_length(${t.note}) between 1 and 120`)],
);

/**
 * A company point (punto de la empresa): a destination of the transfers. The other app owns `public.puntos`
 * (never written, never in this schema); a row here adds the address and Maps data this app needs. `puntoId`
 * is a soft link to `public.puntos.id` (no foreign key: another schema's table); the row of a public punto is
 * created lazily, the first time it gets address data or is picked on a stop. Own points (`puntoId` null)
 * carry their own `code` and `name`. `code` is stored normalized (trimmed, upper case), so the unique index
 * is case-insensitive.
 */
export const companyPoints = transportes.table(
  "company_points",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** `public.puntos.id`; null for a point of this app only. */
    puntoId: uuid("punto_id"),
    /** "CUB"; required for own points, a copy of `public.puntos.codigo` for the linked ones. */
    code: text(),
    /** Own points only: a linked point is named by `public.puntos.nombre`. */
    name: text(),
    address: text(),
    /** The link as pasted from Google Maps. */
    mapsUrl: text("maps_url"),
    /** Parsed from `mapsUrl` when the link carries coordinates (or expanded from a short link). */
    latitude: numeric({ precision: 10, scale: 7, mode: "number" }),
    longitude: numeric({ precision: 10, scale: 7, mode: "number" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("company_points_punto_uq").on(t.puntoId),
    uniqueIndex("company_points_code_uq").on(t.code),
    check("company_points_identity", sql`${t.puntoId} is not null or (${t.code} is not null and ${t.name} is not null)`),
  ],
);

/**
 * A stop of a request: the ordered places the one vehicle visits, each with its own remission and weight.
 * `position` is 1..N and unique per request (the active stops first, the cancelled ones after them). A stop
 * names its place either with a link to a finca of the clients catalog (only the link: client and finca text
 * are read from the catalog, never copied) or with an `destination` address. Cancelling keeps the row (soft).
 */
export const turnStops = transportes.table(
  "turn_stops",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    turnId: integer("turn_id")
      .notNull()
      .references(() => turns.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    /** activa or cancelada. */
    status: text().notNull().default("activa"),
    /** The remission number, normalized ("CEM-320"); null when typed by hand without one. */
    remissionNumber: text("remission_number"),
    /** The address ("Lugar"), free text; null when the stop is linked to a finca. */
    destination: text(),
    /** A Google Maps link pasted by the user (optional). */
    mapsUrl: text("maps_url"),
    /** Tons (kilograms / 1000); null only on stops copied from old requests that had no weight. */
    weightTons: numeric("weight_tons", { precision: 9, scale: 3, mode: "number" }),
    /** The remission file in the `vehicle-files` bucket (`turnos/YYYY/MM/<uuid>.<ext>`). */
    filePath: text("file_path"),
    /** The finca of the catalog; a finca with stops cannot be deleted. */
    clientLocationId: integer("client_location_id").references(() => clientLocations.id, { onDelete: "restrict" }),
    /** The company point (see `companyPoints`); a point with stops cannot be deleted. A stop links at most one of finca / point. */
    companyPointId: integer("company_point_id").references(() => companyPoints.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    index("turn_stops_location_idx").on(t.clientLocationId),
    index("turn_stops_company_point_idx").on(t.companyPointId),
    uniqueIndex("turn_stops_turn_position_uq").on(t.turnId, t.position),
    // One remission per live stop: while a stop is active its number cannot be used by another.
    uniqueIndex("turn_stops_remission_active_uq")
      .on(t.remissionNumber)
      .where(sql`remission_number is not null and status = 'activa'`),
    check("turn_stops_status_valid", sql`${t.status} in ('activa', 'cancelada')`),
    check("turn_stops_position_positive", sql`${t.position} > 0`),
    check("turn_stops_weight_positive", sql`${t.weightTons} is null or ${t.weightTons} > 0`),
    check("turn_stops_place_present", sql`${t.destination} is not null or ${t.clientLocationId} is not null or ${t.companyPointId} is not null`),
    check("turn_stops_one_link", sql`${t.clientLocationId} is null or ${t.companyPointId} is null`),
  ],
);

/* ------------------- Daily cash box (caja diaria) ------------------- */

export const dailyCashStatusEnum = transportes.enum("daily_cash_status", ["open", "closed"]);
export const dailyCashKindEnum = transportes.enum("daily_cash_kind", ["expense", "income"]);
/** EC1 = Fabián Páez, EGT = Transportes: the two companies of the accounting software. */
export const dailyCashCompanyEnum = transportes.enum("daily_cash_company", ["EC1", "EGT"]);
export const dailyCashSourceEnum = transportes.enum("daily_cash_source", ["import", "manual"]);

/**
 * One cash box per chain per day. `userId` is the owner of the chain (shared with her members);
 * `createdBy` is who created the box (a member edits only hers; null = created before the chain was
 * shared, i.e. the owner's). Only the earliest box of a chain uses `openingBalance` (typed by hand);
 * every later box opens with the previous box's counted cash, derived when read.
 */
export const dailyCashBoxes = transportes.table(
  "daily_cash_boxes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    date: date({ mode: "string" }).notNull(),
    status: dailyCashStatusEnum().notNull().default("open"),
    /** Whole pesos. */
    openingBalance: integer("opening_balance"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("daily_cash_boxes_user_date_uq").on(t.userId, t.date)],
);

/**
 * An expense (company EC1 or EGT) or an income (no company) of a box. Imported expenses carry the
 * voucher number of the accounting software (normalized, unique per company across all boxes); manual
 * ones have none.
 */
export const dailyCashEntries = transportes.table(
  "daily_cash_entries",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    boxId: integer("box_id")
      .notNull()
      .references(() => dailyCashBoxes.id, { onDelete: "cascade" }),
    kind: dailyCashKindEnum().notNull(),
    company: dailyCashCompanyEnum(),
    voucherNumber: text("voucher_number"),
    detail: text().notNull(),
    /** Whole pesos. */
    value: integer().notNull(),
    source: dailyCashSourceEnum().notNull().default("manual"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("daily_cash_entries_box_idx").on(t.boxId),
    uniqueIndex("daily_cash_entries_voucher_uq")
      .on(t.company, t.voucherNumber)
      .where(sql`${t.voucherNumber} is not null`),
    check("daily_cash_entries_value_positive", sql`${t.value} > 0`),
    check(
      "daily_cash_entries_company_by_kind",
      sql`(${t.kind} = 'expense' and ${t.company} is not null) or (${t.kind} = 'income' and ${t.company} is null)`,
    ),
  ],
);

/** The arqueo of a box: how many bills or coins of each denomination were counted (zeros are not stored). */
export const dailyCashCounts = transportes.table(
  "daily_cash_counts",
  {
    boxId: integer("box_id")
      .notNull()
      .references(() => dailyCashBoxes.id, { onDelete: "cascade" }),
    denomination: integer().notNull(),
    quantity: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.boxId, t.denomination] }), check("daily_cash_counts_quantity_positive", sql`${t.quantity} > 0`)],
);

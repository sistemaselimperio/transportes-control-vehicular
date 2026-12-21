import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ClientLastArrival } from "../domain/client-alerts";

/**
 * Every client that has arrivals, with the Bogotá day of its latest one. An arrival is a fulfilled turn
 * (`cumplido`, with an arrival time) that has an active stop at a finca of the client. Clients without
 * arrivals are not returned: they are never alerted.
 */
export async function loadClientsLastArrival(): Promise<ClientLastArrival[]> {
  return db
    .select({
      id: schema.clients.id,
      name: schema.clients.name,
      nit: schema.clients.nit,
      lastArrivalDate: sql<string | null>`to_char(max((${schema.turns.arrivedAt} at time zone 'America/Bogota')::date), 'YYYY-MM-DD')`,
    })
    .from(schema.turns)
    .innerJoin(
      schema.turnStops,
      and(eq(schema.turnStops.turnId, schema.turns.id), eq(schema.turnStops.status, "activa")),
    )
    .innerJoin(schema.clientLocations, eq(schema.clientLocations.id, schema.turnStops.clientLocationId))
    .innerJoin(schema.clients, eq(schema.clients.id, schema.clientLocations.clientId))
    .where(and(eq(schema.turns.status, "cumplido"), isNotNull(schema.turns.arrivedAt)))
    .groupBy(schema.clients.id);
}

CREATE TABLE "transportes"."turn_stops" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."turn_stops_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"turn_id" integer NOT NULL,
	"position" integer NOT NULL,
	"status" text DEFAULT 'activa' NOT NULL,
	"remission_number" text,
	"destination" text,
	"maps_url" text,
	"weight_tons" numeric(9, 3),
	"file_path" text,
	"client_location_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" text,
	CONSTRAINT "turn_stops_status_valid" CHECK ("transportes"."turn_stops"."status" in ('activa', 'cancelada')),
	CONSTRAINT "turn_stops_position_positive" CHECK ("transportes"."turn_stops"."position" > 0),
	CONSTRAINT "turn_stops_weight_positive" CHECK ("transportes"."turn_stops"."weight_tons" is null or "transportes"."turn_stops"."weight_tons" > 0),
	CONSTRAINT "turn_stops_place_present" CHECK ("transportes"."turn_stops"."destination" is not null or "transportes"."turn_stops"."client_location_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "transportes"."turns" ALTER COLUMN "destination" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."user" ADD COLUMN "requires_client_location" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD CONSTRAINT "turn_stops_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "transportes"."turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD CONSTRAINT "turn_stops_client_location_id_client_locations_id_fk" FOREIGN KEY ("client_location_id") REFERENCES "comercial"."client_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD CONSTRAINT "turn_stops_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "turn_stops_location_idx" ON "transportes"."turn_stops" USING btree ("client_location_id");--> statement-breakpoint
CREATE UNIQUE INDEX "turn_stops_turn_position_uq" ON "transportes"."turn_stops" USING btree ("turn_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "turn_stops_remission_active_uq" ON "transportes"."turn_stops" USING btree ("remission_number") WHERE remission_number is not null and status = 'activa';--> statement-breakpoint
-- Sandra must pick a client and finca for every stop (same username match as 0046).
UPDATE "transportes"."user" SET "requires_client_location" = true WHERE "username" = 'sandra';--> statement-breakpoint
-- Backfill: every existing request becomes one stop (position 1) from its single-remission columns. The status
-- mirrors the request (cancelado -> cancelada, the rest activa). The new unique index only holds the active
-- stops, while the old one let a no_cumplido request share its number with a later live one (or with another
-- no_cumplido): those stops are copied as cancelada so the index can be built. Nothing is deleted.
INSERT INTO "transportes"."turn_stops" ("turn_id", "position", "status", "remission_number", "destination", "weight_tons", "file_path", "created_at", "cancelled_at", "cancelled_by")
SELECT
  t."id",
  1,
  CASE
    WHEN t."status" = 'cancelado' THEN 'cancelada'
    WHEN t."status" = 'no_cumplido' AND t."remission_number" IS NOT NULL AND (
      EXISTS (SELECT 1 FROM "transportes"."turns" o WHERE o."remission_number" = t."remission_number" AND o."id" <> t."id" AND o."status" NOT IN ('cancelado', 'no_cumplido'))
      OR EXISTS (SELECT 1 FROM "transportes"."turns" o WHERE o."remission_number" = t."remission_number" AND o."id" > t."id" AND o."status" = 'no_cumplido')
    ) THEN 'cancelada'
    ELSE 'activa'
  END,
  t."remission_number",
  t."destination",
  t."weight_tons",
  t."file_path",
  t."created_at",
  t."cancelled_at",
  t."cancelled_by"
FROM "transportes"."turns" t;

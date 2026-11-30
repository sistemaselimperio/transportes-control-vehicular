ALTER TABLE "transportes"."turns" ALTER COLUMN "product" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "status" text DEFAULT 'pendiente' NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "remission_number" text;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "weight_tons" numeric(9, 3);--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "file_path" text;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "estimated_duration_minutes" integer;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "departed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "arrived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "not_fulfilled_reason" text;--> statement-breakpoint
-- Backfill the explicit status of the existing requests: cancelled stay cancelado, with a vehicle asignado, otherwise pendiente.
UPDATE "transportes"."turns" SET "status" = CASE
  WHEN "cancelled_at" IS NOT NULL THEN 'cancelado'
  WHEN "vehicle_id" IS NOT NULL THEN 'asignado'
  ELSE 'pendiente'
END;--> statement-breakpoint
CREATE INDEX "turns_vehicle_status_idx" ON "transportes"."turns" USING btree ("vehicle_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "turns_remission_active_uq" ON "transportes"."turns" USING btree ("remission_number") WHERE remission_number is not null and status not in ('cancelado', 'no_cumplido');--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD CONSTRAINT "turns_status_valid" CHECK ("transportes"."turns"."status" in ('pendiente', 'asignado', 'en_camino', 'cumplido', 'no_cumplido', 'cancelado'));--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD CONSTRAINT "turns_weight_positive" CHECK ("transportes"."turns"."weight_tons" is null or "transportes"."turns"."weight_tons" > 0);--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD CONSTRAINT "turns_estimated_duration_positive" CHECK ("transportes"."turns"."estimated_duration_minutes" is null or "transportes"."turns"."estimated_duration_minutes" > 0);
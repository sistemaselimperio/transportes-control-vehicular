ALTER TABLE "transportes"."turn_days" ADD COLUMN "early_opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transportes"."turn_days" ADD COLUMN "early_closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transportes"."turn_days" ADD COLUMN "day_window_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD COLUMN "origin" text DEFAULT 'del_dia' NOT NULL;--> statement-breakpoint
-- Existing jornadas get an anticipada window of 07:00 - 17:00 (Bogotá) on the previous working day (Monday: the Saturday before; Sunday: Saturday). Existing requests stay "del_dia" through the column default.
UPDATE "transportes"."turn_days" SET
	"early_opens_at" = (("date" - CASE WHEN extract(dow FROM "date") = 1 THEN 2 ELSE 1 END)::timestamp + time '07:00') AT TIME ZONE 'America/Bogota',
	"early_closes_at" = (("date" - CASE WHEN extract(dow FROM "date") = 1 THEN 2 ELSE 1 END)::timestamp + time '17:00') AT TIME ZONE 'America/Bogota';--> statement-breakpoint
ALTER TABLE "transportes"."turn_days" ALTER COLUMN "early_opens_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."turn_days" ALTER COLUMN "early_closes_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."turn_days" ADD CONSTRAINT "turn_days_early_window_valid" CHECK ("transportes"."turn_days"."early_opens_at" < "transportes"."turn_days"."early_closes_at");--> statement-breakpoint
ALTER TABLE "transportes"."turns" ADD CONSTRAINT "turns_origin_valid" CHECK ("transportes"."turns"."origin" in ('anticipada', 'del_dia'));

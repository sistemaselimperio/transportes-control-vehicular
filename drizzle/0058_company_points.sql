CREATE TABLE "transportes"."company_points" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."company_points_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"punto_id" uuid,
	"code" text,
	"name" text,
	"address" text,
	"maps_url" text,
	"latitude" numeric(10, 7),
	"longitude" numeric(10, 7),
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_points_identity" CHECK ("transportes"."company_points"."punto_id" is not null or ("transportes"."company_points"."code" is not null and "transportes"."company_points"."name" is not null))
);
--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" DROP CONSTRAINT "turn_stops_place_present";--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD COLUMN "company_point_id" integer;--> statement-breakpoint
ALTER TABLE "transportes"."user" ADD COLUMN "requires_company_point" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."company_points" ADD CONSTRAINT "company_points_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_points_punto_uq" ON "transportes"."company_points" USING btree ("punto_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_points_code_uq" ON "transportes"."company_points" USING btree ("code");--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD CONSTRAINT "turn_stops_company_point_id_company_points_id_fk" FOREIGN KEY ("company_point_id") REFERENCES "transportes"."company_points"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "turn_stops_company_point_idx" ON "transportes"."turn_stops" USING btree ("company_point_id");--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD CONSTRAINT "turn_stops_place_present" CHECK ("transportes"."turn_stops"."destination" is not null or "transportes"."turn_stops"."client_location_id" is not null or "transportes"."turn_stops"."company_point_id" is not null);--> statement-breakpoint
ALTER TABLE "transportes"."turn_stops" ADD CONSTRAINT "turn_stops_one_link" CHECK ("transportes"."turn_stops"."client_location_id" is null or "transportes"."turn_stops"."company_point_id" is null);--> statement-breakpoint
-- Yohana must pick a company point for every stop (same username match as 0046 and 0057).
UPDATE "transportes"."user" SET "requires_company_point" = true WHERE "username" = 'yohana';

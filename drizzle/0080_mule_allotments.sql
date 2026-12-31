CREATE TABLE "transportes"."mule_allotment_changes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."mule_allotment_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"date" date NOT NULL,
	"vehicle_id" integer,
	"plate" text NOT NULL,
	"action" text NOT NULL,
	"from_group" text,
	"to_group" text,
	"from_status" text,
	"to_status" text,
	"changed_by" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mule_allotment_changes_action_valid" CHECK ("transportes"."mule_allotment_changes"."action" in ('assign', 'move', 'confirm', 'unconfirm', 'remove'))
);
--> statement-breakpoint
CREATE TABLE "transportes"."mule_allotments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."mule_allotments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"date" date NOT NULL,
	"vehicle_id" integer,
	"plate" text NOT NULL,
	"group_key" text NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mule_allotments_group_valid" CHECK ("transportes"."mule_allotments"."group_key" in ('esperanza', 'maria', 'yohana')),
	CONSTRAINT "mule_allotments_status_valid" CHECK ("transportes"."mule_allotments"."status" in ('pendiente', 'confirmada'))
);
--> statement-breakpoint
CREATE TABLE "transportes"."mule_day_notes" (
	"date" date PRIMARY KEY NOT NULL,
	"note" text NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mule_day_notes_length" CHECK (char_length("transportes"."mule_day_notes"."note") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "transportes"."mule_allotment_changes" ADD CONSTRAINT "mule_allotment_changes_changed_by_user_id_fk" FOREIGN KEY ("changed_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."mule_allotments" ADD CONSTRAINT "mule_allotments_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "transportes"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."mule_allotments" ADD CONSTRAINT "mule_allotments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."mule_allotments" ADD CONSTRAINT "mule_allotments_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."mule_day_notes" ADD CONSTRAINT "mule_day_notes_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mule_allotment_changes_date_vehicle_idx" ON "transportes"."mule_allotment_changes" USING btree ("date","vehicle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mule_allotments_date_vehicle_uq" ON "transportes"."mule_allotments" USING btree ("date","vehicle_id");--> statement-breakpoint
CREATE INDEX "mule_allotments_date_idx" ON "transportes"."mule_allotments" USING btree ("date");
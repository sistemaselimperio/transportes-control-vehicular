CREATE TABLE "transportes"."load_schedules" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."load_schedules_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"date" date NOT NULL,
	"vehicle_id" integer,
	"plate" text NOT NULL,
	"proposed_vehicle_id" integer,
	"proposed_plate" text,
	"supplier" "comercial"."load_supplier" NOT NULL,
	"destinations" text NOT NULL,
	"weight_tons" numeric(9, 3) NOT NULL,
	"status" text DEFAULT 'por_confirmar' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"confirmed_by" text,
	"confirmed_at" timestamp with time zone,
	"departed_at" timestamp with time zone,
	"arrived_at" timestamp with time zone,
	"cancelled_by" text,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "load_schedules_status_valid" CHECK ("transportes"."load_schedules"."status" in ('por_confirmar', 'confirmado', 'en_camino', 'cumplido', 'cancelado')),
	CONSTRAINT "load_schedules_weight_positive" CHECK ("transportes"."load_schedules"."weight_tons" > 0),
	CONSTRAINT "load_schedules_destinations_length" CHECK (char_length("transportes"."load_schedules"."destinations") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "transportes"."load_schedules" ADD CONSTRAINT "load_schedules_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "transportes"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."load_schedules" ADD CONSTRAINT "load_schedules_proposed_vehicle_id_vehicles_id_fk" FOREIGN KEY ("proposed_vehicle_id") REFERENCES "transportes"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."load_schedules" ADD CONSTRAINT "load_schedules_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."load_schedules" ADD CONSTRAINT "load_schedules_confirmed_by_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."load_schedules" ADD CONSTRAINT "load_schedules_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "load_schedules_date_idx" ON "transportes"."load_schedules" USING btree ("date");--> statement-breakpoint
CREATE INDEX "load_schedules_status_date_idx" ON "transportes"."load_schedules" USING btree ("status","date");
CREATE TABLE "recursos_humanos"."import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_name" text NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"created_count" integer DEFAULT 0 NOT NULL,
	"updated_count" integer DEFAULT 0 NOT NULL,
	"error_count" integer DEFAULT 0 NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."terminations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"type" text DEFAULT 'vencimiento' NOT NULL,
	"exit_date" date NOT NULL,
	"reason" text,
	"settlement_paid" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."import_batches" ADD CONSTRAINT "import_batches_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."terminations" ADD CONSTRAINT "terminations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "terminations_employee_idx" ON "recursos_humanos"."terminations" USING btree ("employee_id");
--> statement-breakpoint
-- Same lockdown as 0064: no Data API access, and row level security without policies for every non-owner role.
ALTER TABLE "recursos_humanos"."terminations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."import_batches" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  data_api_role text;
BEGIN
  FOREACH data_api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = data_api_role) THEN
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."terminations" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."import_batches" FROM %I', data_api_role);
    END IF;
  END LOOP;
END $$;

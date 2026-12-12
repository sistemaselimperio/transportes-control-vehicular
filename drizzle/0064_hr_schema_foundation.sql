CREATE SCHEMA "recursos_humanos";
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"nit" text,
	"logo_path" text,
	"logo_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cedula" text NOT NULL,
	"company_id" uuid,
	"full_name" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"id_type" text DEFAULT 'cc' NOT NULL,
	"id_issue_place" text,
	"email" text,
	"phone" text,
	"landline" text,
	"address" text,
	"municipality" text,
	"position" text,
	"work_location" text,
	"work_schedule" text DEFAULT '6:00am - 4:00pm',
	"folder_number" text,
	"contract_type" text DEFAULT 'fijo' NOT NULL,
	"contract_end_date" date,
	"contract_note" text,
	"hire_date" date,
	"exit_date" date,
	"status" text DEFAULT 'activo' NOT NULL,
	"has_medical_exam" boolean DEFAULT false NOT NULL,
	"medical_exam_date" date,
	"eps" text,
	"arl" text,
	"pension_fund" text,
	"severance_fund" text,
	"compensation_fund" text,
	"bank_name" text,
	"bank_account_type" text,
	"bank_account_number" text,
	"contact1_name" text,
	"contact1_phone" text,
	"contact1_relationship" text,
	"contact2_name" text,
	"contact2_phone" text,
	"contact2_relationship" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_cedula_unique" UNIQUE("cedula")
);
--> statement-breakpoint
ALTER TABLE "transportes"."user" ADD COLUMN "has_human_resources" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."employees" ADD CONSTRAINT "employees_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "recursos_humanos"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employees_status_idx" ON "recursos_humanos"."employees" USING btree ("status");--> statement-breakpoint
CREATE INDEX "employees_company_idx" ON "recursos_humanos"."employees" USING btree ("company_id");
--> statement-breakpoint
-- Same lockdown as 0047 for the new schema: the app reaches it through a direct Postgres connection
-- only, never the Data API (PostgREST). Employee records hold personal and bank data, so the Data API
-- roles get no access and row level security with no policies denies every non-owner role.
DO $$
DECLARE
  data_api_role text;
BEGIN
  FOREACH data_api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = data_api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA recursos_humanos FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA recursos_humanos FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA recursos_humanos FROM %I', data_api_role);
      EXECUTE format('REVOKE USAGE ON SCHEMA recursos_humanos FROM %I', data_api_role);
      -- Tables, sequences and functions this role creates later start closed too.
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA recursos_humanos REVOKE ALL ON TABLES FROM %I', data_api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA recursos_humanos REVOKE ALL ON SEQUENCES FROM %I', data_api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA recursos_humanos REVOKE ALL ON FUNCTIONS FROM %I', data_api_role);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."companies" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."employees" ENABLE ROW LEVEL SECURITY;

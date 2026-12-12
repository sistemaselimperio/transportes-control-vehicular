CREATE TABLE "recursos_humanos"."holidays" (
	"date" date PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"year" integer NOT NULL,
	"source" text DEFAULT 'api' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."incapacities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"type" text DEFAULT 'general' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"certificate_path" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."leaves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"type" text DEFAULT 'sin_pago' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"days" numeric(5, 1) DEFAULT '1' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."licenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"type" text DEFAULT 'maternidad' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"days" numeric DEFAULT '1' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."payroll_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"base_days" numeric(5, 1) DEFAULT '15' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_periods_employee_id_period_key_unique" UNIQUE("employee_id","period_key")
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."vacation_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"entitled_days" numeric(5, 1) DEFAULT '15' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vacation_entitlements_employee_id_year_unique" UNIQUE("employee_id","year")
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."vacations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"days" numeric DEFAULT '1' NOT NULL,
	"destination" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."incapacities" ADD CONSTRAINT "incapacities_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."leaves" ADD CONSTRAINT "leaves_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."licenses" ADD CONSTRAINT "licenses_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."payroll_periods" ADD CONSTRAINT "payroll_periods_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."vacation_entitlements" ADD CONSTRAINT "vacation_entitlements_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."vacations" ADD CONSTRAINT "vacations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incapacities_employee_idx" ON "recursos_humanos"."incapacities" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "leaves_employee_idx" ON "recursos_humanos"."leaves" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "vacations_employee_idx" ON "recursos_humanos"."vacations" USING btree ("employee_id");
--> statement-breakpoint
-- Same lockdown as 0064/0065: no Data API access, and row level security without policies for every non-owner role.
ALTER TABLE "recursos_humanos"."incapacities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."leaves" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."licenses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."vacations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."vacation_entitlements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."payroll_periods" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."holidays" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  data_api_role text;
BEGIN
  FOREACH data_api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = data_api_role) THEN
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."incapacities" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."leaves" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."licenses" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."vacations" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."vacation_entitlements" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."payroll_periods" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."holidays" FROM %I', data_api_role);
    END IF;
  END LOOP;
END $$;

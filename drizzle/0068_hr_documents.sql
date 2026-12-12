CREATE TABLE "recursos_humanos"."document_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'general' NOT NULL,
	"description" text,
	"file_path" text,
	"body" text DEFAULT '' NOT NULL,
	"company_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."generated_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid,
	"template_name" text NOT NULL,
	"employee_id" uuid,
	"employee_name" text NOT NULL,
	"company_name" text,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recursos_humanos"."shared_liquidaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid,
	"employee_name" text NOT NULL,
	"kind" text DEFAULT 'liquidacion' NOT NULL,
	"data" jsonb NOT NULL,
	"logo_path" text,
	"firma" text,
	"signed_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shared_liquidaciones_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."document_templates" ADD CONSTRAINT "document_templates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "recursos_humanos"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."generated_documents" ADD CONSTRAINT "generated_documents_template_id_document_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "recursos_humanos"."document_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."generated_documents" ADD CONSTRAINT "generated_documents_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."shared_liquidaciones" ADD CONSTRAINT "shared_liquidaciones_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "recursos_humanos"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."shared_liquidaciones" ADD CONSTRAINT "shared_liquidaciones_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."document_templates" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."generated_documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "recursos_humanos"."shared_liquidaciones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  data_api_role text;
BEGIN
  FOREACH data_api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = data_api_role) THEN
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."document_templates" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."generated_documents" FROM %I', data_api_role);
      EXECUTE format('REVOKE ALL ON "recursos_humanos"."shared_liquidaciones" FROM %I', data_api_role);
    END IF;
  END LOOP;
END $$;

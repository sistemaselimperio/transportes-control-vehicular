ALTER TABLE "recursos_humanos"."generated_documents" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."generated_documents" ADD COLUMN "data" jsonb;--> statement-breakpoint
ALTER TABLE "recursos_humanos"."shared_liquidaciones" ADD COLUMN "link_renewed_at" timestamp with time zone;
CREATE TABLE "transportes"."cargo_bulletin_sync" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"last_publication" integer NOT NULL,
	"attempted_at" timestamp with time zone NOT NULL,
	"succeeded_at" timestamp with time zone,
	CONSTRAINT "cargo_bulletin_sync_single_row" CHECK ("transportes"."cargo_bulletin_sync"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "transportes"."cargo_bulletins" (
	"id" integer PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"last_date" date,
	"days" jsonb NOT NULL,
	"roads" jsonb NOT NULL,
	"exempt_roads" jsonb NOT NULL,
	"problems" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "cargo_bulletins_last_date_idx" ON "transportes"."cargo_bulletins" USING btree ("last_date");
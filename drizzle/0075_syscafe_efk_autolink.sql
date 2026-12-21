CREATE TABLE "transportes"."syscafe_efk" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."syscafe_efk_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"number" text NOT NULL,
	"date" date NOT NULL,
	"nit" text NOT NULL,
	"value" integer NOT NULL,
	"detail" text NOT NULL,
	"plates" text[] DEFAULT '{}'::text[] NOT NULL,
	"annulled" boolean DEFAULT false NOT NULL,
	"auto_link_blocked" boolean DEFAULT false NOT NULL,
	"recorded_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "syscafe_efk_value_non_negative" CHECK ("transportes"."syscafe_efk"."value" >= 0)
);
--> statement-breakpoint
ALTER TABLE "transportes"."petty_cash_expenses" ADD COLUMN "efk_source" text;--> statement-breakpoint
CREATE UNIQUE INDEX "syscafe_efk_number_uq" ON "transportes"."syscafe_efk" USING btree ("number");--> statement-breakpoint
CREATE INDEX "syscafe_efk_date_idx" ON "transportes"."syscafe_efk" USING btree ("date");
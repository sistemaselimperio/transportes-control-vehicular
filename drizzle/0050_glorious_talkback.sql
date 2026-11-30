CREATE TABLE "transportes"."cotero_bag_tariffs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."cotero_bag_tariffs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"valid_from" date NOT NULL,
	"price_per_bag" integer NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cotero_bag_tariffs_price_positive" CHECK ("transportes"."cotero_bag_tariffs"."price_per_bag" > 0)
);
--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ALTER COLUMN "tons" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."cotero_profiles" ADD COLUMN "pay_unit" text DEFAULT 'ton' NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ADD COLUMN "pay_unit" text DEFAULT 'ton' NOT NULL;--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ADD COLUMN "bags" integer;--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ADD COLUMN "tariff_per_bag" integer;--> statement-breakpoint
ALTER TABLE "transportes"."cotero_bag_tariffs" ADD CONSTRAINT "cotero_bag_tariffs_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cotero_bag_tariffs_valid_from_uq" ON "transportes"."cotero_bag_tariffs" USING btree ("valid_from");--> statement-breakpoint
ALTER TABLE "transportes"."cotero_profiles" ADD CONSTRAINT "cotero_profiles_pay_unit_valid" CHECK ("transportes"."cotero_profiles"."pay_unit" in ('ton', 'bag'));--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ADD CONSTRAINT "cotero_receipts_pay_unit_valid" CHECK ("transportes"."cotero_receipts"."pay_unit" in ('ton', 'bag'));--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ADD CONSTRAINT "cotero_receipts_bags_positive" CHECK ("transportes"."cotero_receipts"."bags" > 0);--> statement-breakpoint
ALTER TABLE "transportes"."cotero_receipts" ADD CONSTRAINT "cotero_receipts_quantity_present" CHECK (("transportes"."cotero_receipts"."pay_unit" = 'ton' and "transportes"."cotero_receipts"."tons" is not null) or ("transportes"."cotero_receipts"."pay_unit" = 'bag' and "transportes"."cotero_receipts"."bags" is not null));--> statement-breakpoint
-- Same defense as 0047 for the new table: RLS with no policies (the owning app role bypasses it).
ALTER TABLE "transportes"."cotero_bag_tariffs" ENABLE ROW LEVEL SECURITY;

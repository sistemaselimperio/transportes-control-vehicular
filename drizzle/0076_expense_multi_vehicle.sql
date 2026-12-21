CREATE TABLE "transportes"."petty_cash_expense_vehicles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transportes"."petty_cash_expense_vehicles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"expense_id" integer NOT NULL,
	"vehicle_id" integer,
	"vehicle_label" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
DROP INDEX "transportes"."vehicle_services_petty_cash_expense_uq";--> statement-breakpoint
ALTER TABLE "transportes"."petty_cash_expense_vehicles" ADD CONSTRAINT "petty_cash_expense_vehicles_expense_id_petty_cash_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "transportes"."petty_cash_expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transportes"."petty_cash_expense_vehicles" ADD CONSTRAINT "petty_cash_expense_vehicles_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "transportes"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "petty_cash_expense_vehicles_expense_vehicle_uq" ON "transportes"."petty_cash_expense_vehicles" USING btree ("expense_id","vehicle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_services_petty_cash_expense_uq" ON "transportes"."vehicle_services" USING btree ("petty_cash_expense_id","vehicle_id");
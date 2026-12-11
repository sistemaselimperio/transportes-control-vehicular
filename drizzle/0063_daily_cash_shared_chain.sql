ALTER TABLE "transportes"."user" RENAME COLUMN "daily_cash_view_of" TO "daily_cash_member_of";--> statement-breakpoint
ALTER TABLE "transportes"."user" RENAME CONSTRAINT "user_daily_cash_view_of_user_id_fk" TO "user_daily_cash_member_of_user_id_fk";--> statement-breakpoint
ALTER TABLE "transportes"."daily_cash_boxes" ADD COLUMN "created_by" text;--> statement-breakpoint
UPDATE "transportes"."daily_cash_boxes" SET "created_by" = "user_id";--> statement-breakpoint
ALTER TABLE "transportes"."daily_cash_boxes" ADD CONSTRAINT "daily_cash_boxes_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "transportes"."user"("id") ON DELETE set null ON UPDATE no action;
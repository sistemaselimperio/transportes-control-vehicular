-- Database guards for rules the app already enforces with a check before writing (racy on its own):
-- one owner per document number, one driver per national ID, and one open ownership and one open
-- driver assignment per vehicle. Rows imported from spreadsheets may already break a rule, so each
-- index is created only when its data is clean; otherwise it is skipped with a notice (find the
-- offending rows with the query in the notice, fix them, and create the index by hand).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "transportes"."owners" WHERE document_number IS NOT NULL GROUP BY document_number HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "owners_document_number_uq" ON "transportes"."owners" USING btree ("document_number") WHERE document_number is not null;
  ELSE
    RAISE NOTICE 'owners_document_number_uq skipped: SELECT document_number FROM transportes.owners WHERE document_number IS NOT NULL GROUP BY 1 HAVING count(*) > 1';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "transportes"."drivers" WHERE national_id IS NOT NULL GROUP BY national_id HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "drivers_national_id_uq" ON "transportes"."drivers" USING btree ("national_id") WHERE national_id is not null;
  ELSE
    RAISE NOTICE 'drivers_national_id_uq skipped: SELECT national_id FROM transportes.drivers WHERE national_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "transportes"."ownerships" WHERE to_date IS NULL GROUP BY vehicle_id HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "ownerships_vehicle_open_uq" ON "transportes"."ownerships" USING btree ("vehicle_id") WHERE to_date is null;
  ELSE
    RAISE NOTICE 'ownerships_vehicle_open_uq skipped: SELECT vehicle_id FROM transportes.ownerships WHERE to_date IS NULL GROUP BY 1 HAVING count(*) > 1';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "transportes"."driver_assignments" WHERE to_date IS NULL GROUP BY vehicle_id HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "driver_assignments_vehicle_open_uq" ON "transportes"."driver_assignments" USING btree ("vehicle_id") WHERE to_date is null;
  ELSE
    RAISE NOTICE 'driver_assignments_vehicle_open_uq skipped: SELECT vehicle_id FROM transportes.driver_assignments WHERE to_date IS NULL GROUP BY 1 HAVING count(*) > 1';
  END IF;
END $$;

-- Defense in depth for the shared Supabase project: the app reads and writes through a direct
-- Postgres connection only, never through the Data API (PostgREST). Close both schemas to the
-- Data API roles, so an exposed-schema setting or a stray grant can never reach the auth tables
-- (password hashes, sessions) or company data with the public anon key.
DO $$
DECLARE
  data_api_role text;
  target_schema text;
  t record;
BEGIN
  FOREACH data_api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = data_api_role) THEN
      FOREACH target_schema IN ARRAY ARRAY['transportes', 'comercial'] LOOP
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM %I', target_schema, data_api_role);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM %I', target_schema, data_api_role);
        EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA %I FROM %I', target_schema, data_api_role);
        EXECUTE format('REVOKE USAGE ON SCHEMA %I FROM %I', target_schema, data_api_role);
        -- Tables, sequences and functions this role creates later start closed too.
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON TABLES FROM %I', target_schema, data_api_role);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON SEQUENCES FROM %I', target_schema, data_api_role);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON FUNCTIONS FROM %I', target_schema, data_api_role);
      END LOOP;
    END IF;
  END LOOP;

  -- Row level security with no policies denies every non-owner role. Only tables owned by the
  -- migration role (the app's own role) are touched: the owner bypasses RLS, so the app keeps
  -- working, while a table owned by anyone else is left alone rather than locked out by surprise.
  FOR t IN
    SELECT n.nspname, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('transportes', 'comercial')
      AND c.relkind IN ('r', 'p')
      AND pg_get_userbyid(c.relowner) = current_user
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.nspname, t.relname);
  END LOOP;
END $$;

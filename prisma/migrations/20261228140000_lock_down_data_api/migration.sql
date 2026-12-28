-- Supabase exposes the public schema through its Data API (PostgREST) to the
-- `anon` and `authenticated` roles, whose key ships in every browser. The app
-- never reads tables that way: all data goes through Prisma as the table
-- owner, and the browser uses Supabase only for realtime broadcast. So:
--   1. turn on row level security on every table, with no policies, so those
--      roles see nothing even if a grant comes back;
--   2. take away their grants on everything in the schema, now and for
--      tables, sequences and functions created later.
-- The table owner is not subject to RLS (it is not FORCEd), so Prisma keeps
-- working. The role checks keep this runnable on plain Postgres, where the
-- Supabase roles don't exist.

DO $$
DECLARE
  t record;
  r text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END
$$;

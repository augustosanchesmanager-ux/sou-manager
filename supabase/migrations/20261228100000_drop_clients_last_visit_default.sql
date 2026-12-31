-- Remove DEFAULT now() de clients.last_visit para que novos clientes
-- (via app, create_public_booking ou importação) nasçam com last_visit = NULL ("Sem Visitas").
-- Rollback:
--   ALTER TABLE public.clients ALTER COLUMN last_visit SET DEFAULT now();

ALTER TABLE public.clients
  ALTER COLUMN last_visit DROP DEFAULT;

DO $$
DECLARE
  v_schema text;
BEGIN
  FOREACH v_schema IN ARRAY ARRAY['barber', 'auto', 'club', 'estetica']
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = v_schema AND c.relname = 'clients' AND c.relkind = 'r'
    ) THEN
      EXECUTE format('ALTER TABLE %I.clients ALTER COLUMN last_visit DROP DEFAULT', v_schema);
    END IF;
  END LOOP;
END $$;

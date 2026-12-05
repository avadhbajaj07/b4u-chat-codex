-- Fresh projects require explicit grants in addition to row-level security.
-- Grant dashboard users only the operations defined by existing RLS policies.
DO $$
DECLARE
  policy_record record;
  privilege_name text;
BEGIN
  FOR policy_record IN
    SELECT DISTINCT policies.tablename, policies.cmd
    FROM pg_policies AS policies
    JOIN pg_class AS tables ON tables.relname = policies.tablename
    JOIN pg_namespace AS namespaces ON namespaces.oid = tables.relnamespace
    WHERE policies.schemaname = 'public'
      AND namespaces.nspname = 'public'
      AND tables.relrowsecurity
      AND policies.roles && ARRAY['public', 'authenticated']::name[]
  LOOP
    FOREACH privilege_name IN ARRAY
      CASE policy_record.cmd
        WHEN 'ALL' THEN ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']
        ELSE ARRAY[policy_record.cmd]
      END
    LOOP
      -- The notifications migration grants UPDATE only on read_at.
      IF policy_record.tablename = 'notifications' AND privilege_name = 'UPDATE' THEN
        CONTINUE;
      END IF;
      EXECUTE format('GRANT %s ON TABLE public.%I TO authenticated', privilege_name, policy_record.tablename);
    END LOOP;
  END LOOP;
END
$$;

-- Server-side webhook and cron clients need their ordinary Data API grants.
-- Restrict this to RLS-protected app tables and the two server-only views.
DO $$
DECLARE
  table_name text;
BEGIN
  FOR table_name IN
    SELECT tables.relname
    FROM pg_class AS tables
    JOIN pg_namespace AS namespaces ON namespaces.oid = tables.relnamespace
    WHERE namespaces.nspname = 'public'
      AND tables.relkind IN ('r', 'p')
      AND tables.relrowsecurity
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', table_name);
  END LOOP;
END
$$;

REVOKE ALL ON public.whatsapp_templates, public.message_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.whatsapp_templates, public.message_log TO service_role;

-- Direct Meta billing leaves wallet writes to trusted server-side paths.
REVOKE EXECUTE ON FUNCTION public.deduct_wallet_balance(uuid, numeric, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.credit_wallet_balance(uuid, numeric, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;

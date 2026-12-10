-- ==============================================================================
-- Migration: 20261210133000_whatsapp_evolution_instances.sql
-- Description: Instancias multi-tenant WhatsApp (Evolution API v2 / WHATSAPP-BAILEYS)
-- Reference: ADR-062 (ACCEPTED)
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_whatsapp_instances (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  instance_name     TEXT NOT NULL UNIQUE,
  integration_type  TEXT NOT NULL DEFAULT 'WHATSAPP-BAILEYS'
                      CHECK (integration_type IN ('WHATSAPP-BAILEYS', 'WHATSAPP-BUSINESS')),
  status            TEXT NOT NULL DEFAULT 'disconnected'
                      CHECK (status IN ('disconnected', 'connecting', 'connected', 'error')),
  phone_number      TEXT NULL,
  profile_name      TEXT NULL,
  last_qr_code      TEXT NULL,
  last_qr_at        TIMESTAMPTZ NULL,
  last_connected_at TIMESTAMPTZ NULL,
  last_error        TEXT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_tenant_whatsapp_instance_name_not_empty CHECK (btrim(instance_name) <> '')
);

CREATE INDEX IF NOT EXISTS idx_tenant_whatsapp_instances_tenant_status
  ON public.tenant_whatsapp_instances (tenant_id, status);

ALTER TABLE public.tenant_whatsapp_instances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_whatsapp_instances_select ON public.tenant_whatsapp_instances;
CREATE POLICY tenant_whatsapp_instances_select
  ON public.tenant_whatsapp_instances
  FOR SELECT
  USING (
    tenant_id = public.current_tenant_id_from_auth_uid()
    OR public.current_is_super_admin_from_auth_uid()
  );

-- Mutações ocorrem exclusivamente via Edge Functions (evolution-manager / evolution-webhook)
-- com service_role, garantindo que nenhum cliente forje instance_name de outro tenant.
REVOKE ALL ON TABLE public.tenant_whatsapp_instances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tenant_whatsapp_instances TO authenticated;
GRANT ALL ON TABLE public.tenant_whatsapp_instances TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

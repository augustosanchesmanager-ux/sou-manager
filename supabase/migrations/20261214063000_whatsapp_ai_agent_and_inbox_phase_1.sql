-- ==============================================================================
-- Migration: 20261214063000_whatsapp_ai_agent_and_inbox_phase_1.sql
-- Description: Fundacao de dados da Inbox WhatsApp em Tempo Real e Agente IA
-- Reference: ADR-063 (ACCEPTED) — Subfase 1
-- Governance: Local migration only — DO NOT apply to STAGING/PROD before STOP GATE 1
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Configuracao do Agente WhatsApp por Tenant (1 linha por barbearia)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_agent_configs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  enabled               BOOLEAN NOT NULL DEFAULT false,
  agent_name            TEXT NOT NULL DEFAULT 'Assistente',
  tone                  TEXT NOT NULL DEFAULT 'friendly'
                          CHECK (tone IN ('friendly', 'professional', 'casual')),
  custom_instructions   TEXT NOT NULL DEFAULT '',
  handoff_pause_minutes INTEGER NOT NULL DEFAULT 60
                          CHECK (handoff_pause_minutes BETWEEN 15 AND 1440),
  debounce_seconds      INTEGER NOT NULL DEFAULT 6
                          CHECK (debounce_seconds BETWEEN 3 AND 15),
  daily_ai_limit        INTEGER NOT NULL DEFAULT 150
                          CHECK (daily_ai_limit >= 0),
  monthly_ai_limit      INTEGER NOT NULL DEFAULT 3000
                          CHECK (monthly_ai_limit >= 0),
  out_of_hours_only     BOOLEAN NOT NULL DEFAULT false,
  timezone              TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_whatsapp_agent_name_not_empty CHECK (btrim(agent_name) <> ''),
  CONSTRAINT chk_whatsapp_agent_timezone_not_empty CHECK (btrim(timezone) <> '')
);

ALTER TABLE public.whatsapp_agent_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_agent_configs_select ON public.whatsapp_agent_configs;
CREATE POLICY whatsapp_agent_configs_select
  ON public.whatsapp_agent_configs
  FOR SELECT
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = whatsapp_agent_configs.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente', 'receptionist', 'recepcionista')
      )
    )
  );

DROP POLICY IF EXISTS whatsapp_agent_configs_insert ON public.whatsapp_agent_configs;
CREATE POLICY whatsapp_agent_configs_insert
  ON public.whatsapp_agent_configs
  FOR INSERT
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND public.tenant_has_feature(tenant_id, 'whatsapp')
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = whatsapp_agent_configs.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  );

DROP POLICY IF EXISTS whatsapp_agent_configs_update ON public.whatsapp_agent_configs;
CREATE POLICY whatsapp_agent_configs_update
  ON public.whatsapp_agent_configs
  FOR UPDATE
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND public.tenant_has_feature(tenant_id, 'whatsapp')
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = whatsapp_agent_configs.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  )
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND public.tenant_has_feature(tenant_id, 'whatsapp')
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = whatsapp_agent_configs.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  );

REVOKE ALL ON TABLE public.whatsapp_agent_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.whatsapp_agent_configs TO authenticated;
GRANT ALL ON TABLE public.whatsapp_agent_configs TO service_role;

-- ------------------------------------------------------------------------------
-- 2. Conversas WhatsApp (RLS SELECT-only; mutacoes apenas via RPC / service_role)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  remote_jid            TEXT NOT NULL,
  contact_phone         TEXT NOT NULL,
  contact_name          TEXT NULL,
  client_id             UUID NULL REFERENCES public.clients(id) ON DELETE SET NULL,
  status                TEXT NOT NULL DEFAULT 'open'
                          CHECK (status IN ('open', 'archived')),
  ai_paused_until       TIMESTAMPTZ NULL,
  ai_pause_reason       TEXT NULL
                          CHECK (
                            ai_pause_reason IS NULL
                            OR ai_pause_reason IN (
                              'human_reply',
                              'customer_request',
                              'media_handoff',
                              'manual_toggle',
                              'quota_exceeded'
                            )
                          ),
  pending_ai_reply_at   TIMESTAMPTZ NULL,
  processing_locked_at  TIMESTAMPTZ NULL,
  unread_count          INTEGER NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_message_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_preview  TEXT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_conversations_tenant_remote_jid UNIQUE (tenant_id, remote_jid),
  CONSTRAINT chk_whatsapp_conversations_remote_jid_not_empty CHECK (btrim(remote_jid) <> ''),
  CONSTRAINT chk_whatsapp_conversations_phone_not_empty CHECK (btrim(contact_phone) <> '')
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_tenant_last_message
  ON public.whatsapp_conversations (tenant_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_pending_ai
  ON public.whatsapp_conversations (pending_ai_reply_at)
  WHERE pending_ai_reply_at IS NOT NULL;

ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_conversations_select ON public.whatsapp_conversations;
CREATE POLICY whatsapp_conversations_select
  ON public.whatsapp_conversations
  FOR SELECT
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = whatsapp_conversations.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente', 'receptionist', 'recepcionista')
      )
    )
  );

-- ADR-063: zero INSERT/UPDATE/DELETE direto por authenticated (protege colunas internas).
REVOKE ALL ON TABLE public.whatsapp_conversations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.whatsapp_conversations TO authenticated;
GRANT ALL ON TABLE public.whatsapp_conversations TO service_role;

-- ------------------------------------------------------------------------------
-- 3. Mensagens WhatsApp (RLS SELECT-only; escrita exclusiva via service_role)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  conversation_id      UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
  external_message_id  TEXT NULL,
  body_hash            TEXT NULL,
  direction            TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_type          TEXT NOT NULL
                         CHECK (sender_type IN ('customer', 'ai_agent', 'human_panel', 'human_phone')),
  sender_user_id       UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  message_type         TEXT NOT NULL DEFAULT 'text'
                         CHECK (message_type IN ('text', 'audio', 'image', 'video', 'document', 'sticker', 'other')),
  body                 TEXT NULL,
  media_metadata       JSONB NULL,
  delivery_status      TEXT NOT NULL DEFAULT 'sent'
                         CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'read', 'failed')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_whatsapp_messages_tenant_external_id
  ON public.whatsapp_messages (tenant_id, external_message_id)
  WHERE external_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_tenant_conv_created
  ON public.whatsapp_messages (tenant_id, conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_pending_echo
  ON public.whatsapp_messages (tenant_id, conversation_id, body_hash, created_at DESC)
  WHERE delivery_status = 'pending' AND external_message_id IS NULL;

ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_messages_select ON public.whatsapp_messages;
CREATE POLICY whatsapp_messages_select
  ON public.whatsapp_messages
  FOR SELECT
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = whatsapp_messages.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente', 'receptionist', 'recepcionista')
      )
    )
  );

REVOKE ALL ON TABLE public.whatsapp_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.whatsapp_messages TO authenticated;
GRANT ALL ON TABLE public.whatsapp_messages TO service_role;

-- ------------------------------------------------------------------------------
-- 4. RPCs Controladas de Operacao da Inbox (ADR-012 / ADR-021 / ADR-063)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_whatsapp_conversation_read(
  p_conversation_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid             UUID := auth.uid();
  v_is_super_admin  BOOLEAN := public.current_is_super_admin_from_auth_uid();
  v_auth_tenant_id  UUID := public.current_tenant_id_from_auth_uid();
  v_conv_tenant_id  UUID;
  v_role            TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authenticated user required' USING ERRCODE = '42501';
  END IF;

  IF p_conversation_id IS NULL THEN
    RAISE EXCEPTION 'Invalid argument: p_conversation_id is required' USING ERRCODE = '22023';
  END IF;

  SELECT c.tenant_id
    INTO v_conv_tenant_id
    FROM public.whatsapp_conversations c
   WHERE c.id = p_conversation_id;

  IF v_conv_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT COALESCE(v_is_super_admin, false) THEN
    IF v_auth_tenant_id IS NULL OR v_auth_tenant_id <> v_conv_tenant_id THEN
      RAISE EXCEPTION 'Forbidden: cross-tenant conversation access denied' USING ERRCODE = '42501';
    END IF;

    SELECT lower(p.role)
      INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid
       AND p.tenant_id = v_conv_tenant_id;

    IF v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'manager', 'gerente', 'receptionist', 'recepcionista') THEN
      RAISE EXCEPTION 'Forbidden: role not allowed to operate WhatsApp Inbox' USING ERRCODE = '42501';
    END IF;

    IF NOT public.tenant_has_feature(v_conv_tenant_id, 'whatsapp') THEN
      RAISE EXCEPTION 'Forbidden: WhatsApp feature unavailable for tenant' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.whatsapp_conversations
     SET unread_count = 0,
         updated_at = now()
   WHERE id = p_conversation_id
     AND tenant_id = v_conv_tenant_id;

  RETURN jsonb_build_object(
    'ok', true,
    'conversation_id', p_conversation_id,
    'unread_count', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_whatsapp_ai_pause(
  p_conversation_id UUID,
  p_paused          BOOLEAN,
  p_pause_minutes   INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid             UUID := auth.uid();
  v_is_super_admin  BOOLEAN := public.current_is_super_admin_from_auth_uid();
  v_auth_tenant_id  UUID := public.current_tenant_id_from_auth_uid();
  v_conv_tenant_id  UUID;
  v_role            TEXT;
  v_default_minutes INTEGER;
  v_effective_mins  INTEGER;
  v_paused_until    TIMESTAMPTZ;
  v_pause_reason    TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authenticated user required' USING ERRCODE = '42501';
  END IF;

  IF p_conversation_id IS NULL OR p_paused IS NULL THEN
    RAISE EXCEPTION 'Invalid arguments: p_conversation_id and p_paused are required' USING ERRCODE = '22023';
  END IF;

  SELECT c.tenant_id
    INTO v_conv_tenant_id
    FROM public.whatsapp_conversations c
   WHERE c.id = p_conversation_id;

  IF v_conv_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT COALESCE(v_is_super_admin, false) THEN
    IF v_auth_tenant_id IS NULL OR v_auth_tenant_id <> v_conv_tenant_id THEN
      RAISE EXCEPTION 'Forbidden: cross-tenant conversation access denied' USING ERRCODE = '42501';
    END IF;

    SELECT lower(p.role)
      INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid
       AND p.tenant_id = v_conv_tenant_id;

    IF v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'manager', 'gerente', 'receptionist', 'recepcionista') THEN
      RAISE EXCEPTION 'Forbidden: role not allowed to operate WhatsApp Inbox' USING ERRCODE = '42501';
    END IF;

    IF NOT public.tenant_has_feature(v_conv_tenant_id, 'whatsapp') THEN
      RAISE EXCEPTION 'Forbidden: WhatsApp feature unavailable for tenant' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_paused THEN
    SELECT cfg.handoff_pause_minutes
      INTO v_default_minutes
      FROM public.whatsapp_agent_configs cfg
     WHERE cfg.tenant_id = v_conv_tenant_id;

    v_effective_mins := LEAST(1440, GREATEST(15, COALESCE(p_pause_minutes, v_default_minutes, 60)));
    v_paused_until := now() + make_interval(mins => v_effective_mins);
    v_pause_reason := 'manual_toggle';

    UPDATE public.whatsapp_conversations
       SET ai_paused_until = v_paused_until,
           ai_pause_reason = v_pause_reason,
           pending_ai_reply_at = NULL,
           updated_at = now()
     WHERE id = p_conversation_id
       AND tenant_id = v_conv_tenant_id;
  ELSE
    v_paused_until := NULL;
    v_pause_reason := NULL;

    UPDATE public.whatsapp_conversations
       SET ai_paused_until = NULL,
           ai_pause_reason = NULL,
           updated_at = now()
     WHERE id = p_conversation_id
       AND tenant_id = v_conv_tenant_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'conversation_id', p_conversation_id,
    'ai_paused_until', v_paused_until,
    'ai_pause_reason', v_pause_reason
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_whatsapp_conversation(
  p_conversation_id UUID,
  p_archived        BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid             UUID := auth.uid();
  v_is_super_admin  BOOLEAN := public.current_is_super_admin_from_auth_uid();
  v_auth_tenant_id  UUID := public.current_tenant_id_from_auth_uid();
  v_conv_tenant_id  UUID;
  v_role            TEXT;
  v_next_status     TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authenticated user required' USING ERRCODE = '42501';
  END IF;

  IF p_conversation_id IS NULL OR p_archived IS NULL THEN
    RAISE EXCEPTION 'Invalid arguments: p_conversation_id and p_archived are required' USING ERRCODE = '22023';
  END IF;

  SELECT c.tenant_id
    INTO v_conv_tenant_id
    FROM public.whatsapp_conversations c
   WHERE c.id = p_conversation_id;

  IF v_conv_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT COALESCE(v_is_super_admin, false) THEN
    IF v_auth_tenant_id IS NULL OR v_auth_tenant_id <> v_conv_tenant_id THEN
      RAISE EXCEPTION 'Forbidden: cross-tenant conversation access denied' USING ERRCODE = '42501';
    END IF;

    SELECT lower(p.role)
      INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid
       AND p.tenant_id = v_conv_tenant_id;

    IF v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'manager', 'gerente', 'receptionist', 'recepcionista') THEN
      RAISE EXCEPTION 'Forbidden: role not allowed to operate WhatsApp Inbox' USING ERRCODE = '42501';
    END IF;

    IF NOT public.tenant_has_feature(v_conv_tenant_id, 'whatsapp') THEN
      RAISE EXCEPTION 'Forbidden: WhatsApp feature unavailable for tenant' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_next_status := CASE WHEN p_archived THEN 'archived' ELSE 'open' END;

  UPDATE public.whatsapp_conversations
     SET status = v_next_status,
         unread_count = CASE WHEN p_archived THEN 0 ELSE unread_count END,
         pending_ai_reply_at = CASE WHEN p_archived THEN NULL ELSE pending_ai_reply_at END,
         updated_at = now()
   WHERE id = p_conversation_id
     AND tenant_id = v_conv_tenant_id;

  RETURN jsonb_build_object(
    'ok', true,
    'conversation_id', p_conversation_id,
    'status', v_next_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_whatsapp_conversation_read(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_whatsapp_conversation_read(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.toggle_whatsapp_ai_pause(UUID, BOOLEAN, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_whatsapp_ai_pause(UUID, BOOLEAN, INTEGER) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.archive_whatsapp_conversation(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_whatsapp_conversation(UUID, BOOLEAN) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Publicacao Realtime (idempotente)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_conversations;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

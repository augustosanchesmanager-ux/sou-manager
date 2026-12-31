-- Idempotent alignment: ensure public.ai_usage_logs has latency_ms and status columns
-- required by ADR-063 Phase 3 quota index/RPC and whatsapp-ai-worker logging.
-- Applied in production (ushsnmlbeurfvlkieiln) as version 20261231073618 with PO authorization (2026-12-31).

ALTER TABLE public.ai_usage_logs
  ADD COLUMN IF NOT EXISTS latency_ms integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'success';

NOTIFY pgrst, 'reload schema';

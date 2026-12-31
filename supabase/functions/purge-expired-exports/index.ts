/**
 * [SMG][STORAGE][LGPD] purge-expired-exports — Supabase Edge Function.
 *
 * Triggered daily by pg_cron -> pg_net (only when expired files exist in
 * bucket 'exports'). Removes files older than 7 days via the official
 * Supabase Storage API (`storage.from('exports').remove(paths)`).
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_MAX_BATCHES,
  DEFAULT_RETENTION_DAYS,
  runPurgeExpiredExports,
  validatePurgeAuthorization,
} from './contract.ts';

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Promise<Response>): void;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-worker-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req: Request) => {
  const correlationId = crypto.randomUUID();

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ ok: false, error: 'Method not allowed. Use POST.' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const purgeSecret = Deno.env.get('PURGE_EXPORTS_SECRET') ?? '';

  const authCheck = validatePurgeAuthorization({
    authHeader: req.headers.get('Authorization') ?? '',
    workerSecretHeader: req.headers.get('x-worker-secret') ?? '',
    serviceRoleKey,
    purgeSecret,
  });

  if (!authCheck.ok) {
    console.warn(`[purge-expired-exports][${correlationId}] auth rejected: ${authCheck.code}`);
    return new Response(
      JSON.stringify({ ok: false, error: authCheck.message, correlation_id: correlationId }),
      { status: authCheck.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(`[purge-expired-exports][${correlationId}] missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY`);
    return new Response(
      JSON.stringify({ ok: false, error: 'Storage runtime not configured.', correlation_id: correlationId }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const report = await runPurgeExpiredExports(
    {
      listExpiredPaths: async (retentionDays, limit) => {
        const { data, error } = await adminClient.rpc('list_expired_export_paths', {
          p_retention_days: retentionDays,
          p_limit: limit,
        });
        if (error) {
          throw new Error(error.message);
        }
        return Array.isArray(data) ? (data as string[]) : [];
      },
      removeFromStorage: async (paths) => {
        const { data, error } = await adminClient.storage.from('exports').remove(paths);
        if (error) {
          return { removedCount: 0, error: error.message };
        }
        return { removedCount: Array.isArray(data) ? data.length : paths.length, error: null };
      },
    },
    {
      retentionDays: DEFAULT_RETENTION_DAYS,
      batchSize: DEFAULT_BATCH_SIZE,
      maxBatches: DEFAULT_MAX_BATCHES,
    },
  );

  if (!report.ok) {
    console.error(`[purge-expired-exports][${correlationId}] purge finished with errors`, report.errors);
  }

  return new Response(
    JSON.stringify({
      ok: report.ok,
      correlation_id: correlationId,
      found: report.found,
      deleted: report.deleted,
      batches: report.batches,
      truncated: report.truncated,
    }),
    {
      status: report.ok ? 200 : 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    },
  );
});

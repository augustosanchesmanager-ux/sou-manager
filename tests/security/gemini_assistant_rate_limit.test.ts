import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const EDGE_FN_PATH = path.resolve(
  process.cwd(),
  'supabase/functions/gemini-assistant/index.ts',
);

describe('gemini-assistant — Per-Tenant Daily Rate Limit Contract', () => {
  const source = fs.readFileSync(EDGE_FN_PATH, 'utf-8');

  it('should_enforce_jwt_and_tenant_resolution_without_service_role', () => {
    expect(source).toContain('supabaseClient.auth.getUser(token)');
    expect(source).toContain("supabaseClient.rpc('get_auth_access_context')");
    expect(source).not.toContain('SERVICE_ROLE');
    expect(source).not.toContain('service_role');
  });

  it('should_enforce_daily_per_tenant_rate_limit_in_ai_usage_logs_and_return_429', () => {
    expect(source).toContain('ASSISTANT_DAILY_LIMIT = 50');
    expect(source).toContain(".from('ai_usage_logs')");
    expect(source).toContain(".eq('tenant_id', tenantId)");
    expect(source).toContain(".eq('feature', 'gemini_assistant')");
    expect(source).toContain('usedCount >= ASSISTANT_DAILY_LIMIT');
    expect(source).toContain('429');
  });

  it('should_use_active_gemini_3_5_flash_lite_and_record_usage_after_success', () => {
    expect(source).toContain("MODEL_NAME = 'gemini-3.5-flash-lite'");
    expect(source).toContain(".from('ai_usage_logs').insert(");
    expect(source).toContain('remainingToday');
  });
});

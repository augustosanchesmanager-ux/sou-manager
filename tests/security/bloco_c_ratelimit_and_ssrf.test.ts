import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  checkApiRateLimit,
  createInMemoryRateLimitStore,
  resolveRateLimitQuota,
} from '../../supabase/functions/api-gateway/rateLimit';
import { validateWebhookTargetUrl } from '../../supabase/functions/webhook-dispatcher/ssrf';
import { dispatchSingleWebhook } from '../../supabase/functions/webhook-dispatcher/dispatcher';
import type { WebhookDeliveryRecord } from '../../supabase/functions/webhook-dispatcher/types';

describe('Bloco C (Q-08) — API Gateway Free-Tier Rate Limit', () => {
  it('should_resolve_free_tier_quotas_by_plan_and_allow_env_overrides', () => {
    expect(resolveRateLimitQuota('pro')).toEqual({ plan: 'pro', perMinute: 30, perDay: 500 });
    expect(resolveRateLimitQuota('premium')).toEqual({ plan: 'premium', perMinute: 60, perDay: 1500 });
    expect(resolveRateLimitQuota('trial')).toEqual({ plan: 'trial', perMinute: 15, perDay: 150 });

    const overridden = resolveRateLimitQuota('pro', (key) =>
      key === 'API_RATE_LIMIT_PRO_PER_MIN' ? '45' : key === 'API_RATE_LIMIT_PRO_PER_DAY' ? '800' : undefined
    );
    expect(overridden).toEqual({ plan: 'pro', perMinute: 45, perDay: 800 });
  });

  it('should_block_requests_when_minute_or_day_quota_is_exceeded', async () => {
    const store = createInMemoryRateLimitStore();
    const fixedNow = new Date('2026-12-09T12:00:15.000Z');
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const apiKeyId = '22222222-2222-4222-8222-222222222222';

    for (let i = 0; i < 30; i++) {
      const okResult = await checkApiRateLimit({ apiKeyId, tenantId, plan: 'pro', store, now: fixedNow });
      expect(okResult.allowed).toBe(true);
    }

    const blockedMinute = await checkApiRateLimit({ apiKeyId, tenantId, plan: 'pro', store, now: fixedNow });
    expect(blockedMinute.allowed).toBe(false);
    expect(blockedMinute.scopeExceeded).toBe('minute');
    expect(blockedMinute.retryAfterSeconds).toBe(45);

    const blockedDay = await checkApiRateLimit({
      apiKeyId,
      tenantId,
      plan: 'pro',
      now: fixedNow,
      store: {
        async incrementAndCheck() {
          return { minuteCount: 1, dayCount: 501 };
        },
      },
    });
    expect(blockedDay.allowed).toBe(false);
    expect(blockedDay.scopeExceeded).toBe('day');
    expect(blockedDay.remainingPerDay).toBe(0);
    expect(blockedDay.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe('Bloco C (Q-09) — Webhook Anti-SSRF Policy', () => {
  const blockedUrls = [
    'http://hooks.example.com/events',
    'https://localhost/webhook',
    'https://sub.localhost/webhook',
    'https://service.internal/hook',
    'https://127.0.0.1/hook',
    'https://10.0.0.5/hook',
    'https://172.16.10.2/hook',
    'https://192.168.1.50/hook',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/hook',
    'https://[fc00::1]/hook',
    'https://[fe80::1]/hook',
    'https://[::ffff:127.0.0.1]/hook',
    'https://2130706433/hook',
    'https://user:pass@hooks.example.com/events',
  ];

  it('should_block_non_https_and_all_private_or_loopback_targets', () => {
    for (const url of blockedUrls) {
      const result = validateWebhookTargetUrl(url);
      expect(result.ok, `Expected blocked URL: ${url}`).toBe(false);
    }
  });

  it('should_allow_valid_public_https_webhook_urls', () => {
    const result = validateWebhookTargetUrl('https://hooks.parceiro.com.br/v1/smg-events');
    expect(result.ok).toBe(true);
  });

  it('should_fail_immediately_without_calling_fetch_when_dispatcher_receives_ssrf_url', async () => {
    const fetchMock = vi.fn();
    const delivery: WebhookDeliveryRecord = {
      id: 'del-1',
      subscription_id: 'sub-1',
      tenant_id: 'tenant-1',
      event_type: 'comanda.closed',
      payload: { comanda_id: 'cmd-1' },
      status: 'pending',
      attempts: 0,
      next_retry_at: null,
      response_status: null,
      response_body: null,
      delivered_at: null,
      created_at: '2026-12-09T12:00:00.000Z',
    };

    const result = await dispatchSingleWebhook(
      delivery,
      'https://169.254.169.254/latest/meta-data/',
      'whsec_test_secret',
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );

    expect(result.status).toBe('failed');
    expect(result.nextRetryAt).toBeNull();
    expect(result.error).toBe('SSRF_BLOCKED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should_enforce_db_rate_limit_grants_and_webhook_ssrf_trigger_in_migration', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261209030000_bloco_c_api_rate_limit_and_webhook_ssrf.sql'),
      'utf-8'
    );
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.check_and_increment_api_rate_limit(UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.check_and_increment_api_rate_limit(UUID, UUID, TIMESTAMPTZ) TO service_role;');
    expect(sql).toContain('trg_validate_webhook_subscription_url');
  });
});

export interface RateLimitQuota {
  plan: string;
  perMinute: number;
  perDay: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  plan: string;
  limitPerMin: number;
  remainingPerMin: number;
  limitPerDay: number;
  remainingPerDay: number;
  retryAfterSeconds: number;
  scopeExceeded?: 'minute' | 'day';
}

export interface RateLimitStore {
  incrementAndCheck(params: {
    apiKeyId: string;
    tenantId: string;
    limitPerMin: number;
    limitPerDay: number;
    now: Date;
  }): Promise<{
    minuteCount: number;
    dayCount: number;
  }>;
}

/**
 * Quotas padrão dimensionadas para o Supabase Free Tier (500k invocações/mês ≈ 16.6k/dia totais),
 * reservando ~60% de margem para Edge Functions internas (worker-dispatcher, webhooks, billing).
 */
export const DEFAULT_FREE_TIER_QUOTAS: Record<string, { perMinute: number; perDay: number }> = {
  free: { perMinute: 15, perDay: 150 },
  trial: { perMinute: 15, perDay: 150 },
  pro: { perMinute: 30, perDay: 500 },
  premium: { perMinute: 60, perDay: 1500 },
  elite: { perMinute: 60, perDay: 1500 },
};

const parsePositiveInt = (raw: string | undefined, fallback: number): number => {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export function resolveRateLimitQuota(
  plan: string | null | undefined,
  envGetter?: (key: string) => string | undefined
): RateLimitQuota {
  const normalized = (plan || 'pro').trim().toLowerCase();
  const base = DEFAULT_FREE_TIER_QUOTAS[normalized] ?? DEFAULT_FREE_TIER_QUOTAS.pro;

  if (!envGetter) {
    return {
      plan: normalized,
      perMinute: base.perMinute,
      perDay: base.perDay,
    };
  }

  if (normalized === 'premium' || normalized === 'elite') {
    return {
      plan: normalized,
      perMinute: parsePositiveInt(envGetter('API_RATE_LIMIT_PREMIUM_PER_MIN'), base.perMinute),
      perDay: parsePositiveInt(envGetter('API_RATE_LIMIT_PREMIUM_PER_DAY'), base.perDay),
    };
  }

  if (normalized === 'pro') {
    return {
      plan: normalized,
      perMinute: parsePositiveInt(envGetter('API_RATE_LIMIT_PRO_PER_MIN'), base.perMinute),
      perDay: parsePositiveInt(envGetter('API_RATE_LIMIT_PRO_PER_DAY'), base.perDay),
    };
  }

  return {
    plan: normalized,
    perMinute: base.perMinute,
    perDay: base.perDay,
  };
}

export function createInMemoryRateLimitStore(): RateLimitStore {
  const minuteBuckets = new Map<string, number>();
  const dayBuckets = new Map<string, number>();

  return {
    async incrementAndCheck({ apiKeyId, now }) {
      const minuteKey = `${apiKeyId}:${now.toISOString().slice(0, 16)}`;
      const dayKey = `${apiKeyId}:${now.toISOString().slice(0, 10)}`;

      const minuteCount = (minuteBuckets.get(minuteKey) ?? 0) + 1;
      const dayCount = (dayBuckets.get(dayKey) ?? 0) + 1;

      minuteBuckets.set(minuteKey, minuteCount);
      dayBuckets.set(dayKey, dayCount);

      return { minuteCount, dayCount };
    },
  };
}

export async function checkApiRateLimit(params: {
  apiKeyId: string;
  tenantId: string;
  plan?: string | null;
  store: RateLimitStore;
  now?: Date;
  envGetter?: (key: string) => string | undefined;
}): Promise<RateLimitCheckResult> {
  const now = params.now ?? new Date();
  const quota = resolveRateLimitQuota(params.plan, params.envGetter);

  const { minuteCount, dayCount } = await params.store.incrementAndCheck({
    apiKeyId: params.apiKeyId,
    tenantId: params.tenantId,
    limitPerMin: quota.perMinute,
    limitPerDay: quota.perDay,
    now,
  });

  const remainingPerMin = Math.max(0, quota.perMinute - minuteCount);
  const remainingPerDay = Math.max(0, quota.perDay - dayCount);

  if (dayCount > quota.perDay) {
    const nextDayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      0,
      0
    );
    const retryAfterSeconds = Math.max(1, Math.ceil((nextDayUtc - now.getTime()) / 1000));
    return {
      allowed: false,
      plan: quota.plan,
      limitPerMin: quota.perMinute,
      remainingPerMin,
      limitPerDay: quota.perDay,
      remainingPerDay: 0,
      retryAfterSeconds,
      scopeExceeded: 'day',
    };
  }

  if (minuteCount > quota.perMinute) {
    const retryAfterSeconds = Math.max(1, 60 - now.getUTCSeconds());
    return {
      allowed: false,
      plan: quota.plan,
      limitPerMin: quota.perMinute,
      remainingPerMin: 0,
      limitPerDay: quota.perDay,
      remainingPerDay,
      retryAfterSeconds,
      scopeExceeded: 'minute',
    };
  }

  return {
    allowed: true,
    plan: quota.plan,
    limitPerMin: quota.perMinute,
    remainingPerMin,
    limitPerDay: quota.perDay,
    remainingPerDay,
    retryAfterSeconds: 0,
  };
}

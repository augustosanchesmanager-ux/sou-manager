const LOCAL_DATETIME_LOCAL_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const LOCAL_DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Validates an internal SPA redirect path (e.g. `?returnTo=/accounts-receivable?tab=comandas`)
 * and rejects protocol-relative or external URLs.
 */
export function resolveSafeCheckoutReturnPath(
  rawReturnTo: string | null | undefined,
  fallback: string,
): string {
  const candidate = String(rawReturnTo || '').trim();
  if (!candidate.startsWith('/') || candidate.startsWith('//')) {
    return fallback;
  }
  return candidate;
}

/**
 * Builds `/checkout/:comandaId` carrying an optional safe `returnTo` query parameter.
 */
export function buildCheckoutEditUrl(comandaId: string, returnTo?: string | null): string {
  const id = String(comandaId || '').trim();
  if (!id) return '/checkout';

  const safeReturnTo = resolveSafeCheckoutReturnPath(returnTo, '');
  if (!safeReturnTo) return `/checkout/${id}`;

  return `/checkout/${id}?returnTo=${encodeURIComponent(safeReturnTo)}`;
}

/**
 * Converts an optional Checkout payment date input (`datetime-local` or `YYYY-MM-DD`)
 * into an ISO string while rejecting future calendar dates.
 * Returns `undefined` when empty so the caller falls back to current server time.
 */
export function buildCheckoutPaymentDateIso(
  rawValue: string | null | undefined,
  now: Date = new Date(),
): { iso: string | undefined; error: string | null; isRetroactive: boolean } {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) {
    return { iso: undefined, error: null, isRetroactive: false };
  }

  let parsed: Date | null = null;
  let year = 0;
  let month = 0;
  let day = 0;

  const dtMatch = LOCAL_DATETIME_LOCAL_PATTERN.exec(trimmed);
  if (dtMatch) {
    year = Number(dtMatch[1]);
    month = Number(dtMatch[2]);
    day = Number(dtMatch[3]);
    const hour = Number(dtMatch[4]);
    const minute = Number(dtMatch[5]);
    const second = Number(dtMatch[6] || '0');
    parsed = new Date(year, month - 1, day, hour, minute, second, 0);
  } else {
    const dateMatch = LOCAL_DATE_ONLY_PATTERN.exec(trimmed);
    if (dateMatch) {
      year = Number(dateMatch[1]);
      month = Number(dateMatch[2]);
      day = Number(dateMatch[3]);
      parsed = new Date(year, month - 1, day, 12, 0, 0, 0);
    }
  }

  if (
    !parsed ||
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return { iso: undefined, error: 'Data de pagamento inválida.', isRetroactive: false };
  }

  const candidateDay = new Date(year, month - 1, day, 12, 0, 0, 0).getTime();
  const todayDay = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0,
  ).getTime();

  if (candidateDay > todayDay) {
    return {
      iso: undefined,
      error: 'A data de pagamento não pode ser futura.',
      isRetroactive: false,
    };
  }

  return {
    iso: parsed.toISOString(),
    error: null,
    isRetroactive: candidateDay < todayDay,
  };
}

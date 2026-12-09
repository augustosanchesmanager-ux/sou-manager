/**
 * [SMG][SHARED][UTIL] timezone
 *
 * Definição canônica do "dia comercial" (business_date) no frontend.
 *
 * Por que existe:
 * - `new Date().toISOString().split('T')[0]` devolve o dia em UTC, não o dia
 *   operacional do tenant. Às 21h30 em America/Sao_Paulo o UTC já virou, então
 *   um fechamento gravado assim recebe o business_date do dia SEGUINTE e o
 *   upsert (`onConflict: 'tenant_id,business_date'`) sobrescreve o fechamento
 *   real do dia seguinte.
 * - O banco já resolve isso com `(X AT TIME ZONE v_timezone)::date`
 *   (ver `20261105120000_add_audit_pin_and_retroactive_adjustment.sql`), usando
 *   `tenant_settings.timezone` com fallback 'America/Sao_Paulo'. Este helper
 *   replica a mesma regra no cliente para que front e banco concordem.
 *
 * Implementação:
 * - Somente `Intl.DateTimeFormat` nativo (zero dependência nova).
 * - `formatToParts` em vez de formatar direto: a ordem dos campos no output de
 *   um locale não é garantida por contrato, os names de part são.
 * - Independente do timezone da máquina/browser — o `timeZone` é explícito,
 *   portanto o resultado é determinístico em CI (UTC) e em máquina local (BR).
 */

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/**
 * Retorna o dia comercial no timezone informado, no formato `YYYY-MM-DD`.
 *
 * @param reference instante de referência (default: agora)
 * @param timeZone IANA timezone (default: 'America/Sao_Paulo')
 */
export const businessDateInTimeZone = (
  reference: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(reference);

  const partMap: Record<string, string> = {};
  for (const part of parts) {
    partMap[part.type] = part.value;
  }

  return `${partMap.year}-${partMap.month}-${partMap.day}`;
};

/**
 * Formata uma data (coluna Postgres `DATE` `YYYY-MM-DD`, ISO timestamp ou `Date`)
 * em `DD/MM/YYYY` sem sofrer deslocamento de -1 dia em UTC-3.
 *
 * Por que existe:
 * `new Date('2026-12-09')` interpreta a string como `2026-12-09T00:00:00Z` (UTC);
 * em America/Sao_Paulo (UTC-3), `.toLocaleDateString('pt-BR')` exibe `08/12/2026`.
 */
export const formatDateOnlyPtBr = (
  value: string | Date | null | undefined,
  timeZone: string = DEFAULT_TIMEZONE,
): string => {
  if (!value) return '—';

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return '—';
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(parsed);
  }

  if (Number.isNaN(value.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);
};
/**
 * [SMG][SHARED][SECURITY] PostgREST Filter Sanitization & Validation
 *
 * Previne injeção de cláusulas lógicas em filtros `.or(...)` do PostgREST
 * quando valores controlados por usuário ou cursores/IDs são interpolados.
 *
 * Referência PostgREST Horizontal Filtering:
 *   Valores contendo caracteres reservados (`,`, `.`, `:`, `(`, `)`, `"`, `\`,
 *   `*`, espaços) devem ser encapsulados entre aspas duplas com `\` e `"`
 *   escapados para impedir que o parser divida o valor em novos predicados.
 */

const PLAIN_POSTGREST_TOKEN_RE = /^[A-Za-z0-9@+_-]+$/;
const SAFE_IDENTIFIER_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Remove bytes NUL e caracteres de controle ASCII que nunca pertencem a termos de busca.
 */
function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '');
}

/**
 * Formata um valor literal para uso seguro em operadores `.eq.` dentro de `.or(...)`.
 * - Tokens simples (alfanuméricos, `@`, `+`, `_`, `-`) permanecem sem aspas.
 * - Valores com vírgula, parênteses, ponto, espaço, aspas ou barra são envolvidos
 *   em aspas duplas PostgREST com `\` e `"` escapados.
 */
export function formatPostgrestFilterValue(raw: string): string {
  const cleaned = stripControlChars(String(raw ?? '')).trim();
  if (cleaned === '') return '""';
  if (PLAIN_POSTGREST_TOKEN_RE.test(cleaned)) {
    return cleaned;
  }
  const escaped = cleaned.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/**
 * Formata um termo de busca para uso seguro em operadores `.ilike.` dentro de `.or(...)`.
 * - Escapa curingas de LIKE (`%`, `_`, `*`) e caracteres de escape (`\`).
 * - Quando o termo original é um token simples sem caracteres reservados ou curingas
 *   (ex.: `"Totem"`, `"gestor"`), retorna `%Totem%` (preservando compatibilidade).
 * - Quando contém vírgula, parênteses, ponto, porcentagem, aspas, espaços ou outros
 *   delimitadores PostgREST, envolve o padrão em aspas duplas escapadas para impedir
 *   alteração da árvore lógica do filtro `.or()`.
 */
export function formatPostgrestIlikePattern(raw: string): string {
  const cleaned = stripControlChars(String(raw ?? '')).trim();
  if (cleaned === '') return '""';

  if (/^[A-Za-z0-9-]+$/.test(cleaned)) {
    return `%${cleaned}%`;
  }

  const escaped = cleaned
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .replace(/\*/g, '\\*');

  return `"%${escaped}%"`;
}

/**
 * Valida que um identificador (UUID ou ID técnico) não contém delimitadores PostgREST.
 */
export function assertSafePostgrestIdentifier(value: string, label = 'identifier'): string {
  const trimmed = String(value ?? '').trim();
  if (!SAFE_IDENTIFIER_RE.test(trimmed)) {
    throw new Error(`Invalid PostgREST ${label}: unsafe characters detected.`);
  }
  return trimmed;
}

/**
 * Valida que um timestamp ISO 8601/RFC3339 é estrito e seguro para interpolação em `.or()`.
 */
export function assertSafePostgrestIsoTimestamp(value: string, label = 'timestamp'): string {
  const trimmed = String(value ?? '').trim();
  if (!SAFE_ISO_TIMESTAMP_RE.test(trimmed)) {
    throw new Error(`Invalid PostgREST ${label}: expected strict ISO-8601 timestamp.`);
  }
  return trimmed;
}

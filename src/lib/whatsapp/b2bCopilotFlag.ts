/**
 * Gate de UI do Copiloto Gestor B2B (WhatsApp B2B + Histórico de Envios).
 * Desligado por padrão (false) para garantir que PROD (lançamento somente B2C)
 * não exiba abas B2B nem consulte colunas/tabelas B2B ainda restritas a STAGING.
 */
export function isWhatsAppB2BCopilotEnabled(
  rawFlag: unknown = import.meta.env?.VITE_WHATSAPP_B2B_COPILOT_ENABLED,
): boolean {
  return String(rawFlag ?? '').trim().toLowerCase() === 'true';
}

/**
 * Tipos da Public API e Webhooks Externos (Subfases 8.2 e 8.3 — P8UI-001)
 * Alinhado com migration 20261105183000_phase_8_public_api_and_webhooks.sql,
 * migration 20261209030000_bloco_c_api_rate_limit_and_webhook_ssrf.sql
 * e supabase/functions/api-gateway/types.ts.
 */

export type PublicApiScope =
  | 'appointments:read'
  | 'appointments:write'
  | 'comandas:read'
  | 'comandas:write'
  | 'financial:read'
  | 'customers:read'
  | 'customers:write'
  | 'services:read'
  | 'products:read'
  | 'catalog:read';

export interface ApiScopeMetadata {
  scope: PublicApiScope;
  label: string;
  group: 'Agenda' | 'Comandas & Financeiro' | 'Clientes' | 'Catálogo';
  description: string;
}

export const PUBLIC_API_SCOPES: readonly ApiScopeMetadata[] = [
  {
    scope: 'appointments:read',
    label: 'Agendamentos (Leitura)',
    group: 'Agenda',
    description: 'Consultar horários, disponibilidade e agendamentos da unidade.',
  },
  {
    scope: 'appointments:write',
    label: 'Agendamentos (Escrita)',
    group: 'Agenda',
    description: 'Criar, reagendar e cancelar agendamentos via API.',
  },
  {
    scope: 'comandas:read',
    label: 'Comandas (Leitura)',
    group: 'Comandas & Financeiro',
    description: 'Consultar comandas abertas, fechadas e itens lançados.',
  },
  {
    scope: 'comandas:write',
    label: 'Comandas (Escrita)',
    group: 'Comandas & Financeiro',
    description: 'Abrir comandas e adicionar itens com derivação oficial de preço.',
  },
  {
    scope: 'financial:read',
    label: 'Financeiro (Leitura)',
    group: 'Comandas & Financeiro',
    description: 'Ler resumos financeiros e lançamentos autorizados.',
  },
  {
    scope: 'customers:read',
    label: 'Clientes (Leitura)',
    group: 'Clientes',
    description: 'Consultar base de clientes e histórico de visitas.',
  },
  {
    scope: 'customers:write',
    label: 'Clientes (Escrita)',
    group: 'Clientes',
    description: 'Cadastrar e atualizar dados de clientes.',
  },
  {
    scope: 'services:read',
    label: 'Serviços (Leitura)',
    group: 'Catálogo',
    description: 'Listar catálogo de serviços, preços e durações.',
  },
  {
    scope: 'products:read',
    label: 'Produtos (Leitura)',
    group: 'Catálogo',
    description: 'Listar produtos ativos e preços de revenda.',
  },
  {
    scope: 'catalog:read',
    label: 'Catálogo Completo (Leitura)',
    group: 'Catálogo',
    description: 'Acesso unificado de leitura a serviços e produtos.',
  },
] as const;

export const WEBHOOK_EVENT_CATALOG = [
  { event: 'appointment.created', label: 'Agendamento criado' },
  { event: 'appointment.updated', label: 'Agendamento atualizado' },
  { event: 'appointment.cancelled', label: 'Agendamento cancelado' },
  { event: 'comanda.opened', label: 'Comanda aberta' },
  { event: 'comanda.closed', label: 'Comanda fechada' },
  { event: 'payment.received', label: 'Pagamento recebido' },
  { event: 'client.created', label: 'Cliente cadastrado' },
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_CATALOG)[number]['event'] | string;

export type WebhookDeliveryStatus = 'pending' | 'delivered' | 'failed';

export interface ApiKeyItem {
  id: string;
  tenant_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  revoked_at: string | null;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
  created_by: string | null;
}

export interface CreatedApiKeyResult {
  id: string;
  tenant_id: string;
  name: string;
  key_prefix: string;
  plain_key: string;
  scopes: string[];
  expires_at: string | null;
  created_at: string;
}

export interface CreateApiKeyInput {
  name: string;
  scopes: string[];
  expiresAt?: string | null;
}

export interface WebhookSubscriptionItem {
  id: string;
  tenant_id: string;
  url: string;
  secret: string;
  events: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateWebhookSubscriptionInput {
  tenantId: string;
  url: string;
  events: string[];
  secret?: string;
}

export interface WebhookDeliveryItem {
  id: string;
  subscription_id: string;
  tenant_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  status: WebhookDeliveryStatus;
  attempts: number;
  next_retry_at: string | null;
  response_status: number | null;
  response_body: string | null;
  delivered_at: string | null;
  created_at: string;
}

export interface ApiRateLimitTier {
  plan: string;
  perMinute: number;
  perDay: number;
}

export const API_RATE_LIMIT_TIERS: readonly ApiRateLimitTier[] = [
  { plan: 'Free / Trial', perMinute: 15, perDay: 150 },
  { plan: 'Pro', perMinute: 30, perDay: 500 },
  { plan: 'Premium / Elite', perMinute: 60, perDay: 1500 },
] as const;

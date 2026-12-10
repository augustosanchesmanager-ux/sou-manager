import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Plus,
  Copy,
  Check,
  Trash2,
  ShieldAlert,
  Webhook,
  RefreshCw,
  Eye,
  EyeOff,
  PauseCircle,
  PlayCircle,
  Clock,
  Activity,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { publicApiService, validateWebhookUrl } from '../../services/publicApiService';
import {
  API_RATE_LIMIT_TIERS,
  PUBLIC_API_SCOPES,
  WEBHOOK_EVENT_CATALOG,
  type ApiKeyItem,
  type CreatedApiKeyResult,
  type WebhookDeliveryItem,
  type WebhookSubscriptionItem,
} from '../../src/types/publicApi';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import StatusBadge from '../ui/StatusBadge';

interface ApiWebhooksTabProps {
  tenantId: string;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const formatDateTimePtBr = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed);
};

const getApiKeyStatus = (key: ApiKeyItem): { status: string; label: string } => {
  if (key.revoked_at) return { status: 'cancelled', label: 'Revogada' };
  if (key.expires_at && new Date(key.expires_at).getTime() <= Date.now()) {
    return { status: 'failed', label: 'Expirada' };
  }
  return { status: 'active', label: 'Ativa' };
};

const ApiWebhooksTab: React.FC<ApiWebhooksTabProps> = ({ tenantId, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<WebhookSubscriptionItem[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);
  const [selectedDeliverySubId, setSelectedDeliverySubId] = useState<string>('');
  const [expandedDeliveryId, setExpandedDeliveryId] = useState<string | null>(null);
  const [revealedSecretIds, setRevealedSecretIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create API Key modal state
  const [showCreateKeyModal, setShowCreateKeyModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>(['appointments:read', 'catalog:read']);
  const [newKeyExpiresAt, setNewKeyExpiresAt] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<CreatedApiKeyResult | null>(null);
  const [keyToRevoke, setKeyToRevoke] = useState<ApiKeyItem | null>(null);
  const [revokingKey, setRevokingKey] = useState(false);

  // Create Webhook modal state
  const [showCreateWebhookModal, setShowCreateWebhookModal] = useState(false);
  const [newWebhookUrl, setNewWebhookUrl] = useState('');
  const [newWebhookEvents, setNewWebhookEvents] = useState<string[]>(['appointment.created', 'comanda.closed']);
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const [webhookToDelete, setWebhookToDelete] = useState<WebhookSubscriptionItem | null>(null);
  const [deletingWebhook, setDeletingWebhook] = useState(false);
  const [togglingWebhookId, setTogglingWebhookId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [keysData, subsData, deliveriesData] = await Promise.all([
        publicApiService.listApiKeys(tenantId),
        publicApiService.listWebhookSubscriptions(tenantId),
        publicApiService.listWebhookDeliveries(tenantId, selectedDeliverySubId || undefined, 30),
      ]);
      setApiKeys(keysData);
      setSubscriptions(subsData);
      setDeliveries(deliveriesData);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível carregar API Keys e Webhooks.';
      onNotify(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [tenantId, selectedDeliverySubId, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const webhookUrlCheck = useMemo(() => {
    if (!newWebhookUrl.trim()) return null;
    return validateWebhookUrl(newWebhookUrl);
  }, [newWebhookUrl]);

  const groupedScopes = useMemo(() => {
    const groups = new Map<string, typeof PUBLIC_API_SCOPES[number][]>();
    for (const item of PUBLIC_API_SCOPES) {
      const list = groups.get(item.group) || [];
      list.push(item);
      groups.set(item.group, list);
    }
    return Array.from(groups.entries());
  }, []);

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
      onNotify('Copiado para a área de transferência.', 'info');
    } catch {
      onNotify('Não foi possível copiar automaticamente. Copie manualmente o texto.', 'warning');
    }
  };

  const toggleScopeSelection = (scope: string) => {
    setNewKeyScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope],
    );
  };

  const toggleEventSelection = (eventName: string) => {
    setNewWebhookEvents((prev) =>
      prev.includes(eventName) ? prev.filter((item) => item !== eventName) : [...prev, eventName],
    );
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      onNotify('Informe um nome para a API Key.', 'warning');
      return;
    }
    if (newKeyScopes.length === 0) {
      onNotify('Selecione pelo menos um escopo.', 'warning');
      return;
    }

    setCreatingKey(true);
    try {
      const expiresIso = newKeyExpiresAt ? new Date(`${newKeyExpiresAt}T23:59:59.000Z`).toISOString() : null;
      const created = await publicApiService.createApiKey({
        name: newKeyName.trim(),
        scopes: newKeyScopes,
        expiresAt: expiresIso,
      });
      setNewlyCreatedKey(created);
      setShowCreateKeyModal(false);
      setNewKeyName('');
      setNewKeyExpiresAt('');
      onNotify('API Key criada com sucesso. Copie o token agora — ele não será exibido novamente.', 'success');
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao criar API Key.';
      onNotify(message, 'error');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleConfirmRevokeKey = async () => {
    if (!keyToRevoke) return;
    setRevokingKey(true);
    try {
      await publicApiService.revokeApiKey(keyToRevoke.id);
      onNotify(`API Key "${keyToRevoke.name}" revogada imediatamente.`, 'success');
      setKeyToRevoke(null);
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao revogar API Key.';
      onNotify(message, 'error');
    } finally {
      setRevokingKey(false);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateWebhookUrl(newWebhookUrl);
    if (!validation.valid) {
      onNotify(validation.error || 'URL de webhook inválida.', 'warning');
      return;
    }
    if (newWebhookEvents.length === 0) {
      onNotify('Selecione pelo menos um evento.', 'warning');
      return;
    }

    setCreatingWebhook(true);
    try {
      await publicApiService.createWebhookSubscription({
        tenantId,
        url: newWebhookUrl.trim(),
        events: newWebhookEvents,
      });
      setShowCreateWebhookModal(false);
      setNewWebhookUrl('');
      onNotify('Webhook cadastrado com assinatura HMAC-SHA256 ativa.', 'success');
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao cadastrar webhook.';
      onNotify(message, 'error');
    } finally {
      setCreatingWebhook(false);
    }
  };

  const handleToggleWebhook = async (sub: WebhookSubscriptionItem) => {
    setTogglingWebhookId(sub.id);
    try {
      await publicApiService.toggleWebhookSubscription(tenantId, sub.id, !sub.is_active);
      onNotify(sub.is_active ? 'Webhook pausado.' : 'Webhook reativado.', 'success');
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao atualizar webhook.';
      onNotify(message, 'error');
    } finally {
      setTogglingWebhookId(null);
    }
  };

  const handleConfirmDeleteWebhook = async () => {
    if (!webhookToDelete) return;
    setDeletingWebhook(true);
    try {
      await publicApiService.deleteWebhookSubscription(tenantId, webhookToDelete.id);
      onNotify('Assinatura de webhook removida.', 'success');
      setWebhookToDelete(null);
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao remover webhook.';
      onNotify(message, 'error');
    } finally {
      setDeletingWebhook(false);
    }
  };

  const activeKeysCount = apiKeys.filter((k) => !k.revoked_at).length;
  const activeWebhooksCount = subscriptions.filter((s) => s.is_active).length;

  return (
    <div className="space-y-6">
      {/* One-time plain key reveal alert */}
      {newlyCreatedKey && (
        <div
          role="alert"
          className="rounded-2xl border border-primary/50 bg-gold-pale p-5 space-y-3 shadow-sm"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Copie sua nova API Key agora ({newlyCreatedKey.name})
                </h3>
                <p className="text-xs text-ink-soft mt-0.5">
                  Por segurança, armazenamos apenas o hash SHA-256. Esta chave em texto plano não poderá ser visualizada novamente.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNewlyCreatedKey(null)}
              className="text-xs font-semibold text-ink-soft hover:text-ink transition-colors"
            >
              Dispensar
            </button>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 rounded-xl border border-line bg-card px-3.5 py-2.5 text-xs font-mono text-ink break-all select-all">
              {newlyCreatedKey.plain_key}
            </code>
            <Button
              type="button"
              size="sm"
              onClick={() => handleCopy(newlyCreatedKey.plain_key, 'new-plain-key')}
            >
              {copiedId === 'new-plain-key' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedId === 'new-plain-key' ? 'Copiado' : 'Copiar chave'}
            </Button>
          </div>
        </div>
      )}

      {/* Rate limit & Gateway Reference Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Chaves Ativas</p>
          <p className="mt-1 text-2xl font-bold text-ink">{activeKeysCount}</p>
          <p className="text-xs text-ink-soft mt-1">Autenticação SHA-256 com RBAC</p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Webhooks Ativos</p>
          <p className="mt-1 text-2xl font-bold text-ink">{activeWebhooksCount}</p>
          <p className="text-xs text-ink-soft mt-1">Assinatura HMAC-SHA256 + anti-SSRF</p>
        </div>
        <div className="lg:col-span-2 rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-2">
            Limites do API Gateway por Plano
          </p>
          <div className="grid grid-cols-3 gap-2">
            {API_RATE_LIMIT_TIERS.map((tier) => (
              <div key={tier.plan} className="rounded-xl border border-line bg-cream px-3 py-2">
                <p className="text-[11px] font-bold text-ink truncate">{tier.plan}</p>
                <p className="text-xs text-ink-soft mt-0.5">
                  {tier.perMinute}/min · {tier.perDay}/dia
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 1: API Keys */}
      <section className="rounded-2xl border border-line bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">API Keys da Unidade</h2>
              <p className="text-xs text-ink-soft">
                Credenciais Bearer para integrações externas com escopos granulares.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={loadData} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
            <Button type="button" size="sm" onClick={() => setShowCreateKeyModal(true)}>
              <Plus className="h-4 w-4" />
              Nova API Key
            </Button>
          </div>
        </div>

        <div className="divide-y divide-line">
          {loading ? (
            <div className="p-8 text-center text-sm text-ink-soft">Carregando credenciais...</div>
          ) : apiKeys.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-ink">Nenhuma API Key cadastrada</p>
              <p className="text-xs text-ink-soft">
                Crie uma chave com escopos específicos para conectar sistemas externos via API Pública.
              </p>
            </div>
          ) : (
            apiKeys.map((key) => {
              const statusMeta = getApiKeyStatus(key);
              const isRevoked = Boolean(key.revoked_at);
              return (
                <div key={key.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{key.name}</span>
                      <StatusBadge status={statusMeta.status} customLabel={statusMeta.label} size="sm" />
                      <code className="rounded-md border border-line bg-cream px-2 py-0.5 text-[11px] font-mono text-ink-soft">
                        {key.key_prefix}••••••••
                      </code>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(key.scopes || []).map((scope) => (
                        <span
                          key={scope}
                          className="rounded-md bg-gold-pale border border-primary/20 px-2 py-0.5 text-[11px] font-medium text-ink"
                        >
                          {scope}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-soft">
                      <span>Criada em {formatDateTimePtBr(key.created_at)}</span>
                      <span>Último uso: {formatDateTimePtBr(key.last_used_at)}</span>
                      {key.expires_at && <span>Expira em: {formatDateTimePtBr(key.expires_at)}</span>}
                    </div>
                  </div>

                  {!isRevoked && (
                    <div className="shrink-0">
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => setKeyToRevoke(key)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revogar
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Section 2: Webhook Subscriptions */}
      <section className="rounded-2xl border border-line bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary">
              <Webhook className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Webhooks Externos</h2>
              <p className="text-xs text-ink-soft">
                Notificações em tempo real assinadas com <code className="font-mono">X-SMG-Signature</code> (HMAC-SHA256).
              </p>
            </div>
          </div>
          <Button type="button" size="sm" onClick={() => setShowCreateWebhookModal(true)}>
            <Plus className="h-4 w-4" />
            Novo Webhook
          </Button>
        </div>

        <div className="divide-y divide-line">
          {loading ? (
            <div className="p-8 text-center text-sm text-ink-soft">Carregando assinaturas...</div>
          ) : subscriptions.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-ink">Nenhum webhook configurado</p>
              <p className="text-xs text-ink-soft">
                Cadastre um endpoint HTTPS público para receber eventos de agenda, comandas e pagamentos.
              </p>
            </div>
          ) : (
            subscriptions.map((sub) => {
              const secretVisible = Boolean(revealedSecretIds[sub.id]);
              return (
                <div key={sub.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        status={sub.is_active ? 'active' : 'paused'}
                        customLabel={sub.is_active ? 'Ativo' : 'Pausado'}
                        size="sm"
                      />
                      <span className="text-sm font-bold text-ink break-all">{sub.url}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-ink-soft">Segredo HMAC:</span>
                      <code className="rounded-md border border-line bg-cream px-2 py-0.5 font-mono text-[11px] text-ink">
                        {secretVisible ? sub.secret : `${sub.secret.slice(0, 10)}••••••••••••`}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedSecretIds((prev) => ({ ...prev, [sub.id]: !prev[sub.id] }))
                        }
                        className="p-1 text-ink-soft hover:text-ink transition-colors"
                        aria-label={secretVisible ? 'Ocultar segredo HMAC' : 'Revelar segredo HMAC'}
                      >
                        {secretVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(sub.secret, `wh-secret-${sub.id}`)}
                        className="p-1 text-ink-soft hover:text-ink transition-colors"
                        aria-label="Copiar segredo HMAC"
                      >
                        {copiedId === `wh-secret-${sub.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(sub.events || []).map((ev) => (
                        <span
                          key={ev}
                          className="rounded-md border border-line bg-cream px-2 py-0.5 text-[11px] font-medium text-ink-soft"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={togglingWebhookId === sub.id}
                      onClick={() => handleToggleWebhook(sub)}
                    >
                      {sub.is_active ? <PauseCircle className="h-3.5 w-3.5" /> : <PlayCircle className="h-3.5 w-3.5" />}
                      {sub.is_active ? 'Pausar' : 'Ativar'}
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => setWebhookToDelete(sub)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Section 3: Webhook Deliveries Log */}
      <section className="rounded-2xl border border-line bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Histórico de Entregas (Outbox)</h2>
              <p className="text-xs text-ink-soft">
                Últimas 30 tentativas de envio processadas pelo <code className="font-mono">webhook-dispatcher</code>.
              </p>
            </div>
          </div>

          <select
            aria-label="Filtrar entregas por webhook"
            value={selectedDeliverySubId}
            onChange={(e) => setSelectedDeliverySubId(e.target.value)}
            className="rounded-xl border border-line bg-cream px-3 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="">Todos os endpoints</option>
            {subscriptions.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.url}
              </option>
            ))}
          </select>
        </div>

        <div className="divide-y divide-line">
          {deliveries.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-soft">
              Nenhuma entrega registrada para o filtro atual.
            </div>
          ) : (
            deliveries.map((del) => {
              const isExpanded = expandedDeliveryId === del.id;
              const badgeStatus =
                del.status === 'delivered' ? 'completed' : del.status === 'failed' ? 'failed' : 'pending';
              const badgeLabel =
                del.status === 'delivered' ? 'Entregue' : del.status === 'failed' ? 'Falhou' : 'Pendente';

              return (
                <div key={del.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={badgeStatus} customLabel={badgeLabel} size="sm" />
                      <code className="text-xs font-bold font-mono text-ink">{del.event_type}</code>
                      {del.response_status !== null && (
                        <span className="rounded-md border border-line bg-cream px-2 py-0.5 text-[11px] font-mono text-ink-soft">
                          HTTP {del.response_status}
                        </span>
                      )}
                      <span className="text-[11px] text-ink-soft">
                        Tentativas: {del.attempts}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink-soft">
                        <Clock className="h-3 w-3" />
                        {formatDateTimePtBr(del.delivered_at || del.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedDeliveryId(isExpanded ? null : del.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        Detalhes
                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="rounded-xl border border-line bg-cream p-3 space-y-2 text-xs">
                      {del.next_retry_at && del.status === 'pending' && (
                        <p className="text-ink-soft">
                          Próxima tentativa agendada: <strong className="text-ink">{formatDateTimePtBr(del.next_retry_at)}</strong>
                        </p>
                      )}
                      {del.response_body && (
                        <div>
                          <p className="font-semibold text-ink mb-1">Resposta do Endpoint:</p>
                          <pre className="rounded-lg bg-card border border-line p-2.5 text-[11px] font-mono text-ink-soft overflow-x-auto max-h-40">
                            {del.response_body}
                          </pre>
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-ink mb-1">Payload:</p>
                        <pre className="rounded-lg bg-card border border-line p-2.5 text-[11px] font-mono text-ink-soft overflow-x-auto max-h-40">
                          {JSON.stringify(del.payload, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Modal: Create API Key */}
      <Modal
        isOpen={showCreateKeyModal}
        onClose={() => setShowCreateKeyModal(false)}
        title="Nova API Key"
        maxWidth="lg"
        footer={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreateKeyModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="create-api-key-form" size="sm" isLoading={creatingKey}>
              Gerar API Key
            </Button>
          </>
        }
      >
        <form id="create-api-key-form" onSubmit={handleCreateApiKey} className="space-y-4">
          <div>
            <label htmlFor="api-key-name" className="block text-xs font-bold text-ink mb-1.5">
              Nome identificador
            </label>
            <input
              id="api-key-name"
              type="text"
              required
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Ex.: Integração ERP Financeiro"
              className="w-full rounded-xl border border-line bg-cream px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div>
            <label htmlFor="api-key-expiry" className="block text-xs font-bold text-ink mb-1.5">
              Data de expiração (opcional)
            </label>
            <input
              id="api-key-expiry"
              type="date"
              value={newKeyExpiresAt}
              onChange={(e) => setNewKeyExpiresAt(e.target.value)}
              className="w-full rounded-xl border border-line bg-cream px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold text-ink">Escopos de permissão ({newKeyScopes.length} selecionados)</p>
            {groupedScopes.map(([groupName, items]) => (
              <div key={groupName} className="rounded-xl border border-line bg-cream p-3 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">{groupName}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {items.map((item) => {
                    const checked = newKeyScopes.includes(item.scope);
                    return (
                      <label
                        key={item.scope}
                        className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${
                          checked ? 'border-primary/50 bg-gold-pale' : 'border-line bg-card hover:border-primary/30'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScopeSelection(item.scope)}
                          className="mt-0.5 accent-[#D99A2B]"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink">{item.label}</p>
                          <p className="text-[11px] font-mono text-ink-soft">{item.scope}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </form>
      </Modal>

      {/* Modal: Create Webhook */}
      <Modal
        isOpen={showCreateWebhookModal}
        onClose={() => setShowCreateWebhookModal(false)}
        title="Novo Webhook Externo"
        maxWidth="lg"
        footer={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreateWebhookModal(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="create-webhook-form"
              size="sm"
              isLoading={creatingWebhook}
              disabled={Boolean(webhookUrlCheck && !webhookUrlCheck.valid)}
            >
              Cadastrar Webhook
            </Button>
          </>
        }
      >
        <form id="create-webhook-form" onSubmit={handleCreateWebhook} className="space-y-4">
          <div>
            <label htmlFor="webhook-url" className="block text-xs font-bold text-ink mb-1.5">
              URL do Endpoint (HTTPS obrigatório)
            </label>
            <input
              id="webhook-url"
              type="url"
              required
              value={newWebhookUrl}
              onChange={(e) => setNewWebhookUrl(e.target.value)}
              placeholder="https://api.suaempresa.com/webhooks/smg"
              className="w-full rounded-xl border border-line bg-cream px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            {webhookUrlCheck && !webhookUrlCheck.valid && (
              <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                {webhookUrlCheck.error}
              </p>
            )}
            <p className="mt-1 text-[11px] text-ink-soft">
              Política anti-SSRF ativa: apenas domínios públicos via <code className="font-mono">https://</code> são aceitos.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-ink">Eventos assinados ({newWebhookEvents.length} selecionados)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WEBHOOK_EVENT_CATALOG.map((item) => {
                const checked = newWebhookEvents.includes(item.event);
                return (
                  <label
                    key={item.event}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                      checked ? 'border-primary/50 bg-gold-pale' : 'border-line bg-cream hover:border-primary/30'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEventSelection(item.event)}
                      className="mt-0.5 accent-[#D99A2B]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-ink">{item.label}</p>
                      <p className="text-[11px] font-mono text-ink-soft">{item.event}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      </Modal>

      {/* Confirm Revoke API Key */}
      <ConfirmDialog
        isOpen={Boolean(keyToRevoke)}
        onClose={() => setKeyToRevoke(null)}
        onConfirm={handleConfirmRevokeKey}
        title="Revogar API Key"
        message={
          keyToRevoke
            ? `Tem certeza que deseja revogar "${keyToRevoke.name}" (${keyToRevoke.key_prefix}••••)?\n\nTodas as integrações que usam esta chave deixarão de autenticar imediatamente.`
            : ''
        }
        confirmLabel="Revogar agora"
        variant="danger"
        isLoading={revokingKey}
      />

      {/* Confirm Delete Webhook */}
      <ConfirmDialog
        isOpen={Boolean(webhookToDelete)}
        onClose={() => setWebhookToDelete(null)}
        onConfirm={handleConfirmDeleteWebhook}
        title="Excluir assinatura de webhook"
        message={
          webhookToDelete
            ? `Deseja excluir permanentemente o webhook para ${webhookToDelete.url}?`
            : ''
        }
        confirmLabel="Excluir webhook"
        variant="danger"
        isLoading={deletingWebhook}
      />
    </div>
  );
};

export default ApiWebhooksTab;

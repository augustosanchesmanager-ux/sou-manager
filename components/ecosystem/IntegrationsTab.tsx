import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plug,
  RefreshCw,
  Settings2,
  PowerOff,
  History,
  CheckCircle2,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { integrationService } from '../../services/integrationService';
import type {
  IntegrationCategory,
  IntegrationProvider,
  IntegrationSyncLog,
  TenantIntegration,
} from '../../src/types/integrations';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import StatusBadge from '../ui/StatusBadge';
import WhatsAppConnectionCard from './WhatsAppConnectionCard';

interface IntegrationsTabProps {
  tenantId: string;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const CATEGORY_LABELS: Record<IntegrationCategory | 'all', string> = {
  all: 'Todas',
  payment_gateway: 'Gateways de Pagamento',
  fiscal_erp: 'ERP & Fiscal',
  crm_marketing: 'CRM & Marketing',
};

const AUTH_TYPE_LABELS: Record<string, string> = {
  api_key: 'Chave de API',
  oauth2: 'OAuth 2.0',
  webhook_secret: 'Segredo de Webhook',
};

const formatDateTimePtBr = (iso: string | null | undefined): string => {
  if (!iso) return 'Nunca sincronizado';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed);
};

const IntegrationsTab: React.FC<IntegrationsTabProps> = ({ tenantId, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<IntegrationProvider[]>([]);
  const [tenantIntegrations, setTenantIntegrations] = useState<TenantIntegration[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<IntegrationCategory | 'all'>('all');

  // Configure modal
  const [configuringProvider, setConfiguringProvider] = useState<IntegrationProvider | null>(null);
  const [credentialToken, setCredentialToken] = useState('');
  const [environmentMode, setEnvironmentMode] = useState<'production' | 'sandbox'>('production');
  const [autoSync, setAutoSync] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Disable confirmation
  const [integrationToDisable, setIntegrationToDisable] = useState<TenantIntegration | null>(null);
  const [disabling, setDisabling] = useState(false);

  // Sync logs modal
  const [logsTarget, setLogsTarget] = useState<{ integration: TenantIntegration; providerName: string } | null>(null);
  const [syncLogs, setSyncLogs] = useState<IntegrationSyncLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [providersData, tenantData] = await Promise.all([
        integrationService.listProviders(),
        integrationService.listTenantIntegrations(tenantId),
      ]);
      setProviders(providersData);
      setTenantIntegrations(tenantData);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar integrações.';
      onNotify(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [tenantId, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const integrationByProviderId = useMemo(() => {
    const map = new Map<string, TenantIntegration>();
    for (const item of tenantIntegrations) {
      map.set(item.provider_id, item);
    }
    return map;
  }, [tenantIntegrations]);

  const filteredProviders = useMemo(() => {
    if (selectedCategory === 'all') return providers;
    return providers.filter((p) => p.category === selectedCategory);
  }, [providers, selectedCategory]);

  const openConfigureModal = (provider: IntegrationProvider) => {
    const existing = integrationByProviderId.get(provider.id);
    setConfiguringProvider(provider);
    setCredentialToken('');
    setEnvironmentMode(
      existing?.settings?.environment === 'sandbox' ? 'sandbox' : 'production',
    );
    setAutoSync(existing?.settings?.auto_sync !== false);
  };

  const handleSaveConfiguration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configuringProvider) return;

    setSavingConfig(true);
    try {
      const credentialsPayload: Record<string, unknown> = credentialToken.trim()
        ? { token: credentialToken.trim(), auth_type: configuringProvider.auth_type }
        : {};

      await integrationService.configureTenantIntegration({
        tenantId,
        providerId: configuringProvider.id,
        credentials: credentialsPayload,
        settings: {
          environment: environmentMode,
          auto_sync: autoSync,
        },
      });
      onNotify(`Integração com ${configuringProvider.name} configurada e ativada.`, 'success');
      setConfiguringProvider(null);
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao salvar configuração do conector.';
      onNotify(message, 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleConfirmDisable = async () => {
    if (!integrationToDisable) return;
    setDisabling(true);
    try {
      await integrationService.disableTenantIntegration(tenantId, integrationToDisable.id);
      onNotify('Integração desativada com sucesso.', 'success');
      setIntegrationToDisable(null);
      await loadData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao desativar integração.';
      onNotify(message, 'error');
    } finally {
      setDisabling(false);
    }
  };

  const handleOpenSyncLogs = async (integration: TenantIntegration, providerName: string) => {
    setLogsTarget({ integration, providerName });
    setLoadingLogs(true);
    try {
      const logs = await integrationService.listSyncLogs(tenantId, integration.id, 30);
      setSyncLogs(logs);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar logs de sincronização.';
      onNotify(message, 'error');
      setSyncLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  const activeCount = tenantIntegrations.filter((i) => i.status === 'active').length;
  const errorCount = tenantIntegrations.filter((i) => i.status === 'error').length;

  return (
    <div className="space-y-6">
      {/* WhatsApp Evolution API (Baileys — ADR-062 Fase A) */}
      <WhatsAppConnectionCard tenantId={tenantId} onNotify={onNotify} />

      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Provedores Homologados</p>
          <p className="mt-1 text-2xl font-bold text-ink">{providers.length}</p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Conectores Ativos</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{activeCount}</p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Com Alerta de Sincronização</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{errorCount}</p>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(CATEGORY_LABELS) as Array<IntegrationCategory | 'all'>).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors border ${
                  active
                    ? 'bg-primary text-night border-primary'
                    : 'bg-card text-ink-soft border-line hover:text-ink'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>

        <Button type="button" variant="secondary" size="sm" onClick={loadData} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      {/* Providers Grid */}
      {loading ? (
        <div className="rounded-2xl border border-line bg-card p-10 text-center text-sm text-ink-soft">
          Carregando conectores nativos...
        </div>
      ) : filteredProviders.length === 0 ? (
        <div className="rounded-2xl border border-line bg-card p-10 text-center space-y-2">
          <p className="text-sm font-bold text-ink">Nenhum provedor encontrado nesta categoria</p>
          <p className="text-xs text-ink-soft">Selecione outra categoria para visualizar os conectores homologados.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProviders.map((provider) => {
            const connection = integrationByProviderId.get(provider.id);
            const status = connection?.status;
            const isConnected = status === 'active';
            const hasError = status === 'error';

            return (
              <article
                key={provider.id}
                className="rounded-2xl border border-line bg-card p-5 flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary shrink-0">
                        <Plug className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-ink truncate">{provider.name}</h3>
                        <p className="text-[11px] text-ink-soft">
                          {CATEGORY_LABELS[provider.category]} · {AUTH_TYPE_LABELS[provider.auth_type] || provider.auth_type}
                        </p>
                      </div>
                    </div>

                    {connection ? (
                      <StatusBadge
                        status={isConnected ? 'active' : hasError ? 'failed' : 'paused'}
                        customLabel={isConnected ? 'Conectado' : hasError ? 'Erro' : 'Desativado'}
                        size="sm"
                      />
                    ) : (
                      <span className="rounded-full border border-line bg-cream px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft">
                        Disponível
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-ink-soft leading-relaxed">{provider.description}</p>

                  {connection && (
                    <div className="rounded-xl border border-line bg-cream p-3 space-y-1 text-[11px]">
                      <p className="text-ink-soft">
                        Última sincronização: <strong className="text-ink">{formatDateTimePtBr(connection.last_synced_at)}</strong>
                      </p>
                      {connection.last_error_message && (
                        <p className="text-red-600 dark:text-red-400 flex items-start gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <span>{connection.last_error_message}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-line">
                  <Button
                    type="button"
                    size="sm"
                    variant={isConnected ? 'secondary' : 'primary'}
                    onClick={() => openConfigureModal(provider)}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    {connection ? 'Configurar' : 'Conectar'}
                  </Button>

                  {connection && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleOpenSyncLogs(connection, provider.name)}
                    >
                      <History className="h-3.5 w-3.5" />
                      Logs
                    </Button>
                  )}

                  {connection && connection.status !== 'disabled' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() => setIntegrationToDisable(connection)}
                    >
                      <PowerOff className="h-3.5 w-3.5" />
                      Desativar
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Configure Connector */}
      <Modal
        isOpen={Boolean(configuringProvider)}
        onClose={() => setConfiguringProvider(null)}
        title={configuringProvider ? `Configurar ${configuringProvider.name}` : 'Configurar Conector'}
        maxWidth="md"
        footer={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setConfiguringProvider(null)}>
              Cancelar
            </Button>
            <Button type="submit" form="configure-integration-form" size="sm" isLoading={savingConfig}>
              Salvar e Ativar
            </Button>
          </>
        }
      >
        {configuringProvider && (
          <form id="configure-integration-form" onSubmit={handleSaveConfiguration} className="space-y-4">
            <p className="text-xs text-ink-soft">{configuringProvider.description}</p>

            <div>
              <label htmlFor="integration-token" className="block text-xs font-bold text-ink mb-1.5">
                Credencial ({AUTH_TYPE_LABELS[configuringProvider.auth_type] || configuringProvider.auth_type})
              </label>
              <input
                id="integration-token"
                type="password"
                value={credentialToken}
                onChange={(e) => setCredentialToken(e.target.value)}
                placeholder="Cole aqui o token ou chave do provedor"
                className="w-full rounded-xl border border-line bg-cream px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <p className="mt-1 text-[11px] text-ink-soft">
                Armazenada em <code className="font-mono">encrypted_credentials</code> sob isolamento RLS por tenant.
              </p>
            </div>

            <div>
              <label htmlFor="integration-env" className="block text-xs font-bold text-ink mb-1.5">
                Ambiente do Provedor
              </label>
              <select
                id="integration-env"
                value={environmentMode}
                onChange={(e) => setEnvironmentMode(e.target.value === 'sandbox' ? 'sandbox' : 'production')}
                className="w-full rounded-xl border border-line bg-cream px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="production">Produção (Live)</option>
                <option value="sandbox">Sandbox (Homologação)</option>
              </select>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl border border-line bg-cream p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="accent-[#D99A2B]"
              />
              <span className="text-xs font-semibold text-ink">
                Sincronização automática de eventos habilitada
              </span>
            </label>
          </form>
        )}
      </Modal>

      {/* Modal: Sync Logs */}
      <Modal
        isOpen={Boolean(logsTarget)}
        onClose={() => setLogsTarget(null)}
        title={logsTarget ? `Logs de Sincronização — ${logsTarget.providerName}` : 'Logs de Sincronização'}
        maxWidth="2xl"
      >
        {loadingLogs ? (
          <div className="py-8 text-center text-sm text-ink-soft">Carregando histórico de sincronização...</div>
        ) : syncLogs.length === 0 ? (
          <div className="py-8 text-center text-xs text-ink-soft">
            Nenhum evento de sincronização registrado para este conector.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {syncLogs.map((log) => (
              <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={log.status === 'success' ? 'completed' : log.status === 'failed' ? 'failed' : 'paused'}
                      customLabel={log.status === 'success' ? 'Sucesso' : log.status === 'failed' ? 'Falha' : 'Ignorado'}
                      size="sm"
                    />
                    <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-ink">
                      {log.direction === 'inbound' ? (
                        <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5 text-primary" />
                      )}
                      {log.event_type}
                    </span>
                    <span className="text-[11px] text-ink-soft">{log.duration_ms}ms</span>
                  </div>
                  {log.error_message && (
                    <p className="text-xs text-red-600 dark:text-red-400">{log.error_message}</p>
                  )}
                </div>
                <span className="text-[11px] text-ink-soft shrink-0">{formatDateTimePtBr(log.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Confirm Disable */}
      <ConfirmDialog
        isOpen={Boolean(integrationToDisable)}
        onClose={() => setIntegrationToDisable(null)}
        onConfirm={handleConfirmDisable}
        title="Desativar Integração"
        message="Tem certeza que deseja desativar este conector? A sincronização automática será interrompida até nova ativação."
        confirmLabel="Desativar"
        variant="danger"
        isLoading={disabling}
      />

      {/* Helper indicator for clean accessibility */}
      {activeCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-ink-soft">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>Todos os conectores respeitam isolamento estrito por tenant e auditoria em integration_sync_logs.</span>
        </div>
      )}
    </div>
  );
};

export default IntegrationsTab;

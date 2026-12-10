import type React from 'react';
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { KeyRound, Plug, Blocks, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Toast from '../components/Toast';
import ApiWebhooksTab from '../components/ecosystem/ApiWebhooksTab';
import IntegrationsTab from '../components/ecosystem/IntegrationsTab';
import MarketplaceTab from '../components/ecosystem/MarketplaceTab';
import EnterpriseTab from '../components/ecosystem/EnterpriseTab';

type EcosystemTabKey = 'api' | 'integrations' | 'marketplace' | 'enterprise';

const VALID_TABS: readonly EcosystemTabKey[] = ['api', 'integrations', 'marketplace', 'enterprise'];

const TAB_ITEMS: Array<{
  key: EcosystemTabKey;
  label: string;
  subtitle: string;
  icon: typeof KeyRound;
}> = [
  {
    key: 'api',
    label: 'API Pública & Webhooks',
    subtitle: 'Chaves Bearer, escopos e entregas HMAC',
    icon: KeyRound,
  },
  {
    key: 'integrations',
    label: 'Integrações',
    subtitle: 'Gateways de pagamento, ERP e CRM',
    icon: Plug,
  },
  {
    key: 'marketplace',
    label: 'Marketplace',
    subtitle: 'Extensões homologadas e avaliações',
    icon: Blocks,
  },
  {
    key: 'enterprise',
    label: 'Enterprise & LGPD',
    subtitle: 'Trilho forense imutável e portabilidade',
    icon: ShieldCheck,
  },
];

const EcosystemHub: React.FC = () => {
  const { tenantId, user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info' | 'warning';
  } | null>(null);

  const activeTab: EcosystemTabKey = useMemo(() => {
    const raw = searchParams.get('tab');
    if (raw && VALID_TABS.includes(raw as EcosystemTabKey)) {
      return raw as EcosystemTabKey;
    }
    return 'api';
  }, [searchParams]);

  const handleSelectTab = (tab: EcosystemTabKey) => {
    setSearchParams({ tab }, { replace: true });
  };

  const handleNotify = useCallback(
    (message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
      setToast({ message, type });
    },
    [],
  );

  if (!tenantId) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="rounded-2xl border border-line bg-card p-8 text-center space-y-2">
          <h1 className="text-lg font-bold text-ink">Unidade não selecionada</h1>
          <p className="text-sm text-ink-soft">
            Selecione ou conclua o provisionamento de uma barbearia para gerenciar API, integrações e auditoria.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
          <span>Fase 8 · Escala Comercial</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink font-display">
          Ecossistema, API & Governança
        </h1>
        <p className="text-sm text-ink-soft max-w-3xl">
          Central de credenciais da API Pública, assinaturas de webhook com proteção anti-SSRF, conectores nativos, extensões do Marketplace e conformidade Enterprise LGPD.
        </p>
      </header>

      {/* Tab Navigation */}
      <nav
        aria-label="Seções do Ecossistema e API"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {TAB_ITEMS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectTab(tab.key)}
              className={`text-left rounded-2xl border p-4 transition-all flex items-start gap-3 ${
                isActive
                  ? 'border-primary bg-gold-pale shadow-sm'
                  : 'border-line bg-card hover:border-primary/40'
              }`}
            >
              <div
                className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isActive ? 'bg-primary text-night' : 'bg-cream text-ink-soft border border-line'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink truncate">{tab.label}</p>
                <p className="text-[11px] text-ink-soft mt-0.5 line-clamp-1">{tab.subtitle}</p>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Active Tab Panel */}
      <main>
        {activeTab === 'api' && <ApiWebhooksTab tenantId={tenantId} onNotify={handleNotify} />}
        {activeTab === 'integrations' && <IntegrationsTab tenantId={tenantId} onNotify={handleNotify} />}
        {activeTab === 'marketplace' && (
          <MarketplaceTab tenantId={tenantId} userId={user?.id} onNotify={handleNotify} />
        )}
        {activeTab === 'enterprise' && <EnterpriseTab tenantId={tenantId} onNotify={handleNotify} />}
      </main>

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};

export default EcosystemHub;

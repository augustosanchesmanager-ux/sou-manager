import type React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BellRing,
  History,
  MessageSquare,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { isManagerAccessRole, useAuth } from '../../context/AuthContext';
import { useFeatureFlags } from '../../src/hooks/useFeatureFlags';
import { isWhatsAppB2BCopilotEnabled } from '../../src/lib/whatsapp/b2bCopilotFlag';

export type WhatsAppHubTabKey = 'inbox' | 'config' | 'copilot' | 'history';

interface WhatsAppHubTabsProps {
  activeTab: WhatsAppHubTabKey;
}

interface HubTabItem {
  key: WhatsAppHubTabKey;
  label: string;
  to: string;
  testId: string;
  icon: LucideIcon;
}

export const WhatsAppHubTabs: React.FC<WhatsAppHubTabsProps> = ({ activeTab }) => {
  const navigate = useNavigate();
  const { accessRole } = useAuth();
  const { can } = useFeatureFlags();

  const isManager = isManagerAccessRole(accessRole);
  const hasB2CWhatsApp = can('whatsapp');
  const b2bCopilotEnabled = isWhatsAppB2BCopilotEnabled();

  const tabs: HubTabItem[] = [];

  if (hasB2CWhatsApp) {
    tabs.push({
      key: 'inbox',
      label: 'Conversas',
      to: '/whatsapp-inbox',
      testId: 'whatsapp-tab-inbox',
      icon: MessageSquare,
    });
  }

  if (isManager && hasB2CWhatsApp) {
    tabs.push({
      key: 'config',
      label: 'Configuração IA',
      to: '/whatsapp-inbox/config',
      testId: 'whatsapp-tab-config',
      icon: SlidersHorizontal,
    });
  }

  if (isManager && b2bCopilotEnabled) {
    tabs.push(
      {
        key: 'copilot',
        label: 'Copiloto Gestor B2B',
        to: '/whatsapp-inbox/copilot',
        testId: 'whatsapp-tab-copilot',
        icon: BellRing,
      },
      {
        key: 'history',
        label: 'Histórico de Envios',
        to: '/whatsapp-inbox/history',
        testId: 'whatsapp-tab-history',
        icon: History,
      },
    );
  }

  if (tabs.length <= 1) {
    return null;
  }

  return (
    <div className="w-full sm:w-auto max-w-full">
      {/* Mobile: seletor compacto nativo para evitar abas espremidas */}
      <div className="sm:hidden">
        <label htmlFor="whatsapp-hub-tab-select" className="sr-only">
          Navegar na Central WhatsApp
        </label>
        <select
          id="whatsapp-hub-tab-select"
          data-testid="whatsapp-hub-mobile-select"
          aria-label="Navegação Central WhatsApp"
          value={activeTab}
          onChange={(e) => {
            const target = tabs.find((tab) => tab.key === e.target.value);
            if (target) navigate(target.to);
          }}
          className="w-full rounded-xl border border-line bg-card px-3 py-2 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          {tabs.map((tab) => (
            <option key={tab.key} value={tab.key}>
              {tab.label}
            </option>
          ))}
        </select>
      </div>

      {/* Tablet / Desktop: barra rolável horizontal sem quebra */}
      <nav
        aria-label="Navegação Inbox WhatsApp"
        className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-line bg-card p-1 text-xs max-w-full overflow-x-auto"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.key === activeTab;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              data-testid={tab.testId}
              aria-current={isActive ? 'page' : undefined}
              className={
                isActive
                  ? 'inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-bold text-night shadow-xs whitespace-nowrap shrink-0'
                  : 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-ink-soft hover:text-ink transition-colors whitespace-nowrap shrink-0'
              }
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export default WhatsAppHubTabs;

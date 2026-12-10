/**
 * CommandPalette - Global Search & Command Menu (Ctrl + K / Cmd + K).
 * Provides instantaneous search across all modules, pages and quick actions.
 */

import type React from 'react';
import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Calendar,
  FileText,
  CreditCard,
  CircleDollarSign,
  Users,
  Scissors,
  Package,
  Settings,
  BarChart3,
  Sparkles,
  Receipt,
  ArrowRight,
  Globe,
  PlusCircle,
  Command,
  X,
  Crown,
  Star,
  Target,
  ShieldCheck,
  MonitorDot,
  Webhook,
  Plug,
  Blocks,
  type LucideIcon,
} from 'lucide-react';
import { type AccessRole, isManagerAccessRole, useAuth } from '../context/AuthContext';
import { useFeatureFlags } from '../src/hooks/useFeatureFlags';
import { isAppModuleEnabled } from '../src/lib/apps/modules';
import type { FeatureKey } from '../domain/billing/featureKey';

type CommandAppSlug = Parameters<typeof isAppModuleEnabled>[0];
type CommandModuleSlug = Parameters<typeof isAppModuleEnabled>[1];

export interface CommandItem {
  id: string;
  title: string;
  description: string;
  category: 'Páginas' | 'Ações Rápidas';
  path: string;
  icon: LucideIcon;
  keywords: string[];
  managerOnly?: boolean;
  feature?: FeatureKey;
  moduleName?: CommandModuleSlug;
}

export interface CommandPaletteFilterOptions {
  accessRole?: AccessRole;
  appSlug?: CommandAppSlug;
  canFeature?: (feature: FeatureKey) => boolean;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

export const buildCommandPaletteItems = (
  tenantSlug?: string,
  options?: CommandPaletteFilterOptions,
): CommandItem[] => {
  const list: CommandItem[] = [
    // Páginas
    {
      id: 'page-agenda',
      title: 'Agenda',
      description: 'Visualização de horários, barbeiros e agendamentos',
      category: 'Páginas',
      path: '/schedule',
      icon: Calendar,
      keywords: ['agenda', 'horario', 'agendamento', 'marcar', 'calendario'],
    },
    {
      id: 'page-comandas',
      title: 'Comandas',
      description: 'Atendimentos em aberto, fechados e consumo',
      category: 'Páginas',
      path: '/comandas',
      icon: FileText,
      keywords: ['comanda', 'atendimento', 'ordem', 'consumo', 'servico'],
    },
    {
      id: 'page-checkout',
      title: 'Frente de Caixa (PDV)',
      description: 'Cobrança rápida, pagamentos e recebimentos',
      category: 'Páginas',
      path: '/checkout?mode=pdv',
      icon: CreditCard,
      keywords: ['caixa', 'pdv', 'checkout', 'pagamento', 'pagar', 'cobrar'],
    },
    {
      id: 'page-cash-closing',
      title: 'Fechamento de Caixa',
      description: 'Conferência de turno, sangria e rateio',
      category: 'Páginas',
      path: '/cash-closing',
      icon: Receipt,
      keywords: ['fechamento', 'caixa', 'turno', 'conferencia', 'sangria'],
      managerOnly: true,
      feature: 'cash_closing',
    },
    {
      id: 'page-payroll',
      title: 'Repasse de Comissões',
      description: 'Apuração periódica, vales e liquidação de comissões',
      category: 'Páginas',
      path: '/payroll',
      icon: CircleDollarSign,
      keywords: ['payroll', 'comissao', 'repasse', 'vale', 'pagamento', 'salario', 'barbeiro'],
      managerOnly: true,
    },
    {
      id: 'page-services',
      title: 'Serviços',
      description: 'Catálogo de cortes, barbas, combos e valores',
      category: 'Páginas',
      path: '/services',
      icon: Scissors,
      keywords: ['servico', 'corte', 'barba', 'preco', 'catalogo', 'duracao'],
      managerOnly: true,
    },
    {
      id: 'page-clients',
      title: 'Clientes',
      description: 'Base de contatos, histórico e fidelidade',
      category: 'Páginas',
      path: '/clients',
      icon: Users,
      keywords: ['cliente', 'contato', 'telefone', 'historico', 'fidelidade'],
      managerOnly: true,
    },
    {
      id: 'page-team',
      title: 'Equipe & Profissionais',
      description: 'Cadastro de barbeiros, gerentes e permissões',
      category: 'Páginas',
      path: '/team',
      icon: Users,
      keywords: ['equipe', 'time', 'barbeiro', 'profissional', 'gerente', 'staff'],
      managerOnly: true,
    },
    {
      id: 'page-products',
      title: 'Produtos e Estoque',
      description: 'Pomadas, óleos, controle de estoque e revenda',
      category: 'Páginas',
      path: '/products',
      icon: Package,
      keywords: ['produto', 'estoque', 'pomada', 'oleo', 'venda', 'item'],
      managerOnly: true,
    },
    {
      id: 'page-reports',
      title: 'Relatórios Financeiros',
      description: 'DRE, faturamento diário e métricas financeiras',
      category: 'Páginas',
      path: '/reports',
      icon: BarChart3,
      keywords: ['relatorio', 'financeiro', 'faturamento', 'dre', 'grafico', 'vendas'],
      managerOnly: true,
    },
    {
      id: 'page-quality',
      title: 'Avaliações e Satisfação',
      description: 'NPS, promotores, detratores e recuperação de clientes',
      category: 'Páginas',
      path: '/quality',
      icon: Star,
      keywords: ['avaliacao', 'feedback', 'nps', 'satisfacao', 'reputacao', 'google', 'reviews'],
      managerOnly: true,
    },
    {
      id: 'page-settings',
      title: 'Dados da Unidade',
      description: 'Preferências da barbearia, horário e dados gerais',
      category: 'Páginas',
      path: '/settings',
      icon: Settings,
      keywords: ['configuracao', 'ajuste', 'empresa', 'logo', 'horario', 'unidade'],
      managerOnly: true,
    },
    {
      id: 'page-chef-club',
      title: 'Assinaturas — Club dos Chefes',
      description: 'Assinantes recorrentes e ciclo de renovação do clube',
      category: 'Páginas',
      path: '/chef-club-subscriptions',
      icon: Crown,
      keywords: ['clube', 'chef', 'assinatura', 'recorrente', 'socio', 'membro'],
      managerOnly: true,
      moduleName: 'chef_club',
      feature: 'chef_club',
    },
    {
      id: 'page-chef-club-receivables',
      title: 'Cobranças do Clube',
      description: 'Faturas pendentes, liquidação manual e fila de renovação',
      category: 'Páginas',
      path: '/chef-club-receivables',
      icon: Receipt,
      keywords: ['clube', 'cobranca', 'fatura', 'recebivel', 'inadimplencia', 'renovacao'],
      managerOnly: true,
      moduleName: 'chef_club',
      feature: 'chef_club',
    },
    {
      id: 'page-chef-club-plans',
      title: 'Planos do Clube',
      description: 'Benefícios, créditos e mensalidades dos planos',
      category: 'Páginas',
      path: '/chef-club-plans',
      icon: Sparkles,
      keywords: ['clube', 'plano', 'beneficio', 'mensalidade', 'creditos'],
      managerOnly: true,
      moduleName: 'chef_club',
      feature: 'chef_club',
    },
    // Ações Rápidas
    {
      id: 'page-goals',
      title: 'Metas da Unidade',
      description: 'Acompanhar metas de faturamento, atendimentos e clientes',
      category: 'Páginas',
      path: '/goals',
      icon: Target,
      keywords: ['metas', 'goals', 'objetivos', 'faturamento'],
    },
    {
      id: 'page-kiosk-admin',
      title: 'Totem / Kiosk',
      description: 'Dispositivos, branding e métricas do totem de autoatendimento',
      category: 'Páginas',
      path: '/kiosk-admin',
      icon: MonitorDot,
      keywords: ['kiosk', 'totem', 'tablet', 'autoatendimento', 'qr'],
      managerOnly: true,
    },
    {
      id: 'page-legal',
      title: 'Centro Jurídico',
      description: 'Termos de uso, privacidade, LGPD e trilha de aceite',
      category: 'Páginas',
      path: '/legal',
      icon: ShieldCheck,
      keywords: ['legal', 'juridico', 'lgpd', 'termos', 'privacidade', 'compliance'],
    },
    {
      id: 'page-operations',
      title: 'Operações do Dia',
      description: 'Painel operacional de atendimentos e alertas de estoque',
      category: 'Páginas',
      path: '/operations',
      icon: Scissors,
      keywords: ['operacoes', 'operations', 'dia', 'painel'],
      managerOnly: true,
    },
    {
      id: 'page-orders',
      title: 'Pedidos de Compra',
      description: 'Reposição de estoque e pedidos a fornecedores',
      category: 'Páginas',
      path: '/orders',
      icon: Package,
      keywords: ['pedidos', 'compras', 'orders', 'reposicao'],
      managerOnly: true,
    },
    {
      id: 'page-suppliers',
      title: 'Fornecedores',
      description: 'Cadastro de fornecedores de produtos e insumos',
      category: 'Páginas',
      path: '/suppliers',
      icon: Users,
      keywords: ['fornecedores', 'suppliers', 'distribuidores'],
      managerOnly: true,
    },
    {
      id: 'page-categories',
      title: 'Categorias',
      description: 'Organização de categorias de catálogo e estoque',
      category: 'Páginas',
      path: '/categories',
      icon: FileText,
      keywords: ['categorias', 'categories', 'grupos'],
      managerOnly: true,
    },
    {
      id: 'page-smart-return',
      title: 'Retorno Inteligente',
      description: 'Reengajamento RFM de clientes inativos via WhatsApp',
      category: 'Páginas',
      path: '/smart-return',
      icon: Sparkles,
      keywords: ['retorno', 'smart-return', 'rfm', 'inativos', 'whatsapp', 'crm'],
      managerOnly: true,
    },
    {
      id: 'page-ecosystem-api',
      title: 'API Pública & Webhooks',
      description: 'Gerenciar API Keys, escopos, assinaturas HMAC e entregas',
      category: 'Páginas',
      path: '/ecosystem?tab=api',
      icon: Webhook,
      keywords: ['api', 'webhook', 'chave', 'token', 'ecossistema', 'gateway', 'hmac'],
      managerOnly: true,
    },
    {
      id: 'page-ecosystem-integrations',
      title: 'Integrações Nativas',
      description: 'Conectores de pagamento, ERP fiscal, CRM e logs de sincronização',
      category: 'Páginas',
      path: '/ecosystem?tab=integrations',
      icon: Plug,
      keywords: ['integracoes', 'conectores', 'erp', 'asaas', 'mercado pago', 'omie', 'contaazul'],
      managerOnly: true,
    },
    {
      id: 'page-ecosystem-marketplace',
      title: 'Marketplace de Extensões',
      description: 'Instalar, configurar e avaliar extensões homologadas SMG',
      category: 'Páginas',
      path: '/ecosystem?tab=marketplace',
      icon: Blocks,
      keywords: ['marketplace', 'extensoes', 'plugins', 'apps', 'catalogo'],
      managerOnly: true,
    },
    {
      id: 'page-ecosystem-enterprise',
      title: 'Enterprise: Auditoria & LGPD',
      description: 'Trilho forense imutável e solicitações de portabilidade de dados',
      category: 'Páginas',
      path: '/ecosystem?tab=enterprise',
      icon: ShieldCheck,
      keywords: ['enterprise', 'auditoria', 'forense', 'lgpd', 'exportacao', 'portabilidade'],
      managerOnly: true,
    },
    {
      id: 'action-new-comanda',
      title: 'Nova Comanda',
      description: 'Abrir atendimento imediato para cliente',
      category: 'Ações Rápidas',
      path: '/comandas',
      icon: PlusCircle,
      keywords: ['nova', 'comanda', 'abrir', 'iniciar', 'cliente'],
    },
    {
      id: 'action-new-booking',
      title: 'Novo Agendamento',
      description: 'Reservar horário na agenda da equipe',
      category: 'Ações Rápidas',
      path: '/schedule',
      icon: PlusCircle,
      keywords: ['novo', 'agendamento', 'marcar', 'horario', 'reserva'],
    },
    {
      id: 'action-new-service',
      title: 'Cadastrar Novo Serviço',
      description: 'Adicionar opção de corte ou procedimento',
      category: 'Ações Rápidas',
      path: '/services',
      icon: PlusCircle,
      keywords: ['cadastrar', 'novo', 'servico', 'criar'],
      managerOnly: true,
    },
    {
      id: 'action-new-client',
      title: 'Cadastrar Novo Cliente',
      description: 'Registrar novo cliente na base',
      category: 'Ações Rápidas',
      path: '/clients',
      icon: PlusCircle,
      keywords: ['cadastrar', 'novo', 'cliente', 'adicionar'],
      managerOnly: true,
    },
  ];

  if (tenantSlug) {
    list.push({
      id: 'page-public-booking',
      title: 'Ver Agendamento Online Público',
      description: `Página pública de agendamento (/#/agendar/${tenantSlug})`,
      category: 'Páginas',
      path: `/agendar/${tenantSlug}`,
      icon: Globe,
      keywords: ['publico', 'online', 'link', 'agendar', 'vitrine', 'whatsapp'],
    });
  }

  if (!options) {
    return list;
  }

  const { accessRole, appSlug, canFeature } = options;

  return list.filter((item) => {
    if (item.managerOnly && accessRole && !isManagerAccessRole(accessRole)) {
      return false;
    }
    if (item.moduleName && appSlug && !isAppModuleEnabled(appSlug, item.moduleName)) {
      return false;
    }
    if (item.feature && canFeature && !canFeature(item.feature)) {
      return false;
    }
    return true;
  });
};

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { tenant, accessRole, appSlug } = useAuth();
  const { can } = useFeatureFlags();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const tenantSlug = tenant?.slug;

  const commands: CommandItem[] = useMemo(
    () => buildCommandPaletteItems(tenantSlug, { accessRole, appSlug, canFeature: can }),
    [tenantSlug, accessRole, appSlug, can],
  );

  // Filter commands by search query
  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;

    return commands.filter((cmd) => {
      const matchTitle = cmd.title.toLowerCase().includes(q);
      const matchDesc = cmd.description.toLowerCase().includes(q);
      const matchKeywords = cmd.keywords.some((k) => k.toLowerCase().includes(q));
      return matchTitle || matchDesc || matchKeywords;
    });
  }, [commands, query]);

  // Auto focus input on open
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle keyboard events (ESC, Up, Down, Enter)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev + 1 >= filteredCommands.length ? 0 : prev + 1
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev - 1 < 0 ? Math.max(0, filteredCommands.length - 1) : prev - 1
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = filteredCommands[selectedIndex];
        if (selected) {
          navigate(selected.path);
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredCommands, selectedIndex, navigate, onClose]);

  // Keep selected element in view
  useEffect(() => {
    if (listRef.current) {
      const selectedEl = listRef.current.children[selectedIndex] as HTMLElement | undefined;
      selectedEl?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-start justify-center pt-14 sm:pt-20 px-3 sm:px-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Busca Global e Comandos"
    >
      {/* Backdrop click dismiss */}
      <div className="fixed inset-0 -z-10" onClick={onClose} aria-hidden="true" />

      {/* Palette Container */}
      <div className="w-full max-w-xl bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] animate-in zoom-in-95 duration-150">
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-neutral-800">
          <Search className="w-5 h-5 text-slate-400 dark:text-neutral-500 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Buscar telas, clientes, comandas ou ações... (ex: payroll, agenda)"
            className="w-full bg-transparent border-0 text-sm font-medium text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
              aria-label="Limpar busca"
            >
              <X size={16} />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-neutral-400 bg-slate-100 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 rounded">
            ESC
          </kbd>
        </div>

        {/* Command List */}
        <div className="overflow-y-auto flex-1 p-2">
          {filteredCommands.length === 0 ? (
            <div className="text-center py-10 px-4 text-slate-400 dark:text-neutral-500">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-semibold text-slate-700 dark:text-neutral-300">
                Nenhum resultado para &quot;{query}&quot;
              </p>
              <p className="text-xs mt-1">
                Tente buscar por termos como <em>agenda</em>, <em>comandas</em>, <em>payroll</em> ou <em>clientes</em>.
              </p>
            </div>
          ) : (
            <ul ref={listRef} className="space-y-1 list-none p-0 m-0">
              {filteredCommands.map((cmd, idx) => {
                const isSelected = idx === selectedIndex;
                const Icon = cmd.icon;

                return (
                  <li key={cmd.id}>
                    <button
                      type="button"
                      onClick={() => {
                        navigate(cmd.path);
                        onClose();
                      }}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`w-full text-left p-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? 'bg-amber-500 text-neutral-950 font-semibold shadow-sm'
                          : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`size-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            isSelected
                              ? 'bg-neutral-950/20 text-neutral-950'
                              : 'bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400'
                          }`}
                        >
                          <Icon size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold truncate">{cmd.title}</span>
                            <span
                              className={`text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded ${
                                isSelected
                                  ? 'bg-neutral-950/20 text-neutral-950'
                                  : 'bg-slate-100 dark:bg-neutral-800 text-slate-500 dark:text-neutral-400'
                              }`}
                            >
                              {cmd.category}
                            </span>
                          </div>
                          <p
                            className={`text-xs truncate mt-0.5 ${
                              isSelected ? 'text-neutral-900/90' : 'text-slate-500 dark:text-neutral-400'
                            }`}
                          >
                            {cmd.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0 text-xs">
                        {isSelected && (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold">
                            Abrir <ArrowRight size={13} />
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer info bar */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-neutral-950/70 border-t border-slate-200 dark:border-neutral-800 text-[11px] text-slate-500 dark:text-neutral-400 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-neutral-800 rounded text-[10px] font-mono">↑</kbd>
              <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-neutral-800 rounded text-[10px] font-mono">↓</kbd>
              Navegar
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-neutral-800 rounded text-[10px] font-mono">↵</kbd>
              Acessar
            </span>
          </div>
          <div className="flex items-center gap-1 text-[10px]">
            <Command size={11} />
            <span>SMG Quick Navigation</span>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

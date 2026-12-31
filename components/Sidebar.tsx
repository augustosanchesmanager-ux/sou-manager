import React, { useState, useEffect } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  CalendarOff,
  Users,
  Package,
  CircleDollarSign,
  BarChart3,
  Settings,
  MonitorDot,
  Bell,
  Sparkles,
  LifeBuoy,
  GraduationCap,
  Headset,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  Receipt,
  ShoppingBag,
  UserCheck,
  Scissors,
  Tags,
  Crown,
  Percent,
  TrendingUp,
  BrainCircuit,
  Truck,
  ShoppingCart,
  Wallet,
  ArrowRightLeft,
  Lock,
  FileSpreadsheet,
  CreditCard,
  PieChart,
  Activity,
  Gift,
  Globe,
  ShieldCheck,
  RefreshCw,
  Eye,
  Building2,
  Star,
  Target,
  Webhook,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react';
import { useAuth, type AccessRole } from '../context/AuthContext';
import { getBusinessLabels } from '../src/lib/apps/businessLabels';
import { isAppModuleEnabled, getFeatureForModule } from '../src/lib/apps/modules';
import { useFeatureFlags } from '../src/hooks/useFeatureFlags';
import { CHANGELOG_VERSION } from '../src/lib/changelog';
import type { AppModuleSlug } from '../domain/shared/app';
import type { FeatureKey } from '../domain/billing/featureKey';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenReleaseNotes?: () => void;
  releaseNotesUnseen?: boolean;
  unreadNotificationsCount?: number;
  onOpenNotifications?: () => void;
}

export interface SubMenuItem {
  name: string;
  icon: LucideIcon;
  path?: string;
  onClick?: () => void;
  badge?: number | string;
  dot?: boolean;
  module?: AppModuleSlug;
  feature?: FeatureKey;
  hideFromEsteticaMenu?: boolean;
  operationalAllowed?: boolean;
  receptionistAllowed?: boolean;
  superAdminOnly?: boolean;
}

export interface MenuEntry {
  name: string;
  icon: LucideIcon;
  type: 'item' | 'group';
  path?: string;
  module?: AppModuleSlug;
  operationalAllowed?: boolean;
  items?: SubMenuItem[];
}

export const isSidebarPathActive = (currentPathname: string, path?: string): boolean => {
  if (!path) return false;
  const cleanTarget = path.split('?')[0];
  if (!cleanTarget || cleanTarget === '/') {
    return currentPathname === cleanTarget;
  }
  return currentPathname === cleanTarget || currentPathname.startsWith(`${cleanTarget}/`);
};

export interface BuildSidebarMenuParams {
  isEsteticaApp: boolean;
  labels: Pick<ReturnType<typeof getBusinessLabels>, 'orderPlural' | 'checkout' | 'clientPlural' | 'servicePlural'>;
  unreadNotificationsCount: number;
  releaseNotesUnseen: boolean;
  onClose: () => void;
  onOpenNotifications?: () => void;
  onOpenReleaseNotes?: () => void;
}

export const buildRawSidebarMenu = ({
  isEsteticaApp,
  labels,
  unreadNotificationsCount,
  releaseNotesUnseen,
  onClose,
  onOpenNotifications,
  onOpenReleaseNotes,
}: BuildSidebarMenuParams): MenuEntry[] => [
  {
    name: 'Principal',
    icon: LayoutDashboard,
    type: 'group',
    operationalAllowed: true,
    items: [
      { name: 'Dashboard', icon: LayoutDashboard, path: '/dashboard', module: 'dashboard', operationalAllowed: true },
      { name: 'Agenda', icon: CalendarDays, path: '/schedule', module: 'schedule', operationalAllowed: true },
      { name: 'Folgas e Fechamentos', icon: CalendarOff, path: '/time-off', module: 'schedule', operationalAllowed: true },
      { name: labels.orderPlural, icon: Receipt, path: '/comandas', module: 'comandas', operationalAllowed: true },
      {
        name: isEsteticaApp ? labels.checkout : 'Checkout / PDV',
        icon: ShoppingBag,
        path: '/checkout?mode=pdv',
        module: 'checkout',
        hideFromEsteticaMenu: true,
        operationalAllowed: true,
      },
      {
        name: 'Monitor do Dia',
        icon: Activity,
        path: '/operations',
        module: 'dashboard',
        hideFromEsteticaMenu: true,
      },
      {
        name: 'Inbox WhatsApp',
        icon: MessageSquare,
        path: '/whatsapp-inbox',
        feature: 'whatsapp',
        receptionistAllowed: true,
        hideFromEsteticaMenu: true,
      },
    ],
  },
  {
    name: 'Club dos Chefes',
    icon: Crown,
    type: 'group',
    items: [
      { name: 'Assinaturas', icon: Crown, path: '/chef-club-subscriptions', module: 'chef_club' },
      { name: 'Cobranças do Clube', icon: Receipt, path: '/chef-club-receivables', module: 'chef_club' },
      { name: 'Planos do Clube', icon: Sparkles, path: '/chef-club-plans', module: 'chef_club' },
    ],
  },
  {
    name: 'Cadastros',
    icon: Users,
    type: 'group',
    items: [
      { name: labels.clientPlural, icon: Users, path: '/clients', module: 'clients' },
      { name: 'Profissionais', icon: UserCheck, path: '/team', module: 'team' },
      { name: 'Metas', icon: Target, path: '/goals', operationalAllowed: true },
      { name: labels.servicePlural, icon: Scissors, path: '/services', module: 'services' },
      { name: 'Promoções', icon: Gift, path: '/promotions', module: 'products', hideFromEsteticaMenu: true },
    ],
  },
  {
    name: 'CRM & Retenção',
    icon: BrainCircuit,
    type: 'group',
    items: [
      { name: 'Motor de Retorno', icon: BrainCircuit, path: '/smart-return', module: 'clients', hideFromEsteticaMenu: true },
    ],
  },
  {
    name: 'Estoque & Compras',
    icon: Package,
    type: 'group',
    items: [
      { name: 'Produtos e Estoque', icon: Package, path: '/products', module: 'products' },
      { name: 'Categorias', icon: Tags, path: '/categories', module: 'products', hideFromEsteticaMenu: true },
      { name: 'Pedidos de Compra', icon: ShoppingCart, path: '/orders', module: 'orders', hideFromEsteticaMenu: true },
      { name: 'Fornecedores', icon: Truck, path: '/suppliers', module: 'suppliers', hideFromEsteticaMenu: true },
    ],
  },
  {
    name: 'Financeiro',
    icon: CircleDollarSign,
    type: 'group',
    items: [
      { name: 'Fluxo de Caixa', icon: ArrowRightLeft, path: '/cashflow', module: 'cashflow', hideFromEsteticaMenu: true },
      { name: 'Fechamento de Caixa', icon: Lock, path: '/cash-closing', module: 'financial', hideFromEsteticaMenu: true },
      { name: 'Conciliação Bancária', icon: Building2, path: '/bank-reconciliation', module: 'financial', hideFromEsteticaMenu: true },
      { name: 'Contas a Receber', icon: FileSpreadsheet, path: '/accounts-receivable', module: 'financial', hideFromEsteticaMenu: true },
      { name: 'Contas a Pagar', icon: CreditCard, path: '/expenses', module: 'financial', hideFromEsteticaMenu: true },
      { name: isEsteticaApp ? 'Repasses' : 'Comissões', icon: Percent, path: '/commissions', module: 'commissions' },
      { name: 'Repasse de Comissões', icon: Wallet, path: '/payroll', module: 'financial', hideFromEsteticaMenu: true },
      { name: 'Maquininhas e Taxas', icon: CreditCard, path: '/payment-terminals', module: 'settings', hideFromEsteticaMenu: true },
      // Frente 6 (Zero Mock): módulo Fiscal ocultado até integração de provedor NFS-e real (hoje usa MockFiscalProvider).
      // { name: 'Notas Fiscais (NFS-e)', icon: Receipt, path: '/fiscal', module: 'financial', hideFromEsteticaMenu: true },
    ],
  },
  {
    name: 'Relatórios',
    icon: BarChart3,
    type: 'group',
    items: [
      { name: 'Vendas e Faturamento', icon: BarChart3, path: '/reports', module: 'reports', hideFromEsteticaMenu: true },
      { name: 'Performance da Equipe', icon: TrendingUp, path: '/performance', module: 'reports', hideFromEsteticaMenu: true },
      { name: 'Avaliações e Satisfação', icon: Star, path: '/quality', hideFromEsteticaMenu: true },
      { name: 'Resumo Diário', icon: FileSpreadsheet, path: '/daily-summary', module: 'reports', hideFromEsteticaMenu: true },
      { name: 'Inteligência (BI)', icon: PieChart, path: '/bi', module: 'reports', hideFromEsteticaMenu: true },
    ],
  },
  {
    name: 'Configurações',
    icon: Settings,
    type: 'group',
    items: [
      { name: 'Dados da Unidade', icon: Settings, path: '/settings', module: 'settings' },
      { name: 'Agendamento Online', icon: Globe, path: '/booking-settings', module: 'portal' },
      { name: 'Totem / Kiosk', icon: MonitorDot, path: '/kiosk-admin', hideFromEsteticaMenu: true },
      { name: 'Ecossistema & API', icon: Webhook, path: '/ecosystem', hideFromEsteticaMenu: true },
      { name: 'Permissões e Perfis', icon: ShieldCheck, path: '/access-control' },
      { name: 'Centro Jurídico', icon: ShieldCheck, path: '/legal', operationalAllowed: true },
      { name: 'Sincronização Offline', icon: RefreshCw, path: '/offline-sync', operationalAllowed: true },
    ],
  },
  {
    name: 'Sistema',
    icon: MonitorDot,
    type: 'group',
    operationalAllowed: true,
    items: [
      {
        name: 'Avisos',
        icon: Bell,
        badge: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
        onClick: () => {
          onClose();
          onOpenNotifications?.();
        },
        operationalAllowed: true,
      },
      {
        name: 'Novidades',
        icon: Sparkles,
        dot: releaseNotesUnseen,
        onClick: () => {
          onClose();
          onOpenReleaseNotes?.();
        },
        operationalAllowed: true,
      },
      { name: 'Observabilidade', icon: Eye, path: '/observability', superAdminOnly: true },
      { name: 'Super Admin', icon: ShieldCheck, path: '/superadmin', superAdminOnly: true },
    ],
  },
];

export interface FilterSidebarMenuParams {
  rawMenuStructure: MenuEntry[];
  isEsteticaApp: boolean;
  isOperationalOnly: boolean;
  canAccessSuperAdmin: boolean;
  isModuleAllowed: (moduleName?: AppModuleSlug) => boolean;
  accessRole?: AccessRole;
  isFeatureAllowed?: (feature?: FeatureKey) => boolean;
}

/**
 * Filters sidebar groups and items according to tenant app, licensing, and user role.
 */
export const filterSidebarMenu = ({
  rawMenuStructure,
  isEsteticaApp,
  isOperationalOnly,
  canAccessSuperAdmin,
  isModuleAllowed,
  accessRole,
  isFeatureAllowed,
}: FilterSidebarMenuParams): MenuEntry[] => {
  const isSubItemVisible = (item: SubMenuItem) => {
    if (isEsteticaApp && item.hideFromEsteticaMenu) return false;
    if (item.superAdminOnly && !canAccessSuperAdmin) return false;
    if (isOperationalOnly) {
      const allowedForReceptionist = Boolean(item.receptionistAllowed) && accessRole === 'receptionist';
      if (!item.operationalAllowed && !allowedForReceptionist) return false;
    }
    if (item.feature && isFeatureAllowed && !isFeatureAllowed(item.feature)) return false;
    return isModuleAllowed(item.module);
  };

  return rawMenuStructure
    .map((entry) => {
      if (entry.type === 'item') {
        if (isOperationalOnly && !entry.operationalAllowed) return null;
        if (!isModuleAllowed(entry.module)) return null;
        return entry;
      }

      const visibleSubItems = (entry.items || []).filter(isSubItemVisible);
      if (visibleSubItems.length === 0) return null;

      return {
        ...entry,
        items: visibleSubItems,
      };
    })
    .filter(Boolean) as MenuEntry[];
};

const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
  onOpenReleaseNotes,
  releaseNotesUnseen = false,
  unreadNotificationsCount = 0,
  onOpenNotifications,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { accessRole, canAccessSuperAdmin, appSlug } = useAuth();
  const labels = getBusinessLabels(appSlug);
  const { can } = useFeatureFlags();
  const isEsteticaApp = appSlug === 'estetica';

  // Desktop open state is inverse of isCollapsed; if parent doesn't control it, keep internal fallback
  const [internalOpen, setInternalOpen] = useState(true);
  const isDesktopExpanded = onToggleCollapse ? !isCollapsed : internalOpen;

  const handleDesktopToggle = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalOpen((prev) => !prev);
    }
  };

  const isOperationalOnly = accessRole === 'barber' || accessRole === 'receptionist';

  const isModuleAllowed = (moduleName?: AppModuleSlug) => {
    if (!moduleName) return true;
    if (!isAppModuleEnabled(appSlug, moduleName)) return false;

    const feature = getFeatureForModule(moduleName);
    return feature ? can(feature) : true;
  };

  const rawMenuStructure = buildRawSidebarMenu({
    isEsteticaApp,
    labels,
    unreadNotificationsCount,
    releaseNotesUnseen,
    onClose,
    onOpenNotifications,
    onOpenReleaseNotes,
  });

  // Filter menu structure according to role and active tenant features
  const menuStructure = filterSidebarMenu({
    rawMenuStructure,
    isEsteticaApp,
    isOperationalOnly,
    canAccessSuperAdmin,
    isModuleAllowed,
    accessRole,
    isFeatureAllowed: (feature) => (feature ? can(feature) : true),
  });

  const isPathActive = (path?: string) => {
    if (path === '/commissions' && location.pathname === '/payroll') return true;
    if (path === '/legal' && location.pathname === '/legal-center') return true;
    return isSidebarPathActive(location.pathname, path);
  };

  // Itens técnicos/avançados recolhidos atrás de "Avançado" para não poluir o menu do dono
  const ADVANCED_PATHS = new Set(['/bi', '/daily-summary', '/ecosystem', '/access-control', '/offline-sync']);
  // Rotas fundidas em abas (Repasse agora vive em abas dentro de Comissões & Repasses)
  const MERGED_HIDDEN_PATHS = new Set(['/payroll']);

  const [expandedAdvanced, setExpandedAdvanced] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    menuStructure.forEach((entry) => {
      if (entry.type === 'group' && entry.items?.some((sub) => sub.path && ADVANCED_PATHS.has(sub.path) && isSidebarPathActive(location.pathname, sub.path))) {
        initial[entry.name] = true;
      }
    });
    return initial;
  });

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {
      Principal: true,
      Sistema: false,
    };
    menuStructure.forEach((entry) => {
      if (entry.type === 'group' && entry.items?.some((sub) => isSidebarPathActive(location.pathname, sub.path))) {
        initial[entry.name] = true;
      }
    });
    return initial;
  });

  const isSupportRoute = location.pathname === '/support';
  const [isHelpMenuOpen, setIsHelpMenuOpen] = useState(isSupportRoute);

  useEffect(() => {
    if (isSupportRoute) {
      setIsHelpMenuOpen(true);
    }
  }, [isSupportRoute]);

  // Auto-expand group containing current active route
  useEffect(() => {
    menuStructure.forEach((entry) => {
      if (entry.type === 'group' && entry.items) {
        const hasActiveChild = entry.items.some((sub) => isPathActive(sub.path));
        if (hasActiveChild) {
          setExpandedGroups((prev) => (prev[entry.name] ? prev : { ...prev, [entry.name]: true }));
        }
      }
    });
  }, [location.pathname]);

  const toggleGroup = (groupName: string) => {
    if (!isDesktopExpanded && onToggleCollapse) {
      onToggleCollapse();
      setExpandedGroups((prev) => ({ ...prev, [groupName]: true }));
      return;
    }
    setExpandedGroups((prev) => ({
      ...prev,
      [groupName]: !prev[groupName],
    }));
  };

  const productSubtitle = isEsteticaApp ? 'Aesthetic Intelligence' : 'Barber Intelligence';

  // In mobile drawer, always render expanded content
  const showLabels = isDesktopExpanded || isOpen;

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <div
        className={`fixed inset-0 bg-night/40 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />

      <aside
        className={`
          fixed lg:static inset-y-0 left-0 z-50
          flex h-screen bg-graphite-200 dark:bg-[#15130F] text-ink-soft dark:text-[#A89D8B] font-sans
          transition-all duration-300 shrink-0
          ${isOpen ? 'translate-x-0 w-72' : '-translate-x-full lg:translate-x-0'}
          ${isDesktopExpanded ? 'lg:w-72' : 'lg:w-20'}
        `}
      >
        {/* Sidebar Container */}
        <div className="flex flex-col h-full w-full border-r border-line dark:border-[#262017] relative">
          {/* Desktop Floating Toggle Button */}
          <button
            type="button"
            onClick={handleDesktopToggle}
            title={isDesktopExpanded ? 'Recolher menu' : 'Expandir menu'}
            aria-label={isDesktopExpanded ? 'Recolher menu' : 'Expandir menu'}
            className="hidden lg:flex absolute -right-3 top-8 bg-primary-dark text-night dark:text-[#F7E7C2] rounded-full p-1 shadow-md hover:bg-primary transition-colors z-30 cursor-pointer"
          >
            {isDesktopExpanded ? <X size={16} /> : <Menu size={16} />}
          </button>

          {/* Mobile Close Button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="lg:hidden absolute right-4 top-8 text-ink-soft dark:text-[#A89D8B] hover:text-ink dark:hover:text-[#F3EEE2] p-1 rounded-lg transition-colors z-30"
          >
            <X size={20} />
          </button>

          {/* Logo Area */}
          <div
            onClick={() => {
              onClose();
              navigate('/dashboard');
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                onClose();
                navigate('/dashboard');
              }
            }}
            className={`flex items-center justify-center h-24 sm:h-28 border-b border-line dark:border-[#262017] overflow-hidden shrink-0 cursor-pointer select-none transition-all ${
              showLabels ? 'px-4' : 'px-2'
            }`}
          >
            {showLabels ? (
              <div className="flex items-center justify-center w-full">
                <img
                  src="/branding/smg-barber-intelligence-logo.png"
                  alt="SMG Barber Intelligence"
                  className="h-16 sm:h-20 w-auto max-w-[245px] object-contain filter drop-shadow-[0_0_18px_rgba(245,158,11,0.35)] hover:scale-[1.02] transition-transform"
                />
              </div>
            ) : (
              <div className="relative w-14 h-14 flex items-center justify-center">
                <img
                  src="/branding/smg-chip-hero.png"
                  alt="SMG"
                  className="w-11 h-11 object-contain filter drop-shadow-[0_0_14px_rgba(245,158,11,0.45)]"
                />
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto py-4 flex flex-col px-3 custom-scrollbar">
            {menuStructure.map((menuItem) => {
              // Render single top-level item (Home)
              if (menuItem.type === 'item' && menuItem.path) {
                const Icon = menuItem.icon;
                const isActive = isPathActive(menuItem.path);
                return (
                  <Link
                    key={menuItem.name}
                    to={menuItem.path}
                    onClick={onClose}
                    className={`flex items-center w-full rounded-lg transition-colors mb-1
                      ${
                        isActive
                          ? 'bg-gold-soft dark:bg-[#A96F14]/20 text-primary-dark dark:text-[#E2A63B] font-semibold'
                          : 'text-ink-soft dark:text-[#A89D8B] hover:bg-graphite-300/50 dark:hover:bg-[#262017] hover:text-ink dark:hover:text-[#F3EEE2]'
                      }
                      ${showLabels ? 'px-3 py-2.5' : 'p-2.5 justify-center'}
                    `}
                    title={!showLabels ? menuItem.name : ''}
                  >
                    <Icon size={20} className="shrink-0" />
                    {showLabels && <span className="ml-3 text-sm">{menuItem.name}</span>}
                  </Link>
                );
              }

              // Render group item
              if (menuItem.type === 'group') {
                const Icon = menuItem.icon;
                const isExpanded = Boolean(expandedGroups[menuItem.name]);
                const hasItems = Boolean(menuItem.items && menuItem.items.length > 0);
                const hasActiveChild = Boolean(menuItem.items?.some((sub) => isPathActive(sub.path)));

                return (
                  <div key={menuItem.name} className="mb-1">
                    <button
                      type="button"
                      onClick={() => toggleGroup(menuItem.name)}
                      className={`flex items-center w-full rounded-lg transition-colors cursor-pointer
                        ${
                          isExpanded || hasActiveChild
                            ? 'bg-graphite-300/60 dark:bg-[#262017]/80 text-ink dark:text-[#F3EEE2] font-medium'
                            : 'text-ink-soft dark:text-[#A89D8B] hover:bg-graphite-300/40 dark:hover:bg-[#262017]/50 hover:text-ink dark:hover:text-[#F3EEE2]'
                        }
                        ${showLabels ? 'px-3 py-2.5' : 'p-2.5 justify-center'}
                      `}
                      title={!showLabels ? menuItem.name : ''}
                    >
                      <Icon
                        size={20}
                        className={`shrink-0 ${hasActiveChild ? 'text-primary-dark dark:text-[#E2A63B]' : ''}`}
                      />

                      {showLabels && (
                        <>
                          <span className="ml-3 text-sm flex-1 text-left">{menuItem.name}</span>
                          {hasItems &&
                            (isExpanded ? (
                              <ChevronDown size={16} className="opacity-70" />
                            ) : (
                              <ChevronRight size={16} className="opacity-70" />
                            ))}
                        </>
                      )}
                    </button>

                    {/* Sub-items */}
                    {showLabels && isExpanded && hasItems && (() => {
                      const visibleItems = menuItem.items!.filter((sub) => !(sub.path && MERGED_HIDDEN_PATHS.has(sub.path)));
                      const primaryItems = visibleItems.filter((sub) => !(sub.path && ADVANCED_PATHS.has(sub.path)));
                      const advancedItems = visibleItems.filter((sub) => Boolean(sub.path && ADVANCED_PATHS.has(sub.path)));
                      const isAdvancedOpen = Boolean(expandedAdvanced[menuItem.name]);

                      const renderSubItem = (subItem: SubMenuItem) => {
                        const SubIcon = subItem.icon;
                        const isSubActive = isPathActive(subItem.path);
                        const displayName =
                          subItem.path === '/commissions' && !isEsteticaApp
                            ? 'Comissões & Repasses'
                            : subItem.name;
                        const targetPath = subItem.path === '/legal' ? '/legal-center' : subItem.path;

                        const itemClasses = `flex items-center w-full rounded-lg px-3 py-2 transition-colors relative z-10 cursor-pointer
                          ${
                            isSubActive
                              ? 'bg-gold-soft dark:bg-[#A96F14]/20 text-primary-dark dark:text-[#E2A63B] font-semibold'
                              : 'text-ink-soft dark:text-[#A89D8B] hover:bg-graphite-300/45 dark:hover:bg-[#262017] hover:text-ink dark:hover:text-[#F3EEE2]'
                          }
                        `;

                        const content = (
                          <>
                            <SubIcon
                              size={18}
                              className={`shrink-0 mr-3 ${
                                isSubActive
                                  ? 'text-primary-dark dark:text-[#E2A63B]'
                                  : 'text-ink-soft/75 dark:text-[#A89D8B]/70'
                              }`}
                            />
                            <span className="text-sm flex-1 text-left truncate">{displayName}</span>

                            {subItem.badge !== undefined && (
                              <span className="bg-[#050505] dark:bg-[#E2A63B] text-[#F7E7C2] dark:text-[#15130F] text-[10px] font-bold px-2 py-0.5 rounded-full">
                                {subItem.badge}
                              </span>
                            )}
                            {subItem.dot && (
                              <span className="size-2 rounded-full bg-primary-dark dark:bg-[#E2A63B]" />
                            )}
                          </>
                        );

                        if (targetPath) {
                          return (
                            <Link
                              key={`${subItem.name}-${targetPath}`}
                              to={targetPath}
                              onClick={onClose}
                              className={itemClasses}
                            >
                              {content}
                            </Link>
                          );
                        }

                        return (
                          <button
                            key={subItem.name}
                            type="button"
                            onClick={subItem.onClick}
                            className={itemClasses}
                          >
                            {content}
                          </button>
                        );
                      };

                      return (
                        <div className="mt-1 flex flex-col space-y-1 relative pl-7">
                          {/* Vertical line connecting sub-items */}
                          <div className="absolute left-[22px] top-0 bottom-2 w-px bg-line dark:bg-[#342B1C]"></div>

                          {primaryItems.map(renderSubItem)}

                          {advancedItems.length > 0 && (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAdvanced((prev) => ({
                                    ...prev,
                                    [menuItem.name]: !prev[menuItem.name],
                                  }))
                                }
                                className="flex items-center justify-between w-full rounded-lg px-3 py-1.5 text-xs font-semibold text-ink-soft/80 dark:text-[#A89D8B]/75 hover:bg-graphite-300/40 dark:hover:bg-[#262017]/50 transition-colors cursor-pointer"
                              >
                                <span>Avançado ({advancedItems.length})</span>
                                {isAdvancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              </button>
                              {isAdvancedOpen && (
                                <div className="mt-1 flex flex-col space-y-1 pl-2">
                                  {advancedItems.map(renderSubItem)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              }

              return null;
            })}
          </nav>

          {/* Bottom Area (sem botão duplicado de v1.10.0 — Novidades fica em Sistema) */}
          <div className="border-t border-line dark:border-[#262017] flex flex-col bg-graphite-200 dark:bg-[#15130F] shrink-0">
            {/* Bottom Links */}
            <div className="py-2 px-3 flex flex-col gap-1">
              {!isEsteticaApp && (
                <div className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => {
                      if (!showLabels) {
                        onClose();
                        navigate('/support?tab=academy');
                      } else {
                        setIsHelpMenuOpen((prev) => !prev);
                      }
                    }}
                    title={!showLabels ? 'Precisa de ajuda?' : ''}
                    className={`flex items-center justify-between w-full rounded-lg text-ink-soft/80 dark:text-[#A89D8B]/80 hover:bg-graphite-300/55 dark:hover:bg-[#262017] hover:text-ink dark:hover:text-[#F3EEE2] transition-colors cursor-pointer ${
                      showLabels ? 'px-3 py-2' : 'p-2 justify-center'
                    } ${isSupportRoute ? 'bg-graphite-300/60 dark:bg-[#262017]/60 text-ink dark:text-[#F3EEE2] font-semibold' : ''}`}
                  >
                    <div className="flex items-center">
                      <LifeBuoy size={18} className="shrink-0" />
                      {showLabels && <span className="ml-3 text-sm">Precisa de ajuda?</span>}
                    </div>
                    {showLabels && (
                      <ChevronDown
                        size={15}
                        className={`transition-transform duration-200 text-ink-soft/70 dark:text-[#A89D8B]/60 ${
                          isHelpMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    )}
                  </button>

                  {showLabels && isHelpMenuOpen && (
                    <div className="mt-1 ml-4 pl-3 border-l border-line dark:border-[#262017] space-y-1">
                      <Link
                        to="/support?tab=academy"
                        onClick={onClose}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          isSupportRoute && (location.search.includes('tab=academy') || !location.search.includes('tab='))
                            ? 'bg-graphite-300/70 dark:bg-[#262017] text-primary-dark dark:text-[#E2A63B]'
                            : 'text-ink-soft dark:text-[#A89D8B] hover:text-ink dark:hover:text-[#F3EEE2] hover:bg-graphite-300/55 dark:hover:bg-[#262017]'
                        }`}
                      >
                        <GraduationCap size={15} className="shrink-0 text-primary-dark dark:text-[#E2A63B]" />
                        <span>SMG Academy</span>
                      </Link>
                      <Link
                        to="/support?tab=tickets"
                        onClick={onClose}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          isSupportRoute && location.search.includes('tab=tickets')
                            ? 'bg-graphite-300/70 dark:bg-[#262017] text-primary-dark dark:text-[#E2A63B]'
                            : 'text-ink-soft dark:text-[#A89D8B] hover:text-ink dark:hover:text-[#F3EEE2] hover:bg-graphite-300/55 dark:hover:bg-[#262017]'
                        }`}
                      >
                        <Headset size={15} className="shrink-0 text-primary-dark dark:text-[#E2A63B]" />
                        <span>Chamados de Suporte</span>
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;

import React, { useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getBusinessLabels } from '../src/lib/apps/businessLabels';
import { isAppModuleEnabled } from '../src/lib/apps/modules';
import { getMobileBottomNavConfig, type BottomNavItemConfig } from '../src/lib/navigation/mobileBottomNav';
import { useLiquidGlassDynamics } from '../src/hooks/useLiquidGlassDynamics';
import type { AppModuleSlug } from '../domain/shared/app';

type QuickActionRole = 'all' | 'manager' | 'operational';

interface QuickActionItem {
  label: string;
  icon: string;
  path: string;
  state?: Record<string, unknown>;
  role: QuickActionRole;
  module?: AppModuleSlug;
  hideFromEsteticaNav?: boolean;
}

const GRID_COLS_CLASS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};

interface MobileBottomNavProps {
  onOpenMenu?: () => void;
}

export const isMobileBottomNavRoute = (pathname: string, _appSlug?: string | null): boolean => {
  const normalized = pathname.toLowerCase();

  // Rotas públicas / isoladas onde o menu inferior não deve aparecer
  if (
    normalized === '/' ||
    normalized.startsWith('/login') ||
    normalized.startsWith('/register') ||
    normalized.startsWith('/reset-password') ||
    normalized.startsWith('/accept-invite') ||
    normalized.startsWith('/pending-approval') ||
    normalized.startsWith('/kiosk') ||
    normalized.startsWith('/c/') ||
    normalized.startsWith('/agendar') ||
    normalized.startsWith('/booking') ||
    normalized.startsWith('/feedback') ||
    normalized.startsWith('/r/') ||
    normalized.startsWith('/onboarding')
  ) {
    return false;
  }

  // Todas as telas internas renderizadas pelo Layout devem exibir o menu inferior
  return true;
};

const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ onOpenMenu }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { accessRole, canAccessSuperAdmin, appSlug } = useAuth();
  const labels = getBusinessLabels(appSlug);
  const isEsteticaApp = appSlug === 'estetica';
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const navPillRef = useRef<HTMLDivElement>(null);
  const shouldRender = isMobileBottomNavRoute(location.pathname, appSlug);

  useLiquidGlassDynamics(navPillRef, {
    scrollSelector: '.main-content',
    enabled: shouldRender,
  });

  const isManager = canAccessSuperAdmin || accessRole === 'manager';
  const isOperational = accessRole === 'barber' || accessRole === 'receptionist';

  const quickActions = useMemo<QuickActionItem[]>(() => {
    const allActions: QuickActionItem[] = [
      { label: isEsteticaApp ? 'Novo agendamento' : 'Novo Agendamento', icon: 'calendar_add_on', path: '/schedule', state: { openNewAppointment: true }, role: 'all', module: 'schedule' },
      { label: isEsteticaApp ? `Novo ${labels.client.toLowerCase()}` : 'Novo Cliente', icon: 'person_add', path: '/clients', state: { openNewClient: true }, role: 'manager', module: 'clients' },
      { label: isEsteticaApp ? `Novo ${labels.service.toLowerCase()}` : 'Novo Serviço', icon: 'content_cut', path: '/services', state: { openNewService: true }, role: 'manager', module: 'services' },
      { label: isEsteticaApp ? 'Novo produto' : 'Novo Produto', icon: 'inventory_2', path: '/products', state: { openNewProduct: true }, role: 'manager', module: 'products' },
      { label: isEsteticaApp ? `Novo ${labels.professional.toLowerCase()}` : 'Novo Profissional', icon: 'badge', path: '/team', state: { openNewTeamMember: true }, role: 'manager', module: 'team' },
      { label: isEsteticaApp ? `Novo ${labels.order.toLowerCase()}` : 'Nova Comanda', icon: 'point_of_sale', path: '/checkout?mode=comanda', role: 'all', module: 'checkout', hideFromEsteticaNav: true },
    ];
    const moduleActions = allActions.filter((item) =>
      !(isEsteticaApp && item.hideFromEsteticaNav) &&
      (!item.module || isAppModuleEnabled(appSlug, item.module))
    );

    if (isManager) return moduleActions;
    if (isOperational) return moduleActions.filter((item) => item.role === 'all');
    return moduleActions.filter((item) => item.role !== 'manager');
  }, [appSlug, isEsteticaApp, isManager, isOperational, labels.client, labels.order, labels.professional, labels.service]);

  const navConfig = useMemo(
    () =>
      getMobileBottomNavConfig({
        accessRole,
        canAccessSuperAdmin,
        appSlug,
      }),
    [accessRole, canAccessSuperAdmin, appSlug]
  );

  const isActive = (path?: string): boolean => {
    if (!path) return false;
    if (path.startsWith('/checkout')) return location.pathname.startsWith('/checkout');
    return location.pathname === path;
  };

  const handleNavigate = (path: string, state?: Record<string, unknown>) => {
    setIsQuickMenuOpen(false);
    navigate(path, state ? { state } : undefined);
  };

  const handleItemClick = (item: BottomNavItemConfig) => {
    if (item.isMenu) {
      setIsQuickMenuOpen(false);
      onOpenMenu?.();
      return;
    }
    if (item.path) {
      handleNavigate(item.path);
    }
  };

  if (!shouldRender) return null;

  const gridColsClass = GRID_COLS_CLASS[navConfig.totalSlots] || 'grid-cols-5';

  const renderNavButton = (item: BottomNavItemConfig) => {
    const active = isActive(item.path);
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => handleItemClick(item)}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        className={`relative z-[3] mx-auto flex flex-col items-center justify-center h-11 w-full min-w-0 px-0.5 smg-liquid-interactive cursor-pointer rounded-2xl active:scale-95 ${
          active
            ? 'bg-gold-soft text-primary-dark shadow-smg-glow'
            : 'text-ink/85 dark:text-ink/85 hover:bg-gold-pale/80 dark:hover:bg-white/10 hover:text-ink'
        }`}
      >
        <span className="material-symbols-outlined text-[18px] leading-none">{item.icon}</span>
        <span className="text-[9px] font-semibold leading-none tracking-tight mt-0.5 truncate max-w-full">
          {item.label}
        </span>
      </button>
    );
  };

  return (
    <>
      {navConfig.hasQuickAdd && isQuickMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-night/40 backdrop-blur-sm" onClick={() => setIsQuickMenuOpen(false)}>
          <div className="absolute bottom-24 inset-x-4 rounded-2xl border border-line bg-card p-3 shadow-smg-shell" onClick={(e) => e.stopPropagation()}>
            <p className="px-2 py-1 text-[10px] font-black uppercase text-primary-dark">Ações rápidas</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {quickActions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => handleNavigate(action.path, action.state)}
                  className="flex items-center gap-2 rounded-xl border border-line bg-gold-pale px-3 py-3 text-left text-xs font-bold text-ink transition-colors hover:border-primary hover:bg-gold-soft"
                >
                  <span className="material-symbols-outlined text-base text-primary-dark">{action.icon}</span>
                  <span>{action.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navegação inferior mobile"
        className="lg:hidden fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 px-2.5 sm:px-4"
      >
        <div ref={navPillRef} className="mx-auto max-w-md smg-chrome-glass-nav rounded-full px-2 sm:px-3 py-1.5">
          <div className={`relative z-[3] grid ${gridColsClass} items-center gap-0.5`}>
            {navConfig.leftItems.map(renderNavButton)}

            {navConfig.hasQuickAdd && (
              <button
                type="button"
                onClick={() => setIsQuickMenuOpen((prev) => !prev)}
                className="mx-auto -mt-6 sm:-mt-8 flex size-12 sm:size-14 items-center justify-center rounded-full border-4 border-card dark:border-card-dark bg-gradient-to-br from-primary to-primary-dark text-night shadow-smg-glow smg-liquid-interactive active:scale-95 cursor-pointer"
                aria-label={isQuickMenuOpen ? 'Fechar ações rápidas' : 'Abrir ações rápidas'}
              >
                <span className="material-symbols-outlined text-xl">add</span>
              </button>
            )}

            {navConfig.rightItems.map(renderNavButton)}
          </div>
        </div>
      </nav>
    </>
  );
};

export default MobileBottomNav;

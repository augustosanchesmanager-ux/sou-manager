import React, { Suspense } from 'react';
import { HashRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { lazyWithRetry as lazy } from './src/lib/routing/lazyWithRetry';
import { saveLastVisitedRoute } from './src/lib/routing/lastVisitedRoute';
import {
  clearPendingPasswordSetup,
  hasAuthCallbackTokensInHash,
  hasPendingPasswordSetup,
} from './src/lib/routing/authRedirect';
import { AuthProvider, isManagerAccessRole, isWhatsAppInboxAccessRole, useAuth } from './context/AuthContext';
import { LoadingProvider } from './context/LoadingContext';
import { ThemeProvider } from './context/ThemeContext';
import HolidayOverlay from './components/seasonal/HolidayOverlay';
import { isAppModuleEnabled } from './src/lib/apps/modules';
import { buildAppUrl, isInstitutionalHostname, resolveBookingRedirectPath } from './src/lib/apps/publicUrl';
import { AppProvider } from './src/context/AppContext';
import { TenantProvider } from './src/context/TenantContext';
import { authorizationService } from './application/authorization';
import { useObservability } from './src/lib/observability/useObservability';
import { useEventInfrastructure } from './src/hooks/useEventInfrastructure';
import FeatureGuard from './components/billing/FeatureGuard';
import { isWhatsAppB2BCopilotEnabled } from './src/lib/whatsapp/b2bCopilotFlag';
import { getSharedClient } from './src/lib/supabase/client';
import type { AppModuleSlug } from './src/lib/supabase/schemas';
import {
  isLocalDemoEnabled,
  isSupabaseConfigMissingInProduction,
} from './src/lib/supabase/client';
import type { FeatureKey } from './domain/billing/featureKey';

const Layout = lazy(() => import('./components/Layout'));
const AccessControl = lazy(() => import('./pages/AccessControl'));
const AcceptInvite = lazy(() => import('./pages/AcceptInvite'));
const BusinessIntelligence = lazy(() => import('./pages/BusinessIntelligence'));
const Cashflow = lazy(() => import('./pages/Cashflow'));
const Categories = lazy(() => import('./pages/Categories'));
const Checkout = lazy(() => import('./pages/Checkout'));
const ChefClubPlans = lazy(() => import('./pages/ChefClubPlans'));
const ChefClubReceivables = lazy(() => import('./pages/ChefClubReceivables'));
const ChefClubSubscriptionDetail = lazy(() => import('./pages/ChefClubSubscriptionDetail'));
const ChefClubSubscriptionNew = lazy(() => import('./pages/ChefClubSubscriptionNew'));
const ChefClubSubscriptions = lazy(() => import('./pages/ChefClubSubscriptions'));
const Clients = lazy(() => import('./pages/Clients'));
const Comandas = lazy(() => import('./pages/Comandas'));
const Commissions = lazy(() => import('./pages/Commissions'));
const DailySummary = lazy(() => import('./pages/DailySummary'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const EcosystemHub = lazy(() => import('./pages/EcosystemHub'));
const Expenses = lazy(() => import('./pages/Expenses'));
const AccountsReceivable = lazy(() => import('./pages/AccountsReceivable'));
const BankReconciliation = lazy(() => import('./pages/BankReconciliation'));
const CashClosingPage = lazy(() => import('./pages/CashClosingPage'));
const Goals = lazy(() => import('./pages/Goals'));
const KioskAdmin = lazy(() => import('./pages/KioskAdmin'));
const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Operations = lazy(() => import('./pages/Operations'));
const OperationSuccess = lazy(() => import('./pages/OperationSuccess'));
const Orders = lazy(() => import('./pages/Orders'));
const OfflineSync = lazy(() => import('./pages/OfflineSync'));
const Payroll = lazy(() => import('./pages/Payroll'));
const PaymentTerminals = lazy(() => import('./pages/PaymentTerminals'));
const PendingApproval = lazy(() => import('./pages/PendingApproval'));
const Performance = lazy(() => import('./pages/Performance'));
const Products = lazy(() => import('./pages/Products'));
const Promotions = lazy(() => import('./pages/Promotions'));
const Provision = lazy(() => import('./pages/onboarding/Provision'));
const Receipts = lazy(() => import('./pages/Receipts'));
const Register = lazy(() => import('./pages/Register'));
const RegisterSuccess = lazy(() => import('./pages/RegisterSuccess'));
const LegalCenter = lazy(() => import('./pages/LegalCenter'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const Reports = lazy(() => import('./pages/Reports'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Observability = lazy(() => import('./pages/Observability'));
const Schedule = lazy(() => import('./pages/Schedule'));
const TimeOffHub = lazy(() => import('./pages/TimeOffHub'));
const Services = lazy(() => import('./pages/Services'));
const Settings = lazy(() => import('./pages/Settings'));
const ShopSetup = lazy(() => import('./pages/onboarding/ShopSetup'));
const Welcome = lazy(() => import('./pages/onboarding/Welcome'));
const SmartReturn = lazy(() => import('./pages/SmartReturn'));
const WhatsAppInbox = lazy(() => import('./pages/WhatsAppInbox'));
const WhatsAppAgentConfig = lazy(() => import('./pages/WhatsAppAgentConfig'));
const WhatsAppCopilotConfig = lazy(() => import('./pages/WhatsAppCopilotConfig'));
const WhatsAppDispatchHistory = lazy(() => import('./pages/WhatsAppDispatchHistory'));
// GTM-009 (#401): monitoramento real reativado exclusivamente sob <SuperAdminRoute> (sem fallback mock).
const SupabaseMonitoring = lazy(() => import('./pages/SupabaseMonitoring'));
const SuperAdmin = lazy(() => import('./pages/SuperAdmin'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const Support = lazy(() => import('./pages/Support'));
const Team = lazy(() => import('./pages/Team'));
const KioskClientPage = lazy(() => import('./pages/kiosk/KioskClientPage'));
const KioskPage = lazy(() => import('./pages/kiosk/KioskPage'));
const OnlineBookingSettings = lazy(() => import('./pages/portal/OnlineBookingSettings'));
const PublicBookingPage = lazy(() => import('./src/pages/public/booking/PublicBookingPage'));
const PublicFeedbackPage = lazy(() => import('./src/pages/public/feedback/PublicFeedbackPage'));
const QualityDashboard = lazy(() => import('./src/pages/QualityDashboard'));

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-background-light dark:bg-background-dark flex items-center justify-center transition-colors duration-300">
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-border-dark bg-white/90 dark:bg-card-dark/90 px-5 py-4 shadow-sm">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-b-primary" />
      <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Carregando módulo...</span>
    </div>
  </div>
);

const InstitutionalAppRedirect: React.FC = () => {
  const { loading, session, tenant, memberships, isSuperAdmin } = useAuth();

  React.useEffect(() => {
    if (loading || !session || isSuperAdmin || !isInstitutionalHostname(window.location.hostname)) {
      return;
    }

    const targetAppSlug =
      memberships.find((membership) => membership.isPrimary && membership.tenant?.app_slug)?.tenant?.app_slug ||
      memberships.find((membership) => membership.tenant?.app_slug)?.tenant?.app_slug ||
      tenant?.app_slug;

    if (!targetAppSlug) {
      return;
    }

    window.location.replace(buildAppUrl(targetAppSlug, window.location.hash || '/dashboard'));
  }, [isSuperAdmin, loading, memberships, session, tenant]);

  return null;
};

const ProtectedRoute: React.FC = () => {
  const { session, loading, profileStatus, isSuperAdmin, authError, tenant, tenantId, tenantError, user } = useAuth();
  const location = useLocation();

  React.useEffect(() => {
    if (!loading && session && !authError) {
      saveLastVisitedRoute(location.pathname, location.search);
    }
  }, [authError, loading, location.pathname, location.search, session]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background-light dark:bg-background-dark flex items-center justify-center transition-colors duration-300">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-background-light dark:bg-background-dark flex items-center justify-center transition-colors duration-300">
        <div className="max-w-md w-full bg-white dark:bg-card-dark border border-slate-200 dark:border-border-dark rounded-2xl p-6 text-center">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Falha de seguranca da sessao</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">{authError}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-primary text-night text-sm font-bold hover:bg-primary/90 transition-colors"
          >
            Recarregar
          </button>
        </div>
      </div>
    );
  }

  // Usuário confirmou o e-mail mas ainda não provisionou o tenant (confirmação
  // de e-mail ATIVADA no Supabase → signUp não retorna sessão). O provisionamento
  // roda aqui, no primeiro login pós-confirmação, e segue para o onboarding.
  const pendingRegistration =
    Boolean(session.user?.user_metadata?.shop_name) && !tenantId && !tenantError;

  if (pendingRegistration && location.pathname !== '/onboarding/provision') {
    return <Navigate to="/onboarding/provision" replace />;
  }

  if (!isSuperAdmin && (profileStatus === 'pending' || profileStatus === 'suspended')) {
    return <Navigate to="/pending-approval" replace />;
  }

  const navigation = authorizationService.getNavigationState({
    tenantStatus: tenant?.status ?? null,
    plan: tenant?.plan ?? null,
    pathname: location.pathname,
    isSuperAdmin,
  });

  if (navigation.redirectTo) {
    return <Navigate to={navigation.redirectTo} replace />;
  }

  return (
    <>
      <InstitutionalAppRedirect />
      <Outlet />
    </>
  );
};

const ManagerRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accessRole } = useAuth();
  if (!isManagerAccessRole(accessRole)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const WhatsAppInboxRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accessRole } = useAuth();
  if (!isWhatsAppInboxAccessRole(accessRole)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const WhatsAppB2BCopilotRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!isWhatsAppB2BCopilotEnabled()) {
    return <Navigate to="/whatsapp-inbox" replace />;
  }
  return <>{children}</>;
};

const SuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { canAccessSuperAdmin } = useAuth();
  if (!canAccessSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const ModuleRoute: React.FC<{ moduleName: AppModuleSlug; children: React.ReactNode }> = ({
  moduleName,
  children,
}) => {
  const { appSlug } = useAuth();

  if (!isAppModuleEnabled(appSlug, moduleName)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

// Gate de plano (6.0.5.3) — resolve a flag EFETIVA do tenant via
// useFeatureFlags (RPC tenant_has_feature + base tipada). Desabilitada →
// FeatureUnavailablePage (nunca 403 genérico). Compõe com ModuleRoute (app).
const FeatureRoute: React.FC<{ feature: FeatureKey; children: React.ReactNode }> = ({
  feature,
  children,
}) => {
  return <FeatureGuard feature={feature}>{children}</FeatureGuard>;
};

const EsteticaBlockedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { appSlug } = useAuth();

  if (appSlug === 'estetica') {
    return <Navigate to="/financial" replace />;
  }

  return <>{children}</>;
};

const AppDocumentTitle: React.FC = () => {
  const { appSlug } = useAuth();

  React.useEffect(() => {
    document.title = appSlug === 'estetica'
      ? 'SMG | Sou.Manager | Estética'
      : 'SMG | Sou.Manager | Barber';
  }, [appSlug]);

  return null;
};

const BookingSlugRedirect: React.FC<{ subPath?: string }> = ({ subPath }) => {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const location = useLocation();
  const basePath = resolveBookingRedirectPath(tenantSlug);
  const inferredSubPath =
    subPath !== undefined
      ? subPath
      : location.pathname.endsWith('/app/schedule') || location.pathname.startsWith('/booking/')
      ? ''
      : location.pathname.startsWith('/c/')
      ? '/minha-conta'
      : '';
  const target = inferredSubPath && basePath !== '/' ? `${basePath}${inferredSubPath}` : basePath;
  return <Navigate to={target} replace />;
};

const PasswordRecoveryRedirect: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  React.useEffect(() => {
    let cancelled = false;
    const client = getSharedClient();

    if (location.pathname === '/reset-password') {
      clearPendingPasswordSetup();
    } else if (hasPendingPasswordSetup()) {
      // Wait for Supabase client initialization to extract #access_token before HashRouter rewrites the hash.
      client.auth
        .getSession()
        .catch(() => undefined)
        .finally(() => {
          if (cancelled) return;
          clearPendingPasswordSetup();
          navigate('/reset-password', { replace: true });
        });
    }

    const { data: { subscription } } = client.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        clearPendingPasswordSetup();
        navigate('/reset-password', { replace: true });
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [navigate, location.pathname]);

  return null;
};

const FallbackRouteRedirect: React.FC = () => {
  const navigate = useNavigate();
  const awaitingAuthTokens =
    hasPendingPasswordSetup() || hasAuthCallbackTokensInHash(window.location.hash);

  React.useEffect(() => {
    if (!awaitingAuthTokens) return;
    let cancelled = false;
    getSharedClient()
      .auth.getSession()
      .catch(() => undefined)
      .finally(() => {
        if (cancelled) return;
        if (hasPendingPasswordSetup()) {
          clearPendingPasswordSetup();
          navigate('/reset-password', { replace: true });
        } else {
          navigate('/', { replace: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [awaitingAuthTokens, navigate]);

  if (awaitingAuthTokens) {
    return <RouteFallback />;
  }

  return <Navigate to="/" replace />;
};

const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/register-success" element={<RegisterSuccess />} />
        <Route path="/legal" element={<LegalCenter />} />
        <Route path="/register/verify-email" element={<VerifyEmail />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/accept-invite/:token" element={<AcceptInvite />} />
        <Route path="/pending-approval" element={<PendingApproval />} />

        <Route path="/kiosk/:tenantSlug/client" element={<ModuleRoute moduleName="kiosk"><KioskClientPage /></ModuleRoute>} />

        <Route path="/c/:tenantSlug" element={<BookingSlugRedirect />} />
        <Route path="/c/:tenantSlug/login" element={<BookingSlugRedirect subPath="/minha-conta" />} />
        <Route path="/c/:tenantSlug/app" element={<BookingSlugRedirect subPath="/minha-conta" />} />
        <Route path="/c/:tenantSlug/app/schedule" element={<BookingSlugRedirect subPath="" />} />

        {/* Public Booking & Client Area Routes (no auth required; Client Area protected by OTP/JWT) */}
        <Route path="/agendar/:tenantSlug" element={<PublicBookingPage />} />
        <Route path="/agendar/:tenantSlug/cortes" element={<PublicBookingPage initialTab="portfolio" />} />
        <Route path="/agendar/:tenantSlug/minha-conta" element={<PublicBookingPage initialTab="minha_conta" />} />
        <Route path="/booking/:tenantSlug" element={<BookingSlugRedirect />} />
        <Route path="/feedback/:tenantSlug" element={<PublicFeedbackPage />} />
        <Route path="/feedback/:tenantSlug/:token" element={<PublicFeedbackPage />} />
        <Route path="/r/:tenantSlug" element={<PublicFeedbackPage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/kiosk/:tenantSlug" element={<ModuleRoute moduleName="kiosk"><KioskPage /></ModuleRoute>} />
          <Route path="/onboarding/provision" element={<Provision />} />
          <Route path="/onboarding/welcome" element={<Welcome />} />
          <Route path="/onboarding/shop-setup" element={<ShopSetup />} />
          <Route path="/onboarding/operational-setup" element={<Navigate to="/onboarding/shop-setup" replace />} />

          <Route element={<Layout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/strategic-dashboard" element={<ManagerRoute><Navigate to="/bi" replace /></ManagerRoute>} />
            <Route path="/checkout/:id?" element={<Checkout />} />
            <Route path="/comandas" element={<Comandas />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/time-off" element={<TimeOffHub />} />
            <Route path="/operation-success" element={<OperationSuccess />} />
            <Route path="/offline-sync" element={<OfflineSync />} />
            <Route path="/support" element={<Support />} />

            <Route path="/admin" element={<SuperAdminRoute><Navigate to="/superadmin" replace /></SuperAdminRoute>} />
            <Route path="/admin/supabase-monitoring" element={<SuperAdminRoute><SupabaseMonitoring /></SuperAdminRoute>} />
            <Route path="/access-control" element={<ManagerRoute><AccessControl /></ManagerRoute>} />
            <Route path="/team" element={<ManagerRoute><Team /></ManagerRoute>} />
            <Route path="/kiosk-admin" element={<ModuleRoute moduleName="kiosk"><ManagerRoute><KioskAdmin /></ManagerRoute></ModuleRoute>} />
            <Route path="/portal-admin" element={<ModuleRoute moduleName="portal"><ManagerRoute><Navigate to="/booking-settings" replace /></ManagerRoute></ModuleRoute>} />
            <Route path="/booking-settings" element={<ModuleRoute moduleName="portal"><ManagerRoute><OnlineBookingSettings /></ManagerRoute></ModuleRoute>} />
            <Route path="/quality" element={<ManagerRoute><QualityDashboard /></ManagerRoute>} />
            <Route path="/ecosystem" element={<ManagerRoute><EcosystemHub /></ManagerRoute>} />
            <Route path="/settings" element={<ManagerRoute><Settings /></ManagerRoute>} />
            <Route path="/legal-center" element={<LegalCenter embedded />} />
            <Route path="/clients" element={<ManagerRoute><Clients /></ManagerRoute>} />
            <Route path="/bi" element={<ManagerRoute><FeatureRoute feature="bi"><BusinessIntelligence /></FeatureRoute></ManagerRoute>} />
            <Route path="/smart-return" element={<ManagerRoute><SmartReturn /></ManagerRoute>} />
            <Route path="/whatsapp-inbox" element={<WhatsAppInboxRoute><FeatureRoute feature="whatsapp"><WhatsAppInbox /></FeatureRoute></WhatsAppInboxRoute>} />
            <Route path="/whatsapp-inbox/config" element={<ManagerRoute><FeatureRoute feature="whatsapp"><WhatsAppAgentConfig /></FeatureRoute></ManagerRoute>} />
            <Route path="/whatsapp-inbox/copilot" element={<ManagerRoute><WhatsAppB2BCopilotRoute><WhatsAppCopilotConfig /></WhatsAppB2BCopilotRoute></ManagerRoute>} />
            <Route path="/whatsapp-inbox/history" element={<ManagerRoute><WhatsAppB2BCopilotRoute><WhatsAppDispatchHistory /></WhatsAppB2BCopilotRoute></ManagerRoute>} />
            <Route path="/chef-club-plans" element={<ModuleRoute moduleName="chef_club"><ManagerRoute><FeatureRoute feature="chef_club"><ChefClubPlans /></FeatureRoute></ManagerRoute></ModuleRoute>} />
            <Route path="/chef-club-receivables" element={<ModuleRoute moduleName="chef_club"><ManagerRoute><FeatureRoute feature="chef_club"><ChefClubReceivables /></FeatureRoute></ManagerRoute></ModuleRoute>} />
            <Route path="/chef-club-subscriptions" element={<ModuleRoute moduleName="chef_club"><ManagerRoute><FeatureRoute feature="chef_club"><ChefClubSubscriptions /></FeatureRoute></ManagerRoute></ModuleRoute>} />
            <Route path="/chef-club-subscriptions/new" element={<ModuleRoute moduleName="chef_club"><ManagerRoute><FeatureRoute feature="chef_club"><ChefClubSubscriptionNew /></FeatureRoute></ManagerRoute></ModuleRoute>} />
            <Route path="/chef-club-subscriptions/:subscriptionId" element={<ModuleRoute moduleName="chef_club"><ManagerRoute><FeatureRoute feature="chef_club"><ChefClubSubscriptionDetail /></FeatureRoute></ManagerRoute></ModuleRoute>} />

            <Route path="/financial" element={<Navigate to="/cashflow" replace />} />
            <Route path="/financial-overview" element={<Navigate to="/cashflow" replace />} />
            <Route path="/cashflow" element={<ManagerRoute><FeatureRoute feature="finance"><Cashflow /></FeatureRoute></ManagerRoute>} />
            <Route path="/cash-closing" element={<ManagerRoute><FeatureRoute feature="cash_closing"><CashClosingPage /></FeatureRoute></ManagerRoute>} />
            <Route path="/bank-reconciliation" element={<ManagerRoute><FeatureRoute feature="finance"><BankReconciliation /></FeatureRoute></ManagerRoute>} />
            {/* Frente 6 / FIN-003 (#396): rota /fiscal e import lazy removidos até integração de provedor NFS-e real. */}
            <Route path="/expenses" element={<ManagerRoute><FeatureRoute feature="expenses"><Expenses /></FeatureRoute></ManagerRoute>} />
            <Route path="/receipts" element={<EsteticaBlockedRoute><ManagerRoute><FeatureRoute feature="finance"><Receipts /></FeatureRoute></ManagerRoute></EsteticaBlockedRoute>} />
            <Route path="/accounts-receivable" element={<ManagerRoute><FeatureRoute feature="receivables"><AccountsReceivable /></FeatureRoute></ManagerRoute>} />
            <Route path="/entrada-saida" element={<Navigate to="/cashflow?view=ledger" replace />} />
            <Route path="/cash-ledger" element={<Navigate to="/cashflow?view=ledger" replace />} />
            <Route path="/client-accounts" element={<Navigate to="/accounts-receivable?tab=creditos" replace />} />
            <Route path="/conta-cliente" element={<Navigate to="/accounts-receivable?tab=creditos" replace />} />
            <Route path="/payroll" element={<ManagerRoute><Payroll /></ManagerRoute>} />
            <Route path="/commissions" element={<ModuleRoute moduleName="commissions"><ManagerRoute><FeatureRoute feature="commissions"><Commissions /></FeatureRoute></ManagerRoute></ModuleRoute>} />
            <Route path="/reports" element={<ManagerRoute><Reports /></ManagerRoute>} />
            <Route path="/daily-summary" element={<ManagerRoute><DailySummary /></ManagerRoute>} />
            <Route path="/services" element={<ManagerRoute><Services /></ManagerRoute>} />
            <Route path="/performance" element={<ManagerRoute><Performance /></ManagerRoute>} />
            <Route path="/operations" element={<ManagerRoute><Operations /></ManagerRoute>} />
            <Route path="/observability" element={<SuperAdminRoute><Observability /></SuperAdminRoute>} />
            <Route path="/orders" element={<ManagerRoute><Orders /></ManagerRoute>} />
            <Route path="/products" element={<ManagerRoute><Products /></ManagerRoute>} />
            <Route path="/categories" element={<ManagerRoute><Categories /></ManagerRoute>} />
            <Route path="/suppliers" element={<ManagerRoute><Suppliers /></ManagerRoute>} />
            <Route path="/promotions" element={<ManagerRoute><Promotions /></ManagerRoute>} />
            <Route path="/payment-terminals" element={<ManagerRoute><PaymentTerminals /></ManagerRoute>} />
            <Route path="/goals" element={<Goals />} />
            <Route path="/superadmin" element={<SuperAdminRoute><SuperAdmin /></SuperAdminRoute>} />
          </Route>
        </Route>

        <Route path="*" element={<FallbackRouteRedirect />} />
      </Routes>
    </Suspense>
  );
};

const RouteAwareHolidayOverlay: React.FC = () => {
  const location = useLocation();
  const isPublicLanding = location.pathname === '/' || location.pathname === '/login';
  if (!isPublicLanding) {
    return null;
  }
  return <HolidayOverlay />;
};

const App: React.FC = () => {
  useObservability();
  useEventInfrastructure();

  if (isSupabaseConfigMissingInProduction()) {
    return (
      <div className="min-h-screen bg-[#0c0d10] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-red-500/30 bg-[#14161b] p-6 text-center space-y-3 shadow-2xl">
          <h1 className="text-lg font-bold text-red-400">Configuração do ambiente ausente</h1>
          <p className="text-sm text-slate-300">
            Não foi possível inicializar a conexão com o servidor. Verifique as variáveis de ambiente do projeto antes de continuar.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ThemeProvider>
      <LoadingProvider>
        <AppProvider>
          <AuthProvider>
            <AppDocumentTitle />
            <TenantProvider>
              {isLocalDemoEnabled() && (
                <div
                  role="status"
                  className="w-full bg-amber-500 text-neutral-950 text-xs font-bold text-center py-1 px-3 z-[9999]"
                >
                  AMBIENTE DEMO LOCAL — dados fictícios armazenados apenas neste navegador
                </div>
              )}
              <HashRouter useTransitions={false}>
                <RouteAwareHolidayOverlay />
                <PasswordRecoveryRedirect />
                <AppRoutes />
              </HashRouter>
            </TenantProvider>
          </AuthProvider>
        </AppProvider>
      </LoadingProvider>
    </ThemeProvider>
  );
};

export default App;

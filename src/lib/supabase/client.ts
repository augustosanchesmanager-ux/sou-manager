import { createClient, type SupabaseClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import {
  type AppSlug,
  DEFAULT_APP_SLUG,
  type SharedSchemaName,
  type SupabaseSchemaName,
  getSchemaForTable,
  resolveSchemaForApp,
  SHARED_SCHEMA,
} from './schemas';
import { planCatalog } from '../../../domain/billing/planCatalog';
import { redact } from '../observability/redact';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const hasSupabaseEnv = Boolean(supabaseUrl && supabaseAnonKey);
const LOCAL_DEMO_STORAGE_KEY = 'soumanager.local.demo.session';
const LOCAL_DEMO_DB_STORAGE_KEY = 'soumanager.local.demo.db';
const LOCAL_DEMO_USER_ID = '00000000-0000-0000-0000-000000000001';
const LOCAL_DEMO_TENANT_ID = '00000000-0000-0000-0000-000000000101';
const LOCAL_DEMO_EMAIL = 'teste@soumanager.local';
const LOCAL_DEMO_PASSWORD = '12345678';

type AuthChangeEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED' | 'INITIAL_SESSION';
type AuthChangeCallback = (event: AuthChangeEvent, session: any) => void;

export const evaluateRuntimeSupabaseMode = (params: {
  hasEnv: boolean;
  isBrowser: boolean;
  hostname?: string;
}): 'supabase' | 'local-demo' | 'missing-config' | 'node-test' => {
  if (params.hasEnv) return 'supabase';
  if (!params.isBrowser) return 'node-test';
  const host = (params.hostname || '').toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
  return isLocal ? 'local-demo' : 'missing-config';
};

export const isLocalDemoEnabled = (): boolean =>
  evaluateRuntimeSupabaseMode({
    hasEnv: hasSupabaseEnv,
    isBrowser: typeof window !== 'undefined',
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  }) === 'local-demo';

export const isSupabaseConfigMissingInProduction = (): boolean =>
  evaluateRuntimeSupabaseMode({
    hasEnv: hasSupabaseEnv,
    isBrowser: typeof window !== 'undefined',
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  }) === 'missing-config';

const getDemoTenantRecord = () => ({
  id: LOCAL_DEMO_TENANT_ID,
  name: 'Sou Manager Demo',
  slug: 'sou-manager-demo',
  app_slug: DEFAULT_APP_SLUG,
  status: 'active',
  plan: 'free',
  // Marca que o onboarding foi concluído: `onboardingProgressService` usa este
  // campo como item "Fazer primeiro agendamento" e o checklist do dashboard
  // desaparece quando os 5 itens estão completos.
  first_appointment_at: new Date('2026-04-03T14:00:00-03:00').toISOString(),
  created_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
});

const getDemoUser = () => ({
  id: LOCAL_DEMO_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: LOCAL_DEMO_EMAIL,
  email_confirmed_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
  phone: '',
  confirmed_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
  last_sign_in_at: new Date().toISOString(),
  app_metadata: {
    provider: 'email',
    providers: ['email'],
  },
  user_metadata: {
    first_name: 'Teste',
    last_name: 'Local',
    full_name: 'Teste Local',
    role: 'manager',
    shop_name: 'Sou Manager Demo',
    tenant_id: LOCAL_DEMO_TENANT_ID,
  },
  identities: [],
  created_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
  updated_at: new Date().toISOString(),
  is_anonymous: false,
});

const buildDemoSession = () => ({
  access_token: 'local-demo-access-token',
  refresh_token: 'local-demo-refresh-token',
  expires_in: 60 * 60 * 24,
  expires_at: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
  token_type: 'bearer',
  user: getDemoUser(),
});

const readDemoSession = () => {
  if (!isLocalDemoEnabled() || typeof window === 'undefined') {
    return null;
  }

  return window.localStorage.getItem(LOCAL_DEMO_STORAGE_KEY) === '1' ? buildDemoSession() : null;
};

const writeDemoSession = (enabled: boolean) => {
  if (!isLocalDemoEnabled() || typeof window === 'undefined') {
    return;
  }

  if (enabled) {
    window.localStorage.setItem(LOCAL_DEMO_STORAGE_KEY, '1');
  } else {
    window.localStorage.removeItem(LOCAL_DEMO_STORAGE_KEY);
  }
};

const authSubscribers = new Map<string, AuthChangeCallback>();

const notifyAuthSubscribers = (event: AuthChangeEvent, session: any) => {
  authSubscribers.forEach((callback) => {
    callback(event, session);
  });
};

interface LocalDemoClientRecord {
  id: string;
  tenant_id: string;
  name: string;
  phone: string;
}

interface LocalDemoPlanRecord {
  id: string;
  tenant_id: string;
  name: string;
  monthly_price: number;
  service_credits: number;
  service_credit_map?: Array<{
    service_id: string;
    service_name: string;
    credits: number;
  }>;
  description: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

interface LocalDemoSubscriptionRecord {
  id: string;
  tenant_id: string;
  client_id: string;
  plan_id: string;
  status: 'active' | 'past_due' | 'canceled' | 'paused';
  started_at: string;
  cycle_start: string;
  cycle_end: string;
  next_billing_date: string;
  canceled_at: string | null;
  created_at: string;
  updated_at: string;
}

interface LocalDemoCreditRecord {
  id: string;
  tenant_id: string;
  subscription_id: string;
  client_id: string;
  available_credits: number;
  used_credits: number;
  service_balance_map?: Array<{
    service_id: string;
    service_name: string;
    available: number;
    used: number;
  }>;
  period_start: string;
  period_end: string | null;
  created_at: string;
  updated_at: string;
}

interface LocalDemoReceivableRecord {
  id: string;
  tenant_id: string;
  customer_id: string;
  subscription_id: string;
  plan_id: string;
  billing_cycle_start: string;
  billing_cycle_end: string;
  due_date: string;
  amount: number;
  status: 'pending' | 'paid' | 'overdue' | 'cancelled' | 'refunded';
  payment_method: string | null;
  paid_at: string | null;
  paid_by: string | null;
  transaction_id: string | null;
  notes: string | null;
  previous_status?: string | null;
  cancel_reason?: string | null;
  cancel_observation?: string | null;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface LocalDemoVoucherRecord {
  id: string;
  tenant_id: string;
  customer_id: string;
  promotion_id: string | null;
  voucher_code: string | null;
  title: string;
  description: string | null;
  benefit_type: 'free_service' | 'discount_fixed' | 'discount_percentage' | 'custom_benefit';
  service_id: string | null;
  discount_amount: number | null;
  discount_percentage: number | null;
  status: 'available' | 'used' | 'expired' | 'cancelled';
  issued_at: string;
  expires_at: string | null;
  used_at: string | null;
  used_comanda_id: string | null;
  issued_by_user_id: string | null;
  used_by_user_id: string | null;
  cancelled_by_user_id: string | null;
  cancellation_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface LocalDemoDatabase {
  clients: LocalDemoClientRecord[];
  suppliers: Array<{
    id: string;
    tenant_id: string;
    name: string;
    email: string;
    phone: string;
    category: string;
    document?: string;
    address?: string;
  }>;
  staff: Array<{
    id: string;
    tenant_id: string;
    name: string;
    role: string;
    status: string;
    avatar?: string;
    commission_rate?: number | null;
  }>;
  services: Array<{
    id: string;
    tenant_id: string;
    name: string;
    commercial_name?: string | null;
    description?: string | null;
    category: string;
    duration: number;
    price: number;
    active: boolean;
  }>;
  appointments: Array<{
    id: string;
    tenant_id: string;
    client_id: string | null;
    service_id: string | null;
    staff_id: string | null;
    client_name: string;
    client_phone?: string;
    service_name: string;
    staff_name: string;
    start_time: string;
    duration: number;
    price?: number;
    notes?: string;
    hidden_from_schedule?: boolean;
    is_overbooked?: boolean;
    status: string;
    idempotency_key?: string | null;
    discount_type?: 'fixed' | 'percent' | null;
    discount_value?: number | null;
    discount_amount?: number;
    discount_reason?: string | null;
    discount_applied_by?: string | null;
    discount_applied_at?: string | null;
    created_at: string;
    updated_at: string;
  }>;
  products: Array<{
    id: string;
    tenant_id: string;
    name: string;
    commercial_name?: string | null;
    description?: string;
    cost_price: number;
    sale_price: number;
    stock_quantity: number;
    minimum_stock: number;
    auto_generate_purchase_order: boolean;
    active: boolean;
  }>;
  promotions: Array<{
    id: string;
    tenant_id: string;
    title: string;
    end_date: string;
    active: boolean;
  }>;
  transactions: Array<{
    id: string;
    tenant_id: string;
    user_id?: string;
    type: string;
    amount: number;
    date: string;
    description?: string;
    category?: string;
    status?: string;
    payment_method?: string;
    due_day?: number;
    notes?: string;
    source_type?: string;
    source_id?: string;
    idempotency_key?: string | null;
    metadata?: Record<string, unknown>;
  }>;
  comandas: Array<{
    id: string;
    tenant_id: string;
    appointment_id: string | null;
    client_id: string | null;
    staff_id: string | null;
    status: string;
    total: number;
    discount?: number;
    discount_origin?: 'appointment' | 'checkout' | null;
    discount_reason?: string | null;
    discount_applied_by?: string | null;
    discount_applied_at?: string | null;
    payment_method?: string | null;
    closure_mode?: string | null;
    closure_note?: string | null;
    financial_effect?: boolean;
    membership_credit_effect?: boolean;
    legacy_reference_month?: string | null;
    closed_at?: string | null;
    payment_date_real?: string | null;
    settled_at?: string | null;
    settled_by_user_id?: string | null;
    idempotency_key?: string | null;
    created_at: string;
    updated_at: string;
  }>;
  comanda_items: Array<{
    id: string;
    tenant_id: string;
    comanda_id: string;
    staff_id?: string | null;
    service_id?: string | null;
    product_name: string;
    quantity: number;
    unit_price: number;
    created_at: string;
    updated_at: string;
'comandas.status'?: string;
    'comandas.created_at'?: string;
  }>;
  service_execution_participants: Array<{
    id: string;
    comanda_item_id: string;
    professional_id: string;
    role: 'primary' | 'assistant' | 'co_executor';
    payout_type: 'percentage' | 'fixed';
    payout_value: number;
    affects_revenue: boolean;
    affects_commission: boolean;
    tenant_id: string;
    created_at: string;
  }>;
  customer_plans: LocalDemoPlanRecord[];
  customer_subscriptions: LocalDemoSubscriptionRecord[];
  customer_credits: LocalDemoCreditRecord[];
  customer_subscription_receivables: LocalDemoReceivableRecord[];
  customer_vouchers: LocalDemoVoucherRecord[];
  notifications: Array<{
    id: string;
    tenant_id: string;
    user_id: string | null;
    type: string;
    title: string;
    message: string;
    entity_type: string | null;
    entity_id: string | null;
    severity: 'info' | 'warning' | 'critical';
    status: 'unread' | 'read' | 'archived';
    read_at: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
    updated_at: string;
  }>;
  notification_preferences: Array<{
    id: string;
    tenant_id: string;
    user_id: string;
    type: string;
    enabled: boolean;
    created_at: string;
    updated_at: string;
  }>;
}

const createDemoId = (prefix: string) =>
  `${prefix}-${Math.random().toString(16).slice(2, 10)}-${Date.now().toString(16)}`;

const createSeedDemoDatabase = (): LocalDemoDatabase => {
  const now = new Date('2026-04-18T10:00:00-03:00').toISOString();
  return {
    clients: [
      {
        id: 'demo-client-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Carlos Demo',
        phone: '(11) 99999-0001',
      },
      {
        id: 'demo-client-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Fernanda Demo',
        phone: '(11) 99999-0002',
      },
    ],
    suppliers: [
      {
        id: 'demo-supplier-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Distribuidora Alpha',
        email: 'contato@alpha-demo.local',
        phone: '(11) 4002-1000',
        category: 'Produtos',
        document: '12.345.678/0001-99',
        address: 'Rua das Navalhas, 120 - São Paulo/SP',
      },
      {
        id: 'demo-supplier-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Equipamentos Prime',
        email: 'vendas@prime-demo.local',
        phone: '(11) 4002-2000',
        category: 'Equipamentos',
        document: '98.765.432/0001-11',
        address: 'Av. dos Barbeiros, 55 - São Paulo/SP',
      },
    ],
    staff: [
      {
        id: 'demo-staff-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Marcos Demo',
        role: 'Barber',
        status: 'active',
        commission_rate: 40,
      },
      {
        id: 'demo-staff-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Julia Demo',
        role: 'Manager',
        status: 'active',
        commission_rate: 15,
      },
    ],
    services: [
      {
        id: 'demo-service-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Corte masculino',
        commercial_name: 'Sanchez Signature Cut',
        description: 'Corte de assinatura com consultoria de estilo, acabamento e finalização premium.',
        category: 'Corte',
        duration: 45,
        price: 65,
        active: true,
      },
      {
        id: 'demo-service-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Barba',
        commercial_name: 'Ritual de Barba Prime',
        description: 'Toalha quente, desenho de barba e finalização com acabamento de alto padrão.',
        category: 'Barba',
        duration: 35,
        price: 55,
        active: true,
      },
    ],
    appointments: [
      {
        id: 'demo-appointment-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        client_id: 'demo-client-2',
        service_id: 'demo-service-1',
        staff_id: 'demo-staff-1',
        client_name: 'Fernanda Demo',
        client_phone: '(11) 99999-0002',
        service_name: 'Sanchez Signature Cut',
        staff_name: 'Marcos Demo',
        start_time: new Date('2026-04-18T15:00:00-03:00').toISOString(),
        duration: 0.5,
        status: 'confirmed',
        hidden_from_schedule: false,
        is_overbooked: false,
        created_at: now,
        updated_at: now,
      },
    ],
    products: [
      {
        id: 'demo-product-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Pomada Modeladora',
        commercial_name: 'Pomada Sanchez Finish',
        description: 'Fixação média para acabamento e finalização.',
        cost_price: 18,
        sale_price: 35,
        stock_quantity: 3,
        minimum_stock: 5,
        auto_generate_purchase_order: true,
        active: true,
      },
    ],
    promotions: [
      {
        id: 'demo-promo-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        title: 'Experiencia Sanchez Completa',
        end_date: '2026-04-30',
        active: true,
      },
    ],
    transactions: [
      {
        id: 'demo-transaction-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        type: 'income',
        amount: 120,
        date: '2026-04-08T12:00:00-03:00',
        description: 'Venda de balcão',
        category: 'Receita',
        status: 'paid',
        payment_method: 'Dinheiro',
      },
      {
        id: 'demo-transaction-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        type: 'income',
        amount: 180,
        date: '2026-04-15T12:00:00-03:00',
        description: 'Atendimento premium',
        category: 'Receita',
        status: 'paid',
        payment_method: 'Dinheiro',
      },
      {
        id: 'demo-transaction-3',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        type: 'expense',
        amount: 85,
        date: '2026-04-10T09:00:00-03:00',
        description: 'Compra de toalhas',
        category: 'Infraestrutura',
        status: 'paid',
        payment_method: 'Cartão',
      },
      {
        id: 'demo-transaction-4',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        type: 'expense',
        amount: 120,
        date: '2026-04-16T10:30:00-03:00',
        description: 'Reposição de pomadas',
        category: 'Estoque',
        status: 'pending',
        payment_method: 'PIX',
      },
    ],
    comandas: [
      {
        id: 'demo-comanda-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        appointment_id: null,
        client_id: 'demo-client-2',
        staff_id: 'demo-staff-1',
        status: 'open',
        total: 65,
        created_at: '2026-04-17T14:00:00-03:00',
        updated_at: now,
      },
      {
        id: 'demo-comanda-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        appointment_id: 'demo-appointment-1',
        client_id: 'demo-client-2',
        staff_id: 'demo-staff-1',
        status: 'paid',
        total: 120,
        created_at: '2026-04-15T15:00:00-03:00',
        updated_at: now,
      },
    ],
    comanda_items: [
      {
        id: 'demo-comanda-item-1',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        comanda_id: 'demo-comanda-1',
        staff_id: 'demo-staff-1',
        service_id: 'demo-service-1',
        product_name: 'Sanchez Signature Cut',
        quantity: 1,
        unit_price: 65,
        created_at: now,
        updated_at: now,
        'comandas.status': 'open',
        'comandas.created_at': '2026-04-17T14:00:00-03:00',
      },
      {
        id: 'demo-comanda-item-2',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        comanda_id: 'demo-comanda-2',
        staff_id: 'demo-staff-1',
        service_id: 'demo-service-1',
        product_name: 'Sanchez Signature Cut',
        quantity: 1,
        unit_price: 65,
        created_at: '2026-04-15T15:00:00-03:00',
        updated_at: now,
        'comandas.status': 'paid',
        'comandas.created_at': '2026-04-15T15:00:00-03:00',
      },
      {
        id: 'demo-comanda-item-3',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        comanda_id: 'demo-comanda-2',
        staff_id: 'demo-staff-1',
        service_id: 'demo-service-2',
        product_name: 'Ritual de Barba Prime',
        quantity: 1,
        unit_price: 55,
        created_at: '2026-04-15T15:00:00-03:00',
        updated_at: now,
'comandas.status': 'paid',
        'comandas.created_at': '2026-04-15T15:00:00-03:00',
      },
    ],
    service_execution_participants: [
      {
        id: 'demo-sep-1',
        comanda_item_id: 'demo-comanda-item-1',
        professional_id: 'demo-staff-1',
        role: 'primary',
        payout_type: 'percentage',
        payout_value: 40,
        affects_revenue: true,
        affects_commission: true,
        tenant_id: LOCAL_DEMO_TENANT_ID,
        created_at: now,
      },
      {
        id: 'demo-sep-2',
        comanda_item_id: 'demo-comanda-item-2',
        professional_id: 'demo-staff-1',
        role: 'primary',
        payout_type: 'percentage',
        payout_value: 40,
        affects_revenue: true,
        affects_commission: true,
        tenant_id: LOCAL_DEMO_TENANT_ID,
        created_at: '2026-04-15T15:00:00-03:00',
      },
      {
        id: 'demo-sep-3',
        comanda_item_id: 'demo-comanda-item-3',
        professional_id: 'demo-staff-1',
        role: 'primary',
        payout_type: 'percentage',
        payout_value: 40,
        affects_revenue: true,
        affects_commission: true,
        tenant_id: LOCAL_DEMO_TENANT_ID,
        created_at: '2026-04-15T15:00:00-03:00',
      },
    ],
    customer_plans: [
      {
        id: 'demo-plan-gold',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Gold',
        monthly_price: 99.9,
        service_credits: 2,
        service_credit_map: [
          {
            service_id: 'demo-service-1',
            service_name: 'Sanchez Signature Cut',
            credits: 2,
          },
        ],
        description: 'Plano mensal com 2 creditos.',
        active: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'demo-plan-black',
        tenant_id: LOCAL_DEMO_TENANT_ID,
        name: 'Black',
        monthly_price: 149.9,
        service_credits: 4,
        service_credit_map: [
          {
            service_id: 'demo-service-1',
            service_name: 'Sanchez Signature Cut',
            credits: 2,
          },
          {
            service_id: 'demo-service-2',
            service_name: 'Ritual de Barba Prime',
            credits: 2,
          },
        ],
        description: 'Plano premium com 4 creditos.',
        active: true,
        created_at: now,
        updated_at: now,
      },
    ],
    customer_subscriptions: [],
    customer_credits: [],
    customer_subscription_receivables: [],
    customer_vouchers: [],
    notifications: [],
    notification_preferences: [],
  };
};

const mergeSeedRows = <T extends { id: string }>(current: T[], seed: T[]): T[] => {
  const merged = [...current];
  seed.forEach((seedRow) => {
    if (!merged.some((row) => row.id === seedRow.id)) {
      merged.push(seedRow);
    }
  });
  return merged;
};

const demoServiceBranding: Record<string, { name: string; commercial_name: string; description: string; category: string; duration: number; price: number }> = {
  'demo-service-1': {
    name: 'Corte masculino',
    commercial_name: 'Sanchez Signature Cut',
    description: 'Corte de assinatura com consultoria de estilo, acabamento e finalização premium.',
    category: 'Corte',
    duration: 45,
    price: 65,
  },
  'demo-service-2': {
    name: 'Barba',
    commercial_name: 'Ritual de Barba Prime',
    description: 'Toalha quente, desenho de barba e finalização com acabamento de alto padrão.',
    category: 'Barba',
    duration: 35,
    price: 55,
  },
};

const readDemoDatabase = (): LocalDemoDatabase => {
  if (typeof window === 'undefined') {
    return createSeedDemoDatabase();
  }

  const raw = window.localStorage.getItem(LOCAL_DEMO_DB_STORAGE_KEY);
  if (!raw) {
    const seed = createSeedDemoDatabase();
    window.localStorage.setItem(LOCAL_DEMO_DB_STORAGE_KEY, JSON.stringify(seed));
    return seed;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<LocalDemoDatabase>;
    const seed = createSeedDemoDatabase();
    const normalizedServices = Array.isArray(parsed.services)
      ? parsed.services.map((service) => ({
          ...service,
          ...(typeof service?.id === 'string' ? demoServiceBranding[service.id] || {} : {}),
          commercial_name:
            typeof service?.id === 'string' && demoServiceBranding[service.id]
              ? demoServiceBranding[service.id].commercial_name
              : typeof service?.commercial_name === 'string'
                ? service.commercial_name
                : null,
          description:
            typeof service?.id === 'string' && demoServiceBranding[service.id]
              ? demoServiceBranding[service.id].description
              : typeof service?.description === 'string'
                ? service.description
                : null,
          category:
            typeof service?.id === 'string' && demoServiceBranding[service.id]
              ? demoServiceBranding[service.id].category
              : typeof service?.category === 'string' && service.category.trim()
                ? service.category
                : typeof service?.name === 'string' && service.name.toLowerCase().includes('barba')
                  ? 'Barba'
                  : 'Corte',
        }))
      : [];
    const normalizedProducts = Array.isArray(parsed.products)
      ? parsed.products.map((product) => ({
          ...product,
          commercial_name: typeof product?.commercial_name === 'string' ? product.commercial_name : null,
          description: typeof product?.description === 'string' ? product.description : '',
          cost_price: Number(product?.cost_price ?? 0),
          sale_price: Number(product?.sale_price ?? 0),
          stock_quantity: Number(product?.stock_quantity ?? (product as { stock?: number }).stock ?? 0),
          minimum_stock: Number(product?.minimum_stock ?? (product as { min_stock?: number }).min_stock ?? 0),
          auto_generate_purchase_order: Boolean(product?.auto_generate_purchase_order),
          active: typeof product?.active === 'boolean' ? product.active : true,
        }))
      : [];
    const normalizedStaff = Array.isArray(parsed.staff)
      ? parsed.staff.map((member) => ({
          ...member,
          commission_rate: member?.commission_rate ?? null,
        }))
      : [];

    return {
      clients: Array.isArray(parsed.clients) ? parsed.clients : [],
      suppliers: mergeSeedRows(Array.isArray(parsed.suppliers) ? parsed.suppliers : [], seed.suppliers),
      staff: mergeSeedRows(normalizedStaff, seed.staff),
      services: mergeSeedRows(normalizedServices, seed.services),
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      products: normalizedProducts,
      promotions: Array.isArray(parsed.promotions) ? parsed.promotions : [],
      transactions: mergeSeedRows(
        Array.isArray(parsed.transactions)
          ? parsed.transactions.map((transaction) => ({
            ...transaction,
            description: typeof transaction?.description === 'string' ? transaction.description : '',
            category: typeof transaction?.category === 'string' ? transaction.category : '',
            status: typeof transaction?.status === 'string' ? transaction.status : 'paid',
            payment_method: typeof transaction?.payment_method === 'string' ? transaction.payment_method : 'Dinheiro',
          }))
          : [],
        seed.transactions,
      ),
comandas: mergeSeedRows(Array.isArray(parsed.comandas) ? parsed.comandas : [], seed.comandas),
      comanda_items: mergeSeedRows(
        Array.isArray(parsed.comanda_items)
          ? parsed.comanda_items.map((item) => ({
              ...item,
              staff_id: item?.staff_id ?? null,
            }))
          : [],
        seed.comanda_items,
      ),
      service_execution_participants: mergeSeedRows(
        Array.isArray(parsed.service_execution_participants) ? parsed.service_execution_participants : [],
        seed.service_execution_participants,
      ),
      customer_plans: Array.isArray(parsed.customer_plans) ? parsed.customer_plans : [],
      customer_subscriptions: Array.isArray(parsed.customer_subscriptions) ? parsed.customer_subscriptions : [],
      customer_credits: Array.isArray(parsed.customer_credits) ? parsed.customer_credits : [],
      customer_subscription_receivables: Array.isArray(parsed.customer_subscription_receivables)
        ? parsed.customer_subscription_receivables
        : [],
      customer_vouchers: Array.isArray(parsed.customer_vouchers) ? parsed.customer_vouchers : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      notification_preferences: Array.isArray(parsed.notification_preferences) ? parsed.notification_preferences : [],
    };
  } catch {
    const seed = createSeedDemoDatabase();
    window.localStorage.setItem(LOCAL_DEMO_DB_STORAGE_KEY, JSON.stringify(seed));
    return seed;
  }
};

const writeDemoDatabase = (db: LocalDemoDatabase) => {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(LOCAL_DEMO_DB_STORAGE_KEY, JSON.stringify(db));
};

const cloneRows = <T,>(rows: T[]): T[] => rows.map((row) => ({ ...row }));

const createLocalDemoQueryBuilder = (table: string) => {
  const filters: Array<(row: Record<string, any>) => boolean> = [];
  let orderConfig: { field: string; ascending: boolean } | null = null;
  let selectedColumns: string | undefined;
  let selectOptions: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean } | undefined;
  let limitCount: number | null = null;
  let mutationRows: Record<string, any>[] | null = null;

  const getRowsForTable = (db: LocalDemoDatabase) => {
    const demoTenant = getDemoTenantRecord();

    switch (table) {
      case 'profiles':
        return [{
          id: LOCAL_DEMO_USER_ID,
          tenant_id: LOCAL_DEMO_TENANT_ID,
          role: 'manager',
          status: 'active',
          full_name: 'Teste Local',
          created_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
          updated_at: new Date().toISOString(),
        }];
      case 'staff':
        return cloneRows(db.staff);
      case 'services':
        return cloneRows(db.services);
      case 'appointments':
        return cloneRows(db.appointments);
      case 'products':
        return cloneRows(db.products);
      case 'promotions':
        return cloneRows(db.promotions);
      case 'transactions':
        return cloneRows(db.transactions);
      case 'comandas':
        return cloneRows(db.comandas);
case 'comanda_items':
        return cloneRows(db.comanda_items);
      case 'service_execution_participants':
        return cloneRows(db.service_execution_participants);
      case 'user_tenants':
        return [{
          user_id: LOCAL_DEMO_USER_ID,
          tenant_id: LOCAL_DEMO_TENANT_ID,
          role: 'manager',
          is_primary: true,
        }];
      case 'tenants':
        return [demoTenant];
      case 'clients':
        return cloneRows(db.clients);
      case 'suppliers':
        return cloneRows(db.suppliers);
      case 'customer_plans':
        return cloneRows(db.customer_plans);
      case 'customer_subscriptions':
        return cloneRows(db.customer_subscriptions);
      case 'customer_credits':
        return cloneRows(db.customer_credits);
      case 'customer_subscription_receivables':
        return cloneRows(db.customer_subscription_receivables);
      case 'customer_vouchers':
        return cloneRows(db.customer_vouchers);
      case 'notifications':
        return cloneRows(db.notifications);
      case 'notification_preferences':
        return cloneRows(db.notification_preferences);
      case 'usage_logs':
      case 'alerts':
      case 'notification_channels':
        return [];
      case 'tenant_settings':
        // Paridade mínima: `onboardingProgressService` exige settings não nulo
        // para o item "Loja criada". Sem esta linha o demoTenant é sempre null e
        // o checklist do dashboard nunca chega a 100%.
        return [
          {
            id: 'local-demo-tenant-settings',
            tenant_id: LOCAL_DEMO_TENANT_ID,
            chair_count: 3,
            timezone: 'America/Sao_Paulo',
            currency: 'BRL',
            created_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
            updated_at: new Date('2026-04-02T10:00:00-03:00').toISOString(),
          },
        ];
      default:
        return [];
    }
  };

  const applySelectedShape = (rows: Record<string, any>[]) => {
    const db = readDemoDatabase();

    if (table === 'customer_subscriptions' && selectedColumns?.includes('client:clients')) {
      return rows.map((row) => {
        const client = db.clients.find((item) => item.id === row.client_id) ?? null;
        const plan = db.customer_plans.find((item) => item.id === row.plan_id) ?? null;
        const credits = db.customer_credits.find((item) => item.subscription_id === row.id);

        return {
          id: row.id,
          status: row.status,
          cycle_end: row.cycle_end,
          next_billing_date: row.next_billing_date,
          client: client ? { name: client.name, phone: client.phone } : null,
          plan: plan ? { name: plan.name, service_credits: plan.service_credits } : null,
          credits: credits ? [{ available_credits: credits.available_credits }] : [],
        };
      });
    }

    if (table === 'customer_subscriptions' && selectedColumns?.includes('plan:customer_plans(name)')) {
      return rows.map((row) => {
        const plan = db.customer_plans.find((item) => item.id === row.plan_id) ?? null;
        const credits = db.customer_credits.find((item) => item.subscription_id === row.id);

        return {
          status: row.status,
          plan: plan ? { name: plan.name } : null,
          credits: credits ? [{ available_credits: credits.available_credits }] : [],
        };
      });
    }

    if (table === 'customer_subscriptions' && selectedColumns === 'client_id, plan:customer_plans(name)') {
      return rows.map((row) => {
        const plan = db.customer_plans.find((item) => item.id === row.plan_id) ?? null;
        return {
          client_id: row.client_id,
          plan: plan ? { name: plan.name } : null,
        };
      });
    }

    if (selectedColumns === 'id') {
      return rows.map((row) => ({ id: row.id }));
    }

    return rows;
  };

  const resolveRows = () => {
    const baseRows = mutationRows ? cloneRows(mutationRows) : getRowsForTable(readDemoDatabase());
    let rows = baseRows.filter((row) => filters.every((predicate) => predicate(row)));

    if (orderConfig) {
      const { field, ascending } = orderConfig;
      rows = [...rows].sort((first, second) => {
        const firstValue = first[field];
        const secondValue = second[field];
        if (firstValue === secondValue) return 0;
        if (firstValue == null) return ascending ? -1 : 1;
        if (secondValue == null) return ascending ? 1 : -1;
        if (typeof firstValue === 'number' && typeof secondValue === 'number') {
          return ascending ? firstValue - secondValue : secondValue - firstValue;
        }
        const comparison = String(firstValue).localeCompare(String(secondValue));
        return ascending ? comparison : -comparison;
      });
    }

    if (typeof limitCount === 'number') {
      rows = rows.slice(0, limitCount);
    }

    return applySelectedShape(rows);
  };

  const resolveResult = () => {
    const rows = resolveRows();
    const count = selectOptions?.count ? rows.length : null;
    return Promise.resolve({
      data: selectOptions?.head ? null : rows,
      error: null,
      count,
    });
  };

  const builder = {
    select(columns?: string, options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
      selectedColumns = columns;
      selectOptions = options;
      return builder;
    },
    eq(field: string, value: unknown) {
      filters.push((row) => row[field] === value);
      return builder;
    },
    neq(field: string, value: unknown) {
      filters.push((row) => row[field] !== value);
      return builder;
    },
    not(field: string, operator: string, value: unknown) {
      filters.push((row) => {
        if (operator === 'is' && value === null) {
          return row[field] !== null && row[field] !== undefined;
        }

        if (operator === 'eq') {
          return row[field] !== value;
        }

        if (operator === 'in' && Array.isArray(value)) {
          return !value.includes(row[field]);
        }

        return true;
      });
      return builder;
    },
    gte(field: string, value: unknown) {
      filters.push((row) => row[field] >= value);
      return builder;
    },
    lte(field: string, value: unknown) {
      filters.push((row) => row[field] <= value);
      return builder;
    },
    lt(field: string, value: unknown) {
      filters.push((row) => row[field] < value);
      return builder;
    },
    in(field: string, values: unknown[]) {
      filters.push((row) => values.includes(row[field]));
      return builder;
    },
    is(field: string, value: unknown) {
      // PostgREST `IS`: cobre NULL/TRUE/FALSE. Usado por comanda_payments,
      // payout e loadDayBarberAdvances para filtrar estornados.
      filters.push((row) => {
        if (value === null) {
          return row[field] === null || row[field] === undefined;
        }

        return row[field] === value;
      });
      return builder;
    },
    or(expression: string) {
      const conditions = expression.split(',');
      const orFilters: Array<(row: Record<string, any>) => boolean> = [];

      for (const cond of conditions) {
        const trimmed = cond.trim();
        const dotIndex = trimmed.indexOf('.');

        if (dotIndex === -1) continue;

        const field = trimmed.slice(0, dotIndex);
        const rest = trimmed.slice(dotIndex + 1);
        const opDotIndex = rest.indexOf('.');

        if (opDotIndex === -1) continue;

        const op = rest.slice(0, opDotIndex);
        const rawValue = rest.slice(opDotIndex + 1);

        let value: unknown;
        if (rawValue === 'null') {
          value = null;
        } else if (rawValue === 'true') {
          value = true;
        } else if (rawValue === 'false') {
          value = false;
        } else if (!isNaN(Number(rawValue))) {
          value = Number(rawValue);
        } else {
          value = rawValue;
        }

        switch (op) {
          case 'eq':
            orFilters.push((row) => row[field] === value);
            break;
          case 'neq':
            orFilters.push((row) => row[field] !== value);
            break;
          case 'gt':
            orFilters.push((row) => row[field] > value);
            break;
          case 'gte':
            orFilters.push((row) => row[field] >= value);
            break;
          case 'lt':
            orFilters.push((row) => row[field] < value);
            break;
          case 'lte':
            orFilters.push((row) => row[field] <= value);
            break;
          case 'is':
            if (value === null) {
              orFilters.push((row) => row[field] === null || row[field] === undefined);
            }
            break;
        }
      }

      if (orFilters.length > 0) {
        filters.push((row) => orFilters.some((f) => f(row)));
      }

      return builder;
    },
    order(field: string, options?: { ascending?: boolean }) {
      orderConfig = { field, ascending: options?.ascending !== false };
      return builder;
    },
    limit(count: number) {
      limitCount = count;
      return builder;
    },
    insert(payload: Record<string, any> | Record<string, any>[]) {
      const db = readDemoDatabase();
      const rows = Array.isArray(payload) ? payload : [payload];
      const now = new Date().toISOString();

      const nextRows = rows.map((row) => ({
        ...row,
        id: row.id || createDemoId(table),
        created_at: row.created_at || now,
        updated_at: now,
      }));

      if (table === 'customer_subscriptions') {
        db.customer_subscriptions.push(...(nextRows as LocalDemoSubscriptionRecord[]));
      } else if (table === 'customer_credits') {
        db.customer_credits.push(...(nextRows as LocalDemoCreditRecord[]));
      } else if (table === 'customer_subscription_receivables') {
        db.customer_subscription_receivables.push(...(nextRows as LocalDemoReceivableRecord[]));
      } else if (table === 'customer_vouchers') {
        db.customer_vouchers.push(...(nextRows as LocalDemoVoucherRecord[]));
      } else if (table === 'customer_plans') {
        db.customer_plans.push(...(nextRows as LocalDemoPlanRecord[]));
      } else if (table === 'appointments') {
        db.appointments.push(...nextRows as typeof db.appointments);
      } else if (table === 'comandas') {
        db.comandas.push(...nextRows as typeof db.comandas);
} else if (table === 'comanda_items') {
        db.comanda_items.push(...nextRows as typeof db.comanda_items);
      } else if (table === 'service_execution_participants') {
        db.service_execution_participants.push(...nextRows as typeof db.service_execution_participants);
      } else if (table === 'clients') {
        db.clients.push(...(nextRows as LocalDemoClientRecord[]));
      } else if (table === 'suppliers') {
        db.suppliers.push(...(nextRows as typeof db.suppliers));
      } else if (table === 'notifications') {
        db.notifications.push(...(nextRows as typeof db.notifications));
      } else if (table === 'notification_preferences') {
        db.notification_preferences.push(...(nextRows as typeof db.notification_preferences));
      } else if (table === 'transactions') {
        db.transactions.push(...(nextRows as typeof db.transactions));
      }

      writeDemoDatabase(db);
      mutationRows = nextRows;
      return builder;
    },
    update(payload: Record<string, any>) {
      const db = readDemoDatabase();
      const now = new Date().toISOString();
      const rows = getRowsForTable(db);
      const matchingRows = rows.filter((row) => filters.every((predicate) => predicate(row)));
      const updatedRows = matchingRows.map((row) => ({ ...row, ...payload, updated_at: now }));

      const replaceRows = <T extends { id: string }>(source: T[]) =>
        source.map((row) => {
          const next = updatedRows.find((updated) => (updated as { id: string }).id === row.id);
          return next ? ({ ...row, ...next } as T) : row;
        });

      if (table === 'customer_subscriptions') {
        db.customer_subscriptions = replaceRows(db.customer_subscriptions);
      } else if (table === 'customer_credits') {
        db.customer_credits = replaceRows(db.customer_credits);
      } else if (table === 'customer_subscription_receivables') {
        db.customer_subscription_receivables = replaceRows(db.customer_subscription_receivables);
      } else if (table === 'customer_vouchers') {
        db.customer_vouchers = replaceRows(db.customer_vouchers);
      } else if (table === 'customer_plans') {
        db.customer_plans = replaceRows(db.customer_plans);
      } else if (table === 'appointments') {
        db.appointments = replaceRows(db.appointments);
      } else if (table === 'comandas') {
        db.comandas = replaceRows(db.comandas);
} else if (table === 'comanda_items') {
        db.comanda_items = replaceRows(db.comanda_items);
      } else if (table === 'service_execution_participants') {
        db.service_execution_participants = replaceRows(db.service_execution_participants);
      } else if (table === 'clients') {
        db.clients = replaceRows(db.clients);
      } else if (table === 'suppliers') {
        db.suppliers = replaceRows(db.suppliers);
      } else if (table === 'notifications') {
        db.notifications = replaceRows(db.notifications);
      } else if (table === 'notification_preferences') {
        db.notification_preferences = replaceRows(db.notification_preferences);
      } else if (table === 'transactions') {
        db.transactions = replaceRows(db.transactions);
      }

      writeDemoDatabase(db);
      mutationRows = updatedRows;
      return builder;
    },
    upsert(payload: Record<string, any> | Record<string, any>[], options?: { onConflict?: string }) {
      const db = readDemoDatabase();
      const rows = Array.isArray(payload) ? payload : [payload];
      const onConflict = options?.onConflict || 'id';
      const now = new Date().toISOString();

      const targetRows = table === 'customer_credits'
        ? db.customer_credits
        : table === 'customer_subscriptions'
          ? db.customer_subscriptions
          : table === 'customer_subscription_receivables'
            ? db.customer_subscription_receivables
            : table === 'customer_vouchers'
              ? db.customer_vouchers
              : table === 'customer_plans'
                ? db.customer_plans
              : table === 'appointments'
              ? db.appointments
              : table === 'comandas'
                ? db.comandas
                : table === 'comanda_items'
                  ? db.comanda_items
                  : table === 'suppliers'
                    ? db.suppliers
                    : table === 'notifications'
                      ? db.notifications
                      : table === 'notification_preferences'
                        ? db.notification_preferences
                        : table === 'transactions'
                          ? db.transactions
                        : db.clients;

      const upsertedRows = rows.map((row) => {
        const existingIndex = targetRows.findIndex((item: any) => item[onConflict] === row[onConflict]);
        if (existingIndex >= 0) {
          const updatedRow = { ...targetRows[existingIndex], ...row, updated_at: now };
          targetRows[existingIndex] = updatedRow as never;
          return updatedRow;
        }

        const insertedRow = {
          ...row,
          id: row.id || createDemoId(table),
          created_at: row.created_at || now,
          updated_at: now,
        };
        targetRows.push(insertedRow as never);
        return insertedRow;
      });

      writeDemoDatabase(db);
      mutationRows = upsertedRows;
      return Promise.resolve({ data: upsertedRows, error: null });
    },
    delete() {
      const db = readDemoDatabase();
      const rows = getRowsForTable(db);
      const remainingRows = rows.filter((row) => !filters.every((predicate) => predicate(row)));

      if (table === 'customer_subscriptions') {
        db.customer_subscriptions = remainingRows as LocalDemoSubscriptionRecord[];
      } else if (table === 'customer_credits') {
        db.customer_credits = remainingRows as LocalDemoCreditRecord[];
      } else if (table === 'customer_subscription_receivables') {
        db.customer_subscription_receivables = remainingRows as LocalDemoReceivableRecord[];
      } else if (table === 'customer_vouchers') {
        db.customer_vouchers = remainingRows as LocalDemoVoucherRecord[];
      } else if (table === 'customer_plans') {
        db.customer_plans = remainingRows as LocalDemoPlanRecord[];
      } else if (table === 'appointments') {
        db.appointments = remainingRows as typeof db.appointments;
      } else if (table === 'comandas') {
        db.comandas = remainingRows as typeof db.comandas;
} else if (table === 'comanda_items') {
        db.comanda_items = remainingRows as typeof db.comanda_items;
      } else if (table === 'service_execution_participants') {
        db.service_execution_participants = remainingRows as typeof db.service_execution_participants;
      } else if (table === 'clients') {
        db.clients = remainingRows as LocalDemoClientRecord[];
      } else if (table === 'suppliers') {
        db.suppliers = remainingRows as typeof db.suppliers;
      } else if (table === 'notifications') {
        db.notifications = remainingRows as typeof db.notifications;
      } else if (table === 'notification_preferences') {
        db.notification_preferences = remainingRows as typeof db.notification_preferences;
      } else if (table === 'transactions') {
        db.transactions = remainingRows as typeof db.transactions;
      }

      writeDemoDatabase(db);
      mutationRows = [];
      return builder;
    },
    maybeSingle() {
      const rows = resolveRows();
      return Promise.resolve({ data: rows[0] ?? null, error: null, count: rows.length });
    },
    single() {
      const rows = resolveRows();
      return Promise.resolve({ data: rows[0] ?? null, error: null, count: rows.length });
    },
    // biome-ignore lint/suspicious/noThenProperty: Supabase query builder is intentionally PromiseLike
    then(
      onFulfilled: (value: { data: unknown[] | null; error: null; count: number | null }) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) {
      return resolveResult().then(onFulfilled, onRejected);
    },
  };

  return builder;
};

/**
 * Canal de realtime do modo demo local.
 *
 * O Supabase JS expõe uma interface fluente: `.on()` e `.subscribe()` devolvem o
 * próprio canal, então o consumidor encadeia quantos `.on()` precisar — o
 * `useNotifications` registra dois (`notifications` e `tenant_alerts`). Este stub
 * precisa espelhar esse contrato; quando `.on()` devolvia um objeto novo, o
 * segundo `.on()` era `undefined` e o shell autenticado quebrava no modo demo.
 */
export type DemoRealtimeChannel = {
  on: (
    event: string,
    filter?: Record<string, unknown>,
    callback?: (payload: unknown) => void,
  ) => DemoRealtimeChannel;
  subscribe: (callback?: (status: string) => void) => DemoRealtimeChannel;
  unsubscribe: () => Promise<'ok'>;
};

export const createDemoRealtimeChannel = (): DemoRealtimeChannel => {
  const channel: DemoRealtimeChannel = {
    on: () => channel,
    subscribe: () => channel,
    unsubscribe: async () => 'ok',
  };

  return channel;
};

/** Remoção de canal no modo demo: sem estado, então é idempotente por construção. */
export const removeDemoRealtimeChannel = async (): Promise<null> => null;

const createLocalDemoClient = (): SupabaseClient => {
  const createRpcResult = (data: unknown, error: Error | null) => ({
    data,
    error,
    single: async () => ({ data, error }),
    maybeSingle: async () => ({ data, error }),
    // biome-ignore lint/suspicious/noThenProperty: Supabase RPC builder is intentionally PromiseLike
    then: (
      onFulfilled: (value: { data: unknown; error: Error | null }) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data, error }).then(onFulfilled, onRejected),
  });

  const auth = {
    getSession: async () => ({ data: { session: readDemoSession() }, error: null }),
    onAuthStateChange: (callback: AuthChangeCallback) => {
      const id = `${Date.now()}-${Math.random()}`;
      authSubscribers.set(id, callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authSubscribers.delete(id);
            },
          },
        },
      };
    },
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!isLocalDemoEnabled()) {
        return {
          data: { user: null, session: null },
          error: new Error('Supabase nao configurado neste ambiente.'),
        };
      }

      if (normalizedEmail !== LOCAL_DEMO_EMAIL || password !== LOCAL_DEMO_PASSWORD) {
        return {
          data: { user: null, session: null },
          error: new Error('Invalid login credentials'),
        };
      }

      writeDemoSession(true);
      const session = buildDemoSession();
      notifyAuthSubscribers('SIGNED_IN', session);
      return { data: { user: session.user, session }, error: null };
    },
    signOut: async () => {
      writeDemoSession(false);
      notifyAuthSubscribers('SIGNED_OUT', null);
      return { error: null };
    },
    signUp: async () => ({
      data: { user: null, session: null },
      error: new Error('Cadastro remoto indisponivel no modo local. Use o acesso de teste.'),
    }),
    resetPasswordForEmail: async () => ({ data: {}, error: null }),
    updateUser: async () => ({ data: { user: getDemoUser() }, error: null }),
    getUser: async () => ({ data: { user: readDemoSession()?.user ?? null }, error: null }),
  };

  const notificationCatalog = [
    { type: 'comanda_aberta', label: 'Comandas abertas', description: 'Avisar quando uma nova comanda for aberta.' },
    { type: 'estoque_baixo', label: 'Estoque baixo', description: 'Avisar quando um produto atingir o estoque minimo.' },
    { type: 'pagamento_a_realizar', label: 'Pagamentos a realizar', description: 'Avisar sobre contas pendentes, vencendo ou vencidas.' },
    { type: 'cobranca_clube_chefes', label: 'Cobrancas do Clube dos Chefes', description: 'Avisar sobre mensalidades pendentes ou vencidas.' },
    { type: 'proximo_cliente', label: 'Proximo cliente', description: 'Avisar sobre o proximo atendimento da agenda.' },
    { type: 'cliente_atrasado', label: 'Cliente atrasado', description: 'Avisar quando o horario do atendimento ja passou.' },
  ];

  const isNotificationEnabled = (db: LocalDemoDatabase, type: string) => {
    const preference = db.notification_preferences.find(
      (item) => item.tenant_id === LOCAL_DEMO_TENANT_ID && item.user_id === LOCAL_DEMO_USER_ID && item.type === type,
    );
    return preference?.enabled !== false;
  };

  const upsertDemoNotification = (
    db: LocalDemoDatabase,
    payload: {
      type: string;
      title: string;
      message: string;
      entity_type?: string | null;
      entity_id?: string | null;
      severity?: 'info' | 'warning' | 'critical';
      metadata?: Record<string, unknown>;
    },
  ) => {
    if (!isNotificationEnabled(db, payload.type)) return null;

    const now = new Date().toISOString();
    const existing = db.notifications.find(
      (item) =>
        item.tenant_id === LOCAL_DEMO_TENANT_ID &&
        item.user_id === LOCAL_DEMO_USER_ID &&
        item.type === payload.type &&
        (item.entity_type || '') === (payload.entity_type || '') &&
        (item.entity_id || '') === (payload.entity_id || '') &&
        item.status === 'unread',
    );

    if (existing) {
      existing.title = payload.title;
      existing.message = payload.message;
      existing.severity = payload.severity || 'info';
      existing.metadata = payload.metadata || {};
      existing.created_at = now;
      existing.updated_at = now;
      return existing.id;
    }

    const row = {
      id: createDemoId('notification'),
      tenant_id: LOCAL_DEMO_TENANT_ID,
      user_id: LOCAL_DEMO_USER_ID,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      entity_type: payload.entity_type || null,
      entity_id: payload.entity_id || null,
      severity: payload.severity || 'info',
      status: 'unread' as const,
      read_at: null,
      metadata: payload.metadata || {},
      created_at: now,
      updated_at: now,
    };
    db.notifications.push(row);
    return row.id;
  };

const client = {
    auth,
    from: (table: string) => createLocalDemoQueryBuilder(table),
    schema: () => client,
    channel: (_name: string) => createDemoRealtimeChannel(),
    removeChannel: removeDemoRealtimeChannel,
    rpc: (fn: string, params?: Record<string, unknown>) => {
      if (fn === 'get_auth_access_context' && readDemoSession()) {
        return createRpcResult({
          tenant_id: LOCAL_DEMO_TENANT_ID,
          access_role: 'manager',
          profile_status: 'active',
          is_super_admin: false,
        }, null);
      }

      // 6.0.5.3 — gate de plano em modo demo (matriz tipada do plano do tenant).
      if (fn === 'tenant_has_feature' && isLocalDemoEnabled()) {
        const pFeature = params?.p_feature;
        const pTenantId = params?.p_tenant_id;
        if (typeof pFeature !== 'string' || pTenantId !== LOCAL_DEMO_TENANT_ID) {
          return createRpcResult(false, null);
        }
        return createRpcResult(
          planCatalog.hasFeature('free', pFeature as Parameters<typeof planCatalog.hasFeature>[1]),
          null,
        );
      }

      if (fn === 'get_notification_preferences' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        return createRpcResult(
          notificationCatalog.map((item) => ({
            ...item,
            enabled: isNotificationEnabled(db, item.type),
          })),
          null,
        );
      }

      if (fn === 'set_notification_preferences' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        const now = new Date().toISOString();
        const preferences = Array.isArray(params?.p_preferences) ? params?.p_preferences as Array<{ type?: string; enabled?: boolean }> : [];

        preferences.forEach((preference) => {
          if (!preference.type || !notificationCatalog.some((item) => item.type === preference.type)) return;
          const existing = db.notification_preferences.find(
            (item) =>
              item.tenant_id === LOCAL_DEMO_TENANT_ID &&
              item.user_id === LOCAL_DEMO_USER_ID &&
              item.type === preference.type,
          );
          if (existing) {
            existing.enabled = preference.enabled !== false;
            existing.updated_at = now;
          } else {
            db.notification_preferences.push({
              id: createDemoId('notification-preference'),
              tenant_id: LOCAL_DEMO_TENANT_ID,
              user_id: LOCAL_DEMO_USER_ID,
              type: preference.type,
              enabled: preference.enabled !== false,
              created_at: now,
              updated_at: now,
            });
          }
        });

        writeDemoDatabase(db);
        return createRpcResult(
          notificationCatalog.map((item) => ({
            ...item,
            enabled: isNotificationEnabled(db, item.type),
          })),
          null,
        );
      }

      if (fn === 'list_internal_notifications' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        const status = params?.p_status as string | null | undefined;
        const limit = Number(params?.p_limit || 50);
        const rows = db.notifications
          .filter((item) =>
            item.tenant_id === LOCAL_DEMO_TENANT_ID &&
            item.user_id === LOCAL_DEMO_USER_ID &&
            (!status || item.status === status),
          )
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
          .slice(0, limit);

        return createRpcResult(rows, null);
      }

      if (fn === 'count_unread_notifications' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        return createRpcResult(
          db.notifications.filter(
            (item) =>
              item.tenant_id === LOCAL_DEMO_TENANT_ID &&
              item.user_id === LOCAL_DEMO_USER_ID &&
              item.status === 'unread',
          ).length,
          null,
        );
      }

      if (fn === 'mark_notification_read' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        const id = params?.p_notification_id as string;
        const row = db.notifications.find((item) => item.id === id && item.user_id === LOCAL_DEMO_USER_ID);
        if (row) {
          row.status = 'read';
          row.read_at = row.read_at || new Date().toISOString();
          row.updated_at = new Date().toISOString();
          writeDemoDatabase(db);
        }
        return createRpcResult(null, null);
      }

      if (fn === 'mark_all_notifications_read' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        const now = new Date().toISOString();
        let count = 0;
        db.notifications.forEach((item) => {
          if (item.tenant_id === LOCAL_DEMO_TENANT_ID && item.user_id === LOCAL_DEMO_USER_ID && item.status === 'unread') {
            item.status = 'read';
            item.read_at = item.read_at || now;
            item.updated_at = now;
            count += 1;
          }
        });
        writeDemoDatabase(db);
        return createRpcResult(count, null);
      }

      if (fn === 'archive_notification' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        const id = params?.p_notification_id as string;
        const row = db.notifications.find((item) => item.id === id && item.user_id === LOCAL_DEMO_USER_ID);
        if (row) {
          row.status = 'archived';
          row.read_at = row.read_at || new Date().toISOString();
          row.updated_at = new Date().toISOString();
          writeDemoDatabase(db);
        }
        return createRpcResult(null, null);
      }

      if (fn === 'generate_system_notifications' && isLocalDemoEnabled()) {
        const db = readDemoDatabase();
        let generated = 0;
        db.products
          .filter((product) => product.tenant_id === LOCAL_DEMO_TENANT_ID && product.active && product.stock_quantity <= product.minimum_stock)
          .forEach((product) => {
            const id = upsertDemoNotification(db, {
              type: 'estoque_baixo',
              title: 'Estoque baixo',
              message: `O produto ${product.name} está com estoque abaixo do mínimo.`,
              entity_type: 'products',
              entity_id: product.id,
              severity: product.stock_quantity <= 0 ? 'critical' : 'warning',
              metadata: { stock_quantity: product.stock_quantity, minimum_stock: product.minimum_stock },
            });
            if (id) generated += 1;
          });

        const openComanda = db.comandas.find((item) => item.tenant_id === LOCAL_DEMO_TENANT_ID && item.status === 'open');
        if (openComanda) {
          const clientRow = db.clients.find((item) => item.id === openComanda.client_id);
          const id = upsertDemoNotification(db, {
            type: 'comanda_aberta',
            title: 'Nova comanda aberta',
            message: `Uma nova comanda foi aberta para ${clientRow?.name || `comanda #${openComanda.id.slice(0, 8)}`}.`,
            entity_type: 'comandas',
            entity_id: openComanda.id,
            severity: 'info',
            metadata: { comanda_id: openComanda.id },
          });
          if (id) generated += 1;
        }

        const pendingExpense = db.transactions.find((item) => item.tenant_id === LOCAL_DEMO_TENANT_ID && item.type === 'expense' && item.status === 'pending');
        if (pendingExpense) {
          const id = upsertDemoNotification(db, {
            type: 'pagamento_a_realizar',
            title: 'Pagamento a realizar',
            message: `Existe um pagamento de R$ ${Number(pendingExpense.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} com vencimento em ${new Date(pendingExpense.date).toLocaleDateString('pt-BR')}.`,
            entity_type: 'transactions',
            entity_id: pendingExpense.id,
            severity: new Date(pendingExpense.date) < new Date() ? 'critical' : 'warning',
            metadata: { amount: pendingExpense.amount, due_date: pendingExpense.date },
          });
          if (id) generated += 1;
        }

        writeDemoDatabase(db);
        return createRpcResult({ generated, tenant_id: LOCAL_DEMO_TENANT_ID }, null);
      }

      if (fn === 'create_appointment_with_services' && isLocalDemoEnabled()) {
        const p = params as {
          p_tenant_id?: string;
          p_client_id?: string;
          p_client_name?: string;
          p_client_phone?: string;
          p_staff_id?: string;
          p_start_time?: string;
          p_notes?: string;
          p_idempotency_key?: string;
          p_is_overbooked?: boolean;
          p_services?: Array<{ service_id?: string; service_name?: string; name?: string }> | string;
          p_discount_type?: 'fixed' | 'percent' | null;
          p_discount_value?: number | null;
          p_discount_reason?: string | null;
        };

        const db = readDemoDatabase();
        const tenantId = p.p_tenant_id || LOCAL_DEMO_TENANT_ID;

        if (p.p_idempotency_key) {
          const existing = db.appointments.find((a) => a.idempotency_key === p.p_idempotency_key && a.tenant_id === tenantId);
          if (existing) {
            const existingComanda = db.comandas.find((c) => c.appointment_id === existing.id);
            const existingComandaItem = existingComanda ? db.comanda_items.find((ci) => ci.comanda_id === existingComanda.id) : null;
            return createRpcResult({
              appointment_id: existing.id,
              comanda_id: existingComanda?.id || null,
              comanda_item_id: existingComandaItem?.id || null,
              service_price: existing.price || 0,
              discount_amount: Number(existing.discount_amount || 0),
              total_price: existingComanda?.total ?? existing.price ?? 0,
              total_duration_minutes: Math.round(Number(existing.duration || 0) * 60),
              appointment_status: existing.status,
              idempotent: true,
            }, null);
          }
        }

        let requestedServices: Array<{ service_id?: string; service_name?: string; name?: string }> = [];
        if (Array.isArray(p.p_services)) {
          requestedServices = p.p_services;
        } else if (typeof p.p_services === 'string' && p.p_services.trim()) {
          try {
            const parsed = JSON.parse(p.p_services);
            requestedServices = Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            requestedServices = [{ service_name: p.p_services }];
          }
        }

        const selectedServices = requestedServices
          .map((requested) => db.services.find((service) =>
            service.tenant_id === tenantId &&
            (service.id === requested.service_id ||
              service.name.toLowerCase() === `${requested.service_name || requested.name || ''}`.toLowerCase())
          ))
          .filter((service): service is typeof db.services[number] => Boolean(service));

        if (selectedServices.length === 0) {
          return createRpcResult(null, new Error('Selecione pelo menos um servico valido'));
        }

        const now = new Date().toISOString();
        const staff = db.staff.find((s) => s.id === p.p_staff_id);
        const totalPrice = selectedServices.reduce((sum, service) => sum + Number(service.price || 0), 0);
        const rawDiscountVal = Number(p.p_discount_value || 0);
        let discountType: 'fixed' | 'percent' | null = null;
        let discountValue: number | null = null;
        let discountAmount = 0;
        let discountReason: string | null = null;
        let discountAppliedBy: string | null = null;
        let discountAppliedAt: string | null = null;
        let discountOrigin: 'appointment' | null = null;
        if (rawDiscountVal > 0) {
          discountReason = (p.p_discount_reason || '').trim();
          if (!discountReason) {
            return createRpcResult(null, new Error('DISCOUNT_REASON_REQUIRED: Motivo obrigatorio ao aplicar desconto'));
          }
          discountType = p.p_discount_type === 'percent' ? 'percent' : 'fixed';
          discountValue = discountType === 'percent' ? Math.min(100, rawDiscountVal) : rawDiscountVal;
          discountAmount = Math.round(Math.min(totalPrice, discountType === 'percent' ? (totalPrice * discountValue) / 100 : discountValue) * 100) / 100;
          if (discountAmount > 0) {
            discountAppliedBy = LOCAL_DEMO_USER_ID;
            discountAppliedAt = now;
            discountOrigin = 'appointment';
          }
        }
        const netTotal = Math.max(0, Math.round((totalPrice - discountAmount) * 100) / 100);
        const totalDurationMinutes = selectedServices.reduce((sum, service) => sum + Number(service.duration || 30), 0);
        const durationHours = Math.max(0.25, Math.round((totalDurationMinutes / 60) * 100) / 100);
        const firstService = selectedServices[0];
        const appointmentId = `demo-appointment-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        const comandaId = `demo-comanda-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        let lastComandaItemId: string | null = null;

        db.appointments.push({
          id: appointmentId,
          tenant_id: tenantId,
          client_id: p.p_client_id || null,
          service_id: firstService.id,
          staff_id: p.p_staff_id || null,
          client_name: p.p_client_name || '',
          client_phone: p.p_client_phone || '',
          service_name: selectedServices.length === 1 ? firstService.name : `${firstService.name} +${selectedServices.length - 1}`,
          staff_name: staff?.name || '',
          start_time: p.p_start_time || now,
          duration: durationHours,
          price: totalPrice,
          notes: p.p_notes || '',
          hidden_from_schedule: false,
          is_overbooked: Boolean(p.p_is_overbooked),
          status: 'confirmed',
          idempotency_key: p.p_idempotency_key || null,
          discount_type: discountType,
          discount_value: discountValue,
          discount_amount: discountAmount,
          discount_reason: discountReason,
          discount_applied_by: discountAppliedBy,
          discount_applied_at: discountAppliedAt,
          created_at: now,
          updated_at: now,
        });

        db.comandas.push({
          id: comandaId,
          tenant_id: tenantId,
          appointment_id: appointmentId,
          client_id: p.p_client_id || null,
          staff_id: p.p_staff_id || null,
          status: 'open',
          total: netTotal,
          discount: discountAmount,
          discount_origin: discountOrigin,
          discount_reason: discountReason,
          discount_applied_by: discountAppliedBy,
          discount_applied_at: discountAppliedAt,
          idempotency_key: p.p_idempotency_key || null,
          created_at: now,
          updated_at: now,
        });

        selectedServices.forEach((service) => {
          const comandaItemId = `demo-comanda-item-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
          lastComandaItemId = comandaItemId;
          db.comanda_items.push({
            id: comandaItemId,
            tenant_id: tenantId,
            comanda_id: comandaId,
            service_id: service.id,
            staff_id: p.p_staff_id || null,
            product_name: service.name,
            quantity: 1,
            unit_price: Number(service.price || 0),
            created_at: now,
            updated_at: now,
          });
        });

        writeDemoDatabase(db);
        return createRpcResult({
          appointment_id: appointmentId,
          comanda_id: comandaId,
          comanda_item_id: lastComandaItemId,
          total_price: netTotal,
          service_price: totalPrice,
          discount_amount: discountAmount,
          total_duration_minutes: totalDurationMinutes,
          appointment_status: 'confirmed',
          idempotent: false,
        }, null);
      }

      if (fn === 'create_appointment_with_comanda' && isLocalDemoEnabled()) {
        console.log('[create_appointment_with_comanda] demo RPC called with params:', redact(params));
        const p = params as {
          p_tenant_id?: string;
          p_client_id?: string;
          p_client_name?: string;
          p_client_phone?: string;
          p_service_id?: string;
          p_staff_id?: string;
          p_start_time?: string;
          p_price?: number;
          p_notes?: string;
          p_idempotency_key?: string;
          p_is_overbooked?: boolean;
          p_discount_type?: 'fixed' | 'percent' | null;
          p_discount_value?: number | null;
          p_discount_reason?: string | null;
        };

        const db = readDemoDatabase();

        if (p.p_idempotency_key) {
          const existing = db.appointments.find(
            (a) => a.idempotency_key === p.p_idempotency_key && a.tenant_id === (p.p_tenant_id || LOCAL_DEMO_TENANT_ID)
          );
          if (existing) {
            const existingComanda = db.comandas.find((c) => c.appointment_id === existing.id);
            const existingComandaItem = existingComanda ? db.comanda_items.find((ci) => ci.comanda_id === existingComanda.id) : null;
            console.log('[create_appointment_with_comanda] demo RPC found existing idempotent appointment:', existing.id);
            return createRpcResult({
              appointment_id: existing.id,
              comanda_id: existingComanda?.id || null,
              comanda_item_id: existingComandaItem?.id || null,
              service_price: existing.price || 0,
              discount_amount: Number(existing.discount_amount || 0),
              total_price: existingComanda?.total ?? existing.price ?? 0,
              appointment_status: existing.status,
            }, null);
          }
        }

        const now = new Date().toISOString();

        const service = db.services.find((s) => s.id === p.p_service_id);
        const staff = db.staff.find((s) => s.id === p.p_staff_id);

        const durationHours = service ? Math.round((Number(service.duration || 30) / 60) * 100) / 100 : 0.5;
        const price = p.p_price ?? service?.price ?? 0;

        const rawDiscountVal = Number(p.p_discount_value || 0);
        let discountType: 'fixed' | 'percent' | null = null;
        let discountValue: number | null = null;
        let discountAmount = 0;
        let discountReason: string | null = null;
        let discountAppliedBy: string | null = null;
        let discountAppliedAt: string | null = null;
        let discountOrigin: 'appointment' | null = null;
        if (rawDiscountVal > 0) {
          discountReason = (p.p_discount_reason || '').trim();
          if (!discountReason) {
            return createRpcResult(null, new Error('DISCOUNT_REASON_REQUIRED: Motivo obrigatorio ao aplicar desconto'));
          }
          discountType = p.p_discount_type === 'percent' ? 'percent' : 'fixed';
          discountValue = discountType === 'percent' ? Math.min(100, rawDiscountVal) : rawDiscountVal;
          discountAmount = Math.round(Math.min(price, discountType === 'percent' ? (price * discountValue) / 100 : discountValue) * 100) / 100;
          if (discountAmount > 0) {
            discountAppliedBy = LOCAL_DEMO_USER_ID;
            discountAppliedAt = now;
            discountOrigin = 'appointment';
          }
        }
        const netTotal = Math.max(0, Math.round((price - discountAmount) * 100) / 100);

        const appointmentId = `demo-appointment-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        const comandaId = `demo-comanda-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        const comandaItemId = `demo-comanda-item-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

        const newAppointment = {
          id: appointmentId,
          tenant_id: p.p_tenant_id || LOCAL_DEMO_TENANT_ID,
          client_id: p.p_client_id || null,
          service_id: p.p_service_id || null,
          staff_id: p.p_staff_id || null,
          client_name: p.p_client_name || '',
          client_phone: p.p_client_phone || '',
          service_name: service?.name || '',
          staff_name: staff?.name || '',
          start_time: p.p_start_time || now,
          duration: durationHours,
          price,
          notes: p.p_notes || '',
          hidden_from_schedule: false,
          is_overbooked: Boolean(p.p_is_overbooked),
          status: 'confirmed',
          idempotency_key: p.p_idempotency_key || null,
          discount_type: discountType,
          discount_value: discountValue,
          discount_amount: discountAmount,
          discount_reason: discountReason,
          discount_applied_by: discountAppliedBy,
          discount_applied_at: discountAppliedAt,
          created_at: now,
          updated_at: now,
        };

        const newComanda = {
          id: comandaId,
          tenant_id: p.p_tenant_id || LOCAL_DEMO_TENANT_ID,
          appointment_id: appointmentId,
          client_id: p.p_client_id || null,
          staff_id: p.p_staff_id || null,
          status: 'open',
          total: netTotal,
          discount: discountAmount,
          discount_origin: discountOrigin,
          discount_reason: discountReason,
          discount_applied_by: discountAppliedBy,
          discount_applied_at: discountAppliedAt,
          idempotency_key: p.p_idempotency_key || null,
          created_at: now,
          updated_at: now,
        };

        const newComandaItem = {
          id: comandaItemId,
          tenant_id: p.p_tenant_id || LOCAL_DEMO_TENANT_ID,
          comanda_id: comandaId,
          service_id: p.p_service_id || null,
          staff_id: p.p_staff_id || null,
          product_name: service?.name || '',
          quantity: 1,
          unit_price: price,
          created_at: now,
          updated_at: now,
        };

        db.appointments.push(newAppointment);
        db.comandas.push(newComanda);
        db.comanda_items.push(newComandaItem);
        writeDemoDatabase(db);

        const rpcResult = {
          appointment_id: appointmentId,
          comanda_id: comandaId,
          comanda_item_id: comandaItemId,
          service_price: price,
          discount_amount: discountAmount,
          total_price: netTotal,
          appointment_status: 'confirmed',
        };
        console.log('[create_appointment_with_comanda] demo RPC result:', redact(rpcResult), 'db.appointments count:', db.appointments.length);

        return createRpcResult(rpcResult, null);
      }

      if (fn === 'sync_comanda_from_appointment' && isLocalDemoEnabled()) {
        const p = params as {
          p_tenant_id?: string;
          p_appointment_id?: string;
          p_new_staff_id?: string;
          p_new_start_time?: string;
          p_new_end_time?: string;
          p_services?: Array<{ service_id: string; price?: number; duration?: number; name?: string; quantity?: number }>;
          p_notes?: string | null;
          p_sync_comanda?: boolean;
          p_update_discount?: boolean;
          p_discount_type?: 'fixed' | 'percent' | null;
          p_discount_value?: number | null;
          p_discount_reason?: string | null;
        };
        const db = readDemoDatabase();
        const apt = db.appointments.find((a) => a.id === p.p_appointment_id && a.tenant_id === (p.p_tenant_id || LOCAL_DEMO_TENANT_ID));
        if (!apt) {
          return createRpcResult(null, new Error('APPOINTMENT_NOT_FOUND: Agendamento nao encontrado'));
        }
        const now = new Date().toISOString();
        const staff = db.staff.find((s) => s.id === p.p_new_staff_id);
        const services = Array.isArray(p.p_services) ? p.p_services : [];
        const servicesTotal = services.length > 0
          ? services.reduce((sum, s) => sum + Number(s.price || 0) * Number(s.quantity || 1), 0)
          : Number(apt.price || 0);

        let discountType: 'fixed' | 'percent' | null = apt.discount_type ?? null;
        let discountValue: number | null = apt.discount_value ?? null;
        let discountAmount = Number(apt.discount_amount || 0);
        let discountReason: string | null = apt.discount_reason ?? null;
        let discountAppliedBy: string | null = apt.discount_applied_by ?? null;
        let discountAppliedAt: string | null = apt.discount_applied_at ?? null;

        if (p.p_update_discount) {
          const rawVal = Number(p.p_discount_value || 0);
          if (rawVal > 0) {
            const trimmedReason = (p.p_discount_reason || '').trim();
            if (!trimmedReason) {
              return createRpcResult(null, new Error('DISCOUNT_REASON_REQUIRED: Motivo obrigatorio ao aplicar desconto'));
            }
            discountType = p.p_discount_type === 'percent' ? 'percent' : 'fixed';
            discountValue = discountType === 'percent' ? Math.min(100, rawVal) : rawVal;
            discountAmount = Math.round(Math.min(servicesTotal, discountType === 'percent' ? (servicesTotal * discountValue) / 100 : discountValue) * 100) / 100;
            discountReason = trimmedReason;
            discountAppliedBy = LOCAL_DEMO_USER_ID;
            discountAppliedAt = now;
          } else {
            discountType = null;
            discountValue = null;
            discountAmount = 0;
            discountReason = (p.p_discount_reason || '').trim() || null;
            discountAppliedBy = LOCAL_DEMO_USER_ID;
            discountAppliedAt = now;
          }
        } else if (discountType === 'percent' && Number(discountValue || 0) > 0) {
          discountAmount = Math.round(Math.min(servicesTotal, (servicesTotal * Math.min(100, Math.max(0, Number(discountValue)))) / 100) * 100) / 100;
        } else if (discountType === 'fixed' && Number(discountValue || 0) > 0) {
          discountAmount = Math.round(Math.min(servicesTotal, Math.max(0, Number(discountValue))) * 100) / 100;
        } else if (discountAmount > 0) {
          discountAmount = Math.round(Math.min(servicesTotal, discountAmount) * 100) / 100;
        }

        apt.staff_id = p.p_new_staff_id || apt.staff_id;
        apt.staff_name = staff?.name || apt.staff_name;
        apt.start_time = p.p_new_start_time || apt.start_time;
        if (p.p_new_start_time && p.p_new_end_time) {
          const diffHours = (new Date(p.p_new_end_time).getTime() - new Date(p.p_new_start_time).getTime()) / 3600000;
          apt.duration = Math.max(0.25, Math.round(diffHours * 100) / 100);
        }
        if (services.length > 0) {
          apt.service_id = services[0].service_id;
          apt.service_name = services.map((s) => s.name || 'Servico').join(' + ');
          apt.price = servicesTotal;
        }
        if (p.p_notes !== undefined && p.p_notes !== null) {
          apt.notes = p.p_notes;
        }
        apt.discount_type = discountType;
        apt.discount_value = discountValue;
        apt.discount_amount = discountAmount;
        apt.discount_reason = discountReason;
        apt.discount_applied_by = discountAppliedBy;
        apt.discount_applied_at = discountAppliedAt;
        apt.updated_at = now;

        let comandaUpdated = false;
        let comandaId: string | null = null;
        let newTotal: number | null = null;
        let preservedProductsCount = 0;

        if (p.p_sync_comanda !== false) {
          const comanda = db.comandas.find((c) => c.appointment_id === apt.id && c.status !== 'cancelled');
          if (comanda) {
            if (['paid', 'closed', 'billed'].includes(String(comanda.status || '').toLowerCase())) {
              return createRpcResult(null, new Error('COMANDA_ALREADY_SETTLED: Comanda ja liquidada ou fechada'));
            }
            preservedProductsCount = db.comanda_items.filter((ci) => ci.comanda_id === comanda.id && !ci.service_id).length;
            db.comanda_items = db.comanda_items.filter((ci) => !(ci.comanda_id === comanda.id && ci.service_id));
            services.forEach((s) => {
              db.comanda_items.push({
                id: `demo-comanda-item-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
                tenant_id: comanda.tenant_id,
                comanda_id: comanda.id,
                service_id: s.service_id,
                staff_id: p.p_new_staff_id || null,
                product_name: s.name || 'Servico',
                quantity: Number(s.quantity || 1),
                unit_price: Number(s.price || 0),
                created_at: now,
                updated_at: now,
              });
            });
            const subtotal = db.comanda_items
              .filter((ci) => ci.comanda_id === comanda.id)
              .reduce((sum, ci) => sum + Number(ci.quantity || 1) * Number(ci.unit_price || 0), 0);
            const effDiscount = Math.round(Math.min(subtotal, Math.max(0, discountAmount)) * 100) / 100;
            newTotal = Math.max(0, Math.round((subtotal - effDiscount) * 100) / 100);
            comanda.staff_id = p.p_new_staff_id || comanda.staff_id;
            comanda.discount = effDiscount;
            comanda.total = newTotal;
            comanda.discount_origin = effDiscount > 0 ? 'appointment' : null;
            comanda.discount_reason = effDiscount > 0 || p.p_update_discount ? discountReason : null;
            comanda.discount_applied_by = effDiscount > 0 || p.p_update_discount ? discountAppliedBy : null;
            comanda.discount_applied_at = effDiscount > 0 || p.p_update_discount ? discountAppliedAt : null;
            comanda.updated_at = now;
            comandaUpdated = true;
            comandaId = comanda.id;
          }
        }

        writeDemoDatabase(db);
        return createRpcResult({
          success: true,
          appointment_id: apt.id,
          comanda_id: comandaId,
          comanda_updated: comandaUpdated,
          preserved_products_count: preservedProductsCount,
          discount_amount: discountAmount,
          new_total: newTotal,
          appointment_status: apt.status,
        }, null);
      }

      if ((fn === 'generate_club_receivables' || fn === 'refresh_club_receivable_statuses') && isLocalDemoEnabled()) {
        const p = params as { p_tenant_id?: string };
        const db = readDemoDatabase();
        const tenantId = p?.p_tenant_id || LOCAL_DEMO_TENANT_ID;
        const today = new Date().toISOString().slice(0, 10);
        const renewalCutoffDate = new Date();
        renewalCutoffDate.setDate(renewalCutoffDate.getDate() + 5);
        const renewalCutoff = renewalCutoffDate.toISOString().slice(0, 10);
        let generated = 0;
        let updated = 0;

        if (fn === 'generate_club_receivables') {
          db.customer_subscriptions
            .filter((subscription) => subscription.tenant_id === tenantId && ['active', 'past_due'].includes(subscription.status))
            .forEach((subscription) => {
              const plan = db.customer_plans.find((item) => item.id === subscription.plan_id && item.tenant_id === tenantId);
              if (!plan) return;

              const currentCycleReceivable = db.customer_subscription_receivables.find(
                (item) =>
                  item.subscription_id === subscription.id &&
                  item.billing_cycle_start === subscription.cycle_start &&
                  item.billing_cycle_end === subscription.cycle_end,
              );

              if (!currentCycleReceivable) {
                const now = new Date().toISOString();
                db.customer_subscription_receivables.push({
                  id: createDemoId('customer_subscription_receivables'),
                  tenant_id: tenantId,
                  customer_id: subscription.client_id,
                  subscription_id: subscription.id,
                  plan_id: subscription.plan_id,
                  billing_cycle_start: subscription.cycle_start,
                  billing_cycle_end: subscription.cycle_end,
                  due_date: subscription.cycle_start.slice(0, 10),
                  amount: Number(plan.monthly_price || 0),
                  status: subscription.cycle_start.slice(0, 10) < today ? 'overdue' : 'pending',
                  payment_method: null,
                  paid_at: null,
                  paid_by: null,
                  transaction_id: null,
                  notes: null,
                  created_at: now,
                  updated_at: now,
                });
              }

              // Gera renovação apenas dentro da janela de 5 dias antes do vencimento se ciclo atual estiver pago
              if (
                subscription.status === 'active' &&
                subscription.cycle_end &&
                subscription.cycle_end.slice(0, 10) <= renewalCutoff &&
                currentCycleReceivable?.status === 'paid'
              ) {
                const nextCycleStart = subscription.cycle_end;
                const nextCycleEndDate = new Date(nextCycleStart);
                nextCycleEndDate.setMonth(nextCycleEndDate.getMonth() + 1);
                const nextCycleEnd = nextCycleEndDate.toISOString();

                const nextExists = db.customer_subscription_receivables.some(
                  (item) =>
                    item.subscription_id === subscription.id &&
                    item.billing_cycle_start === nextCycleStart &&
                    item.billing_cycle_end === nextCycleEnd,
                );

                if (!nextExists) {
                  const now = new Date().toISOString();
                  db.customer_subscription_receivables.push({
                    id: createDemoId('customer_subscription_receivables'),
                    tenant_id: tenantId,
                    customer_id: subscription.client_id,
                    subscription_id: subscription.id,
                    plan_id: subscription.plan_id,
                    billing_cycle_start: nextCycleStart,
                    billing_cycle_end: nextCycleEnd,
                    due_date: nextCycleStart.slice(0, 10),
                    amount: Number(plan.monthly_price || 0),
                    status: nextCycleStart.slice(0, 10) < today ? 'overdue' : 'pending',
                    payment_method: null,
                    paid_at: null,
                    paid_by: null,
                    transaction_id: null,
                    notes: null,
                    created_at: now,
                    updated_at: now,
                  });
                }
              }

              generated += 1;
            });
        }

        const subStatusById = new Map(db.customer_subscriptions.map((sub) => [sub.id, sub.status]));
        db.customer_subscription_receivables = db.customer_subscription_receivables.map((receivable) => {
          if (
            receivable.tenant_id === tenantId &&
            receivable.status === 'pending' &&
            receivable.due_date < today &&
            subStatusById.get(receivable.subscription_id) !== 'canceled'
          ) {
            updated += 1;
            return { ...receivable, status: 'overdue', updated_at: new Date().toISOString() };
          }
          return receivable;
        });

        writeDemoDatabase(db);
        return createRpcResult(fn === 'generate_club_receivables' ? generated : updated, null);
      }

      if (fn === 'pay_club_receivable' && isLocalDemoEnabled()) {
        const p = params as {
          p_receivable_id?: string;
          p_payment_method?: string;
          p_paid_at?: string;
          p_notes?: string | null;
        };
        const db = readDemoDatabase();
        const now = new Date().toISOString();
        const receivable = db.customer_subscription_receivables.find((item) => item.id === p.p_receivable_id);

        if (!receivable) {
          return createRpcResult(null, new Error('Recebimento não encontrado'));
        }

        if (!['pending', 'overdue'].includes(receivable.status)) {
          return createRpcResult(null, new Error('Recebimento não está pendente ou atrasado'));
        }

        if (receivable.transaction_id) {
          return createRpcResult(null, new Error('Recebimento já possui lançamento financeiro'));
        }

        const plan = db.customer_plans.find((item) => item.id === receivable.plan_id && item.tenant_id === receivable.tenant_id);
        const subscription = db.customer_subscriptions.find((item) => item.id === receivable.subscription_id);

        if (!plan || !subscription) {
          return createRpcResult(null, new Error('Assinatura ou plano não encontrado'));
        }

        const plannedServiceBalanceMap = (plan.service_credit_map || [])
          .map((entry) => ({
            service_id: entry.service_id,
            service_name: entry.service_name,
            available: Math.max(0, Number(entry.credits) || 0),
            used: 0,
          }))
          .filter((entry) => entry.service_id && entry.service_name && entry.available > 0);
        const availableCredits = plannedServiceBalanceMap.reduce((total, entry) => total + entry.available, 0);

        if (availableCredits <= 0) {
          return createRpcResult(null, new Error('Plano sem créditos por serviço configurados'));
        }

        const transaction = {
          id: createDemoId('transactions'),
          tenant_id: receivable.tenant_id,
          user_id: LOCAL_DEMO_USER_ID,
          type: 'income',
          amount: Number(receivable.amount || 0),
          date: p.p_paid_at || now,
          description: `Mensalidade Club dos Chefes - ${plan.name}`,
          category: 'Receita recorrente Club dos Chefes',
          status: 'paid',
          payment_method: p.p_payment_method || 'Pix',
          notes: p.p_notes || undefined,
        };
        db.transactions.push(transaction);

        db.customer_subscription_receivables = db.customer_subscription_receivables.map((item) =>
          item.id === receivable.id
            ? {
                ...item,
                status: 'paid',
                payment_method: p.p_payment_method || 'Pix',
                paid_at: p.p_paid_at || now,
                paid_by: LOCAL_DEMO_USER_ID,
                transaction_id: transaction.id,
                notes: p.p_notes || null,
                updated_at: now,
              }
            : item,
        );

        db.customer_credits = [
          ...db.customer_credits.filter((item) => item.subscription_id !== receivable.subscription_id),
          {
            id: db.customer_credits.find((item) => item.subscription_id === receivable.subscription_id)?.id || createDemoId('customer_credits'),
            tenant_id: receivable.tenant_id,
            subscription_id: receivable.subscription_id,
            client_id: receivable.customer_id,
            available_credits: availableCredits,
            used_credits: 0,
            service_balance_map: plannedServiceBalanceMap,
            period_start: receivable.billing_cycle_start,
            period_end: receivable.billing_cycle_end,
            created_at: now,
            updated_at: now,
          },
        ];

        const nextCycleStart = receivable.billing_cycle_end;
        const nextCycleEndDate = new Date(nextCycleStart);
        nextCycleEndDate.setMonth(nextCycleEndDate.getMonth() + 1);
        const nextCycleEnd = nextCycleEndDate.toISOString();

        const isAlreadyCanceled = subscription.status === 'canceled';
        const renewalCutoffDate = new Date();
        renewalCutoffDate.setDate(renewalCutoffDate.getDate() + 5);
        const renewalCutoff = renewalCutoffDate.toISOString().slice(0, 10);

        db.customer_subscriptions = db.customer_subscriptions.map((item) =>
          item.id === subscription.id
            ? isAlreadyCanceled
              ? { ...item, updated_at: now }
              : {
                  ...item,
                  status: 'active',
                  cycle_start: receivable.billing_cycle_start,
                  cycle_end: receivable.billing_cycle_end,
                  next_billing_date: receivable.billing_cycle_end.slice(0, 10),
                  updated_at: now,
                }
            : item,
        );

        if (
          !isAlreadyCanceled &&
          nextCycleStart.slice(0, 10) <= renewalCutoff &&
          !db.customer_subscription_receivables.some((item) =>
            item.subscription_id === subscription.id &&
            item.billing_cycle_start === nextCycleStart &&
            item.billing_cycle_end === nextCycleEnd
          )
        ) {
          db.customer_subscription_receivables.push({
            id: createDemoId('customer_subscription_receivables'),
            tenant_id: receivable.tenant_id,
            customer_id: receivable.customer_id,
            subscription_id: subscription.id,
            plan_id: plan.id,
            billing_cycle_start: nextCycleStart,
            billing_cycle_end: nextCycleEnd,
            due_date: nextCycleStart.slice(0, 10),
            amount: Number(plan.monthly_price || 0),
            status: 'pending',
            payment_method: null,
            paid_at: null,
            paid_by: null,
            transaction_id: null,
            notes: null,
            created_at: now,
            updated_at: now,
          });
        }

        writeDemoDatabase(db);
        return createRpcResult({ receivable, transaction }, null);
      }

      if (fn === 'create_chef_club_subscription' && isLocalDemoEnabled()) {
        const p = params as {
          p_tenant_id?: string;
          p_client_id?: string;
          p_plan_id?: string;
          p_next_billing_date?: string;
          p_replace_existing?: boolean;
        };
        const db = readDemoDatabase();
        const tenantId = p.p_tenant_id || LOCAL_DEMO_TENANT_ID;
        const now = new Date().toISOString();
        const cycleEnd = new Date(`${p.p_next_billing_date}T12:00:00`).toISOString();
        const client = db.clients.find((item) => item.id === p.p_client_id && item.tenant_id === tenantId);
        const plan = db.customer_plans.find((item) => item.id === p.p_plan_id && item.tenant_id === tenantId);

        if (!client) {
          return createRpcResult(null, new Error('Cliente não encontrado para este tenant'));
        }

        if (!plan) {
          return createRpcResult(null, new Error('Plano não encontrado para este tenant'));
        }

        if (!plan.active) {
          return createRpcResult(null, new Error('Plano inativo'));
        }

        const plannedServiceBalanceMap = (plan.service_credit_map || [])
          .map((entry) => ({
            service_id: entry.service_id,
            service_name: entry.service_name,
            available: Math.max(0, Number(entry.credits) || 0),
            used: 0,
          }))
          .filter((entry) => entry.service_id && entry.service_name && entry.available > 0);
        const availableCredits = plannedServiceBalanceMap.reduce((total, entry) => total + entry.available, 0);

        if (plannedServiceBalanceMap.length === 0 || availableCredits <= 0) {
          return createRpcResult(null, new Error('Plano sem créditos por serviço configurados'));
        }

        const pendingServiceBalanceMap = plannedServiceBalanceMap.map((entry) => ({
          ...entry,
          available: 0,
          used: 0,
        }));

        let subscription = db.customer_subscriptions.find(
          (item) => item.tenant_id === tenantId && item.client_id === p.p_client_id && item.status === 'active',
        );

        if (subscription && !p.p_replace_existing) {
          return createRpcResult(null, new Error('Cliente já possui assinatura ativa'));
        }

        if (subscription) {
          subscription = {
            ...subscription,
            plan_id: plan.id,
            status: 'active',
            cycle_start: now,
            cycle_end: cycleEnd,
            next_billing_date: p.p_next_billing_date || cycleEnd.slice(0, 10),
            canceled_at: null,
            updated_at: now,
          };
          db.customer_subscriptions = db.customer_subscriptions.map((item) =>
            item.id === subscription!.id ? subscription! : item,
          );
        } else {
          subscription = {
            id: `demo-subscription-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
            tenant_id: tenantId,
            client_id: client.id,
            plan_id: plan.id,
            status: 'active',
            started_at: now,
            cycle_start: now,
            cycle_end: cycleEnd,
            next_billing_date: p.p_next_billing_date || cycleEnd.slice(0, 10),
            canceled_at: null,
            created_at: now,
            updated_at: now,
          };
          db.customer_subscriptions.push(subscription);
        }

        const creditRecord = {
          id: db.customer_credits.find((item) => item.subscription_id === subscription.id)?.id
            || `demo-credit-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          tenant_id: tenantId,
          subscription_id: subscription.id,
          client_id: client.id,
          available_credits: 0,
          used_credits: 0,
          service_balance_map: pendingServiceBalanceMap,
          period_start: subscription.cycle_start,
          period_end: subscription.cycle_end,
          created_at: now,
          updated_at: now,
        };

        db.customer_credits = [
          ...db.customer_credits.filter((item) => item.subscription_id !== subscription!.id),
          creditRecord,
        ];

        const existingReceivable = db.customer_subscription_receivables.find(
          (item) =>
            item.subscription_id === subscription!.id &&
            item.billing_cycle_start === subscription!.cycle_start &&
            item.billing_cycle_end === subscription!.cycle_end,
        );
        const receivable = {
          id: existingReceivable?.id || `demo-receivable-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          tenant_id: tenantId,
          customer_id: client.id,
          subscription_id: subscription.id,
          plan_id: plan.id,
          billing_cycle_start: subscription.cycle_start,
          billing_cycle_end: subscription.cycle_end,
          due_date: subscription.cycle_start.slice(0, 10),
          amount: Number(plan.monthly_price || 0),
          status: new Date(subscription.cycle_start.slice(0, 10)) < new Date(new Date().toISOString().slice(0, 10)) ? 'overdue' : 'pending',
          payment_method: null,
          paid_at: null,
          paid_by: null,
          transaction_id: null,
          notes: null,
          created_at: existingReceivable?.created_at || now,
          updated_at: now,
        } as LocalDemoReceivableRecord;
        db.customer_subscription_receivables = [
          ...db.customer_subscription_receivables.filter((item) => item.id !== receivable.id),
          receivable,
        ];
        writeDemoDatabase(db);

        return createRpcResult({ subscription, receivable_id: receivable.id, credits: creditRecord }, null);
      }

      if (fn === 'deduct_chef_club_credits' && isLocalDemoEnabled()) {
        const p = params as {
          p_subscription_id?: string;
          p_service_id?: string | null;
          p_amount?: number;
        };
        const db = readDemoDatabase();
        const amount = Math.max(1, Number(p.p_amount || 1));
        const subscription = db.customer_subscriptions.find((item) => item.id === p.p_subscription_id);
        const credit = db.customer_credits.find((item) => item.subscription_id === p.p_subscription_id);

        if (!subscription || !credit) {
          return createRpcResult(null, new Error('Assinatura ou crédito não encontrado'));
        }

        if (p.p_service_id) {
          const balances = Array.isArray(credit.service_balance_map) ? credit.service_balance_map : [];
          const index = balances.findIndex((entry) => entry.service_id === p.p_service_id);
          if (index < 0) return createRpcResult(null, new Error('No credits configured for this service'));
          const available = Math.max(0, Number(balances[index].available || 0));
          if (available < amount) return createRpcResult(null, new Error('Insufficient credits for this service'));
          balances[index] = {
            ...balances[index],
            available: available - amount,
            used: Math.max(0, Number(balances[index].used || 0)) + amount,
          };
          credit.service_balance_map = balances;
        } else if (Number(credit.available_credits || 0) < amount) {
          return createRpcResult(null, new Error('Insufficient credits or subscription not found'));
        }

        credit.available_credits = Math.max(0, Number(credit.available_credits || 0) - amount);
        credit.used_credits = Math.max(0, Number(credit.used_credits || 0)) + amount;
        credit.updated_at = new Date().toISOString();
        writeDemoDatabase(db);
        return createRpcResult(null, null);
      }

      if ((fn === 'bulk_close_comandas_with_credits' || fn === 'bulk_close_comandas_admin') && isLocalDemoEnabled()) {
        const p = params as {
          p_comanda_ids?: string[];
          p_tenant_id?: string | null;
          p_closure_note?: string | null;
          p_payment_method?: string | null;
          p_apply_credits?: boolean;
          p_legacy_reference_month?: string | null;
        };
        const db = readDemoDatabase();
        const now = new Date().toISOString();
        const ids = Array.from(new Set(p.p_comanda_ids || []));
        const tenantId = p.p_tenant_id || LOCAL_DEMO_TENANT_ID;
        let updatedCount = 0;

        for (const comanda of db.comandas.filter((item) =>
          ids.includes(item.id) && item.tenant_id === tenantId && item.status === 'open'
        )) {
          if (fn === 'bulk_close_comandas_with_credits' && p.p_apply_credits !== false) {
            const serviceItems = db.comanda_items.filter((item) =>
              item.comanda_id === comanda.id && item.tenant_id === tenantId && item.service_id
            );
            const subscription = db.customer_subscriptions.find((item) =>
              item.client_id === comanda.client_id && item.tenant_id === tenantId && item.status === 'active'
            );
            const credit = subscription
              ? db.customer_credits.find((item) => item.subscription_id === subscription.id && item.tenant_id === tenantId)
              : null;

            if (!subscription || !credit) return createRpcResult(null, new Error('Cliente sem crédito do Clube ativo'));

            for (const item of serviceItems) {
              const amount = Math.max(1, Number(item.quantity || 1));
              const balances = Array.isArray(credit.service_balance_map) ? credit.service_balance_map : [];
              const index = balances.findIndex((entry) => entry.service_id === item.service_id);
              const available = index >= 0 ? Math.max(0, Number(balances[index].available || 0)) : 0;
              if (available < amount) return createRpcResult(null, new Error('Créditos insuficientes para a comanda'));
              balances[index] = {
                ...balances[index],
                available: available - amount,
                used: Math.max(0, Number(balances[index].used || 0)) + amount,
              };
              credit.service_balance_map = balances;
              credit.available_credits = Math.max(0, Number(credit.available_credits || 0) - amount);
              credit.used_credits = Math.max(0, Number(credit.used_credits || 0)) + amount;
              credit.updated_at = now;
            }
          }

          comanda.status = 'paid';
          comanda.payment_method = fn === 'bulk_close_comandas_with_credits' ? (p.p_payment_method || 'Club dos Chefes') : null;
          comanda.closure_mode = fn === 'bulk_close_comandas_admin' ? 'legacy_membership' : 'standard';
          comanda.closure_note = p.p_closure_note || null;
          comanda.financial_effect = fn === 'bulk_close_comandas_with_credits';
          comanda.membership_credit_effect = fn === 'bulk_close_comandas_with_credits' && p.p_apply_credits !== false;
          comanda.legacy_reference_month = fn === 'bulk_close_comandas_admin' ? (p.p_legacy_reference_month || null) : null;
          comanda.closed_at = now;
          comanda.payment_date_real = null;
          comanda.settled_at = now;
          comanda.settled_by_user_id = LOCAL_DEMO_USER_ID;
          comanda.updated_at = now;
          updatedCount += 1;
        }

        writeDemoDatabase(db);
        return createRpcResult({
          updated_count: updatedCount,
          closure_mode: fn === 'bulk_close_comandas_admin' ? 'legacy_membership' : 'standard',
          financial_effect: fn === 'bulk_close_comandas_with_credits',
          membership_credit_effect: fn === 'bulk_close_comandas_with_credits' && p.p_apply_credits !== false,
        }, null);
      }

      const markDemoReceivableCancelled = (
        rec: LocalDemoReceivableRecord,
        reason: string | null,
        observation: string | null,
        now: string,
      ): LocalDemoReceivableRecord => ({
        ...rec,
        previous_status: rec.status,
        status: 'cancelled',
        cancel_reason: reason,
        cancel_observation: observation,
        cancelled_by: LOCAL_DEMO_USER_ID,
        cancelled_at: now,
        updated_at: now,
      });

      if (fn === 'cancel_club_receivables' && isLocalDemoEnabled()) {
        const p = params as {
          p_subscription_id?: string;
          p_tenant_id?: string;
          p_cancel_reason?: string;
          p_cancel_observation?: string | null;
        };
        const cleanReason = p?.p_cancel_reason?.trim();
        if (!p?.p_subscription_id || !p?.p_tenant_id) {
          return createRpcResult(null, new Error('Assinatura e tenant obrigatórios'));
        }
        if (!cleanReason) {
          return createRpcResult(null, new Error('Motivo do cancelamento é obrigatório'));
        }

        const db = readDemoDatabase();
        const now = new Date().toISOString();
        const cleanObs = p.p_cancel_observation?.trim() || null;
        let cancelledCount = 0;

        db.customer_subscription_receivables = db.customer_subscription_receivables.map((rec) => {
          if (
            rec.subscription_id === p.p_subscription_id &&
            rec.tenant_id === p.p_tenant_id &&
            (rec.status === 'pending' || rec.status === 'overdue')
          ) {
            cancelledCount += 1;
            return markDemoReceivableCancelled(rec, cleanReason, cleanObs, now);
          }
          return rec;
        });

        writeDemoDatabase(db);
        return createRpcResult(cancelledCount, null);
      }

      if (fn === 'cancel_subscription_with_receivables' && isLocalDemoEnabled()) {
        const p = params as {
          p_subscription_id?: string;
          p_tenant_id?: string;
          p_cancel_receivables?: boolean;
          p_cancel_reason?: string | null;
          p_cancel_observation?: string | null;
        };
        if (!p?.p_subscription_id || !p?.p_tenant_id) {
          return createRpcResult(null, new Error('Assinatura e tenant obrigatórios'));
        }
        const cleanReason = p.p_cancel_reason?.trim() || null;
        if (p.p_cancel_receivables && !cleanReason) {
          return createRpcResult(null, new Error('Motivo do cancelamento é obrigatório ao cancelar cobranças'));
        }

        const db = readDemoDatabase();
        const subscription = db.customer_subscriptions.find(
          (item) => item.id === p.p_subscription_id && item.tenant_id === p.p_tenant_id,
        );
        if (!subscription) {
          return createRpcResult(null, new Error('Assinatura não encontrada'));
        }

        const now = new Date().toISOString();
        const alreadyCanceled = subscription.status === 'canceled';

        if (!alreadyCanceled) {
          db.customer_subscriptions = db.customer_subscriptions.map((item) =>
            item.id === subscription.id
              ? { ...item, status: 'canceled', canceled_at: now, updated_at: now }
              : item,
          );
        }

        let receivablesCancelled = 0;
        if (p.p_cancel_receivables) {
          const cleanObs = p.p_cancel_observation?.trim() || null;
          db.customer_subscription_receivables = db.customer_subscription_receivables.map((rec) => {
            if (
              rec.subscription_id === subscription.id &&
              rec.tenant_id === p.p_tenant_id &&
              (rec.status === 'pending' || rec.status === 'overdue')
            ) {
              receivablesCancelled += 1;
              return markDemoReceivableCancelled(rec, cleanReason, cleanObs, now);
            }
            return rec;
          });
        }

        writeDemoDatabase(db);
        return createRpcResult({
          subscription_cancelled: !alreadyCanceled,
          receivables_cancelled: receivablesCancelled,
        }, null);
      }

      if (fn === 'cancel_single_club_receivable' && isLocalDemoEnabled()) {
        const p = params as {
          p_receivable_id?: string;
          p_tenant_id?: string;
          p_cancel_reason?: string;
          p_cancel_observation?: string | null;
          p_cancel_subscription?: boolean;
        };
        const cleanReason = p?.p_cancel_reason?.trim();
        if (!p?.p_receivable_id || !p?.p_tenant_id) {
          return createRpcResult(null, new Error('Recebimento e tenant obrigatórios'));
        }
        if (!cleanReason) {
          return createRpcResult(null, new Error('Motivo do cancelamento é obrigatório'));
        }

        const db = readDemoDatabase();
        const target = db.customer_subscription_receivables.find(
          (item) => item.id === p.p_receivable_id && item.tenant_id === p.p_tenant_id,
        );
        if (!target) {
          return createRpcResult(null, new Error('Recebimento não encontrado'));
        }
        if (target.status !== 'pending' && target.status !== 'overdue') {
          return createRpcResult(null, new Error('Somente recebimentos pendentes ou atrasados podem ser cancelados'));
        }

        const now = new Date().toISOString();
        const cleanObs = p.p_cancel_observation?.trim() || null;
        let receivablesCancelled = 0;

        db.customer_subscription_receivables = db.customer_subscription_receivables.map((rec) => {
          const isTarget = rec.id === target.id;
          const isExtraSibling =
            Boolean(p.p_cancel_subscription) &&
            rec.id !== target.id &&
            rec.subscription_id === target.subscription_id &&
            rec.tenant_id === p.p_tenant_id &&
            (rec.status === 'pending' || rec.status === 'overdue');

          if (isTarget || isExtraSibling) {
            receivablesCancelled += 1;
            return markDemoReceivableCancelled(rec, cleanReason, cleanObs, now);
          }
          return rec;
        });

        let subscriptionCancelled = false;
        if (p.p_cancel_subscription) {
          const sub = db.customer_subscriptions.find(
            (item) => item.id === target.subscription_id && item.tenant_id === p.p_tenant_id,
          );
          if (sub && sub.status !== 'canceled') {
            subscriptionCancelled = true;
            db.customer_subscriptions = db.customer_subscriptions.map((item) =>
              item.id === sub.id
                ? { ...item, status: 'canceled', canceled_at: now, updated_at: now }
                : item,
            );
          }
        }

        writeDemoDatabase(db);
        return createRpcResult({
          receivable_cancelled: true,
          subscription_cancelled: subscriptionCancelled,
          subscription_id: target.subscription_id,
          receivables_cancelled: receivablesCancelled,
        }, null);
      }

      return createRpcResult(null, new Error('RPC indisponivel no modo local.'));
    },
    functions: {
      invoke: (_name: string, _options?: { headers?: Record<string, string>; body?: unknown }) => {
        return Promise.resolve({ data: null, error: new Error('Edge functions indisponiveis no modo local.') }) as any;
      },
    } as any,
  };

  return client as unknown as SupabaseClient;
};

export const BASE_SUPABASE_CLIENT_OPTIONS: SupabaseClientOptions<SharedSchemaName> = {
  db: {
    schema: SHARED_SCHEMA,
  },
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
};

export const PUBLIC_ANONYMOUS_CLIENT_OPTIONS: SupabaseClientOptions<SharedSchemaName> = {
  db: {
    schema: SHARED_SCHEMA,
  },
  auth: {
    storageKey: 'sb-public-anon-auth-token',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
  },
};

const baseClient = hasSupabaseEnv
  ? createClient(supabaseUrl!, supabaseAnonKey!, BASE_SUPABASE_CLIENT_OPTIONS)
  : createLocalDemoClient();

interface ActiveAppState {
  appSlug: AppSlug;
  schema: SupabaseSchemaName;
  hostname: string;
}

let activeAppState: ActiveAppState = {
  appSlug: DEFAULT_APP_SLUG,
  schema: resolveSchemaForApp(DEFAULT_APP_SLUG),
  hostname: 'localhost',
};

const schemaClientCache = new Map<SupabaseSchemaName, SupabaseClient>();
const scopedClientCache = new Map<AppSlug, SupabaseClient>();

const getOrCreateSchemaClient = (schema: SupabaseSchemaName): SupabaseClient => {
  if (schema === SHARED_SCHEMA) {
    return baseClient;
  }

  const cachedClient = schemaClientCache.get(schema);
  if (cachedClient) {
    return cachedClient;
  }

  const schemaClient = baseClient.schema(schema) as unknown as SupabaseClient;
  schemaClientCache.set(schema, schemaClient);
  return schemaClient;
};

export const setActiveAppContext = (nextState: ActiveAppState): void => {
  activeAppState = nextState;
};

export const getActiveAppContext = (): ActiveAppState => activeAppState;

export const getSharedClient = (): SupabaseClient => baseClient;

let publicAnonymousClient: SupabaseClient | null = null;

export const getPublicAnonymousClient = (): SupabaseClient => {
  if (publicAnonymousClient) {
    return publicAnonymousClient;
  }

  if (hasSupabaseEnv) {
    publicAnonymousClient = createClient(
      supabaseUrl!,
      supabaseAnonKey!,
      PUBLIC_ANONYMOUS_CLIENT_OPTIONS,
    );
    return publicAnonymousClient;
  }

  return baseClient;
};

export const getSchemaClient = (schema: SupabaseSchemaName): SupabaseClient =>
  getOrCreateSchemaClient(schema);

const createScopedClient = (appSlug: AppSlug): SupabaseClient => {
  const targetClient = getSchemaClient(resolveSchemaForApp(appSlug));

  return new Proxy(targetClient, {
    get(target, prop, receiver) {
      if (prop === 'from') {
        return (table: string) => getClientForTable(table, appSlug).from(table);
      }

      if (prop === 'schema') {
        return (schema: SupabaseSchemaName) => getSchemaClient(schema);
      }

      if (prop === 'rpc') {
        return (...args: unknown[]) =>
          (getSharedClient().rpc as (...rpcArgs: unknown[]) => unknown)(...args);
      }

      return Reflect.get(target, prop, receiver);
    },
  }) as SupabaseClient;
};

export const getScopedClient = (appSlug: AppSlug = activeAppState.appSlug): SupabaseClient => {
  const cachedClient = scopedClientCache.get(appSlug);
  if (cachedClient) {
    return cachedClient;
  }

  const scopedClient = createScopedClient(appSlug);
  scopedClientCache.set(appSlug, scopedClient);
  return scopedClient;
};

export const getClientForTable = (
  table: string,
  appSlug: AppSlug = activeAppState.appSlug,
): SupabaseClient => {
  const schema = getSchemaForTable(table, appSlug);
  return getSchemaClient(schema);
};

export const supabase = new Proxy(baseClient, {
  get(target, prop, receiver) {
    if (prop === 'from') {
      return (table: string) => getClientForTable(table).from(table);
    }

    if (prop === 'schema') {
      return (schema: SupabaseSchemaName) => getSchemaClient(schema);
    }

    if (prop === 'rpc') {
      return (...args: unknown[]) =>
        (getSharedClient().rpc as (...rpcArgs: unknown[]) => unknown)(...args);
    }

    if (prop === 'functions') {
      return getSharedClient().functions;
    }

    if (prop === 'auth') {
      return target.auth;
    }

    return Reflect.get(target, prop, receiver);
  },
}) as SupabaseClient;

import type React from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppSlug } from '../lib/supabase/schemas';
import { getSharedClient, hasSupabaseEnv } from '../lib/supabase/client';
import {
  resolveTenantForUser,
  type TenantRecord,
  type TenantRole,
  type UserTenantMembership,
} from '../lib/supabase/tenant';
import { useApp } from './AppContext';
import { useAuthSession } from './authContextBase';

export interface TenantContextValue {
  tenant: TenantRecord | null;
  role: TenantRole;
  memberships: UserTenantMembership[];
  tenantId: string | null;
  tenantSlug: string | null;
  loading: boolean;
  error: string | null;
  refreshTenant: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

const getTenantErrorMessage = (error: unknown, appSlug: AppSlug): string => {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }

  return `Não foi possível resolver o tenant do app ${appSlug}.`;
};

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { appSlug } = useApp();
  const { session: authSession } = useAuthSession();
  const authUser = authSession?.user ?? null;
  const authUserId = authUser?.id ?? null;
  const authUserRef = useRef(authUser);
  authUserRef.current = authUser;

  const [tenant, setTenant] = useState<TenantRecord | null>(null);
  const [role, setRole] = useState<TenantRole>('unknown');
  const [memberships, setMemberships] = useState<UserTenantMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestCounterRef = useRef(0);
  const loadedScopeRef = useRef<{ userId: string; appSlug: AppSlug } | null>(null);

  const refreshTenant = useCallback(async (): Promise<void> => {
    const thisRequest = ++requestCounterRef.current;
    const currentUser = authUserRef.current;
    if (!authUserId || !currentUser) {
      if (thisRequest !== requestCounterRef.current) return;
      loadedScopeRef.current = null;
      setTenant(null);
      setRole('unknown');
      setMemberships([]);
      setError(null);
      setLoading(false);
      return;
    }

    const isSameLoadedScope =
      loadedScopeRef.current?.userId === authUserId &&
      loadedScopeRef.current?.appSlug === appSlug;

    if (!isSameLoadedScope) {
      setLoading(true);
    }
    setError(null);
    if (thisRequest !== requestCounterRef.current) return;

    try {
      const resolved = await resolveTenantForUser(currentUser, appSlug);
      if (thisRequest !== requestCounterRef.current) return;
      let effectiveResolved = resolved;

      if (hasSupabaseEnv && resolved.tenant?.status === 'trial') {
        try {
          const { data: syncResult } = await getSharedClient().rpc('sync_expired_trial_for_current_tenant');
          if (syncResult && typeof syncResult === 'object' && (syncResult as { expired?: boolean }).expired) {
            effectiveResolved = await resolveTenantForUser(currentUser, appSlug);
            if (thisRequest !== requestCounterRef.current) return;
          }
        } catch {
          // Non-blocking if migration is not yet applied in the target environment
        }
      }

      setTenant(effectiveResolved.tenant);
      setRole(effectiveResolved.role);
      setMemberships(effectiveResolved.memberships);
      loadedScopeRef.current = { userId: authUserId, appSlug };

      if (!effectiveResolved.tenant && effectiveResolved.role !== 'superadmin') {
        setError(`Nenhum tenant compativel com o app ${appSlug} foi encontrado para o usuario atual.`);
      }
    } catch (err) {
      if (thisRequest !== requestCounterRef.current) return;
      console.warn('[TenantContext] Failed to resolve tenant context', {
        error: err,
        appSlug,
        userId: authUserId,
        timestamp: new Date().toISOString(),
      });
      if (!isSameLoadedScope) {
        setTenant(null);
        setRole('unknown');
        setMemberships([]);
      }
      setError(getTenantErrorMessage(err, appSlug));
    } finally {
      if (thisRequest === requestCounterRef.current) {
        setLoading(false);
      }
    }
  }, [appSlug, authUserId]);

  useEffect(() => {
    void refreshTenant();
  }, [refreshTenant]);

  const value = useMemo<TenantContextValue>(
    () => ({
      tenant,
      role,
      memberships,
      tenantId: tenant?.id ?? null,
      tenantSlug: tenant?.slug ?? null,
      loading,
      error,
      refreshTenant,
    }),
    [error, loading, memberships, refreshTenant, role, tenant],
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
};

export const useTenant = (): TenantContextValue => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }

  return context;
};

export const useTenantOptional = (): TenantContextValue | undefined => useContext(TenantContext);

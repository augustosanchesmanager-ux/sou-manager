import { useState, useEffect, useCallback } from 'react';
import {
  clientAreaService,
  readStoredPortalSession,
  isPortalMockMode,
  type ClientPortalOverview,
  type ClientPortalSession,
} from '../client-area/clientAreaService';

export interface UseClientAreaResult {
  session: ClientPortalSession | null;
  overview: ClientPortalOverview | null;
  loading: boolean;
  authLoading: boolean;
  actionLoading: boolean;
  error: string | null;
  otpRequestedPhone: string | null;
  deliveryChannel: string | null;
  isDemoMode: boolean;
  requestOtp: (phone: string) => Promise<boolean>;
  verifyOtp: (phone: string, code: string) => Promise<boolean>;
  resetOtpStep: () => void;
  refreshOverview: () => Promise<void>;
  updatePreferences: (prefs: string) => Promise<boolean>;
  cancelBooking: (appointmentId: string) => Promise<boolean>;
  rescheduleBooking: (params: {
    appointmentId: string;
    newStartTime: string;
    newStaffId?: string | null;
    newStaffName?: string | null;
    notes?: string | null;
  }) => Promise<boolean>;
  submitReview: (params: {
    appointmentId: string;
    rating: number;
    comment?: string;
  }) => Promise<{ ok: boolean; googleReviewUrl?: string | null }>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export function useClientArea(tenantId: string | null, tenantSlug: string): UseClientAreaResult {
  const [session, setSession] = useState<ClientPortalSession | null>(() =>
    tenantSlug ? readStoredPortalSession(tenantSlug) : null,
  );
  const [overview, setOverview] = useState<ClientPortalOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpRequestedPhone, setOtpRequestedPhone] = useState<string | null>(null);
  const [deliveryChannel, setDeliveryChannel] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantSlug) return;
    const stored = readStoredPortalSession(tenantSlug);
    setSession(stored);
  }, [tenantSlug]);

  const refreshOverview = useCallback(async () => {
    if (!session) {
      setOverview(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await clientAreaService.getOverview(session);
      setOverview(data);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'UNAUTHORIZED' ||
        code === 'INVALID_TOKEN' ||
        code === 'INVALID_CLAIMS' ||
        code === 'SESSION_EXPIRED' ||
        code === 'SESSION_MISMATCH'
      ) {
        setSession(null);
        setOverview(null);
      }
      setError(err instanceof Error ? err.message : 'Não foi possível carregar sua área.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      void refreshOverview();
    } else {
      setOverview(null);
    }
  }, [session, refreshOverview]);

  const requestOtp = useCallback(
    async (phone: string): Promise<boolean> => {
      if (!tenantId) {
        setError('Barbearia não carregada.');
        return false;
      }
      setAuthLoading(true);
      setError(null);
      try {
        const res = await clientAreaService.requestOtp(tenantId, phone);
        setOtpRequestedPhone(phone);
        setDeliveryChannel(res.deliveryChannel);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao enviar código.');
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [tenantId],
  );

  const verifyOtp = useCallback(
    async (phone: string, code: string): Promise<boolean> => {
      if (!tenantId || !tenantSlug) {
        setError('Barbearia não identificada.');
        return false;
      }
      setAuthLoading(true);
      setError(null);
      try {
        const newSession = await clientAreaService.verifyOtp(tenantId, tenantSlug, phone, code);
        setSession(newSession);
        setOtpRequestedPhone(null);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Código inválido.');
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [tenantId, tenantSlug],
  );

  const updatePreferences = useCallback(
    async (prefs: string): Promise<boolean> => {
      if (!session) return false;
      setActionLoading(true);
      setError(null);
      try {
        const updated = await clientAreaService.updatePreferences(session, prefs);
        setOverview((prev) =>
          prev ? { ...prev, client: { ...prev.client, booking_preferences: updated } } : prev,
        );
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao salvar preferências.');
        return false;
      } finally {
        setActionLoading(false);
      }
    },
    [session],
  );

  const cancelBooking = useCallback(
    async (appointmentId: string): Promise<boolean> => {
      if (!session) return false;
      setActionLoading(true);
      setError(null);
      try {
        await clientAreaService.cancelBooking(session, appointmentId);
        await refreshOverview();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao cancelar agendamento.');
        return false;
      } finally {
        setActionLoading(false);
      }
    },
    [session, refreshOverview],
  );

  const rescheduleBooking = useCallback(
    async (params: {
      appointmentId: string;
      newStartTime: string;
      newStaffId?: string | null;
      newStaffName?: string | null;
      notes?: string | null;
    }): Promise<boolean> => {
      if (!session) return false;
      setActionLoading(true);
      setError(null);
      try {
        await clientAreaService.rescheduleBooking(session, params);
        await refreshOverview();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao reagendar horário.');
        return false;
      } finally {
        setActionLoading(false);
      }
    },
    [session, refreshOverview],
  );

  const submitReview = useCallback(
    async (params: {
      appointmentId: string;
      rating: number;
      comment?: string;
    }): Promise<{ ok: boolean; googleReviewUrl?: string | null }> => {
      if (!session) return { ok: false };
      setActionLoading(true);
      setError(null);
      try {
        const res = await clientAreaService.submitReview(session, params);
        await refreshOverview();
        return { ok: true, googleReviewUrl: res.google_review_url };
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao enviar avaliação.');
        return { ok: false };
      } finally {
        setActionLoading(false);
      }
    },
    [session, refreshOverview],
  );

  const logout = useCallback(async () => {
    if (session) {
      await clientAreaService.logout(session);
    }
    setSession(null);
    setOverview(null);
    setOtpRequestedPhone(null);
    setError(null);
  }, [session]);

  return {
    session,
    overview,
    loading,
    authLoading,
    actionLoading,
    error,
    otpRequestedPhone,
    deliveryChannel,
    isDemoMode: isPortalMockMode(),
    requestOtp,
    verifyOtp,
    resetOtpStep: () => {
      setOtpRequestedPhone(null);
      setError(null);
    },
    refreshOverview,
    updatePreferences,
    cancelBooking,
    rescheduleBooking,
    submitReview,
    logout,
    clearError: () => setError(null),
  };
}

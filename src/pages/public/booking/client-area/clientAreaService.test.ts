import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockInvoke } = vi.hoisted(() => ({
  mockInvoke: vi.fn(),
}));

vi.mock('../../../../../services/supabaseClient', () => ({
  getPublicAnonymousClient: () => ({
    functions: {
      invoke: mockInvoke,
    },
  }),
}));

import {
  clientAreaService,
  readStoredPortalSession,
  saveStoredPortalSession,
  clearStoredPortalSession,
  type ClientPortalSession,
} from './clientAreaService';

describe('clientAreaService', () => {
  const sampleSession: ClientPortalSession = {
    token: 'jwt-portal-token-abc',
    tenantId: 'tenant-1',
    tenantSlug: 'sanchez-barber',
    client: {
      id: 'client-1',
      name: 'Carlos',
      phone: '11999998888',
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should_persist_and_clear_portal_session_per_tenant_slug', () => {
    saveStoredPortalSession(sampleSession);
    expect(readStoredPortalSession('sanchez-barber')).toEqual(sampleSession);
    expect(readStoredPortalSession('other-barber')).toBeNull();

    clearStoredPortalSession('sanchez-barber');
    expect(readStoredPortalSession('sanchez-barber')).toBeNull();
  });

  it('should_forward_x_portal_token_header_and_return_data_on_success', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: { ok: true, data: { booking_preferences: 'Degradê na zero' } },
      error: null,
    });

    const res = await clientAreaService.invokePortalAction<{ booking_preferences: string }>(
      sampleSession,
      'update_preferences',
      { bookingPreferences: 'Degradê na zero' },
    );

    expect(res).toEqual({ booking_preferences: 'Degradê na zero' });
    expect(mockInvoke).toHaveBeenCalledWith('client-portal-api', {
      headers: { 'x-portal-token': 'jwt-portal-token-abc' },
      body: expect.objectContaining({
        action: 'update_preferences',
        tenantId: 'tenant-1',
        tenantSlug: 'sanchez-barber',
        portalToken: 'jwt-portal-token-abc',
        bookingPreferences: 'Degradê na zero',
      }),
    });
  });

  it('should_clear_stored_session_when_backend_returns_session_expired', async () => {
    saveStoredPortalSession(sampleSession);
    mockInvoke.mockResolvedValueOnce({
      data: { ok: false, code: 'SESSION_EXPIRED', error: 'Sessão encerrada.' },
      error: null,
    });

    await expect(
      clientAreaService.invokePortalAction(sampleSession, 'overview'),
    ).rejects.toThrow('Sessão encerrada.');

    expect(readStoredPortalSession('sanchez-barber')).toBeNull();
  });
});

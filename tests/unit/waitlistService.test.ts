import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  mockIn,
  mockGte,
  mockEq,
  mockOrder,
  mockSelect,
  mockFrom,
  mockGetScopedClient,
} = vi.hoisted(() => {
  const mockIn = vi.fn();
  const mockGte = vi.fn();
  const mockEq = vi.fn();
  const mockOrder = vi.fn();
  const mockSelect = vi.fn();
  const mockFrom = vi.fn();
  const mockGetScopedClient = vi.fn(() => ({ from: mockFrom }));
  return { mockIn, mockGte, mockEq, mockOrder, mockSelect, mockFrom, mockGetScopedClient };
});

vi.mock('../../services/supabaseClient', () => ({
  getScopedClient: mockGetScopedClient,
}));

import { waitlistService } from '../../services/waitlistService';

describe('waitlistService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T15:00:00.000Z')); // 12:00 America/Sao_Paulo
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should_filter_expired_and_terminal_entries_when_listing_waitlist', async () => {
    const rawRows = [
      {
        id: '1',
        tenant_id: 't-1',
        client_id: 'c-1',
        desired_date: '2026-12-23',
        status: 'waiting',
        created_at: '2026-12-23T10:00:00Z',
        clients: { name: 'Benjamin', phone: '11999999999' },
        services: { name: 'Corte' },
        staff: { name: 'Carlos' },
      },
      {
        id: '2',
        tenant_id: 't-1',
        client_id: 'c-2',
        desired_date: '2026-12-22', // vencido
        status: 'waiting',
        created_at: '2026-12-22T10:00:00Z',
        clients: { name: 'Elvinho', phone: null },
        services: null,
        staff: null,
      },
      {
        id: '3',
        tenant_id: 't-1',
        client_id: 'c-3',
        desired_date: '2026-12-23',
        status: 'booked', // já atendido
        created_at: '2026-12-23T09:00:00Z',
        clients: { name: 'Marcos', phone: null },
        services: null,
        staff: null,
      },
    ];

    const queryBuilder: any = {
      select: mockSelect.mockReturnThis(),
      eq: mockEq.mockReturnThis(),
      in: mockIn.mockReturnThis(),
      gte: mockGte.mockReturnThis(),
      order: mockOrder.mockResolvedValue({ data: rawRows, error: null }),
    };
    mockFrom.mockReturnValue(queryBuilder);

    const result = await waitlistService.listWaitlist('t-1');

    expect(mockFrom).toHaveBeenCalledWith('waitlist');
    expect(mockIn).toHaveBeenCalledWith('status', ['waiting', 'notified']);
    expect(mockGte).toHaveBeenCalledWith('desired_date', '2026-12-23');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('1');
    expect(result[0].client_name).toBe('Benjamin');
  });

  it('should_count_only_active_non_expired_entries_in_countWaiting', async () => {
    const queryBuilder: any = {
      select: mockSelect.mockReturnThis(),
      eq: mockEq.mockReturnThis(),
      in: mockIn.mockReturnThis(),
      gte: mockGte.mockResolvedValue({ count: 2, error: null }),
    };
    mockFrom.mockReturnValue(queryBuilder);

    const count = await waitlistService.countWaiting('t-1');

    expect(mockIn).toHaveBeenCalledWith('status', ['waiting', 'notified']);
    expect(mockGte).toHaveBeenCalledWith('desired_date', '2026-12-23');
    expect(count).toBe(2);
  });

  it('should_reject_past_desired_date_in_createEntry_without_inserting', async () => {
    await expect(
      waitlistService.createEntry('t-1', {
        client_id: 'c-1',
        desired_date: '2026-12-22',
      }),
    ).rejects.toThrow('Não é possível adicionar cliente à fila de espera para uma data passada.');

    expect(mockFrom).not.toHaveBeenCalled();
  });

  it.each(['2026-12-23', '2026-12-24'])(
    'should_accept_today_or_future_desired_date_%s_in_createEntry',
    async (desiredDate) => {
      const createdRow = {
        id: 'new-1',
        tenant_id: 't-1',
        client_id: 'c-1',
        desired_date: desiredDate,
        status: 'waiting',
        created_at: '2026-12-23T15:00:00.000Z',
      };
      const mockSingle = vi.fn().mockResolvedValue({ data: createdRow, error: null });
      const mockInsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ single: mockSingle }),
      });
      mockFrom.mockReturnValue({ insert: mockInsert });

      const result = await waitlistService.createEntry('t-1', {
        client_id: 'c-1',
        desired_date: desiredDate,
      });

      expect(mockFrom).toHaveBeenCalledWith('waitlist');
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          tenant_id: 't-1',
          client_id: 'c-1',
          desired_date: desiredDate,
          status: 'waiting',
        }),
      );
      expect(result.desired_date).toBe(desiredDate);
    },
  );
});

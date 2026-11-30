import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261128184500_public_booking_anchor_grid_and_buffer.sql',
);
const SETTINGS_PAGE_PATH = resolve(
  process.cwd(),
  'pages/portal/OnlineBookingSettings.tsx',
);
const TENANT_SETTINGS_REPO_PATH = resolve(
  process.cwd(),
  'domain/tenantSettings/repository.ts',
);

const sql = readFileSync(MIGRATION_PATH, 'utf-8');
const settingsSource = readFileSync(SETTINGS_PAGE_PATH, 'utf-8');
const repoSource = readFileSync(TENANT_SETTINGS_REPO_PATH, 'utf-8');

interface ServiceSpec {
  duration: number;
  buffer?: number;
}

interface ExistingInterval {
  startMin: number;
  endMin: number;
}

/**
 * Mirrors the exact anchor grid + hybrid buffer (1x at end) algorithm implemented
 * in public.get_public_available_slots to verify boundary scenarios deterministically.
 */
function computeAnchorSlots(params: {
  openMin: number;
  closeMin: number;
  intervalMin: number;
  services: ServiceSpec[];
  tenantBufferMin: number;
  existing: ExistingInterval[];
  breakInterval?: ExistingInterval | null;
  noticeMin?: number;
}): { displayDuration: number; blockedDuration: number; slots: number[] } {
  const displayDuration = params.services.reduce((sum, s) => sum + s.duration, 0);
  const maxServiceBuffer = params.services.reduce(
    (max, s) => Math.max(max, Math.max(s.buffer ?? 0, 0)),
    0,
  );
  const effectiveBuffer = maxServiceBuffer > 0 ? maxServiceBuffer : Math.max(params.tenantBufferMin, 0);
  const blockedDuration = displayDuration + effectiveBuffer;
  const noticeCutoff = params.noticeMin ?? params.openMin;

  const slots: number[] = [];
  for (let start = params.openMin; start < params.closeMin; start += params.intervalMin) {
    if (start < noticeCutoff) continue;
    const end = start + blockedDuration;
    if (end > params.closeMin) continue;

    if (
      params.breakInterval &&
      start < params.breakInterval.endMin &&
      end > params.breakInterval.startMin
    ) {
      continue;
    }

    const hasCollision = params.existing.some(
      (apt) => start < apt.endMin && end > apt.startMin,
    );
    if (hasCollision) continue;

    slots.push(start);
  }

  return { displayDuration, blockedDuration, slots };
}

function formatMin(totalMin: number): string {
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

describe('Public Booking Anchor Grid & Hybrid Buffer (Padding Time) Contracts', () => {
  it('should_add_booking_buffer_minutes_column_idempotently_with_check_constraint', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS booking_buffer_minutes INTEGER NOT NULL DEFAULT 0');
    expect(sql).toContain('tenant_settings_booking_buffer_minutes_check');
    expect(sql).toContain('CHECK (booking_buffer_minutes >= 0 AND booking_buffer_minutes <= 120)');
  });

  it('should_enforce_anchor_grid_only_without_end_time_injection_immediate_5min_or_tolerance', () => {
    const getSlotsStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.get_public_available_slots');
    const createBookingStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.create_public_booking');
    const getSlotsSql = sql.slice(getSlotsStart, createBookingStart);

    expect(getSlotsSql).toContain('generate_series(0, 24 * 60, v_interval)');
    expect(getSlotsSql).not.toContain('SELECT a.end_time AS start_at');
    expect(getSlotsSql).not.toContain('v_immediate_slot');
    expect(getSlotsSql).not.toContain('v_tolerance_minutes');
    expect(getSlotsSql).toContain('v_buffer_minutes := COALESCE(NULLIF(v_service_max_buffer, 0), v_tenant_buffer, 0);');
    expect(getSlotsSql).toContain('v_blocked_duration := v_total_duration + v_buffer_minutes;');
    expect(getSlotsSql).toContain('AND a.start_time < v_slot_end');
    expect(getSlotsSql).toContain('AND a.end_time > v_slot_start');
  });

  it('should_harden_create_public_booking_with_hybrid_buffer_schedule_blocks_and_breaks', () => {
    const createBookingStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.create_public_booking');
    const createBookingSql = sql.slice(createBookingStart);

    expect(createBookingSql).toContain('v_buffer_minutes := COALESCE(NULLIF(v_service_max_buffer, 0), v_tenant_buffer, 0);');
    expect(createBookingSql).toContain('v_blocked_duration := v_total_duration + v_buffer_minutes;');
    expect(createBookingSql).toContain('pg_advisory_xact_lock');
    expect(createBookingSql).toContain("tstzrange(a.start_time, a.end_time, '[)') && tstzrange(p_start_time, v_end_time, '[)')");
    expect(createBookingSql).toContain('FROM public.schedule_blocks sb');
    expect(createBookingSql).toContain("v_barber_day ->> 'break_start'");
    expect(createBookingSql).toContain("v_barber_day ->> 'break_end'");
    expect(createBookingSql).toContain('WHERE a.tenant_id = v_tenant_id');
    expect(createBookingSql).toContain('WHERE sb.tenant_id = v_tenant_id');
  });

  it('should_preserve_adr012_grants_and_pgrst_schema_reload', () => {
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) FROM PUBLIC;');
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) FROM anon;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.get_public_available_slots(TEXT, UUID, UUID[], DATE) TO anon, authenticated;');
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it('should_expose_and_persist_booking_buffer_minutes_in_OnlineBookingSettings_and_repository', () => {
    expect(settingsSource).toContain('bookingBufferMinutes');
    expect(settingsSource).toContain('Intervalo de Respiro / Buffer entre Agendamentos');
    expect(settingsSource).toContain('booking_buffer_minutes: bookingBufferMinutes');
    expect(repoSource).toContain('booking_buffer_minutes');
  });

  it('should_block_14_00_to_15_00_for_45min_cut_with_15min_buffer_and_never_offer_14_30_or_14_45', () => {
    // 1 serviço (45 min) + 15 min buffer às 14:00 (grade 60 min)
    const result = computeAnchorSlots({
      openMin: 13 * 60,
      closeMin: 18 * 60,
      intervalMin: 60,
      services: [{ duration: 45 }],
      tenantBufferMin: 15,
      existing: [{ startMin: 14 * 60, endMin: 15 * 60 }],
    });

    expect(result.displayDuration).toBe(45);
    expect(result.blockedDuration).toBe(60);
    const labels = result.slots.map(formatMin);
    expect(labels).not.toContain('14:00');
    expect(labels).not.toContain('14:30');
    expect(labels).not.toContain('14:45');
    expect(labels).toEqual(['13:00', '15:00', '16:00', '17:00']);
  });

  it('should_apply_buffer_strictly_once_for_combo_and_align_next_anchor_slot', () => {
    // Combo Corte (45 min) + Barba (30 min) = 1h15 + 15 min buffer (1x) = 1h30
    const comboOn60MinGrid = computeAnchorSlots({
      openMin: 13 * 60,
      closeMin: 18 * 60,
      intervalMin: 60,
      services: [
        { duration: 45, buffer: 15 },
        { duration: 30, buffer: 15 },
      ],
      tenantBufferMin: 10,
      existing: [{ startMin: 14 * 60, endMin: 15 * 60 + 30 }],
    });

    expect(comboOn60MinGrid.displayDuration).toBe(75);
    expect(comboOn60MinGrid.blockedDuration).toBe(90);
    expect(comboOn60MinGrid.slots.map(formatMin)).toEqual(['16:00']);

    // Mesmo combo (1h30 bloqueado) em grade de 30 min -> próximo slot livre é 15:30
    const comboOn30MinGrid = computeAnchorSlots({
      openMin: 14 * 60,
      closeMin: 18 * 60,
      intervalMin: 30,
      services: [
        { duration: 45, buffer: 15 },
        { duration: 30, buffer: 15 },
      ],
      tenantBufferMin: 0,
      existing: [{ startMin: 14 * 60, endMin: 15 * 60 + 30 }],
    });

    expect(comboOn30MinGrid.slots.map(formatMin)).toEqual(['15:30', '16:00', '16:30']);
  });

  it('should_block_15_00_when_2_services_1h05min_occupy_14_00_to_15_05_and_offer_16_00_next', () => {
    // Alisante (20 min) + Corte clássico (45 min) = 65 min sem buffer -> ocupa 14:00–15:05
    const result = computeAnchorSlots({
      openMin: 13 * 60,
      closeMin: 18 * 60,
      intervalMin: 60,
      services: [{ duration: 20 }, { duration: 45 }],
      tenantBufferMin: 0,
      existing: [{ startMin: 14 * 60, endMin: 15 * 60 + 5 }],
    });

    expect(result.displayDuration).toBe(65);
    expect(result.blockedDuration).toBe(65);
    const labels = result.slots.map(formatMin);
    expect(labels).not.toContain('14:00');
    expect(labels).not.toContain('15:00');
    expect(labels).toEqual(['16:00']);
  });
});

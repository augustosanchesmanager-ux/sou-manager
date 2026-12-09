import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

describe('Frente B — Integridade Agenda & BI', () => {
  it('should_apply_listFilters_date_only_for_custom_period_and_use_try_finally_in_Schedule', () => {
    const scheduleSrc = fs.readFileSync(path.join(ROOT, 'pages/Schedule.tsx'), 'utf8');

    // listFilters.date must only be evaluated when period === 'custom'
    expect(scheduleSrc).toContain(
      "const selectedFilterDate = listFilters.period === 'custom' ? parseDateInputValue(listFilters.date) : null;",
    );

    // fetchAppointments must wrap loading state in try/finally
    const fetchIdx = scheduleSrc.indexOf('const fetchAppointments = useCallback(async () => {');
    expect(fetchIdx).toBeGreaterThan(-1);
    const fetchSlice = scheduleSrc.slice(fetchIdx, fetchIdx + 2400);
    expect(fetchSlice).toContain('setLoading(true);');
    expect(fetchSlice).toContain('try {');
    expect(fetchSlice).toContain('} finally {');
    expect(fetchSlice).toContain('setLoading(false);');
  });

  it('should_isolate_past_period_appointments_from_45d_forecast_in_BusinessIntelligence', () => {
    const biSrc = fs.readFileSync(path.join(ROOT, 'pages/BusinessIntelligence.tsx'), 'utf8');

    expect(biSrc).toContain('setForecastAppointments(appointments);');
    expect(biSrc).toContain('const periodAppointments = appointments.filter((apt: any) => {');
    expect(biSrc).toContain('return new Date(apt.start_time).getTime() <= now.getTime();');

    // Heatmap and StaffProductivity must iterate over periodAppointments, not raw +45d appointments
    const periodIdx = biSrc.indexOf('const periodAppointments = appointments.filter');
    const heatmapIdx = biSrc.indexOf('periodAppointments.forEach((apt: any) => {', periodIdx);
    expect(heatmapIdx).toBeGreaterThan(periodIdx);
    const staffIdx = biSrc.indexOf('periodAppointments.forEach((apt: any) => {', heatmapIdx + 1);
    expect(staffIdx).toBeGreaterThan(heatmapIdx);
  });

  it('should_select_staff_id_on_comanda_items_and_fallback_to_comanda_staff_in_biCockpitService', () => {
    const cockpitSrc = fs.readFileSync(path.join(ROOT, 'src/modules/bi/biCockpitService.ts'), 'utf8');

    expect(cockpitSrc).toContain(
      ".select('id, product_id, service_id, product_name, quantity, unit_price, comanda_id, staff_id, created_at')",
    );
    expect(cockpitSrc).toContain('const comandaStaffById = new Map<string, string | null>');
    expect(cockpitSrc).toContain('const itemStaffId = it.staff_id || (it.comanda_id ? comandaStaffById.get(it.comanda_id) : null);');
  });
});

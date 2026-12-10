import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ProfileRepositoryImpl } from '../../domain/profile/repository';
import { TenantSettingsRepositoryImpl } from '../../domain/tenantSettings/repository';

describe('Hotfix: SuperAdmin RPC enum cast, profiles.email, and tenant_settings maybeSingle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should_select_only_existing_columns_without_email_when_listing_all_profiles', async () => {
    // Arrange
    const queryBuilder: any = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    const dbMock: any = { from: vi.fn().mockReturnValue(queryBuilder) };
    const repo = new ProfileRepositoryImpl(dbMock);

    // Act
    const rows = await repo.listAllProfiles(50);

    // Assert
    expect(rows).toEqual([]);
    const selectedCols = queryBuilder.select.mock.calls[0]?.[0] as string;
    expect(selectedCols).not.toContain('email');
    expect(selectedCols).toContain('full_name');
    expect(selectedCols).toContain('status');
  });

  it('should_use_maybeSingle_and_return_null_when_tenant_settings_row_is_missing', async () => {
    // Arrange
    const queryBuilder: any = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      single: vi.fn(),
    };
    const dbMock: any = { from: vi.fn().mockReturnValue(queryBuilder) };
    const repo = new TenantSettingsRepositoryImpl(dbMock);

    // Act
    const result = await repo.getByTenantId('c362a483-00f6-4755-bb7e-27c10e0b3579');

    // Assert
    expect(result).toBeNull();
    expect(queryBuilder.maybeSingle).toHaveBeenCalledTimes(1);
    expect(queryBuilder.single).not.toHaveBeenCalled();
  });

  it('should_cast_p_status_to_tenant_status_enum_in_superadmin_update_tenant_status_migration', () => {
    // Arrange
    const migrationPath = join(
      process.cwd(),
      'supabase',
      'migrations',
      '20261210045500_fix_superadmin_update_tenant_status_enum_cast.sql',
    );
    const sql = readFileSync(migrationPath, 'utf-8');

    // Assert
    expect(sql).toContain('SET status = p_status::public.tenant_status');
    expect(sql).toContain('current_is_super_admin_from_auth_uid()');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.superadmin_update_tenant_status(uuid, text, text) FROM PUBLIC, anon');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.superadmin_update_tenant_status(uuid, text, text) TO authenticated');
  });
});

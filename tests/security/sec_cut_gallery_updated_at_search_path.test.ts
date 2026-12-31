import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261231051308_sec_fix_cut_gallery_updated_at_search_path.sql',
);

const migrationSql = readFileSync(MIGRATION_PATH, 'utf8');

describe('Security Hardening — public.set_cut_gallery_updated_at() search_path', () => {
  it('should_lock_search_path_on_set_cut_gallery_updated_at_when_function_exists', () => {
    expect(migrationSql).toContain("IF to_regprocedure('public.set_cut_gallery_updated_at()') IS NOT NULL THEN");
    expect(migrationSql).toContain(
      'ALTER FUNCTION public.set_cut_gallery_updated_at() SET search_path = public, pg_temp;',
    );
  });

  it('should_wrap_migration_in_transaction_and_reload_postgrest_schema_when_applied', () => {
    expect(migrationSql).toContain('BEGIN;');
    expect(migrationSql).toContain("NOTIFY pgrst, 'reload schema';");
    expect(migrationSql).toContain('COMMIT;');
  });
});

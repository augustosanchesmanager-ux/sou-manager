import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function collectFiles(dir: string, exts: Set<string>, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, exts, out);
    } else if (exts.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

describe('Frente 1 — sync-google-reviews decommissioned (PO decision 2027-01-02)', () => {
  it('should_not_ship_unauthenticated_sync_google_reviews_edge_function', () => {
    const fnDir = path.join(ROOT, 'supabase/functions/sync-google-reviews');
    const fnEntry = path.join(fnDir, 'index.ts');

    expect(fs.existsSync(fnEntry)).toBe(false);
    expect(fs.existsSync(fnDir)).toBe(false);
  });

  it('should_have_no_active_code_or_cron_callers_to_sync_google_reviews', () => {
    const searchRoots = [
      'src',
      'pages',
      'components',
      'services',
      'hooks',
      'context',
      'domain',
      'application',
      'supabase/functions',
      'supabase/migrations',
      '.github/workflows',
    ];
    const exts = new Set(['.ts', '.tsx', '.js', '.mjs', '.sql', '.yml', '.yaml', '.toml']);
    const callers: string[] = [];

    for (const rel of searchRoots) {
      for (const file of collectFiles(path.join(ROOT, rel), exts)) {
        const content = fs.readFileSync(file, 'utf8');
        if (/sync[-_]google[-_]reviews/i.test(content)) {
          callers.push(path.relative(ROOT, file));
        }
      }
    }

    expect(callers).toEqual([]);
  });
});

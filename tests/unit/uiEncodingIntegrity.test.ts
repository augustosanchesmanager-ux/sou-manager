import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const MOJIBAKE_PATTERN = /Ã[¡-¿]|â€|ðŸ/;

describe('UI encoding integrity (fixed components)', () => {
  it.each([
    'components/schedule/WaitlistModal.tsx',
    'components/financial/ExpenseCategoryChart.tsx',
    'src/components/club/ClubMacroWidget.tsx',
  ])('should_have_no_mojibake_in_%s', (relativePath) => {
    const content = readFileSync(resolve(process.cwd(), relativePath), 'utf-8');
    expect(content).not.toMatch(MOJIBAKE_PATTERN);
  });
});

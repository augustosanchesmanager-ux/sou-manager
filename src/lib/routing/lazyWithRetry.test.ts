import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isChunkLoadError,
  tryRecoverFromChunkError,
} from './lazyWithRetry';

describe('src/lib/routing/lazyWithRetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should_detect_chunk_load_errors_when_dynamic_import_fails', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://barber.soumanager.com/assets/Checkout-abc.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/Checkout.css'))).toBe(true);
  });

  it('should_return_false_when_error_is_unrelated_to_chunk_loading', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });

  it('should_reload_once_and_respect_cooldown_when_recovering_from_chunk_error', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, value);
      }),
    };
    const reload = vi.fn();

    const first = tryRecoverFromChunkError({
      storage,
      reload,
      now: () => 10_000,
      cooldownMs: 15_000,
    });
    const secondWithinCooldown = tryRecoverFromChunkError({
      storage,
      reload,
      now: () => 15_000,
      cooldownMs: 15_000,
    });
    const thirdAfterCooldown = tryRecoverFromChunkError({
      storage,
      reload,
      now: () => 30_000,
      cooldownMs: 15_000,
    });

    expect(first).toBe(true);
    expect(secondWithinCooldown).toBe(false);
    expect(thirdAfterCooldown).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('should_still_reload_safely_when_session_storage_throws_security_error', () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new DOMException('Blocked by privacy settings', 'SecurityError');
      }),
      setItem: vi.fn(() => {
        throw new DOMException('Blocked by privacy settings', 'SecurityError');
      }),
    };
    const reload = vi.fn();

    const recovered = tryRecoverFromChunkError({ storage, reload });

    expect(recovered).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import {
  LAST_VISITED_ROUTE_STORAGE_KEY,
  clearLastVisitedRoute,
  getLastVisitedRoute,
  isPersistableAppRoute,
  saveLastVisitedRoute,
} from './lastVisitedRoute';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('lastVisitedRoute', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('should_persist_and_restore_operational_routes_with_query_params', () => {
    saveLastVisitedRoute('/schedule', '', storage);
    expect(getLastVisitedRoute(storage)).toBe('/schedule');

    saveLastVisitedRoute('/cashflow', '?view=ledger', storage);
    expect(getLastVisitedRoute(storage)).toBe('/cashflow?view=ledger');
  });

  it('should_ignore_public_auth_onboarding_and_success_routes', () => {
    saveLastVisitedRoute('/schedule', '', storage);

    for (const ignored of [
      '/',
      '/login',
      '/register',
      '/operation-success',
      '/onboarding/shop-setup',
      '/agendar/sr-avante',
      '/kiosk/sr-avante/client',
      '/pending-approval',
    ]) {
      expect(isPersistableAppRoute(ignored)).toBe(false);
      saveLastVisitedRoute(ignored, '', storage);
    }

    expect(getLastVisitedRoute(storage)).toBe('/schedule');
  });

  it('should_return_dashboard_fallback_when_empty_or_cleared', () => {
    expect(getLastVisitedRoute(storage)).toBe('/dashboard');

    saveLastVisitedRoute('/schedule', '', storage);
    clearLastVisitedRoute(storage);
    expect(storage.getItem(LAST_VISITED_ROUTE_STORAGE_KEY)).toBeNull();
    expect(getLastVisitedRoute(storage)).toBe('/dashboard');
  });
});

export const LAST_VISITED_ROUTE_STORAGE_KEY = 'smg:last_visited_route';

const NON_PERSISTABLE_EXACT_ROUTES = new Set([
  '/',
  '/login',
  '/register',
  '/register-success',
  '/legal',
  '/reset-password',
  '/pending-approval',
  '/operation-success',
]);

const NON_PERSISTABLE_PREFIXES = [
  '/register/',
  '/accept-invite/',
  '/onboarding/',
  '/agendar/',
  '/booking/',
  '/feedback/',
  '/r/',
  '/c/',
  '/kiosk/',
];

function resolveLocalStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function isPersistableAppRoute(pathname: string): boolean {
  if (!pathname || !pathname.startsWith('/')) return false;
  if (NON_PERSISTABLE_EXACT_ROUTES.has(pathname)) return false;
  return !NON_PERSISTABLE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function saveLastVisitedRoute(
  pathname: string,
  search = '',
  storage: Pick<Storage, 'setItem'> | null = resolveLocalStorage(),
): void {
  if (!isPersistableAppRoute(pathname) || !storage) return;
  try {
    storage.setItem(LAST_VISITED_ROUTE_STORAGE_KEY, `${pathname}${search || ''}`);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function getLastVisitedRoute(
  storage: Pick<Storage, 'getItem'> | null = resolveLocalStorage(),
  fallback = '/dashboard',
): string {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(LAST_VISITED_ROUTE_STORAGE_KEY);
    if (!raw || !raw.startsWith('/')) return fallback;
    const [pathname] = raw.split('?');
    return isPersistableAppRoute(pathname) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function clearLastVisitedRoute(
  storage: Pick<Storage, 'removeItem'> | null = resolveLocalStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(LAST_VISITED_ROUTE_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

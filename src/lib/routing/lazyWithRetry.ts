import React from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'smg:chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'loading chunk',
  'loading css chunk',
  'chunkloaderror',
  'unable to preload css',
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;

  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : String(error);

  const normalized = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export interface ChunkRecoveryOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  reload?: () => void;
  now?: () => number;
  cooldownMs?: number;
}

function resolveSessionStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Recarrega a aplicação no máximo uma vez dentro da janela de cooldown para
 * buscar o index.html atualizado após um deploy no Vercel (evita loop infinito
 * quando o usuário está realmente offline).
 */
export function tryRecoverFromChunkError(options?: ChunkRecoveryOptions): boolean {
  const storage =
    options?.storage !== undefined ? options.storage : resolveSessionStorage();
  const reload =
    options?.reload ??
    (() => {
      if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
        window.location.reload();
      }
    });
  const now = options?.now ?? Date.now;
  const cooldownMs = options?.cooldownMs ?? CHUNK_RELOAD_COOLDOWN_MS;

  const currentTs = now();

  try {
    const rawLastReload = storage?.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReloadTs = rawLastReload ? Number(rawLastReload) : 0;
    if (Number.isFinite(lastReloadTs) && lastReloadTs > 0 && currentTs - lastReloadTs < cooldownMs) {
      return false;
    }
    storage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(currentTs));
  } catch {
    // sessionStorage indisponível (ex: modo privado restrito) — ainda tenta reload único
  }

  reload();
  return true;
}

let vitePreloadHandlerInstalled = false;

/**
 * Listener oficial do Vite para falhas de preload de chunks dinâmicos pós-deploy.
 */
export function installVitePreloadErrorHandler(
  target: Pick<Window, 'addEventListener'> | null = typeof window !== 'undefined' ? window : null,
): void {
  if (!target || vitePreloadHandlerInstalled) return;
  vitePreloadHandlerInstalled = true;

  target.addEventListener('vite:preloadError', (event: Event) => {
    event.preventDefault();
    tryRecoverFromChunkError();
  });
}

/**
 * Drop-in replacement para React.lazy com recuperação automática de chunk stale.
 * Quando o reload é disparado, retorna uma Promise pendente para evitar piscar
 * o ErrorBoundary antes da recarga concluir.
 */
export function lazyWithRetry<T extends React.ComponentType<never>>(
  importer: () => Promise<{ default: T }>,
  recoveryOptions?: ChunkRecoveryOptions,
): React.LazyExoticComponent<T> {
  return React.lazy(() =>
    importer().catch((error: unknown) => {
      if (isChunkLoadError(error) && tryRecoverFromChunkError(recoveryOptions)) {
        return new Promise<{ default: T }>(() => {
          // Aguardando reload da página para carregar os chunks do deploy atual
        });
      }
      throw error;
    }),
  );
}

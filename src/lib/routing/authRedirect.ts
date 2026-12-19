const AUTH_CALLBACK_TOKEN_PATTERN = /(?:^|[#&])(access_token|refresh_token|error_code)=/i;
const AUTH_TYPE_PATTERN = /(?:^|[?#&])type=([a-z0-9_-]+)(?:&|$|#)/i;

export const extractAuthLinkType = (hash: string, search = ''): string | null => {
  const hashMatch = AUTH_TYPE_PATTERN.exec(hash || '');
  if (hashMatch?.[1]) {
    return hashMatch[1].toLowerCase();
  }

  const searchMatch = AUTH_TYPE_PATTERN.exec(search || '');
  return searchMatch?.[1] ? searchMatch[1].toLowerCase() : null;
};

export const isPasswordSetupAuthType = (type: string | null): boolean =>
  type === 'recovery' || type === 'invite';

export const hasAuthCallbackTokensInHash = (hash: string): boolean =>
  AUTH_CALLBACK_TOKEN_PATTERN.test(hash || '');

export const shouldRedirectToResetPassword = (params: {
  hash: string;
  search?: string;
  pathname?: string;
}): boolean =>
  params.pathname === '/reset-password' ||
  isPasswordSetupAuthType(extractAuthLinkType(params.hash, params.search));

let pendingPasswordSetup =
  typeof window !== 'undefined' &&
  shouldRedirectToResetPassword({
    hash: window.location.hash,
    search: window.location.search,
    pathname: window.location.pathname,
  });

export const hasPendingPasswordSetup = (): boolean =>
  pendingPasswordSetup ||
  (typeof window !== 'undefined' &&
    shouldRedirectToResetPassword({
      hash: window.location.hash,
      search: window.location.search,
      pathname: window.location.pathname,
    }));

export const clearPendingPasswordSetup = (): void => {
  pendingPasswordSetup = false;
};

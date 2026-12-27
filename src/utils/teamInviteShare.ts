export interface InviteEdgeResponse {
  error?: string;
  invite?: {
    id?: string;
    email?: string;
    role?: string;
    status?: string;
    expires_at?: string;
    token?: string;
    invite_url?: string | null;
  };
  email?: {
    sent?: boolean;
    error?: string | null;
  };
}

export interface ParsedInviteDelivery {
  inviteId: string | null;
  email: string | null;
  inviteUrl: string | null;
  emailSent: boolean;
  emailError: string | null;
}

export function buildInviteAcceptUrl(origin: string, token: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const cleanToken = token.trim();
  return `${cleanOrigin}/#/accept-invite/${cleanToken}`;
}

export function parseInviteEdgeResponse(
  edgeData: InviteEdgeResponse | null | undefined,
  fallbackOrigin: string,
): ParsedInviteDelivery {
  const invite = edgeData?.invite;
  const rawUrl = invite?.invite_url?.trim() || null;
  const token = invite?.token?.trim() || null;
  const inviteUrl = rawUrl || (token && fallbackOrigin.trim() ? buildInviteAcceptUrl(fallbackOrigin, token) : null);

  const emailError = edgeData?.email?.error?.trim() || null;
  const emailSent = edgeData?.email?.sent === true && !emailError;

  return {
    inviteId: invite?.id ?? null,
    email: invite?.email ?? null,
    inviteUrl,
    emailSent,
    emailError,
  };
}

export function buildInviteWhatsAppShareUrl(inviteUrl: string, roleLabel: string): string {
  const message = `Olá! Você foi convidado(a) para acessar o sistema como ${roleLabel}. Crie sua senha e aceite o convite por este link: ${inviteUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

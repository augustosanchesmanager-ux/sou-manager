/**
 * Validação anti-SSRF estrita para URLs de Webhook (Q-09 / GAP-11):
 * - Exige exclusivamente protocolo https://
 * - Rejeita credenciais embutidas (user:pass@host)
 * - Bloqueia localhost, domínios internos (.local, .internal, .localhost)
 * - Bloqueia faixas IPv4 privadas, loopback, link-local (metadados cloud 169.254.169.254),
 *   CGNAT, multicast e reservadas
 * - Bloqueia faixas IPv6 loopback (::1), unspecified (::), ULA (fc00::/7), link-local (fe80::/10)
 *   e IPv4-mapped IPv6 (::ffff:...)
 */

export type WebhookUrlValidationResult =
  | { ok: true; url: URL }
  | { ok: false; reason: string };

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.localdomain',
  '.internal',
  '.home.arpa',
];

function isBlockedIpv4Octets(a: number, b: number, _c: number, _d: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8 (unspecified)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function parseDottedIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number.parseInt(part, 10);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isBlockedIpv6(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host.includes(':')) return false;

  if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:1' || host === '0:0:0:0:0:0:0:0') {
    return true;
  }

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (host.startsWith('::ffff:')) {
    const tail = host.slice('::ffff:'.length);
    const dotted = parseDottedIpv4(tail);
    if (dotted) {
      return isBlockedIpv4Octets(dotted[0], dotted[1], dotted[2], dotted[3]);
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]) && /^[0-9a-f]{1,4}$/.test(hexParts[1])) {
      const hi = Number.parseInt(hexParts[0], 16);
      const lo = Number.parseInt(hexParts[1], 16);
      return isBlockedIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
    }
    return true;
  }

  const firstHextet = host.split(':')[0] || '0';
  const firstNum = Number.parseInt(firstHextet, 16);
  if (Number.isNaN(firstNum)) return true;

  // fc00::/7 (Unique Local Addresses: fc00..fdff)
  if ((firstNum & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-local: fe80..febf)
  if ((firstNum & 0xffc0) === 0xfe80) return true;
  // ff00::/8 (Multicast)
  if ((firstNum & 0xff00) === 0xff00) return true;

  return false;
}

export function validateWebhookTargetUrl(rawUrl: string): WebhookUrlValidationResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, reason: 'URL de webhook vazia.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'URL de webhook inválida.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Apenas URLs com protocolo https:// são permitidas.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Credenciais embutidas na URL de webhook não são permitidas.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    return { ok: false, reason: 'Hostname de webhook inválido.' };
  }

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return { ok: false, reason: `Host interno/loopback bloqueado (${hostname}).` };
  }

  if (BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return { ok: false, reason: `Domínio interno bloqueado (${hostname}).` };
  }

  // Block pure integer/hex IPv4 obfuscation (e.g. https://2130706433 or https://0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    return { ok: false, reason: 'Endereço IP numérico ofuscado não é permitido.' };
  }

  const ipv4 = parseDottedIpv4(hostname);
  if (ipv4 && isBlockedIpv4Octets(ipv4[0], ipv4[1], ipv4[2], ipv4[3])) {
    return { ok: false, reason: `Endereço IPv4 privado/reservado bloqueado (${hostname}).` };
  }

  if (isBlockedIpv6(hostname)) {
    return { ok: false, reason: `Endereço IPv6 privado/reservado bloqueado (${hostname}).` };
  }

  return { ok: true, url: parsed };
}

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCounterPlacardHtml, printCounterPlacard } from '../../src/lib/qrcode/bookingQrExport';

const ROOT = process.cwd();

interface VercelHeader {
  key: string;
  value: string;
}

interface VercelConfig {
  headers?: Array<{
    source: string;
    headers: VercelHeader[];
  }>;
  rewrites?: Array<{
    source: string;
    destination: string;
  }>;
}

describe('Frente 1 — Browser Security Headers (vercel.json) & Safe QR Print', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should_configure_required_security_headers_and_report_only_csp_in_vercel_json', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    const config = JSON.parse(raw) as VercelConfig;

    expect(config.rewrites?.length).toBeGreaterThan(0);
    const rootRule = config.headers?.find((h) => h.source === '/(.*)');
    expect(rootRule).toBeDefined();

    const headerMap = new Map((rootRule?.headers ?? []).map((h) => [h.key.toLowerCase(), h.value]));

    expect(headerMap.get('strict-transport-security')).toContain('max-age=63072000');
    expect(headerMap.get('strict-transport-security')).toContain('includeSubDomains');
    expect(headerMap.get('x-frame-options')).toBe('DENY');
    expect(headerMap.get('x-content-type-options')).toBe('nosniff');
    expect(headerMap.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('permissions-policy')).toContain('camera=()');

    const cspReportOnly = headerMap.get('content-security-policy-report-only') ?? '';
    expect(cspReportOnly).toContain("default-src 'self'");
    expect(cspReportOnly).toContain("frame-ancestors 'none'");
    expect(cspReportOnly).toContain("object-src 'none'");
    expect(cspReportOnly).toContain('https://*.supabase.co');
    expect(cspReportOnly).toContain('wss://*.supabase.co');
    expect(cspReportOnly).toContain('https://fonts.googleapis.com');
    expect(cspReportOnly).toContain('https://api.fontshare.com');
  });

  it('should_not_use_document_write_or_inline_script_in_bookingQrExport', () => {
    const source = fs.readFileSync(path.join(ROOT, 'src/lib/qrcode/bookingQrExport.ts'), 'utf8');
    expect(source).not.toContain('document.write');

    const html = buildCounterPlacardHtml({
      shopName: 'Barbearia Teste',
      bookingUrl: 'https://barber.soumanager.com/#/agendar/teste',
      svgMarkup: '<svg id="qr"></svg>',
    });
    expect(html).not.toMatch(/<script\b/i);
  });

  it('should_open_blob_url_and_print_without_document_write', () => {
    const listeners = new Map<string, () => void>();
    const mockPopup = {
      focus: vi.fn(),
      print: vi.fn(),
      addEventListener: vi.fn((event: string, cb: () => void) => {
        listeners.set(event, cb);
      }),
    };

    const openMock = vi.fn().mockReturnValue(mockPopup);
    const setTimeoutMock = vi.fn();
    vi.stubGlobal('window', { open: openMock, setTimeout: setTimeoutMock });

    const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://barber.soumanager.com/qr-1');
    const revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const opened = printCounterPlacard({
      shopName: 'Barbearia Teste',
      bookingUrl: 'https://barber.soumanager.com/#/agendar/teste',
      svgMarkup: '<svg id="qr"></svg>',
    });

    expect(opened).toBe(true);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith('blob:https://barber.soumanager.com/qr-1', '_blank', 'width=640,height=860');

    // Simulate load event in popup
    listeners.get('load')?.();
    expect(mockPopup.focus).toHaveBeenCalledTimes(1);
    expect(mockPopup.print).toHaveBeenCalledTimes(1);

    // Simulate afterprint cleanup
    listeners.get('afterprint')?.();
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:https://barber.soumanager.com/qr-1');
  });

  it('should_revoke_blob_url_and_return_false_when_popup_is_blocked', () => {
    vi.stubGlobal('window', { open: vi.fn().mockReturnValue(null), setTimeout: vi.fn() });
    const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:blocked-qr');
    const revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const opened = printCounterPlacard({
      shopName: 'Barbearia Teste',
      bookingUrl: 'https://barber.soumanager.com/#/agendar/teste',
      svgMarkup: '<svg></svg>',
    });

    expect(opened).toBe(false);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:blocked-qr');
  });
});

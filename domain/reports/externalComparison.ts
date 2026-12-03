export interface SystemComparisonRecord {
  id: string;
  date: string; // YYYY-MM-DD (America/Sao_Paulo)
  clientName: string;
  serviceName: string;
  barberId: string;
  barberName: string;
  amount: number;
  commissionAmount: number;
  comandaShortId?: string;
  paymentMethodLabel?: string;
  isClubCredit?: boolean;
}

export interface ExternalColumnMapping {
  dateCol: number | null;
  clientCol: number | null;
  serviceCol: number | null;
  amountCol: number | null;
  barberCol: number | null;
}

export type ExternalDelimiter = '\t' | ';' | ',' | '|' | 'whatsapp';

export interface ExternalRawTable {
  delimiter: ExternalDelimiter;
  hasHeader: boolean;
  headers: string[];
  rows: string[][];
  rawLines: string[];
  suggestedMapping: ExternalColumnMapping;
}

export interface ExternalComparisonRecord {
  id: string;
  rowIndex: number; // 1-based line number in input
  date: string; // YYYY-MM-DD
  clientName: string;
  serviceName: string;
  barberName: string;
  amount: number;
  rawLine: string;
}

export interface InvalidExternalRow {
  rowIndex: number;
  rawLine: string;
  reason: string;
}

export interface ParsedExternalInput {
  table: ExternalRawTable;
  records: ExternalComparisonRecord[];
  invalidRows: InvalidExternalRow[];
}

export type ComparisonStatus =
  | 'matched'
  | 'value_divergence'
  | 'only_in_smg'
  | 'only_in_external';

export interface ComparisonRow {
  id: string;
  status: ComparisonStatus;
  date: string;
  systemItem: SystemComparisonRecord | null;
  externalItem: ExternalComparisonRecord | null;
  systemAmount: number;
  externalAmount: number;
  deltaAmount: number; // externalAmount - systemAmount
  systemCommission: number;
  similarityScore: number;
}

export interface ComparisonSummary {
  systemCount: number;
  systemTotal: number;
  systemCommissionTotal: number;
  externalCount: number;
  externalTotal: number;
  deltaAmount: number; // externalTotal - systemTotal
  deltaCount: number; // externalCount - systemCount
  matchedCount: number;
  valueDivergenceCount: number;
  onlyInSmgCount: number;
  onlyInExternalCount: number;
  matchRatePct: number;
}

export interface ComparisonReportResult {
  rows: ComparisonRow[];
  matched: ComparisonRow[];
  valueDivergences: ComparisonRow[];
  onlyInSmg: ComparisonRow[];
  onlyInExternal: ComparisonRow[];
  summary: ComparisonSummary;
}

const AMOUNT_TOLERANCE = 0.01;
const CSV_FORMULA_PREFIXES = ['=', '+', '-', '@'];

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeComparisonText(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toBrtDateKey(timestampOrDate?: string | null): string {
  if (!timestampOrDate) return '';
  const trimmed = timestampOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    return isoPrefix ? isoPrefix[1] : '';
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(parsed);
}

export function parseExternalAmount(raw?: string | null): number {
  if (!raw) return Number.NaN;
  let cleaned = raw
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .replace(/^["']|["']$/g, '')
    .trim();

  if (!cleaned) return Number.NaN;

  let negative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1);
  }
  if (cleaned.startsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  cleaned = cleaned.replace(/[^0-9.,]/g, '');
  if (!cleaned) return Number.NaN;

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  let normalized = cleaned;
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    normalized = cleaned.replace(',', '.');
  } else if (lastDot !== -1) {
    const isThousandsOnly = /^\d{1,3}(\.\d{3})+$/.test(cleaned);
    if (isThousandsOnly) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value)) return Number.NaN;
  return roundCurrency(negative ? -value : value);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function parseExternalDate(
  raw?: string | null,
  referenceYear: number = new Date().getFullYear()
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return null;

  // YYYY-MM-DD (optionally followed by time)
  const isoMatch = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarDate(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY (optionally followed by time)
  const brFullMatch = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+.*)?$/);
  if (brFullMatch) {
    const d = Number(brFullMatch[1]);
    const m = Number(brFullMatch[2]);
    let y = Number(brFullMatch[3]);
    if (brFullMatch[3].length === 2) {
      y += y >= 70 ? 1900 : 2000;
    }
    if (isValidCalendarDate(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM (assumes referenceYear)
  const brShortMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (brShortMatch) {
    const d = Number(brShortMatch[1]);
    const m = Number(brShortMatch[2]);
    if (isValidCalendarDate(referenceYear, m, d)) {
      return `${String(referenceYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(lines: string[]): ExternalDelimiter {
  const sample = lines.slice(0, 8);
  const countInSample = (ch: string) =>
    sample.reduce((sum, l) => sum + (l.split(ch).length - 1), 0);

  if (countInSample('\t') >= sample.length) return '\t';
  if (countInSample(';') >= sample.length) return ';';
  if (countInSample('|') >= sample.length) return '|';

  const whatsappDashLines = sample.filter((l) => /\s+-\s+/.test(l)).length;
  if (whatsappDashLines >= Math.max(1, Math.ceil(sample.length * 0.5))) {
    return 'whatsapp';
  }

  if (countInSample(',') >= sample.length) return ',';
  return ';';
}

function splitRow(line: string, delimiter: ExternalDelimiter): string[] {
  if (delimiter === 'whatsapp') {
    return line
      .split(/\s+-\s+/)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
  }
  return splitDelimitedLine(line, delimiter);
}

const HEADER_KEYWORDS = [
  'data',
  'date',
  'dia',
  'cliente',
  'client',
  'nome',
  'servico',
  'procedimento',
  'descricao',
  'item',
  'valor',
  'preco',
  'total',
  'amount',
  'bruto',
  'profissional',
  'barbeiro',
  'staff',
];

function looksLikeHeaderRow(cells: string[], referenceYear: number): boolean {
  const normalizedCells = cells.map((c) => normalizeComparisonText(c));
  const keywordHits = normalizedCells.filter((cell) =>
    HEADER_KEYWORDS.some((kw) => cell === kw || cell.includes(kw))
  ).length;

  const hasDateCell = cells.some((c) => parseExternalDate(c, referenceYear) !== null);
  const hasAmountCell = cells.some((c) => {
    const n = parseExternalAmount(c);
    return Number.isFinite(n) && n > 0;
  });

  if (keywordHits >= 2 && !(hasDateCell && hasAmountCell)) return true;
  if (keywordHits >= 1 && !hasDateCell && !hasAmountCell) return true;
  return false;
}

function inferColumnMapping(
  headers: string[],
  rows: string[][],
  hasHeader: boolean,
  referenceYear: number
): ExternalColumnMapping {
  const mapping: ExternalColumnMapping = {
    dateCol: null,
    clientCol: null,
    serviceCol: null,
    amountCol: null,
    barberCol: null,
  };

  if (hasHeader) {
    headers.forEach((h, idx) => {
      const norm = normalizeComparisonText(h);
      if (mapping.dateCol === null && (norm.includes('data') || norm.includes('date') || norm === 'dia')) {
        mapping.dateCol = idx;
      } else if (
        mapping.amountCol === null &&
        (norm.includes('valor') ||
          norm.includes('preco') ||
          norm.includes('total') ||
          norm.includes('amount') ||
          norm.includes('bruto'))
      ) {
        mapping.amountCol = idx;
      } else if (
        mapping.barberCol === null &&
        (norm.includes('profissional') || norm.includes('barbeiro') || norm.includes('staff'))
      ) {
        mapping.barberCol = idx;
      } else if (
        mapping.clientCol === null &&
        (norm.includes('cliente') || norm.includes('client') || norm === 'nome')
      ) {
        mapping.clientCol = idx;
      } else if (
        mapping.serviceCol === null &&
        (norm.includes('servico') ||
          norm.includes('procedimento') ||
          norm.includes('item') ||
          norm.includes('descricao') ||
          norm.includes('service'))
      ) {
        mapping.serviceCol = idx;
      }
    });
  }

  // Fallback / completion by inspecting sample data rows
  const sample = rows.slice(0, 10);
  const colCount = Math.max(headers.length, ...sample.map((r) => r.length), 0);

  if (mapping.dateCol === null) {
    for (let col = 0; col < colCount; col++) {
      const hits = sample.filter((r) => parseExternalDate(r[col], referenceYear) !== null).length;
      if (hits > 0 && hits >= Math.ceil(sample.length * 0.5)) {
        mapping.dateCol = col;
        break;
      }
    }
  }

  if (mapping.amountCol === null) {
    for (let col = colCount - 1; col >= 0; col--) {
      if (col === mapping.dateCol) continue;
      const hits = sample.filter((r) => {
        const val = parseExternalAmount(r[col]);
        return Number.isFinite(val) && val > 0 && parseExternalDate(r[col], referenceYear) === null;
      }).length;
      if (hits > 0 && hits >= Math.ceil(sample.length * 0.5)) {
        mapping.amountCol = col;
        break;
      }
    }
  }

  const usedCols = new Set(
    [mapping.dateCol, mapping.amountCol, mapping.barberCol, mapping.clientCol, mapping.serviceCol].filter(
      (c): c is number => c !== null
    )
  );

  for (let col = 0; col < colCount; col++) {
    if (usedCols.has(col)) continue;
    if (mapping.clientCol === null) {
      mapping.clientCol = col;
      usedCols.add(col);
    } else if (mapping.serviceCol === null) {
      mapping.serviceCol = col;
      usedCols.add(col);
    }
  }

  return mapping;
}

export function parseExternalRawTable(
  rawText: string,
  referenceYear: number = new Date().getFullYear()
): ExternalRawTable {
  const clean = rawText.replace(/^\uFEFF/, '');
  const rawLines = clean
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length === 0) {
    return {
      delimiter: ';',
      hasHeader: false,
      headers: [],
      rows: [],
      rawLines: [],
      suggestedMapping: {
        dateCol: null,
        clientCol: null,
        serviceCol: null,
        amountCol: null,
        barberCol: null,
      },
    };
  }

  const delimiter = detectDelimiter(rawLines);
  const parsedMatrix = rawLines.map((line) => splitRow(line, delimiter));
  const hasHeader = looksLikeHeaderRow(parsedMatrix[0], referenceYear);

  const maxCols = Math.max(...parsedMatrix.map((r) => r.length), 0);
  const headers = hasHeader
    ? parsedMatrix[0].map((h, i) => h || `Coluna ${i + 1}`)
    : Array.from({ length: maxCols }, (_, i) => `Coluna ${i + 1}`);

  const rows = hasHeader ? parsedMatrix.slice(1) : parsedMatrix;
  const dataRawLines = hasHeader ? rawLines.slice(1) : rawLines;
  const suggestedMapping = inferColumnMapping(headers, rows, hasHeader, referenceYear);

  return {
    delimiter,
    hasHeader,
    headers,
    rows,
    rawLines: dataRawLines,
    suggestedMapping,
  };
}

export function applyExternalColumnMapping(
  table: ExternalRawTable,
  mapping: ExternalColumnMapping,
  referenceYear: number = new Date().getFullYear()
): ParsedExternalInput {
  const records: ExternalComparisonRecord[] = [];
  const invalidRows: InvalidExternalRow[] = [];

  const lineOffset = table.hasHeader ? 2 : 1;

  table.rows.forEach((cols, idx) => {
    const rowIndex = idx + lineOffset;
    const rawLine = table.rawLines[idx] ?? cols.join(' | ');

    const rawDate = mapping.dateCol !== null ? cols[mapping.dateCol] : '';
    const rawAmount = mapping.amountCol !== null ? cols[mapping.amountCol] : '';
    const rawClient = mapping.clientCol !== null ? cols[mapping.clientCol] : '';
    const rawService = mapping.serviceCol !== null ? cols[mapping.serviceCol] : '';
    const rawBarber = mapping.barberCol !== null ? cols[mapping.barberCol] : '';

    const parsedDate = parseExternalDate(rawDate, referenceYear);
    if (!parsedDate) {
      invalidRows.push({
        rowIndex,
        rawLine,
        reason: `Data inválida ("${rawDate || ''}")`,
      });
      return;
    }

    const parsedAmount = parseExternalAmount(rawAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      invalidRows.push({
        rowIndex,
        rawLine,
        reason: `Valor inválido ("${rawAmount || ''}")`,
      });
      return;
    }

    records.push({
      id: `ext-${rowIndex}`,
      rowIndex,
      date: parsedDate,
      clientName: (rawClient ?? '').trim(),
      serviceName: (rawService ?? '').trim(),
      barberName: (rawBarber ?? '').trim(),
      amount: parsedAmount,
      rawLine,
    });
  });

  return { table, records, invalidRows };
}

export function parseExternalScheduleInput(
  rawText: string,
  options?: {
    referenceYear?: number;
    mappingOverride?: Partial<ExternalColumnMapping>;
  }
): ParsedExternalInput {
  const referenceYear = options?.referenceYear ?? new Date().getFullYear();
  const table = parseExternalRawTable(rawText, referenceYear);
  const mapping: ExternalColumnMapping = {
    ...table.suggestedMapping,
    ...(options?.mappingOverride ?? {}),
  };
  return applyExternalColumnMapping(table, mapping, referenceYear);
}

function textSimilarity(a?: string | null, b?: string | null): number {
  const normA = normalizeComparisonText(a);
  const normB = normalizeComparisonText(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.85;

  const tokensA = new Set(normA.split(' ').filter((t) => t.length >= 2));
  const tokensB = new Set(normB.split(' ').filter((t) => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap++;
  }
  return overlap / Math.max(tokensA.size, tokensB.size);
}

function computePairSimilarity(
  sys: SystemComparisonRecord,
  ext: ExternalComparisonRecord
): { score: number; clientSim: number; serviceSim: number } {
  const clientSim = textSimilarity(sys.clientName, ext.clientName);
  const serviceSim = textSimilarity(sys.serviceName, ext.serviceName);
  const crossClientToService = textSimilarity(sys.clientName, ext.serviceName);
  const crossServiceToClient = textSimilarity(sys.serviceName, ext.clientName);

  const bestClient = Math.max(clientSim, crossClientToService * 0.7);
  const bestService = Math.max(serviceSim, crossServiceToClient * 0.7);
  const score = Math.round((bestClient * 0.65 + bestService * 0.35) * 1000) / 1000;

  return { score, clientSim: bestClient, serviceSim: bestService };
}

export function compareSystemVsExternal(
  systemItems: SystemComparisonRecord[],
  externalItems: ExternalComparisonRecord[]
): ComparisonReportResult {
  const usedSystemIds = new Set<string>();
  const usedExternalIds = new Set<string>();

  const matched: ComparisonRow[] = [];
  const valueDivergences: ComparisonRow[] = [];
  const onlyInSmg: ComparisonRow[] = [];
  const onlyInExternal: ComparisonRow[] = [];

  // Pass 1: Exact date + exact amount (±R$ 0,01), strict 1-to-1 ordered by best text similarity
  const exactCandidates: Array<{
    sys: SystemComparisonRecord;
    ext: ExternalComparisonRecord;
    score: number;
  }> = [];

  for (const sys of systemItems) {
    for (const ext of externalItems) {
      if (sys.date !== ext.date) continue;
      if (Math.abs(sys.amount - ext.amount) > AMOUNT_TOLERANCE) continue;
      const { score } = computePairSimilarity(sys, ext);
      exactCandidates.push({ sys, ext, score });
    }
  }

  exactCandidates.sort((a, b) => b.score - a.score);

  for (const candidate of exactCandidates) {
    if (usedSystemIds.has(candidate.sys.id) || usedExternalIds.has(candidate.ext.id)) {
      continue;
    }
    usedSystemIds.add(candidate.sys.id);
    usedExternalIds.add(candidate.ext.id);

    matched.push({
      id: `match-${candidate.sys.id}-${candidate.ext.id}`,
      status: 'matched',
      date: candidate.sys.date,
      systemItem: candidate.sys,
      externalItem: candidate.ext,
      systemAmount: roundCurrency(candidate.sys.amount),
      externalAmount: roundCurrency(candidate.ext.amount),
      deltaAmount: roundCurrency(candidate.ext.amount - candidate.sys.amount),
      systemCommission: roundCurrency(candidate.sys.commissionAmount),
      similarityScore: candidate.score,
    });
  }

  // Pass 2: Same date + consistent client/service similarity, different amount -> value_divergence
  const divergenceCandidates: Array<{
    sys: SystemComparisonRecord;
    ext: ExternalComparisonRecord;
    score: number;
    clientSim: number;
    serviceSim: number;
    amountDiff: number;
  }> = [];

  for (const sys of systemItems) {
    if (usedSystemIds.has(sys.id)) continue;
    for (const ext of externalItems) {
      if (usedExternalIds.has(ext.id)) continue;
      if (sys.date !== ext.date) continue;

      const sim = computePairSimilarity(sys, ext);
      const isConsistentMatch =
        sim.clientSim >= 0.45 || sim.serviceSim >= 0.65 || sim.score >= 0.45;
      if (!isConsistentMatch) continue;

      divergenceCandidates.push({
        sys,
        ext,
        score: sim.score,
        clientSim: sim.clientSim,
        serviceSim: sim.serviceSim,
        amountDiff: Math.abs(ext.amount - sys.amount),
      });
    }
  }

  divergenceCandidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.amountDiff - b.amountDiff;
  });

  for (const candidate of divergenceCandidates) {
    if (usedSystemIds.has(candidate.sys.id) || usedExternalIds.has(candidate.ext.id)) {
      continue;
    }
    usedSystemIds.add(candidate.sys.id);
    usedExternalIds.add(candidate.ext.id);

    valueDivergences.push({
      id: `div-${candidate.sys.id}-${candidate.ext.id}`,
      status: 'value_divergence',
      date: candidate.sys.date,
      systemItem: candidate.sys,
      externalItem: candidate.ext,
      systemAmount: roundCurrency(candidate.sys.amount),
      externalAmount: roundCurrency(candidate.ext.amount),
      deltaAmount: roundCurrency(candidate.ext.amount - candidate.sys.amount),
      systemCommission: roundCurrency(candidate.sys.commissionAmount),
      similarityScore: candidate.score,
    });
  }

  // Pass 3: Unclaimed items
  for (const sys of systemItems) {
    if (usedSystemIds.has(sys.id)) continue;
    onlyInSmg.push({
      id: `smg-${sys.id}`,
      status: 'only_in_smg',
      date: sys.date,
      systemItem: sys,
      externalItem: null,
      systemAmount: roundCurrency(sys.amount),
      externalAmount: 0,
      deltaAmount: roundCurrency(-sys.amount),
      systemCommission: roundCurrency(sys.commissionAmount),
      similarityScore: 0,
    });
  }

  for (const ext of externalItems) {
    if (usedExternalIds.has(ext.id)) continue;
    onlyInExternal.push({
      id: `ext-${ext.id}`,
      status: 'only_in_external',
      date: ext.date,
      systemItem: null,
      externalItem: ext,
      systemAmount: 0,
      externalAmount: roundCurrency(ext.amount),
      deltaAmount: roundCurrency(ext.amount),
      systemCommission: 0,
      similarityScore: 0,
    });
  }

  const sortByDateDesc = (a: ComparisonRow, b: ComparisonRow) => b.date.localeCompare(a.date);
  matched.sort(sortByDateDesc);
  valueDivergences.sort(sortByDateDesc);
  onlyInSmg.sort(sortByDateDesc);
  onlyInExternal.sort(sortByDateDesc);

  const rows = [...valueDivergences, ...onlyInSmg, ...onlyInExternal, ...matched];

  const systemTotal = roundCurrency(systemItems.reduce((sum, s) => sum + s.amount, 0));
  const systemCommissionTotal = roundCurrency(
    systemItems.reduce((sum, s) => sum + s.commissionAmount, 0)
  );
  const externalTotal = roundCurrency(externalItems.reduce((sum, e) => sum + e.amount, 0));

  const denominator = Math.max(
    1,
    matched.length + valueDivergences.length + onlyInSmg.length + onlyInExternal.length
  );
  const matchRatePct =
    systemItems.length === 0 && externalItems.length === 0
      ? 0
      : Math.round((matched.length / denominator) * 1000) / 10;

  return {
    rows,
    matched,
    valueDivergences,
    onlyInSmg,
    onlyInExternal,
    summary: {
      systemCount: systemItems.length,
      systemTotal,
      systemCommissionTotal,
      externalCount: externalItems.length,
      externalTotal,
      deltaAmount: roundCurrency(externalTotal - systemTotal),
      deltaCount: externalItems.length - systemItems.length,
      matchedCount: matched.length,
      valueDivergenceCount: valueDivergences.length,
      onlyInSmgCount: onlyInSmg.length,
      onlyInExternalCount: onlyInExternal.length,
      matchRatePct,
    },
  };
}

export function sanitizeCsvCell(value: string): string {
  const str = String(value ?? '');
  const trimmedStart = str.trimStart();
  const needsFormulaGuard =
    trimmedStart.length > 0 &&
    (CSV_FORMULA_PREFIXES.includes(trimmedStart[0]) ||
      str.startsWith('\t') ||
      str.startsWith('\r'));

  const safeValue = needsFormulaGuard ? `'${str}` : str;
  const escaped = safeValue.replace(/"/g, '""');
  return `"${escaped}"`;
}

function formatBrNumber(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

function formatDateBr(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

const STATUS_LABELS: Record<ComparisonStatus, string> = {
  matched: 'Conferido',
  value_divergence: 'Divergencia de Valor',
  only_in_smg: 'So no SMG',
  only_in_external: 'So no Externo',
};

export function buildComparisonCsv(
  result: ComparisonReportResult,
  meta?: { barberName?: string; periodLabel?: string }
): string {
  const headers = [
    'Status',
    'Data',
    'Profissional',
    'Cliente (SMG)',
    'Servico (SMG)',
    'Cliente (Externo)',
    'Servico (Externo)',
    'Valor SMG (R$)',
    'Valor Externo (R$)',
    'Diferenca (R$)',
    'Comissao SMG (R$)',
  ];

  const lines: string[] = [headers.map(sanitizeCsvCell).join(';')];

  for (const row of result.rows) {
    const barber =
      row.systemItem?.barberName ||
      row.externalItem?.barberName ||
      meta?.barberName ||
      '-';

    const cells = [
      sanitizeCsvCell(STATUS_LABELS[row.status]),
      sanitizeCsvCell(formatDateBr(row.date)),
      sanitizeCsvCell(barber),
      sanitizeCsvCell(row.systemItem?.clientName ?? ''),
      sanitizeCsvCell(row.systemItem?.serviceName ?? ''),
      sanitizeCsvCell(row.externalItem?.clientName ?? ''),
      sanitizeCsvCell(row.externalItem?.serviceName ?? ''),
      `"${formatBrNumber(row.systemAmount)}"`,
      `"${formatBrNumber(row.externalAmount)}"`,
      `"${formatBrNumber(row.deltaAmount)}"`,
      `"${formatBrNumber(row.systemCommission)}"`,
    ];
    lines.push(cells.join(';'));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

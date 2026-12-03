import { AccountPayableWithOverdue } from '@/domain/accountsPayable/types';

export type StatementFormat = 'ofx' | 'csv';

export interface BankStatementEntry {
  externalKey: string;
  sourceFormat: StatementFormat;
  postedAt: string; // YYYY-MM-DD
  amount: number; // positive outflow value
  description: string;
}

export interface ParsedBankStatementResult {
  format: StatementFormat;
  entries: BankStatementEntry[];
  ignoredCreditsCount: number;
  skippedInvalidCount: number;
}

export type ReconciliationMatchStatus = 'already_reconciled' | 'suggested' | 'unmatched';

export interface ReconciliationSuggestion {
  payable: AccountPayableWithOverdue;
  dateDiffDays: number;
  score: number;
  confidence: 'high' | 'medium';
}

export interface ReconciliationItem {
  entry: BankStatementEntry;
  status: ReconciliationMatchStatus;
  suggestion: ReconciliationSuggestion | null;
}

const AMOUNT_TOLERANCE = 0.01;
const DATE_WINDOW_DAYS = 3;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildDeterministicExternalKey(
  format: StatementFormat,
  postedAt: string,
  amount: number,
  description: string,
  occurrenceIndex: number
): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const normDesc = normalizeText(description);
  const hash = stableHash(`${postedAt}|${cents}|${normDesc}|${occurrenceIndex}`);
  return `${format}-${postedAt}-${cents}-${occurrenceIndex}-${hash}`;
}

export function parseLocalizedAmount(raw: string): number {
  let cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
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

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return Number.NaN;
  return negative ? -parsed : parsed;
}

function parseDateToIso(raw: string): string | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return null;

  // YYYYMMDD... (OFX)
  const ofxMatch = trimmed.match(/^(\d{4})(\d{2})(\d{2})/);
  if (ofxMatch) {
    const [, y, m, d] = ofxMatch;
    return `${y}-${m}-${d}`;
  }

  // YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m}-${d}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const brMatch = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (brMatch) {
    const [, d, m, y] = brMatch;
    return `${y}-${m}-${d}`;
  }

  return null;
}

function extractOfxTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
  const match = block.match(regex);
  return match ? match[1].trim() : '';
}

export function parseOfxStatement(content: string): ParsedBankStatementResult {
  const blocks = content.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi) ?? [];
  const entries: BankStatementEntry[] = [];
  const occurrenceCounter = new Map<string, number>();
  let ignoredCreditsCount = 0;
  let skippedInvalidCount = 0;

  for (const block of blocks) {
    const rawDate = extractOfxTag(block, 'DTPOSTED');
    const rawAmount = extractOfxTag(block, 'TRNAMT');
    const trnType = extractOfxTag(block, 'TRNTYPE').toUpperCase();
    const fitid = extractOfxTag(block, 'FITID');
    const memo = extractOfxTag(block, 'MEMO') || extractOfxTag(block, 'NAME') || 'Lançamento bancário';

    const postedAt = parseDateToIso(rawDate);
    const amount = parseLocalizedAmount(rawAmount);

    if (!postedAt || !Number.isFinite(amount) || amount === 0) {
      skippedInvalidCount++;
      continue;
    }

    const isDebit = amount < 0 || trnType === 'DEBIT' || trnType === 'PAYMENT' || trnType === 'FEE';
    if (!isDebit || amount > 0) {
      ignoredCreditsCount++;
      continue;
    }

    const absAmount = Math.round(Math.abs(amount) * 100) / 100;
    const baseSig = `${postedAt}|${Math.round(absAmount * 100)}|${normalizeText(memo)}`;
    const idx = occurrenceCounter.get(baseSig) ?? 0;
    occurrenceCounter.set(baseSig, idx + 1);

    const externalKey = fitid
      ? `ofx:${fitid}`
      : buildDeterministicExternalKey('ofx', postedAt, absAmount, memo, idx);

    entries.push({
      externalKey,
      sourceFormat: 'ofx',
      postedAt,
      amount: absAmount,
      description: memo,
    });
  }

  return { format: 'ofx', entries, ignoredCreditsCount, skippedInvalidCount };
}

function splitCsvLine(line: string, delimiter: string): string[] {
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

export function parseCsvStatement(content: string): ParsedBankStatementResult {
  const cleanContent = content.replace(/^\uFEFF/, '');
  const lines = cleanContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { format: 'csv', entries: [], ignoredCreditsCount: 0, skippedInvalidCount: 0 };
  }

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const headers = splitCsvLine(headerLine, delimiter).map((h) => normalizeText(h));

  const dateIdx = headers.findIndex((h) => h.includes('data') || h.includes('date') || h === 'dt');
  const descIdx = headers.findIndex(
    (h) =>
      h.includes('descri') ||
      h.includes('histor') ||
      h.includes('memo') ||
      h.includes('lancamento') ||
      h.includes('estabelecimento') ||
      h.includes('title')
  );
  const amountIdx = headers.findIndex(
    (h) => h.includes('valor') || h.includes('amount') || h.includes('quantia')
  );
  const debitIdx = headers.findIndex((h) => h.includes('debito') || h.includes('saida'));
  const typeIdx = headers.findIndex((h) => h === 'tipo' || h === 'type' || h === 'd c');

  const resolvedDateIdx = dateIdx >= 0 ? dateIdx : 0;
  const resolvedDescIdx = descIdx >= 0 ? descIdx : 1;
  const resolvedAmountIdx = amountIdx >= 0 ? amountIdx : debitIdx >= 0 ? debitIdx : 2;

  const entries: BankStatementEntry[] = [];
  const occurrenceCounter = new Map<string, number>();
  let ignoredCreditsCount = 0;
  let skippedInvalidCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length <= Math.max(resolvedDateIdx, resolvedAmountIdx)) {
      skippedInvalidCount++;
      continue;
    }

    const postedAt = parseDateToIso(cols[resolvedDateIdx] ?? '');
    const description = (cols[resolvedDescIdx] ?? '').replace(/^["']|["']$/g, '').trim() || 'Lançamento CSV';
    let amount = parseLocalizedAmount(cols[resolvedAmountIdx] ?? '');

    if ((!Number.isFinite(amount) || amount === 0) && debitIdx >= 0 && debitIdx !== resolvedAmountIdx) {
      const debitVal = parseLocalizedAmount(cols[debitIdx] ?? '');
      if (Number.isFinite(debitVal) && debitVal !== 0) {
        amount = -Math.abs(debitVal);
      }
    }

    if (!postedAt || !Number.isFinite(amount) || amount === 0) {
      skippedInvalidCount++;
      continue;
    }

    const typeFlag = typeIdx >= 0 ? normalizeText(cols[typeIdx] ?? '') : '';
    const isDebitByFlag = typeFlag === 'd' || typeFlag.includes('debito') || typeFlag.includes('saida');
    const isCreditByFlag = typeFlag === 'c' || typeFlag.includes('credito') || typeFlag.includes('entrada');

    if (isCreditByFlag || (!isDebitByFlag && amount > 0 && debitIdx !== resolvedAmountIdx)) {
      ignoredCreditsCount++;
      continue;
    }

    const absAmount = Math.round(Math.abs(amount) * 100) / 100;
    const baseSig = `${postedAt}|${Math.round(absAmount * 100)}|${normalizeText(description)}`;
    const idx = occurrenceCounter.get(baseSig) ?? 0;
    occurrenceCounter.set(baseSig, idx + 1);

    entries.push({
      externalKey: buildDeterministicExternalKey('csv', postedAt, absAmount, description, idx),
      sourceFormat: 'csv',
      postedAt,
      amount: absAmount,
      description,
    });
  }

  return { format: 'csv', entries, ignoredCreditsCount, skippedInvalidCount };
}

export function parseBankStatementFile(
  filename: string,
  content: string
): ParsedBankStatementResult {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith('.ofx') || content.includes('<OFX>') || content.includes('<STMTTRN>')) {
    return parseOfxStatement(content);
  }
  return parseCsvStatement(content);
}

function daysBetweenIso(dateA: string, dateB: string): number {
  const a = new Date(`${dateA.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${dateB.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round(Math.abs(a - b) / (1000 * 60 * 60 * 24));
}

function tokenSimilarity(textA: string, textB: string): number {
  const tokensA = new Set(normalizeText(textA).split(' ').filter((t) => t.length >= 3));
  const tokensB = new Set(normalizeText(textB).split(' ').filter((t) => t.length >= 3));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  return intersection / Math.max(tokensA.size, tokensB.size);
}

export function matchBankEntriesToPayables(
  entries: BankStatementEntry[],
  pendingPayables: AccountPayableWithOverdue[],
  alreadyReconciledKeys: Set<string> = new Set()
): ReconciliationItem[] {
  const availablePayables = pendingPayables.filter((ap) => ap.status === 'pending');
  const claimedPayableIds = new Set<string>();

  return entries.map((entry) => {
    if (alreadyReconciledKeys.has(entry.externalKey)) {
      return { entry, status: 'already_reconciled', suggestion: null };
    }

    const candidates = availablePayables
      .filter((ap) => !claimedPayableIds.has(ap.id))
      .map((ap) => {
        const amountDiff = Math.abs(ap.amount - entry.amount);
        const dateDiffDays = daysBetweenIso(entry.postedAt, ap.due_date);
        return { payable: ap, amountDiff, dateDiffDays };
      })
      .filter((c) => c.amountDiff <= AMOUNT_TOLERANCE && c.dateDiffDays <= DATE_WINDOW_DAYS);

    if (candidates.length === 0) {
      return { entry, status: 'unmatched', suggestion: null };
    }

    const scored = candidates
      .map((c) => {
        const dateScore = (DATE_WINDOW_DAYS - c.dateDiffDays) * 10;
        const textScore = tokenSimilarity(entry.description, c.payable.name) * 20;
        return {
          payable: c.payable,
          dateDiffDays: c.dateDiffDays,
          score: dateScore + textScore,
        };
      })
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    claimedPayableIds.add(best.payable.id);

    const confidence: 'high' | 'medium' =
      best.dateDiffDays <= 1 || (candidates.length === 1 && best.dateDiffDays <= 3)
        ? 'high'
        : 'medium';

    return {
      entry,
      status: 'suggested',
      suggestion: {
        payable: best.payable,
        dateDiffDays: best.dateDiffDays,
        score: best.score,
        confidence,
      },
    };
  });
}

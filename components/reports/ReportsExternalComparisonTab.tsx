import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  AllocatedComandaItemDetail,
  AppointmentReportRow,
} from '../../src/modules/reports/reportsDataService';
import {
  applyExternalColumnMapping,
  buildComparisonCsv,
  compareSystemVsExternal,
  parseExternalRawTable,
  toBrtDateKey,
  type ExternalColumnMapping,
  type SystemComparisonRecord,
} from '../../domain/reports/externalComparison';

export interface ReportsExternalComparisonTabProps {
  allocatedItems: AllocatedComandaItemDetail[];
  appointments: AppointmentReportRow[];
  availableBarbers: Array<{ id: string; name: string }>;
  selectedBarberId: string;
  onSelectBarberId: (id: string) => void;
  dateFrom: string;
  dateTo: string;
  periodLabel: string;
  tenantName: string;
  onChangeDateRange: (newFrom: string, newTo: string) => void;
  loading: boolean;
}

type AuditBlockTab = 'divergences' | 'missing' | 'matched';

const formatBRL = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatDateBR = (isoDate: string) => {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
};

const formatLocalYMD = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const ReportsExternalComparisonTab: React.FC<ReportsExternalComparisonTabProps> = ({
  allocatedItems,
  appointments,
  availableBarbers,
  selectedBarberId,
  onSelectBarberId,
  dateFrom,
  dateTo,
  periodLabel,
  tenantName,
  onChangeDateRange,
  loading,
}) => {
  const [rawInput, setRawInput] = useState('');
  const [uploadedFilename, setUploadedFilename] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ExternalColumnMapping>({
    dateCol: null,
    clientCol: null,
    serviceCol: null,
    amountCol: null,
    barberCol: null,
  });
  const [activeBlock, setActiveBlock] = useState<AuditBlockTab>('divergences');

  const referenceYear = useMemo(() => {
    const parsedYear = Number(dateFrom.slice(0, 4));
    return Number.isFinite(parsedYear) && parsedYear >= 2000
      ? parsedYear
      : new Date().getFullYear();
  }, [dateFrom]);

  const selectedBarberName = useMemo(() => {
    if (selectedBarberId === 'all') return 'Todos os profissionais';
    return (
      availableBarbers.find((b) => b.id === selectedBarberId)?.name ||
      'Profissional selecionado'
    );
  }, [availableBarbers, selectedBarberId]);

  // Official SMG source of truth: exact same allocatedItems used by Extrato de Comissões
  const systemRecords: SystemComparisonRecord[] = useMemo(() => {
    return allocatedItems
      .filter((item) => selectedBarberId === 'all' || item.barber_id === selectedBarberId)
      .map((item) => ({
        id: item.id,
        date: toBrtDateKey(item.closedAt),
        clientName: item.clientName || 'Cliente Balcão',
        serviceName: item.item_name || 'Item',
        barberId: item.barber_id,
        barberName: item.barber_name || 'Sem profissional',
        amount: Number(item.applied_amount || 0),
        commissionAmount: Number(item.commission_amount || 0),
        comandaShortId: item.comandaShortId,
        paymentMethodLabel: item.paymentMethodLabel,
        isClubCredit: item.isClubCredit,
      }));
  }, [allocatedItems, selectedBarberId]);

  const openAppointmentsCount = useMemo(() => {
    return appointments.filter((appt) => {
      if (appt.statusCategory !== 'scheduled') return false;
      if (selectedBarberId === 'all') return true;
      return appt.staffId === selectedBarberId;
    }).length;
  }, [appointments, selectedBarberId]);

  const rawTable = useMemo(
    () => parseExternalRawTable(rawInput, referenceYear),
    [rawInput, referenceYear]
  );

  // Sync suggested column mapping whenever a new table/input structure is detected
  useEffect(() => {
    setMapping(rawTable.suggestedMapping);
  }, [rawTable]);

  const parsedExternal = useMemo(
    () => applyExternalColumnMapping(rawTable, mapping, referenceYear),
    [rawTable, mapping, referenceYear]
  );

  const comparison = useMemo(
    () => compareSystemVsExternal(systemRecords, parsedExternal.records),
    [systemRecords, parsedExternal.records]
  );

  // Choose most relevant audit block automatically when external records change
  useEffect(() => {
    if (parsedExternal.records.length === 0) return;
    if (comparison.summary.valueDivergenceCount > 0) {
      setActiveBlock('divergences');
    } else if (
      comparison.summary.onlyInSmgCount > 0 ||
      comparison.summary.onlyInExternalCount > 0
    ) {
      setActiveBlock('missing');
    } else {
      setActiveBlock('matched');
    }
  }, [
    parsedExternal.records.length,
    comparison.summary.valueDivergenceCount,
    comparison.summary.onlyInSmgCount,
    comparison.summary.onlyInExternalCount,
  ]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setUploadedFilename(file.name);
    setRawInput(text);
    e.target.value = '';
  };

  const handleClear = () => {
    setRawInput('');
    setUploadedFilename(null);
  };

  const handleExportCsv = () => {
    const csv = buildComparisonCsv(comparison, {
      barberName: selectedBarberName,
      periodLabel,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeBarber = selectedBarberName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.href = url;
    link.download = `conferencia-smg-externo-${safeBarber || 'geral'}-${dateFrom}_a_${dateTo}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const applyQuickPeriod = (preset: 'this_week' | 'last_week' | 'this_month' | 'last_month') => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sun
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    if (preset === 'this_week') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      onChangeDateRange(formatLocalYMD(start), formatLocalYMD(end));
      return;
    }
    if (preset === 'last_week') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday - 7);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      onChangeDateRange(formatLocalYMD(start), formatLocalYMD(end));
      return;
    }
    if (preset === 'this_month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      onChangeDateRange(formatLocalYMD(start), formatLocalYMD(end));
      return;
    }
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    onChangeDateRange(formatLocalYMD(start), formatLocalYMD(end));
  };

  const hasExternalInput = rawInput.trim().length > 0;
  const missingTotalCount =
    comparison.summary.onlyInSmgCount + comparison.summary.onlyInExternalCount;

  const previewRows = rawTable.rows.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Print-only Header */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-lg font-bold text-slate-900">
          {tenantName} — Conferência de Relatórios (SMG × Externo)
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Profissional: <strong>{selectedBarberName}</strong> · Período:{' '}
          <strong>{periodLabel}</strong> · Modo somente leitura (data de fechamento/pagamento BRT)
        </p>
      </div>

      {/* Passo 1 — Filtros do SMG */}
      <div className="bg-card border border-line rounded-2xl p-5 space-y-4 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary-dark dark:text-primary-light">
              Passo 1 · Base Oficial do SMG (Somente Leitura)
            </span>
            <h2 className="text-base font-bold text-ink mt-0.5">
              Profissional &amp; Período da Conferência
            </h2>
            <p className="text-xs text-ink-soft mt-0.5">
              Data-base SMG: <strong>data de fechamento/pagamento da comanda</strong> (fuso{' '}
              <code>America/Sao_Paulo</code>) — exatamente a mesma fonte do Extrato de Comissões.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'this_week', label: 'Esta semana' },
              { id: 'last_week', label: 'Semana passada' },
              { id: 'this_month', label: 'Mês atual' },
              { id: 'last_month', label: 'Mês anterior' },
            ] as const).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyQuickPeriod(preset.id)}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-cream dark:bg-white/5 border border-line text-ink-soft hover:text-ink hover:border-primary/40 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label
              htmlFor="comparison-barber-select"
              className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1.5"
            >
              Profissional
            </label>
            <select
              id="comparison-barber-select"
              value={selectedBarberId}
              onChange={(e) => onSelectBarberId(e.target.value)}
              className="w-full bg-cream dark:bg-background-dark border border-line rounded-xl px-3 py-2.5 text-sm font-medium text-ink outline-none focus:border-primary"
            >
              <option value="all">Todos os profissionais ({availableBarbers.length})</option>
              {availableBarbers.map((barber) => (
                <option key={barber.id} value={barber.id}>
                  {barber.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-7 flex flex-wrap items-center gap-3 text-xs text-ink-soft bg-cream/60 dark:bg-white/[0.03] border border-line rounded-xl px-3.5 py-2.5">
            <span>
              Itens liquidados no SMG: <strong className="text-ink">{systemRecords.length}</strong>
            </span>
            <span>·</span>
            <span>
              Bruto SMG:{' '}
              <strong className="text-ink">{formatBRL(comparison.summary.systemTotal)}</strong>
            </span>
            <span>·</span>
            <span>
              Comissão SMG:{' '}
              <strong className="text-primary-dark dark:text-primary-light">
                {formatBRL(comparison.summary.systemCommissionTotal)}
              </strong>
            </span>
          </div>
        </div>

        {openAppointmentsCount > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Existem <strong>{openAppointmentsCount} agendamento(s) em aberto/agendado(s)</strong>{' '}
              neste período que ainda não viraram comanda paga. Eles não entram no total liquidado do
              SMG até o fechamento no Checkout.
            </span>
          </div>
        )}
      </div>

      {/* Passo 2 — Entrada do Controle Externo */}
      <div className="bg-card border border-line rounded-2xl p-5 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary-dark dark:text-primary-light">
              Passo 2 · Controle Externo (Planilha ou Lista do Barbeiro)
            </span>
            <h2 className="text-base font-bold text-ink mt-0.5">
              Importar CSV/TSV ou Colar Tabela / WhatsApp
            </h2>
          </div>

          {hasExternalInput && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-soft hover:text-ink bg-cream dark:bg-white/5 border border-line transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar / Nova Conferência
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Upload Box */}
          <div className="lg:col-span-4 flex flex-col justify-between p-4 rounded-xl border border-dashed border-line bg-cream/50 dark:bg-white/[0.02]">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                Subir arquivo (.CSV / .TSV)
              </div>
              <p className="text-xs text-ink-soft">
                Exporte a planilha do Excel ou Google Sheets em <strong>.csv</strong> ou{' '}
                <strong>.tsv</strong> e selecione abaixo.
              </p>
              {uploadedFilename && (
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Arquivo carregado: {uploadedFilename}
                </p>
              )}
            </div>

            <label className="mt-4 cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-primary text-night hover:bg-primary/90 transition-colors">
              <Upload className="w-4 h-4" />
              Selecionar Arquivo
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Paste Box */}
          <div className="lg:col-span-8 space-y-2">
            <label
              htmlFor="external-comparison-textarea"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-ink"
            >
              <ClipboardPaste className="w-4 h-4 text-primary" />
              Ou cole direto do Excel, Google Sheets ou WhatsApp (Ctrl+V)
            </label>
            <textarea
              id="external-comparison-textarea"
              rows={5}
              value={rawInput}
              onChange={(e) => {
                setUploadedFilename(null);
                setRawInput(e.target.value);
              }}
              placeholder={
                'Exemplos aceitos:\n15/11 - João Silva - Corte - 45,00\n15/11/2026;Carlos Souza;Barba;35,00\nOu selecione as células no Excel/Sheets e dê Ctrl+V aqui.'
              }
              className="w-full bg-cream dark:bg-background-dark border border-line rounded-xl p-3 text-xs font-mono text-ink placeholder:text-ink-soft/60 outline-none focus:border-primary resize-y"
            />
          </div>
        </div>

        {/* Column Mapping & 3-row Preview */}
        {rawTable.headers.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-line">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">
                Mapeamento rápido de colunas (auto-detectado)
              </p>
              <span className="text-[11px] text-ink-soft">
                {parsedExternal.records.length} linha(s) válida(s)
                {parsedExternal.invalidRows.length > 0 &&
                  ` · ${parsedExternal.invalidRows.length} ignorada(s)`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([
                { key: 'dateCol', label: 'Coluna de Data *' },
                { key: 'amountCol', label: 'Coluna de Valor *' },
                { key: 'clientCol', label: 'Cliente / Descrição' },
                { key: 'serviceCol', label: 'Serviço' },
              ] as const).map((field) => (
                <div key={field.key}>
                  <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                    {field.label}
                  </label>
                  <select
                    value={mapping[field.key] ?? ''}
                    onChange={(e) => {
                      const val = e.target.value === '' ? null : Number(e.target.value);
                      setMapping((prev) => ({ ...prev, [field.key]: val }));
                    }}
                    className="w-full bg-cream dark:bg-background-dark border border-line rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
                  >
                    <option value="">Não usar</option>
                    {rawTable.headers.map((header, idx) => (
                      <option key={`${field.key}-${idx}`} value={idx}>
                        {header}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {/* Preview of first 3 lines */}
            {previewRows.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream/80 dark:bg-white/5 text-[10px] uppercase text-ink-soft">
                    <tr>
                      {rawTable.headers.map((h, i) => (
                        <th key={`prev-h-${i}`} className="px-3 py-2 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {previewRows.map((row, rIdx) => (
                      <tr key={`prev-r-${rIdx}`}>
                        {rawTable.headers.map((_, cIdx) => (
                          <td key={`prev-c-${rIdx}-${cIdx}`} className="px-3 py-1.5 text-ink-soft">
                            {row[cIdx] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Friendly Warning for Unparseable Lines */}
        {parsedExternal.invalidRows.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 space-y-1.5"
          >
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {parsedExternal.invalidRows.length} linha(s) não puderam ser interpretadas e foram
              ignoradas:
            </div>
            <ul className="list-disc pl-5 space-y-0.5 max-h-28 overflow-y-auto">
              {parsedExternal.invalidRows.slice(0, 8).map((inv) => (
                <li key={`inv-${inv.rowIndex}`}>
                  <strong>Linha {inv.rowIndex}:</strong> {inv.reason} —{' '}
                  <span className="font-mono opacity-80">{inv.rawLine}</span>
                </li>
              ))}
              {parsedExternal.invalidRows.length > 8 && (
                <li>... e mais {parsedExternal.invalidRows.length - 8} linha(s).</li>
              )}
            </ul>
          </div>
        )}
      </div>

      {/* Passo 3 — Resultado da Conferência */}
      {loading ? (
        <div className="bg-card border border-line rounded-2xl p-8 text-center text-sm text-ink-soft">
          Carregando registros oficiais do SMG...
        </div>
      ) : !hasExternalInput ? (
        <div className="bg-card border border-dashed border-line rounded-2xl p-10 text-center space-y-2 print:hidden">
          <FileSpreadsheet className="w-8 h-8 text-ink-soft/60 mx-auto" />
          <h3 className="text-sm font-bold text-ink">
            Pronto para auditar {systemRecords.length} registro(s) do SMG
          </h3>
          <p className="text-xs text-ink-soft max-w-md mx-auto">
            Suba o arquivo CSV/TSV ou cole a tabela/lista do barbeiro no Passo 2 para cruzar
            automaticamente o que confere, o que diverge de valor e o que está ausente.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Result Action Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary-dark dark:text-primary-light">
                Passo 3 · Resultado da Auditoria
              </span>
              <h2 className="text-base font-bold text-ink">
                Comparativo SMG × Controle Externo ({selectedBarberName})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-primary text-night hover:bg-primary/90 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-card border border-line text-ink hover:border-primary/40 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir Resumo
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-card border border-line rounded-xl p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                Total SMG (Oficial)
              </p>
              <p className="text-xl font-black text-ink mt-1">
                {formatBRL(comparison.summary.systemTotal)}
              </p>
              <p className="text-[11px] text-ink-soft mt-1">
                {comparison.summary.systemCount} item(ns) · Comissão:{' '}
                <strong className="text-primary-dark dark:text-primary-light">
                  {formatBRL(comparison.summary.systemCommissionTotal)}
                </strong>
              </p>
            </div>

            <div className="bg-card border border-line rounded-xl p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                Total Externo
              </p>
              <p className="text-xl font-black text-ink mt-1">
                {formatBRL(comparison.summary.externalTotal)}
              </p>
              <p className="text-[11px] text-ink-soft mt-1">
                {comparison.summary.externalCount} lançamento(s) válido(s)
              </p>
            </div>

            <div className="bg-card border border-line rounded-xl p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                Diferença (Externo − SMG)
              </p>
              <p
                className={`text-xl font-black mt-1 ${
                  Math.abs(comparison.summary.deltaAmount) <= 0.01
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {comparison.summary.deltaAmount >= 0 ? '+' : ''}
                {formatBRL(comparison.summary.deltaAmount)}
              </p>
              <p className="text-[11px] text-ink-soft mt-1">
                Qtd: {comparison.summary.deltaCount >= 0 ? '+' : ''}
                {comparison.summary.deltaCount} item(ns)
              </p>
            </div>

            <div className="bg-card border border-line rounded-xl p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                Taxa de Conferência
              </p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {comparison.summary.matchRatePct.toLocaleString('pt-BR', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
                %
              </p>
              <p className="text-[11px] text-ink-soft mt-1">
                {comparison.summary.matchedCount} conferido(s) ·{' '}
                {comparison.summary.valueDivergenceCount} divergência(s)
              </p>
            </div>
          </div>

          {/* 3 Audit Block Tabs */}
          <div className="bg-card border border-line rounded-2xl overflow-hidden">
            <div className="flex flex-wrap gap-1 p-2 border-b border-line bg-cream/60 dark:bg-white/[0.02] print:hidden">
              <button
                type="button"
                onClick={() => setActiveBlock('divergences')}
                className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  activeBlock === 'divergences'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Divergências de Valor ({comparison.summary.valueDivergenceCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveBlock('missing')}
                className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  activeBlock === 'missing'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                <XCircle className="w-3.5 h-3.5" />
                Ausentes ({missingTotalCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveBlock('matched')}
                className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  activeBlock === 'matched'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Conferidos ({comparison.summary.matchedCount})
              </button>
            </div>

            {/* Block 1: Divergências de Valor */}
            {(activeBlock === 'divergences' || typeof window === 'undefined') && (
              <div className="p-4">
                {comparison.valueDivergences.length === 0 ? (
                  <p className="text-xs text-ink-soft text-center py-6">
                    Nenhuma divergência de valor encontrada entre SMG e controle externo.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase text-ink-soft border-b border-line">
                        <tr>
                          <th className="py-2 pr-3">Data</th>
                          <th className="py-2 pr-3">Registro SMG</th>
                          <th className="py-2 pr-3">Registro Externo</th>
                          <th className="py-2 pr-3 text-right">Valor SMG</th>
                          <th className="py-2 pr-3 text-right">Valor Externo</th>
                          <th className="py-2 text-right">Diferença</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {comparison.valueDivergences.map((row) => (
                          <tr key={row.id}>
                            <td className="py-2.5 pr-3 whitespace-nowrap font-medium">
                              {formatDateBR(row.date)}
                            </td>
                            <td className="py-2.5 pr-3">
                              <p className="font-bold text-ink">{row.systemItem?.clientName}</p>
                              <p className="text-[11px] text-ink-soft">
                                {row.systemItem?.serviceName}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3">
                              <p className="font-bold text-ink">
                                {row.externalItem?.clientName || '—'}
                              </p>
                              <p className="text-[11px] text-ink-soft">
                                {row.externalItem?.serviceName || row.externalItem?.rawLine}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3 text-right font-semibold whitespace-nowrap">
                              {formatBRL(row.systemAmount)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-semibold whitespace-nowrap">
                              {formatBRL(row.externalAmount)}
                            </td>
                            <td className="py-2.5 text-right font-black whitespace-nowrap text-amber-600 dark:text-amber-400">
                              {row.deltaAmount >= 0 ? '+' : ''}
                              {formatBRL(row.deltaAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Block 2: Ausentes (Só no SMG vs Só no Externo) */}
            {activeBlock === 'missing' && (
              <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-line p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                      Só no SMG ({comparison.onlyInSmg.length})
                    </h4>
                    <span className="text-xs font-bold text-ink">
                      {formatBRL(
                        comparison.onlyInSmg.reduce((sum, r) => sum + r.systemAmount, 0)
                      )}
                    </span>
                  </div>
                  {comparison.onlyInSmg.length === 0 ? (
                    <p className="text-xs text-ink-soft py-4 text-center">
                      Todos os itens do SMG apareceram no controle externo.
                    </p>
                  ) : (
                    <div className="divide-y divide-line max-h-80 overflow-y-auto">
                      {comparison.onlyInSmg.map((row) => (
                        <div
                          key={row.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-ink truncate">
                              {row.systemItem?.clientName} · {row.systemItem?.serviceName}
                            </p>
                            <p className="text-[11px] text-ink-soft">
                              {formatDateBR(row.date)} · {row.systemItem?.barberName} · Comissão{' '}
                              {formatBRL(row.systemCommission)}
                            </p>
                          </div>
                          <span className="font-bold text-ink whitespace-nowrap">
                            {formatBRL(row.systemAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-line p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Só no Controle Externo ({comparison.onlyInExternal.length})
                    </h4>
                    <span className="text-xs font-bold text-ink">
                      {formatBRL(
                        comparison.onlyInExternal.reduce((sum, r) => sum + r.externalAmount, 0)
                      )}
                    </span>
                  </div>
                  {comparison.onlyInExternal.length === 0 ? (
                    <p className="text-xs text-ink-soft py-4 text-center">
                      Nenhuma linha sobrando no controle externo.
                    </p>
                  ) : (
                    <div className="divide-y divide-line max-h-80 overflow-y-auto">
                      {comparison.onlyInExternal.map((row) => (
                        <div
                          key={row.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-ink truncate">
                              {row.externalItem?.clientName || 'Sem cliente'}
                              {row.externalItem?.serviceName
                                ? ` · ${row.externalItem.serviceName}`
                                : ''}
                            </p>
                            <p className="text-[11px] text-ink-soft truncate">
                              {formatDateBR(row.date)} · Linha {row.externalItem?.rowIndex}
                            </p>
                          </div>
                          <span className="font-bold text-ink whitespace-nowrap">
                            {formatBRL(row.externalAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Block 3: Conferidos */}
            {activeBlock === 'matched' && (
              <div className="p-4">
                {comparison.matched.length === 0 ? (
                  <p className="text-xs text-ink-soft text-center py-6">
                    Nenhum item conferido com data e valor exatos.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase text-ink-soft border-b border-line">
                        <tr>
                          <th className="py-2 pr-3">Data</th>
                          <th className="py-2 pr-3">SMG</th>
                          <th className="py-2 pr-3">Externo</th>
                          <th className="py-2 pr-3 text-right">Valor</th>
                          <th className="py-2 text-right">Comissão SMG</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {comparison.matched.map((row) => (
                          <tr key={row.id}>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              {formatDateBR(row.date)}
                            </td>
                            <td className="py-2 pr-3">
                              <span className="font-bold text-ink">
                                {row.systemItem?.clientName}
                              </span>{' '}
                              <span className="text-ink-soft">· {row.systemItem?.serviceName}</span>
                            </td>
                            <td className="py-2 pr-3 text-ink-soft">
                              {row.externalItem?.clientName || row.externalItem?.rawLine}
                            </td>
                            <td className="py-2 pr-3 text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              {formatBRL(row.systemAmount)}
                            </td>
                            <td className="py-2 text-right font-semibold whitespace-nowrap">
                              {formatBRL(row.systemCommission)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

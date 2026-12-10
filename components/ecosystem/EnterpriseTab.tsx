import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  FileDown,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Lock,
  ExternalLink,
  Eye,
  Plus,
} from 'lucide-react';
import { enterpriseService } from '../../services/enterpriseService';
import type {
  AuditCategory,
  AuditSeverity,
  EnterpriseAuditLog,
  EnterpriseDataExport,
  ExportType,
} from '../../src/types/enterprise';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import StatusBadge from '../ui/StatusBadge';

interface EnterpriseTabProps {
  tenantId: string;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const CATEGORY_LABELS: Record<AuditCategory, string> = {
  security: 'Segurança',
  financial: 'Financeiro',
  compliance_lgpd: 'Compliance LGPD',
  operational: 'Operacional',
  system: 'Sistema',
};

const SEVERITY_CONFIG: Record<AuditSeverity, { status: string; label: string }> = {
  info: { status: 'scheduled', label: 'Info' },
  warning: { status: 'pending', label: 'Alerta' },
  critical: { status: 'failed', label: 'Crítico' },
};

const EXPORT_TYPE_OPTIONS: Array<{ value: ExportType; label: string; description: string }> = [
  {
    value: 'customers_lgpd',
    label: 'Portabilidade de Clientes (LGPD Art. 18)',
    description: 'Cadastro de clientes, contatos e históricos de consentimento.',
  },
  {
    value: 'financial_ledger',
    label: 'Livro-Razão Financeiro',
    description: 'Movimentações financeiras, fechamentos e conciliações do tenant.',
  },
  {
    value: 'appointments_history',
    label: 'Histórico de Agendamentos',
    description: 'Registro completo de atendimentos, profissionais e status.',
  },
  {
    value: 'full_backup',
    label: 'Backup Corporativo Completo',
    description: 'Pacote consolidado de portabilidade integral dos dados da unidade.',
  },
];

const EXPORT_STATUS_CONFIG: Record<string, { status: string; label: string }> = {
  pending: { status: 'pending', label: 'Na fila' },
  processing: { status: 'in_progress', label: 'Processando' },
  completed: { status: 'completed', label: 'Disponível' },
  failed: { status: 'failed', label: 'Falhou' },
  expired: { status: 'closed', label: 'Expirado' },
};

const formatDateTimePtBr = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed);
};

const EnterpriseTab: React.FC<EnterpriseTabProps> = ({ tenantId, onNotify }) => {
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [loadingExports, setLoadingExports] = useState(true);
  const [auditLogs, setAuditLogs] = useState<EnterpriseAuditLog[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [exportsList, setExportsList] = useState<EnterpriseDataExport[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AuditCategory | ''>('');
  const [severity, setSeverity] = useState<AuditSeverity | ''>('');

  // Modals
  const [selectedLog, setSelectedLog] = useState<EnterpriseAuditLog | null>(null);
  const [showRequestExportModal, setShowRequestExportModal] = useState(false);
  const [exportType, setExportType] = useState<ExportType>('customers_lgpd');
  const [expiresDays, setExpiresDays] = useState(7);
  const [requestingExport, setRequestingExport] = useState(false);

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const result = await enterpriseService.listAuditLogs(
        tenantId,
        {
          category: category || undefined,
          severity: severity || undefined,
          search: search.trim() || undefined,
        },
        page,
        20,
      );
      setAuditLogs(result.data);
      setTotalLogs(result.total);
      setTotalPages(result.totalPages);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar trilho de auditoria.';
      onNotify(message, 'error');
    } finally {
      setLoadingLogs(false);
    }
  }, [tenantId, category, severity, search, page, onNotify]);

  const loadExports = useCallback(async () => {
    setLoadingExports(true);
    try {
      const list = await enterpriseService.listDataExports(tenantId);
      setExportsList(list);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar exportações LGPD.';
      onNotify(message, 'error');
    } finally {
      setLoadingExports(false);
    }
  }, [tenantId, onNotify]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  useEffect(() => {
    loadExports();
  }, [loadExports]);

  const handleRequestExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestingExport(true);
    try {
      await enterpriseService.requestDataExport({
        tenant_id: tenantId,
        export_type: exportType,
        expires_days: expiresDays,
      });
      onNotify('Solicitação de exportação registrada com auto-auditoria LGPD.', 'success');
      setShowRequestExportModal(false);
      await Promise.all([loadExports(), loadAuditLogs()]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao solicitar exportação de dados.';
      onNotify(message, 'error');
    } finally {
      setRequestingExport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Immutability notice */}
      <div className="rounded-2xl border border-primary/30 bg-gold-pale px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Lock className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-ink">Trilho Forense Imutável (Append-Only)</p>
            <p className="text-xs text-ink-soft">
              Os registros em <code className="font-mono">enterprise_audit_logs</code> não permitem alteração ou exclusão e seguem o padrão de conformidade LGPD Art. 18 (ADR-043).
            </p>
          </div>
        </div>
        <Button type="button" size="sm" onClick={() => setShowRequestExportModal(true)}>
          <Plus className="h-4 w-4" />
          Solicitar Exportação LGPD
        </Button>
      </div>

      {/* Section 1: Audit Logs */}
      <section className="rounded-2xl border border-line bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-ink">Auditoria Corporativa</h2>
                <p className="text-xs text-ink-soft">
                  {totalLogs} {totalLogs === 1 ? 'evento registrado' : 'eventos registrados'} para esta unidade.
                </p>
              </div>
            </div>

            <Button type="button" variant="secondary" size="sm" onClick={loadAuditLogs} disabled={loadingLogs}>
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="h-4 w-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar por ação, recurso ou e-mail do ator..."
                aria-label="Buscar eventos de auditoria"
                className="w-full rounded-xl border border-line bg-cream pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <select
              aria-label="Filtrar por categoria de auditoria"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as AuditCategory | '');
                setPage(1);
              }}
              className="rounded-xl border border-line bg-cream px-3 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="">Todas as categorias</option>
              {(Object.keys(CATEGORY_LABELS) as AuditCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por severidade"
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value as AuditSeverity | '');
                setPage(1);
              }}
              className="rounded-xl border border-line bg-cream px-3 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="">Todas as severidades</option>
              <option value="info">Info</option>
              <option value="warning">Alerta</option>
              <option value="critical">Crítico</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-line">
          {loadingLogs ? (
            <div className="p-8 text-center text-sm text-ink-soft">Carregando eventos forenses...</div>
          ) : auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-soft">
              Nenhum evento de auditoria encontrado para os filtros selecionados.
            </div>
          ) : (
            auditLogs.map((log) => {
              const sev = SEVERITY_CONFIG[log.severity] || SEVERITY_CONFIG.info;
              return (
                <div key={log.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={sev.status} customLabel={sev.label} size="sm" />
                      <span className="rounded-md bg-cream border border-line px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                        {CATEGORY_LABELS[log.category] || log.category}
                      </span>
                      <code className="text-xs font-bold font-mono text-ink">{log.action}</code>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-soft">
                      <span>Ator: {log.actor_email || 'Sistema'}</span>
                      <span>Recurso: {log.resource_type}{log.resource_id ? ` (${log.resource_id.slice(0, 8)}…)` : ''}</span>
                      {log.ip_address && <span>IP: {log.ip_address}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] text-ink-soft">{formatDateTimePtBr(log.created_at)}</span>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setSelectedLog(log)}>
                      <Eye className="h-3.5 w-3.5" />
                      Inspecionar
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-line bg-cream flex items-center justify-between text-xs text-ink-soft">
            <span>
              Página {page} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Próxima
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Data Exports (LGPD) */}
      <section className="rounded-2xl border border-line bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary">
              <FileDown className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Exportações & Portabilidade LGPD</h2>
              <p className="text-xs text-ink-soft">
                Histórico de pacotes solicitados com verificação de integridade SHA-256 e expiração controlada.
              </p>
            </div>
          </div>

          <Button type="button" variant="secondary" size="sm" onClick={loadExports} disabled={loadingExports}>
            <RefreshCw className={`h-3.5 w-3.5 ${loadingExports ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>

        <div className="divide-y divide-line">
          {loadingExports ? (
            <div className="p-8 text-center text-sm text-ink-soft">Carregando solicitações de exportação...</div>
          ) : exportsList.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-soft">
              Nenhuma solicitação de exportação registrada para esta unidade.
            </div>
          ) : (
            exportsList.map((exp) => {
              const statusMeta = EXPORT_STATUS_CONFIG[exp.status] || EXPORT_STATUS_CONFIG.pending;
              const typeMeta = EXPORT_TYPE_OPTIONS.find((opt) => opt.value === exp.export_type);
              return (
                <div key={exp.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={statusMeta.status} customLabel={statusMeta.label} size="sm" />
                      <span className="text-sm font-bold text-ink">{typeMeta?.label || exp.export_type}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-soft">
                      <span>Solicitada em {formatDateTimePtBr(exp.created_at)}</span>
                      <span>Expira em {formatDateTimePtBr(exp.expires_at)}</span>
                      {exp.record_count > 0 && <span>{exp.record_count} registros</span>}
                      {exp.file_checksum_sha256 && (
                        <code className="font-mono">SHA-256: {exp.file_checksum_sha256.slice(0, 12)}…</code>
                      )}
                    </div>
                  </div>

                  {exp.status === 'completed' && exp.file_url && (
                    <a
                      href={exp.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-night hover:bg-primary/90 transition-colors shrink-0"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Baixar Pacote
                    </a>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Modal: Inspect Audit Log */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? `Evento Forense — ${selectedLog.action}` : 'Detalhes do Evento'}
        maxWidth="lg"
      >
        {selectedLog && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-line bg-cream p-3">
              <div>
                <p className="text-ink-soft">Ator</p>
                <p className="font-semibold text-ink">{selectedLog.actor_email || 'Sistema'}</p>
              </div>
              <div>
                <p className="text-ink-soft">Perfil</p>
                <p className="font-semibold text-ink">{selectedLog.actor_role || '—'}</p>
              </div>
              <div>
                <p className="text-ink-soft">Data / Hora</p>
                <p className="font-semibold text-ink">{formatDateTimePtBr(selectedLog.created_at)}</p>
              </div>
              <div>
                <p className="text-ink-soft">IP</p>
                <p className="font-mono font-semibold text-ink">{selectedLog.ip_address || '—'}</p>
              </div>
            </div>
            <div>
              <p className="font-bold text-ink mb-1">Payload Forense (`details`):</p>
              <pre className="rounded-xl border border-line bg-cream p-3 font-mono text-[11px] text-ink overflow-x-auto max-h-64">
                {JSON.stringify(selectedLog.details || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Request LGPD Export */}
      <Modal
        isOpen={showRequestExportModal}
        onClose={() => setShowRequestExportModal(false)}
        title="Solicitar Exportação de Dados (LGPD)"
        maxWidth="md"
        footer={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowRequestExportModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="request-lgpd-export-form" size="sm" isLoading={requestingExport}>
              Registrar Solicitação
            </Button>
          </>
        }
      >
        <form id="request-lgpd-export-form" onSubmit={handleRequestExport} className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-bold text-ink">Tipo de Pacote</p>
            {EXPORT_TYPE_OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  exportType === opt.value
                    ? 'border-primary/50 bg-gold-pale'
                    : 'border-line bg-cream hover:border-primary/30'
                }`}
              >
                <input
                  type="radio"
                  name="exportType"
                  value={opt.value}
                  checked={exportType === opt.value}
                  onChange={() => setExportType(opt.value)}
                  className="mt-0.5 accent-[#D99A2B]"
                />
                <div>
                  <p className="text-xs font-bold text-ink">{opt.label}</p>
                  <p className="text-[11px] text-ink-soft">{opt.description}</p>
                </div>
              </label>
            ))}
          </div>

          <div>
            <label htmlFor="export-expires-days" className="block text-xs font-bold text-ink mb-1.5">
              Retenção do link temporário (dias)
            </label>
            <input
              id="export-expires-days"
              type="number"
              min={1}
              max={30}
              value={expiresDays}
              onChange={(e) => setExpiresDays(Math.max(1, Math.min(30, Number(e.target.value) || 7)))}
              className="w-full rounded-xl border border-line bg-cream px-3.5 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <p className="mt-1 text-[11px] text-ink-soft">
              Padrão LGPD: 7 dias (mínimo 1, máximo 30 dias). A solicitação gera automaticamente um registro de auditoria.
            </p>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default EnterpriseTab;

import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Blocks,
  Search,
  RefreshCw,
  Star,
  Download,
  Trash2,
  SlidersHorizontal,
  MessageSquarePlus,
  CheckCircle2,
} from 'lucide-react';
import { marketplaceService } from '../../services/marketplaceService';
import type {
  ExtensionReview,
  ExtensionWithInstallation,
  MarketplaceExtensionCategory,
} from '../../src/types/marketplace';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import StatusBadge from '../ui/StatusBadge';

interface MarketplaceTabProps {
  tenantId: string;
  userId?: string | null;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const CATEGORY_LABELS: Record<MarketplaceExtensionCategory | 'all', string> = {
  all: 'Todas',
  communication: 'Comunicação',
  hardware: 'Hardware',
  fiscal: 'Fiscal',
  analytics: 'Analytics',
  marketing: 'Marketing',
  other: 'Outros',
};

const formatPrice = (pricingType: string, priceCents: number): string => {
  if (pricingType === 'free' || priceCents <= 0) return 'Grátis';
  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    priceCents / 100,
  );
  return pricingType === 'subscription' ? `${brl}/mês` : brl;
};

const MarketplaceTab: React.FC<MarketplaceTabProps> = ({ tenantId, userId, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [extensions, setExtensions] = useState<ExtensionWithInstallation[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<MarketplaceExtensionCategory | 'all'>('all');
  const [onlyInstalled, setOnlyInstalled] = useState(false);

  // Install / Uninstall
  const [extToInstall, setExtToInstall] = useState<ExtensionWithInstallation | null>(null);
  const [installing, setInstalling] = useState(false);
  const [extToUninstall, setExtToUninstall] = useState<ExtensionWithInstallation | null>(null);
  const [uninstalling, setUninstalling] = useState(false);

  // Settings modal
  const [settingsTarget, setSettingsTarget] = useState<ExtensionWithInstallation | null>(null);
  const [settingsJson, setSettingsJson] = useState('{}');
  const [savingSettings, setSavingSettings] = useState(false);

  // Reviews modal
  const [reviewTarget, setReviewTarget] = useState<ExtensionWithInstallation | null>(null);
  const [reviews, setReviews] = useState<ExtensionReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadExtensions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await marketplaceService.listExtensionsForTenant(tenantId, {
        category: category === 'all' ? undefined : category,
        search: search.trim() || undefined,
      });
      setExtensions(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar catálogo do Marketplace.';
      onNotify(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [tenantId, category, search, onNotify]);

  useEffect(() => {
    loadExtensions();
  }, [loadExtensions]);

  const visibleExtensions = useMemo(() => {
    if (!onlyInstalled) return extensions;
    return extensions.filter((ext) => ext.is_installed);
  }, [extensions, onlyInstalled]);

  const installedCount = useMemo(
    () => extensions.filter((ext) => ext.is_installed).length,
    [extensions],
  );

  const handleConfirmInstall = async () => {
    if (!extToInstall) return;
    setInstalling(true);
    try {
      await marketplaceService.installExtension(tenantId, extToInstall.id, {});
      onNotify(`Extensão "${extToInstall.name}" instalada com sucesso.`, 'success');
      setExtToInstall(null);
      await loadExtensions();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao instalar extensão.';
      onNotify(message, 'error');
    } finally {
      setInstalling(false);
    }
  };

  const handleConfirmUninstall = async () => {
    if (!extToUninstall) return;
    setUninstalling(true);
    try {
      await marketplaceService.uninstallExtension(tenantId, extToUninstall.id);
      onNotify(`Extensão "${extToUninstall.name}" desinstalada.`, 'success');
      setExtToUninstall(null);
      await loadExtensions();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao desinstalar extensão.';
      onNotify(message, 'error');
    } finally {
      setUninstalling(false);
    }
  };

  const openSettingsModal = (ext: ExtensionWithInstallation) => {
    setSettingsTarget(ext);
    setSettingsJson(JSON.stringify(ext.installation?.settings || {}, null, 2));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsTarget) return;

    let parsed: Record<string, unknown>;
    try {
      const candidate = JSON.parse(settingsJson);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        throw new Error('JSON deve ser um objeto chave-valor.');
      }
      parsed = candidate as Record<string, unknown>;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'JSON de configurações inválido.';
      onNotify(`Configuração inválida: ${message}`, 'warning');
      return;
    }

    setSavingSettings(true);
    try {
      await marketplaceService.updateExtensionSettings(tenantId, settingsTarget.id, parsed);
      onNotify(`Configurações de "${settingsTarget.name}" atualizadas.`, 'success');
      setSettingsTarget(null);
      await loadExtensions();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao salvar configurações.';
      onNotify(message, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const openReviewsModal = async (ext: ExtensionWithInstallation) => {
    setReviewTarget(ext);
    setReviewRating(5);
    setReviewComment('');
    setLoadingReviews(true);
    try {
      const list = await marketplaceService.listExtensionReviews(ext.id);
      setReviews(list);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar avaliações.';
      onNotify(message, 'error');
      setReviews([]);
    } finally {
      setLoadingReviews(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !userId) {
      onNotify('Sessão de usuário necessária para enviar avaliação.', 'warning');
      return;
    }
    setSubmittingReview(true);
    try {
      await marketplaceService.submitReview(
        tenantId,
        reviewTarget.id,
        userId,
        reviewRating,
        reviewComment,
      );
      onNotify('Avaliação registrada com sucesso.', 'success');
      const updated = await marketplaceService.listExtensionReviews(reviewTarget.id);
      setReviews(updated);
      setReviewComment('');
      await loadExtensions();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao enviar avaliação.';
      onNotify(message, 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search & Filters */}
      <div className="rounded-2xl border border-line bg-card p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-ink-soft absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar extensão por nome ou descrição..."
              aria-label="Buscar extensões no Marketplace"
              className="w-full rounded-xl border border-line bg-cream pl-10 pr-4 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyInstalled((prev) => !prev)}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-bold border transition-colors ${
                onlyInstalled
                  ? 'bg-primary text-night border-primary'
                  : 'bg-cream text-ink border-line hover:border-primary/40'
              }`}
            >
              Instaladas ({installedCount})
            </button>
            <Button type="button" variant="secondary" size="sm" onClick={loadExtensions} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(Object.keys(CATEGORY_LABELS) as Array<MarketplaceExtensionCategory | 'all'>).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors ${
                category === cat
                  ? 'bg-gold-pale text-ink border-primary/50'
                  : 'bg-cream text-ink-soft border-line hover:text-ink'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Catalog Grid */}
      {loading ? (
        <div className="rounded-2xl border border-line bg-card p-10 text-center text-sm text-ink-soft">
          Carregando extensões do Marketplace...
        </div>
      ) : visibleExtensions.length === 0 ? (
        <div className="rounded-2xl border border-line bg-card p-10 text-center space-y-2">
          <p className="text-sm font-bold text-ink">Nenhuma extensão encontrada</p>
          <p className="text-xs text-ink-soft">
            Ajuste os filtros ou aguarde novas extensões homologadas no catálogo SMG.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleExtensions.map((ext) => (
            <article
              key={ext.id}
              className="rounded-2xl border border-line bg-card p-5 flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-gold-pale border border-primary/25 flex items-center justify-center text-primary shrink-0">
                      <Blocks className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-ink truncate">{ext.name}</h3>
                      <p className="text-[11px] text-ink-soft truncate">
                        por {ext.developer_name} · v{ext.version}
                      </p>
                    </div>
                  </div>
                  {ext.is_installed ? (
                    <StatusBadge status="active" customLabel="Instalada" size="sm" />
                  ) : (
                    <span className="rounded-full bg-gold-pale border border-primary/25 px-2.5 py-0.5 text-[11px] font-bold text-ink shrink-0">
                      {formatPrice(ext.pricing_type, ext.price_cents)}
                    </span>
                  )}
                </div>

                <p className="text-xs font-semibold text-ink">{ext.headline}</p>
                <p className="text-xs text-ink-soft line-clamp-3">{ext.description}</p>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-soft">
                  <span className="inline-flex items-center gap-1 font-semibold text-ink">
                    <Star className="h-3.5 w-3.5 text-primary fill-primary" />
                    {Number(ext.rating_avg || 0).toFixed(1)}
                  </span>
                  <span>{ext.install_count || 0} instalações</span>
                  <span className="rounded-md bg-cream border border-line px-2 py-0.5">
                    {CATEGORY_LABELS[ext.category] || ext.category}
                  </span>
                </div>

                {ext.required_scopes && ext.required_scopes.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {ext.required_scopes.map((scope) => (
                      <span
                        key={scope}
                        className="rounded-md bg-cream border border-line px-2 py-0.5 text-[10px] font-mono text-ink-soft"
                      >
                        {scope}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-line">
                {!ext.is_installed ? (
                  <Button type="button" size="sm" onClick={() => setExtToInstall(ext)}>
                    <Download className="h-3.5 w-3.5" />
                    Instalar
                  </Button>
                ) : (
                  <>
                    <Button type="button" size="sm" variant="secondary" onClick={() => openSettingsModal(ext)}>
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Configurar
                    </Button>
                    <Button type="button" size="sm" variant="danger" onClick={() => setExtToUninstall(ext)}>
                      <Trash2 className="h-3.5 w-3.5" />
                      Remover
                    </Button>
                  </>
                )}

                <Button type="button" size="sm" variant="secondary" onClick={() => openReviewsModal(ext)}>
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  Avaliar
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Confirm Install (Scope Consent) */}
      <ConfirmDialog
        isOpen={Boolean(extToInstall)}
        onClose={() => setExtToInstall(null)}
        onConfirm={handleConfirmInstall}
        title={extToInstall ? `Instalar ${extToInstall.name}` : 'Instalar Extensão'}
        message={
          extToInstall
            ? `Confirma a instalação de "${extToInstall.name}" (${extToInstall.developer_name})?\n\nEscopos solicitados: ${
                extToInstall.required_scopes.length > 0 ? extToInstall.required_scopes.join(', ') : 'Nenhum escopo adicional'
              }`
            : ''
        }
        confirmLabel="Confirmar e Instalar"
        variant="primary"
        isLoading={installing}
      />

      {/* Confirm Uninstall */}
      <ConfirmDialog
        isOpen={Boolean(extToUninstall)}
        onClose={() => setExtToUninstall(null)}
        onConfirm={handleConfirmUninstall}
        title="Desinstalar Extensão"
        message={
          extToUninstall
            ? `Deseja desinstalar "${extToUninstall.name}" desta unidade? Os escopos concedidos serão revogados.`
            : ''
        }
        confirmLabel="Desinstalar"
        variant="danger"
        isLoading={uninstalling}
      />

      {/* Settings Modal */}
      <Modal
        isOpen={Boolean(settingsTarget)}
        onClose={() => setSettingsTarget(null)}
        title={settingsTarget ? `Configurações — ${settingsTarget.name}` : 'Configurações da Extensão'}
        maxWidth="md"
        footer={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setSettingsTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" form="ext-settings-form" size="sm" isLoading={savingSettings}>
              Salvar JSON
            </Button>
          </>
        }
      >
        <form id="ext-settings-form" onSubmit={handleSaveSettings} className="space-y-3">
          <label htmlFor="ext-settings-json" className="block text-xs font-bold text-ink">
            Parâmetros da extensão (JSON)
          </label>
          <textarea
            id="ext-settings-json"
            rows={8}
            value={settingsJson}
            onChange={(e) => setSettingsJson(e.target.value)}
            className="w-full rounded-xl border border-line bg-cream p-3 font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </form>
      </Modal>

      {/* Reviews Modal */}
      <Modal
        isOpen={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget ? `Avaliações — ${reviewTarget.name}` : 'Avaliações'}
        maxWidth="lg"
      >
        <div className="space-y-5">
          <form onSubmit={handleSubmitReview} className="rounded-xl border border-line bg-cream p-4 space-y-3">
            <p className="text-xs font-bold text-ink">Sua avaliação</p>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  aria-label={`Nota ${star}`}
                  className="p-1"
                >
                  <Star
                    className={`h-5 w-5 transition-colors ${
                      star <= reviewRating ? 'text-primary fill-primary' : 'text-ink-soft'
                    }`}
                  />
                </button>
              ))}
              <span className="text-xs font-semibold text-ink-soft ml-2">{reviewRating} / 5</span>
            </div>
            <textarea
              rows={2}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Compartilhe como essa extensão ajuda na operação da barbearia (opcional)..."
              className="w-full rounded-xl border border-line bg-card p-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm" isLoading={submittingReview}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Enviar Avaliação
              </Button>
            </div>
          </form>

          <div className="space-y-2">
            <p className="text-xs font-bold text-ink">Avaliações registradas ({reviews.length})</p>
            {loadingReviews ? (
              <p className="text-xs text-ink-soft">Carregando avaliações...</p>
            ) : reviews.length === 0 ? (
              <p className="text-xs text-ink-soft">Nenhuma avaliação registrada ainda.</p>
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line bg-card">
                {reviews.map((rev) => (
                  <div key={rev.id} className="p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-ink">
                        <Star className="h-3.5 w-3.5 text-primary fill-primary" />
                        {rev.rating}.0
                      </span>
                      <span className="text-[11px] text-ink-soft">
                        {new Date(rev.created_at).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    {rev.comment && <p className="text-xs text-ink-soft">{rev.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default MarketplaceTab;

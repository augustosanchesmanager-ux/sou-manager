import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquare,
  QrCode,
  RefreshCw,
  PowerOff,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
} from 'lucide-react';
import {
  whatsappEvolutionService,
  type TenantWhatsAppInstance,
  type WhatsAppConnectionStatus,
} from '../../services/whatsappEvolutionService';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import StatusBadge from '../ui/StatusBadge';

interface WhatsAppConnectionCardProps {
  tenantId: string;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const STATUS_META: Record<WhatsAppConnectionStatus, { badge: string; label: string }> = {
  connected: { badge: 'active', label: 'Conectado' },
  connecting: { badge: 'pending', label: 'Aguardando QR Code' },
  disconnected: { badge: 'paused', label: 'Desconectado' },
  error: { badge: 'failed', label: 'Atenção / Reconectar' },
};

const WhatsAppConnectionCard: React.FC<WhatsAppConnectionCardProps> = ({ tenantId, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [instance, setInstance] = useState<TenantWhatsAppInstance | null>(null);
  const [status, setStatus] = useState<WhatsAppConnectionStatus>('disconnected');
  const [qrCodeBase64, setQrCodeBase64] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [serverNotConfigured, setServerNotConfigured] = useState(false);
  const [busyAction, setBusyAction] = useState<'connect' | 'refresh' | 'status' | 'disconnect' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const loadPersistedState = useCallback(async () => {
    setLoading(true);
    try {
      const record = await whatsappEvolutionService.getTenantInstance(tenantId);
      setInstance(record);
      setStatus(record?.status ?? 'disconnected');
      setQrCodeBase64(record?.status === 'connecting' ? record.last_qr_code : null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Não foi possível consultar o estado do WhatsApp.';
      onNotify(message, 'warning');
    } finally {
      setLoading(false);
    }
  }, [tenantId, onNotify]);

  useEffect(() => {
    loadPersistedState();
  }, [loadPersistedState]);

  const handleConnect = async (mode: 'connect' | 'refresh') => {
    setBusyAction(mode);
    try {
      const res =
        mode === 'connect'
          ? await whatsappEvolutionService.connectAndGetQr()
          : await whatsappEvolutionService.refreshQr();

      if (!res.ok) {
        if (res.notConfigured) {
          setServerNotConfigured(true);
          onNotify(
            'Evolution API ainda não configurada nos secrets do Supabase. Links manuais wa.me continuam ativos.',
            'info',
          );
          return;
        }
        onNotify(res.error || 'Erro ao gerar QR Code na Evolution API.', 'error');
        return;
      }

      setServerNotConfigured(false);
      setStatus(res.status || 'connecting');
      setQrCodeBase64(res.qrCodeBase64 || null);
      setPairingCode(res.pairingCode || null);

      if (res.status === 'connected') {
        onNotify('WhatsApp da unidade já está conectado!', 'success');
      } else {
        onNotify('QR Code gerado. Escaneie no WhatsApp em Aparelhos Conectados.', 'info');
      }
      await loadPersistedState();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckStatus = async () => {
    setBusyAction('status');
    try {
      const res = await whatsappEvolutionService.checkStatus();
      if (!res.ok) {
        if (res.notConfigured) {
          setServerNotConfigured(true);
          onNotify('Servidor Evolution API ainda não configurado no ambiente.', 'info');
          return;
        }
        onNotify(res.error || 'Falha ao verificar status do WhatsApp.', 'error');
        return;
      }

      setServerNotConfigured(false);
      const nextStatus = res.status || 'disconnected';
      setStatus(nextStatus);
      if (nextStatus === 'connected') {
        setQrCodeBase64(null);
        setPairingCode(null);
        onNotify('WhatsApp conectado com sucesso!', 'success');
      } else {
        onNotify(`Status atual da instância: ${STATUS_META[nextStatus].label}.`, 'info');
      }
      await loadPersistedState();
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    setBusyAction('disconnect');
    try {
      const res = await whatsappEvolutionService.disconnect();
      if (!res.ok) {
        onNotify(res.error || 'Erro ao desconectar sessão WhatsApp.', 'error');
        return;
      }
      setStatus('disconnected');
      setQrCodeBase64(null);
      setPairingCode(null);
      setConfirmDisconnect(false);
      onNotify('Sessão WhatsApp desconectada com sucesso.', 'success');
      await loadPersistedState();
    } finally {
      setBusyAction(null);
    }
  };

  const meta = STATUS_META[status];
  const qrSrc =
    qrCodeBase64 && qrCodeBase64.startsWith('data:image')
      ? qrCodeBase64
      : qrCodeBase64
        ? `data:image/png;base64,${qrCodeBase64}`
        : null;

  return (
    <section className="rounded-2xl border border-primary/35 bg-card overflow-hidden shadow-xs">
      <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-line bg-gold-pale/50">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-primary text-night flex items-center justify-center shrink-0">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-ink">
                WhatsApp da Unidade (Evolution API · Baileys)
              </h2>
              <StatusBadge status={meta.badge} customLabel={meta.label} size="sm" />
            </div>
            <p className="text-xs text-ink-soft">
              Conecte o WhatsApp da barbearia via QR Code para habilitar lembretes automáticos e retorno inteligente.
              Enquanto desconectado, os links manuais <code className="font-mono">wa.me</code> continuam funcionando normalmente.
            </p>
            {instance?.instance_name && (
              <p className="text-[11px] font-mono text-ink-soft">
                Instância isolada: <strong className="text-ink">{instance.instance_name}</strong>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {status !== 'connected' ? (
            <Button
              type="button"
              size="sm"
              isLoading={busyAction === 'connect'}
              disabled={loading}
              onClick={() => handleConnect('connect')}
            >
              <QrCode className="h-4 w-4" />
              {qrSrc ? 'Gerar Novo QR' : 'Conectar WhatsApp'}
            </Button>
          ) : (
            <>
              <Link
                to="/whatsapp-inbox"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-night hover:bg-primary/90 transition-colors"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Abrir Inbox
              </Link>
              <Button
                type="button"
                size="sm"
                variant="danger"
                onClick={() => setConfirmDisconnect(true)}
              >
                <PowerOff className="h-3.5 w-3.5" />
                Desconectar
              </Button>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="secondary"
            isLoading={busyAction === 'status'}
            disabled={loading}
            onClick={handleCheckStatus}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Verificar Conexão
          </Button>
        </div>
      </div>

      {/* Server not configured banner (Zero Mock) */}
      {serverNotConfigured && (
        <div className="p-4 bg-cream border-b border-line flex items-start gap-3 text-xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-ink">Servidor Evolution API aguardando configuração de secrets</p>
            <p className="text-ink-soft">
              Configure <code className="font-mono">EVOLUTION_API_BASE_URL</code>,{' '}
              <code className="font-mono">EVOLUTION_API_KEY</code> e{' '}
              <code className="font-mono">EVOLUTION_WEBHOOK_SECRET</code> nas Edge Functions do Supabase para liberar o pareamento por QR Code (ADR-062).
            </p>
          </div>
        </div>
      )}

      {/* QR Code Pairing Area */}
      {qrSrc && status !== 'connected' && (
        <div className="p-5 flex flex-col md:flex-row items-center gap-6 bg-cream/60">
          <div className="rounded-2xl border border-line bg-white p-3 shadow-sm shrink-0">
            <img
              src={qrSrc}
              alt="QR Code para pareamento do WhatsApp na Evolution API"
              className="h-52 w-52 object-contain"
            />
          </div>
          <div className="space-y-3 text-xs text-ink-soft max-w-md">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Smartphone className="h-4 w-4 text-primary" />
              <span>Como parear em 15 segundos</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5">
              <li>Abra o <strong>WhatsApp</strong> no celular da barbearia.</li>
              <li>Toque em <strong>Aparelhos Conectados → Conectar aparelho</strong>.</li>
              <li>Aponte a câmera para o QR Code ao lado e clique em <strong>Verificar Conexão</strong>.</li>
            </ol>
            {pairingCode && (
              <div className="rounded-xl border border-line bg-card px-3 py-2">
                <span className="text-[11px] text-ink-soft block">Código de pareamento alternativo:</span>
                <code className="text-sm font-mono font-bold tracking-widest text-ink">{pairingCode}</code>
              </div>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              isLoading={busyAction === 'refresh'}
              onClick={() => handleConnect('refresh')}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar QR Code
            </Button>
          </div>
        </div>
      )}

      {/* Connected footer */}
      {status === 'connected' && (
        <div className="px-5 py-3 bg-emerald-500/5 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Sessão ativa via <code className="font-mono">WHATSAPP-BAILEYS</code>.
            {instance?.last_connected_at
              ? ` Conectado em ${new Date(instance.last_connected_at).toLocaleString('pt-BR')}.`
              : ''}
          </span>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        onConfirm={handleConfirmDisconnect}
        title="Desconectar WhatsApp da Unidade"
        message="Tem certeza que deseja encerrar a sessão WhatsApp (Baileys) desta barbearia? Os disparos automáticos serão pausados até novo pareamento por QR Code."
        confirmLabel="Desconectar"
        variant="danger"
        isLoading={busyAction === 'disconnect'}
      />
    </section>
  );
};

export default WhatsAppConnectionCard;

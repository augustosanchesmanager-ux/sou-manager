import React, { useEffect, useState } from 'react';
import {
  Calendar,
  LogOut,
  Receipt,
  SlidersHorizontal,
  Loader2,
  CheckCircle2,
  Award,
} from 'lucide-react';
import { useClientArea } from '../hooks/useClientArea';
import type { PublicStaff } from '../hooks/types';
import type { ClientPortalAppointment } from './clientAreaService';
import { ClientOtpAuthCard } from './ClientOtpAuthCard';
import { ClientAppointmentsPanel } from './ClientAppointmentsPanel';
import { ClientSpendingPanel } from './ClientSpendingPanel';
import { ClientReviewModal } from './ClientReviewModal';
import { ClientRescheduleModal } from './ClientRescheduleModal';
import { stripFixedScheduleMeta } from '../../../../utils/fixedScheduleEngine';

interface ClientAreaTabProps {
  tenantId: string | null;
  tenantSlug: string;
  initialPhone?: string;
  staffList: PublicStaff[];
  horizonDays: number;
  whatsappUrl: string | null;
  formatPriceBRL: (price: number) => string;
  onStartNewBooking: () => void;
  onSyncClientLead?: (name: string, phone: string) => void;
}

type ClientAreaSubTab = 'appointments' | 'spending' | 'preferences';

export const ClientAreaTab: React.FC<ClientAreaTabProps> = ({
  tenantId,
  tenantSlug,
  initialPhone,
  staffList,
  horizonDays,
  whatsappUrl,
  formatPriceBRL,
  onStartNewBooking,
  onSyncClientLead,
}) => {
  const {
    session,
    overview,
    loading,
    authLoading,
    actionLoading,
    error,
    otpRequestedPhone,
    isDemoMode,
    requestOtp,
    verifyOtp,
    resetOtpStep,
    updatePreferences,
    cancelBooking,
    rescheduleBooking,
    submitReview,
    logout,
    clearError,
  } = useClientArea(tenantId, tenantSlug);

  const [subTab, setSubTab] = useState<ClientAreaSubTab>('appointments');
  const [rescheduleTarget, setRescheduleTarget] = useState<ClientPortalAppointment | null>(null);
  const [reviewTarget, setReviewTarget] = useState<ClientPortalAppointment | null>(null);
  const [prefsDraft, setPrefsDraft] = useState('');
  const [prefsSaved, setPrefsSaved] = useState(false);

  useEffect(() => {
    if (overview?.client) {
      setPrefsDraft(stripFixedScheduleMeta(overview.client.booking_preferences));
      if (onSyncClientLead && overview.client.name && overview.client.phone) {
        onSyncClientLead(overview.client.name, overview.client.phone);
      }
    }
  }, [overview?.client, onSyncClientLead]);

  if (!session) {
    return (
      <ClientOtpAuthCard
        initialPhone={initialPhone}
        otpRequestedPhone={otpRequestedPhone}
        authLoading={authLoading}
        error={error}
        isDemoMode={isDemoMode}
        onRequestOtp={requestOtp}
        onVerifyOtp={verifyOtp}
        onResetOtpStep={resetOtpStep}
      />
    );
  }

  if (loading && !overview) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-neutral-400">
        <Loader2 size={28} className="animate-spin text-amber-400" />
        <p className="text-xs font-medium">Carregando sua área exclusiva...</p>
      </div>
    );
  }

  const clientFirstName = (overview?.client.name || session.client.name || 'Cliente').split(' ')[0];

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Cliente Autenticado */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
            Área do Cliente
          </span>
          <h2 className="text-lg font-extrabold text-white mt-0.5">
            Olá, {clientFirstName}
          </h2>
          <p className="text-xs text-neutral-400">{overview?.client.phone || session.client.phone}</p>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-red-500/40 text-xs font-bold text-neutral-300 hover:text-red-300 transition-colors self-start sm:self-auto cursor-pointer"
        >
          <LogOut size={14} />
          <span>Sair</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="text-xs font-bold underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Sub-navegação da Área do Cliente */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('appointments')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            subTab === 'appointments'
              ? 'bg-amber-500 text-neutral-950 border-amber-400'
              : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:text-white'
          }`}
        >
          <Calendar size={14} />
          <span>Atendimentos</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('spending')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            subTab === 'spending'
              ? 'bg-amber-500 text-neutral-950 border-amber-400'
              : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:text-white'
          }`}
        >
          <Receipt size={14} />
          <span>Gastos & Compras</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('preferences')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            subTab === 'preferences'
              ? 'bg-amber-500 text-neutral-950 border-amber-400'
              : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:text-white'
          }`}
        >
          <SlidersHorizontal size={14} />
          <span>Minhas Preferências</span>
        </button>
      </div>

      {/* Conteúdo das Sub-abas */}
      {overview && subTab === 'appointments' && (
        <ClientAppointmentsPanel
          upcomingAppointments={overview.upcoming_appointments}
          pastAppointments={overview.past_appointments}
          timezone={overview.rules.timezone}
          actionLoading={actionLoading}
          whatsappUrl={whatsappUrl}
          formatPriceBRL={formatPriceBRL}
          onRescheduleClick={(apt) => setRescheduleTarget(apt)}
          onCancelClick={cancelBooking}
          onReviewClick={(apt) => setReviewTarget(apt)}
          onNewBooking={onStartNewBooking}
        />
      )}

      {overview && subTab === 'spending' && (
        <ClientSpendingPanel overview={overview} formatPriceBRL={formatPriceBRL} />
      )}

      {overview && subTab === 'preferences' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-5 space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-white">
                Preferências Fixas de Atendimento
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Essas orientações ficam visíveis para o barbeiro na sua ficha e agilizam seus próximos agendamentos.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Degradê na zero', 'Navalhado', 'Tesoura no topo', 'Barba alinhada', 'Sem gel'].map(
                (chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      const trimmed = prefsDraft.trim();
                      if (trimmed.toLowerCase().includes(chip.toLowerCase())) return;
                      setPrefsDraft(trimmed ? `${trimmed}, ${chip}` : chip);
                    }}
                    className="px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 hover:border-amber-500/50 text-[11px] font-semibold text-neutral-300 hover:text-amber-300 cursor-pointer"
                  >
                    + {chip}
                  </button>
                ),
              )}
            </div>

            <textarea
              rows={3}
              maxLength={500}
              value={prefsDraft}
              onChange={(e) => {
                setPrefsDraft(e.target.value);
                setPrefsSaved(false);
              }}
              placeholder="Ex: Corte social na tesoura, pezinho quadrado, pele sensível na nuca..."
              className="w-full rounded-xl bg-neutral-900 border border-neutral-800 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder:text-neutral-500 outline-none resize-none"
            />

            <div className="flex items-center justify-between gap-3">
              {prefsSaved ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                  <CheckCircle2 size={14} />
                  Preferências salvas!
                </span>
              ) : (
                <span className="text-[11px] text-neutral-500">Até 500 caracteres</span>
              )}

              <button
                type="button"
                disabled={actionLoading}
                onClick={async () => {
                  const ok = await updatePreferences(prefsDraft);
                  if (ok) setPrefsSaved(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {actionLoading ? 'Salvando...' : 'Salvar Preferências'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800/80 bg-neutral-950/60 p-4 flex items-start gap-3">
            <Award size={18} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold text-white">Programa de Fidelidade</h4>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Em breve suas pontuações e recompensas por corte estarão disponíveis aqui.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modais da Área do Cliente */}
      <ClientRescheduleModal
        appointment={rescheduleTarget}
        tenantSlug={tenantSlug}
        timezone={overview?.rules.timezone || 'America/Sao_Paulo'}
        horizonDays={horizonDays}
        staffList={staffList}
        submitting={actionLoading}
        onConfirm={rescheduleBooking}
        onClose={() => setRescheduleTarget(null)}
      />

      <ClientReviewModal
        appointment={reviewTarget}
        submitting={actionLoading}
        onSubmit={submitReview}
        onClose={() => setReviewTarget(null)}
      />
    </div>
  );
};

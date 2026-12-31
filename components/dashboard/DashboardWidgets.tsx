import React from 'react';
import { Link } from 'react-router-dom';
import type { ReturningClient } from '../../src/modules/dashboard/types';

interface DashboardWidgetsProps {
  appSlug?: string | null;
  returningClients: ReturningClient[];
  birthdaysToday: string[];
  birthdaysTomorrow: string[];
  teamStatus: { id: string; name: string; active: boolean }[];
  loading?: boolean;
  totalClients?: number;
  businessName?: string;
  clientLabel?: string;
  clientPluralLabel?: string;
  professionalPluralLabel?: string;
}

const buildWhatsAppUrl = (client: ReturningClient, businessName: string): string | null => {
  if (!client.phone) return null;
  const digits = client.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 11) return null;
  const firstName = client.name.split(' ')[0];
  const msg = encodeURIComponent(
    `Olá, ${firstName}! Aqui é da ${businessName}. Que tal agendar seu próximo horário essa semana?`,
  );
  return `https://wa.me/55${digits}?text=${msg}`;
};

export const DashboardWidgets: React.FC<DashboardWidgetsProps> = ({
  appSlug,
  returningClients,
  birthdaysToday,
  birthdaysTomorrow,
  teamStatus,
  loading,
  totalClients = 0,
  businessName = 'sua unidade',
  clientLabel = 'Cliente',
  clientPluralLabel = 'Clientes',
  professionalPluralLabel = 'profissionais',
}) => {
  const isEsteticaApp = appSlug === 'estetica';
  const activeTeam = teamStatus.filter((t) => t.active).length;
  const totalTeam = teamStatus.length;

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4">
            <div className="animate-pulse space-y-4">
              <div className="h-4 w-1/2 rounded-xl bg-line dark:bg-border-dark" />
              <div className="h-8 w-3/4 rounded-xl bg-line dark:bg-border-dark" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {/* 1. Retorno Inteligente com Ação de 1 Toque */}
      <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 shadow-xs transition-colors flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display font-bold text-sm text-ink dark:text-white">
              {isEsteticaApp ? 'Clientes para retorno' : 'Retorno inteligente'}
            </h4>
            <span className="font-display font-semibold tabular-nums text-xs text-ink-soft">
              {returningClients.length} sugeridos
            </span>
          </div>

          <div className="mt-4 divide-y divide-line dark:divide-border-dark">
            {returningClients.length > 0 ? (
              returningClients.slice(0, 3).map((client) => {
                const waUrl = buildWhatsAppUrl(client, businessName);
                return (
                  <div key={client.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink dark:text-white truncate">{client.name}</p>
                      <p className="text-xs text-ink-soft">há {client.daysSinceVisit} dias sem visita</p>
                    </div>

                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-success/10 text-success text-xs font-semibold hover:bg-success/20 transition-colors shrink-0"
                        title={`Enviar WhatsApp para ${client.name}`}
                        aria-label={`Enviar WhatsApp para ${client.name}`}
                      >
                        <span>Avisar</span>
                      </a>
                    ) : (
                      <span className="text-xs text-ink-soft">sem telefone</span>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="py-2 text-xs text-ink-soft">Nenhum cliente para retorno hoje.</p>
            )}
          </div>
        </div>

        <Link
          to="/smart-return"
          className="mt-4 pt-3 border-t border-line dark:border-border-dark inline-flex items-center gap-1 text-xs font-semibold text-primary-dark dark:text-primary hover:underline"
        >
          <span>Ver todos os retornos</span>
          <span className="material-symbols-outlined text-sm">arrow_forward</span>
        </Link>
      </div>

      {/* 2. Equipe na Casa / Presença em Tempo Real */}
      <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 shadow-xs transition-colors flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display font-bold text-sm text-ink dark:text-white">
              {isEsteticaApp ? 'Profissionais da unidade' : 'Equipe na casa'}
            </h4>
            <span className="font-display font-semibold tabular-nums text-xs text-ink-soft">
              {activeTeam}/{totalTeam} ativos
            </span>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Profissionais da equipe">
              {teamStatus.map((member) => (
                <div
                  key={member.id}
                  role="listitem"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-xs"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${member.active ? 'bg-success' : 'bg-line dark:bg-border-dark'}`}
                  />
                  <span className="font-medium text-ink dark:text-white">{member.name.split(' ')[0]}</span>
                </div>
              ))}
            </div>

            {birthdaysToday.length > 0 && (
              <div className="mt-2 pt-2 border-t border-line dark:border-border-dark flex items-center gap-1.5 text-xs text-primary-dark dark:text-primary font-semibold">
                <span className="material-symbols-outlined text-sm">cake</span>
                <span>Aniversariante hoje: {birthdaysToday.join(', ')}</span>
              </div>
            )}
          </div>
        </div>

        <Link
          to="/team"
          className="mt-4 pt-3 border-t border-line dark:border-border-dark inline-flex items-center gap-1 text-xs font-semibold text-primary-dark dark:text-primary hover:underline"
        >
          <span>{isEsteticaApp ? 'Ver profissionais' : 'Ver equipe'}</span>
          <span className="material-symbols-outlined text-sm">arrow_forward</span>
        </Link>
      </div>

      {/* 3. Base de Clientes & Fidelidade */}
      <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 shadow-xs transition-colors flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display font-bold text-sm text-ink dark:text-white">
              Base de {clientPluralLabel.toLowerCase()}
            </h4>
          </div>

          <p className="mt-4 font-display text-2xl font-bold tabular-nums tracking-tight text-ink dark:text-white">
            {totalClients}
          </p>
          <p className="text-xs text-ink-soft mt-1">
            {isEsteticaApp
              ? 'Cadastros ativos na clínica.'
              : 'Clientes cadastrados na barbearia e clube.'}
          </p>
        </div>

        <Link
          to="/clients"
          className="mt-4 pt-3 border-t border-line dark:border-border-dark inline-flex items-center gap-1 text-xs font-semibold text-primary-dark dark:text-primary hover:underline"
        >
          <span>Ver lista de {clientPluralLabel.toLowerCase()}</span>
          <span className="material-symbols-outlined text-sm">arrow_forward</span>
        </Link>
      </div>
    </div>
  );
};

export default DashboardWidgets;

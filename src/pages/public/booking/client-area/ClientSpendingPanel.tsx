import React from 'react';
import { Receipt, ShoppingBag, Scissors, Wallet, Crown } from 'lucide-react';
import type { ClientPortalOverview } from './clientAreaService';

interface ClientSpendingPanelProps {
  overview: ClientPortalOverview;
  formatPriceBRL: (price: number) => string;
}

export const ClientSpendingPanel: React.FC<ClientSpendingPanelProps> = ({
  overview,
  formatPriceBRL,
}) => {
  const { spending_summary: summary, purchases } = overview;

  return (
    <div className="space-y-6">
      {/* KPIs de Consumo Pessoal */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Total Gasto
          </span>
          <p className="text-xl font-extrabold text-amber-400 tabular-nums">
            {formatPriceBRL(summary.total_spent)}
          </p>
          <p className="text-[11px] text-neutral-400">
            {summary.paid_orders_count}{' '}
            {summary.paid_orders_count === 1 ? 'comanda fechada' : 'comandas fechadas'}
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Em Serviços
          </span>
          <p className="text-xl font-extrabold text-white tabular-nums">
            {formatPriceBRL(summary.services_spent)}
          </p>
          <p className="text-[11px] text-neutral-400">
            Ticket médio: {formatPriceBRL(summary.average_ticket)}
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Em Produtos
          </span>
          <p className="text-xl font-extrabold text-white tabular-nums">
            {formatPriceBRL(summary.products_spent)}
          </p>
          <p className="text-[11px] text-neutral-400">Compras Home Care</p>
        </div>

        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1">
            <Wallet size={12} className="text-amber-400" />
            <span>Carteira</span>
          </span>
          <p
            className={`text-xl font-extrabold tabular-nums ${
              summary.wallet.balance < 0 ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {formatPriceBRL(summary.wallet.balance)}
          </p>
          <p className="text-[11px] text-neutral-400">
            {summary.wallet.balance < 0 ? 'Saldo em aberto' : 'Crédito disponível'}
          </p>
        </div>
      </div>

      {/* Clube dos Chefes se ativo */}
      {summary.chef_club && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
              <Crown size={20} />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-white">
                Clube dos Chefes · {summary.chef_club.plan_name}
              </h4>
              <p className="text-xs text-amber-200 mt-0.5">
                {summary.chef_club.available_credits} crédito(s) disponível(is) neste ciclo
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-500 text-neutral-950 text-xs font-extrabold self-start sm:self-auto uppercase">
            {summary.chef_club.status === 'active' ? 'Ativo' : summary.chef_club.status}
          </span>
        </div>
      )}

      {/* Extrato Detalhado de Compras e Serviços */}
      <section className="space-y-3" aria-label="Extrato de gastos e compras">
        <h3 className="text-sm font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
          <Receipt size={15} className="text-amber-400" />
          <span>Extrato de Gastos & Compras</span>
        </h3>

        {purchases.length === 0 ? (
          <div className="rounded-2xl border border-neutral-800 bg-neutral-950/60 p-6 text-center text-xs text-neutral-400">
            Nenhuma comanda paga registrada até o momento.
          </div>
        ) : (
          <div className="space-y-3">
            {purchases.map((order) => (
              <article
                key={order.comanda_id}
                className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-neutral-800/80 pb-2.5">
                  <div>
                    <p className="text-xs font-bold text-white">
                      {new Date(order.created_at).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="text-[11px] text-neutral-400">Atendido por {order.staff_name}</p>
                  </div>
                  <span className="text-sm font-extrabold text-amber-400 tabular-nums">
                    {formatPriceBRL(order.total)}
                  </span>
                </div>

                <ul className="space-y-1.5 list-none m-0 p-0">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-xs text-neutral-200"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {item.kind === 'product' ? (
                          <ShoppingBag size={13} className="text-amber-400 shrink-0" />
                        ) : (
                          <Scissors size={13} className="text-neutral-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {item.quantity > 1 ? `${item.quantity}x ` : ''}
                          {item.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-neutral-900 border border-neutral-800 text-[11px] text-neutral-400 shrink-0">
                          {item.kind === 'product' ? 'Produto' : 'Serviço'}
                        </span>
                      </span>
                      <span className="font-bold text-neutral-300 tabular-nums shrink-0">
                        {formatPriceBRL(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

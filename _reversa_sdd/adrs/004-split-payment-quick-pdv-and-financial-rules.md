# ADR-004 (Retroativo): Pagamento Parcial/Split, PDV Rápido Dual, Snapshot de Taxas e Regras Financeiras Centrais

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Aceito e em Produção · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Operações reais de barbearia demandam receber sinal antecipado, dividir uma comanda entre múltiplos meios de pagamento (PIX + Dinheiro + Cartão), descontar taxas administrativas de maquininhas conforme política de cada profissional e permitir lançamento + baixa simultânea no balcão em poucos cliques, mantendo trilha imutável de auditoria para descontos, estornos e competência retroativa.

## Evidências no Git e no Código
- [`docs/adr/ADR-017-financial-vs-operational-cycle.md`](../../docs/adr/ADR-017-financial-vs-operational-cycle.md), [`ADR-018-payment-contract.md`](../../docs/adr/ADR-018-payment-contract.md), [`ADR-036-payment-terminals-and-fee-snapshots.md`](../../docs/adr/ADR-036-payment-terminals-and-fee-snapshots.md), [`ADR-059`](../../docs/adr/ADR-059-split-payment-pending-transition-and-business-rules.md), [`ADR-060`](../../docs/adr/ADR-060-quick-pdv-dual-and-scoped-settlement-rbac.md).
- Commits `c770d40` (`2026-11-27`, PR `#449`), `d3656a7` (`2026-11-28`, PR `#450`), `96c7bd1` (`2026-11-30`).
- Código: `application/checkout.ts`, `application/checkout/quickPdv.ts`, `src/lib/finance/{payment,paymentDecision,reversal,businessRules}.ts`, `domain/paymentTerminal/{calculateFee,cardFeeSplitEngine}.ts`.

## Decisão
1. **Pagamentos Granulares (`comanda_payments`):** separar pagamento antecipado/parcial (`register_comanda_payment`) e fechamento multi-meio (`finance_settle_comanda_split`) da liquidação final da comanda; estornos em `reverse_comanda_payment` e `finance_reverse_transaction` são **append-only**.
2. **PDV Rápido Dual (`quickPdv.ts`):** oferece *Express 1-Toque* (baixa imediata de comanda aberta) e *Lançamento & Baixa Simultânea* com captura de estado `QuickRegisterRecoveryState` para retomada idempotente em falha parcial; voucher é sempre abatido antes do desconto manual.
3. **Snapshot Contábil de Maquininha (`ADR-036`):** taxas (`fee_percentage`, `fee_amount`, `net_amount`, `estimated_settlement_date` em dias úteis) e política de rateio (`gross` | `split` | `deducted`) são congeladas no momento do checkout para não sofrer alterações futuras de cadastro de terminal.
4. **Central de Regras & Guardas (`businessRules.ts`):** parametriza por tenant políticas de comissão parcial, base de desconto, prazo de fiado (`15d` padrão) e exigência de PIN gerencial (`refund`, `zero_close`, desconto `> 20%`).

## Consequências
- Garante consistência entre transações de caixa, pagamentos parciais e comissões sem bloquear o atendimento no balcão.
- Exige atenção nas RPCs financeiras para manter compatibilidade com `.select('*')` e locks transacionais (`pg_advisory_xact_lock`) já adotados em `mark_comanda_as_fiado`.

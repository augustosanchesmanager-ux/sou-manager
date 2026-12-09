# ADR-002 (Retroativo): Separação Estrita entre Comissão Teórica, Fechamento de Caixa e Repasse (ADR-001 + ADR-030)

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Aceito e congelado · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Em operações de barbearia, confunde-se frequentemente quanto o barbeiro "produziu teoricamente" em cima de serviços/produtos com o dinheiro efetivamente disponível para fechar o caixa do dia (impactado por fiado retido, sangrias/suprimentos e taxas) ou o valor líquido pago ao profissional ao final de uma quinzena/mês após desconto de vales. Unificar esses três cálculos em um único motor causava divergências contábeis e quebras na conferência de caixa.

## Evidências no Git e no Código
- [`docs/adr/ADR-001-Commission-vs-Settlement.md`](../../docs/adr/ADR-001-Commission-vs-Settlement.md), [`docs/adr/ADR-030-payout-cycles-and-advances.md`](../../docs/adr/ADR-030-payout-cycles-and-advances.md), [`docs/adr/ADR-047-unified-commission-product-and-vales-rules.md`](../../docs/adr/ADR-047-unified-commission-product-and-vales-rules.md).
- Commit `74b6b07` (`2026-11-26`, PR `#448`): aderência de comissões ao `ADR-030`/`ADR-047`.
- Código: `domain/commission/{calculate,participants,types}.ts`, `application/cashClosing/{summary,operations}.ts`, `components/financial/cashCloseUtils.ts`, `application/payout/payoutService.ts`, `domain/payout/{advanceDeduction,settlementStateMachine,settledCommission}.ts`.

## Decisão
1. **`domain/commission/` (Comissão Teórica):** calcula produção por item com `receivedValue = min(netValue, paidAmount)` e `zeroReason` auditável (zerando em crédito do Club dos Chefes). É fonte canônica compartilhada com o worker D8.
2. **`application/cashClosing/` (Fechamento de Caixa):** apura saldo físico esperado (`totalExpected = saldoAtual + suprimentos - sangrias`) e rateio de caixa sobre valores **efetivamente recebidos** (`pendingTotal` de fiado nunca entra na base líquida do caixa), sem reutilizar o motor de comissão teórica.
3. **`application/payout/` (Repasse Periódico & Vales):** opera estritamente em regime de caixa (`comanda_payments.created_at`), expurgando comissões estornadas (`C1`/`C2` em `settledCommission.ts`), identificando profissionais exclusivamente por `staff_id` (nunca `profiles.id`), e consumindo vales em FIFO estrito (`consumeAdvancesFifo`) — parando imediatamente se um vale inteiro ultrapassar a margem para satisfazer o `CHECK` do PostgreSQL.

## Consequências
- Isola contabilmente produção, conferência diária e pagamento de folha sem acoplamentos ocultos.
- Qualquer mudança no cálculo de comissão exige verificação cruzada `npm run d8:verify` para não dessincronizar o worker server-side.

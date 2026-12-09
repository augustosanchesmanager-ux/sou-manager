# Histórias de Usuário — Fluxos Principais (SMG Barber)

> **Artefato Global SDD** | Cobre os 12 módulos do SMG Barber (SMG Platform)
> **Confiança:** `🟢 CONFIRMADO` (derivado das especificações SDD de todos os 12 módulos).

---

## Jornada 1 — Onboarding, Acesso Multi-Tenant e RBAC (Módulos 1 & 10)
- **US-01:** Como **proprietário de barbearia**, quero criar minha conta e concluir o provisionamento do meu tenant (`provision_new_tenant`), recebendo automaticamente 7 dias de trial no plano `pro` e isolamento total por `tenant_id` via RLS, para começar a operar sem risco de vazamento de dados.
- **US-02:** Como **gerente**, quero aprovar ou suspender acessos de barbeiros e recepcionistas (`approve_access_request`) e ter rotas administrativas protegidas (`ProtectedRoute`, `ManagerRoute`), para manter governança sobre a equipe.

## Jornada 2 — Agendamento Online Público e Agenda Interna (Módulo 2)
- **US-03:** Como **cliente final**, quero acessar `/#/agendar/:tenantSlug` sem login, escolher serviço, barbeiro e horário disponível com cálculo de buffer, e confirmar com proteção idempotente contra clique duplo, para agendar meu corte pelo celular.
- **US-04:** Como **barbeiro ou recepcionista**, quero gerenciar a agenda interna diária/semanal (confirmar, reagendar, iniciar atendimento, marcar `no_show` ou cancelar), para manter o fluxo da cadeira organizado.

## Jornada 3 — Atendimento, Comanda, Split de Pagamento e PDV Rápido (Módulo 3)
- **US-05:** Como **operador de caixa**, quero abrir ou converter um agendamento em comanda, adicionar serviços e produtos, e finalizar com **split de pagamento** (ex.: Pix + Cartão + Dinheiro + Crédito Clube), para registrar fielmente o recebimento.
- **US-06:** Como **atendente de balcão**, quero utilizar o **PDV Rápido Dual** para vendas avulsas sem agendamento prévio, liquidando comanda e enfileirando o evento no outbox na mesma transação (`finance_settle_comanda_and_enqueue`).

## Jornada 4 — Financeiro, Fechamento de Caixa, Estorno, Fiado e Conciliação (Módulo 4)
- **US-07:** Como **gerente financeiro**, quero fechar o caixa diário (`application/cashClosing/`) conferindo entradas, sangrias, suprimentos e divergências, sem misturar o rateio efetivo de caixa com a comissão teórica (ADR-001).
- **US-08:** Como **gestor**, quero conciliar extratos bancários (OFX/CSV) contra Contas a Pagar com trava anti-duplicidade, gerenciar recebíveis/fiado e executar estornos auditados, para manter o livro-caixa íntegro.

## Jornada 5 — Comissões D7/D8, Folha, Vales e Metas (Módulos 5 & 9)
- **US-09:** Como **barbeiro**, quero que minhas comissões sejam calculadas automaticamente e de forma idempotente pelo **Worker D8 (`worker-dispatcher`)** via Outbox Transacional sem duplicidade ou perda de item.
- **US-10:** Como **gestor**, quero fechar ciclos de repasse descontando vales/adiantamentos e acompanhar metas individuais da equipe.

## Jornada 6 — CRM, Clube dos Chefes, Carteira e Retorno Inteligente (Módulo 6)
- **US-11:** Como **cliente assinante**, quero aderir ao **Clube dos Chefes**, utilizar meus créditos/vouchers no checkout e receber lembretes de retorno inteligente quando meu ciclo de corte vencer.

## Jornada 7 — Catálogo, Estoque 360 e Totem Kiosk (Módulo 7)
- **US-12:** Como **gerente**, quero que produtos vendidos em comandas tenham baixa automática via `apply_inventory_sale_for_comanda` e que alertas de estoque mínimo sejam exibidos pelo `StockEngine` (com correção pendente do split-brain e PIN fail-open registrados em `catalogo-estoque-kiosk/questions.md`).
- **US-13:** Como **cliente na recepção**, quero usar o **Totem Kiosk** para check-in/autoatendimento com descanso de tela ambiente após 15 segundos de inatividade.

## Jornada 8 — Cockpit BI, Performance, Exportação e Copiloto IA (Módulo 8)
- **US-14:** Como **proprietário**, quero visualizar o **Cockpit BI** em regime de caixa (com despesas pessoais segregadas), comparar janelas em `-03:00`, exportar relatórios `.xlsx` via `import-export` e consultar o **Diagnóstico Semanal + Copiloto Estratégico IA** (`ai-analyst`) baseado estritamente em métricas determinísticas do PostgreSQL (zero alucinação matemática).

## Jornada 9 — Plataforma, Ecossistema M2M e Resiliência SPA (Módulos 10, 11 & 12)
- **US-15:** Como **SuperAdmin**, quero gerenciar planos Stack A, feature flags fail-closed (`tenant_has_feature`), upgrades assistidos e monitoramento Supabase autenticado (`supabase-usage-monitor`).
- **US-16:** Como **parceiro integrador**, quero consumir a API Pública `v1.8.0` (`api-gateway`) com API Key SHA-256 escopada e receber webhooks assinados por HMAC-SHA256 (`webhook-dispatcher` via `pg_cron` zero-idle).
- **US-17:** Como **usuário web**, quero navegar em interface Warm Cream/Gold com recuperação automática de chunks pós-deploy (`lazyWithRetry`), `CommandPalette` (`Ctrl+K`) e redação PII fail-open na observabilidade.

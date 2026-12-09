# Domínio, Taxonomia e Regras de Negócio — sou-manager (`SMG Barber`)

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Data:** `2026-12-05` · **Base:** análise transversal dos 12 módulos, código-fonte, migrations SQL, documentos oficiais (`docs/TAXONOMY.md`, `ROADMAP.md`, `PROJECT_STATUS.md`) e histórico Git (`1.314` commits: `97d8307` → `46b072f`).
> **Escala de confiança:** `🟢 CONFIRMADO` (código/SQL/commit verificado) · `🟡 INFERIDO` (padrão ou dedução cruzada) · `🔴 LACUNA` (requer validação do PO)

---

## 1. Glossário Oficial de Domínio & Taxonomia (`🟢 CONFIRMADO`)

> Fonte normativa: [`docs/TAXONOMY.md`](../docs/TAXONOMY.md) e [`ROADMAP.md`](../ROADMAP.md).

### 1.1 Arquitetura de Marca, Plataforma e Domínios

| Conceito | Definição Oficial | Regra / Restrição | Confiança |
|---|---|---|---|
| **SMG Intelligence** | Masterbrand tecnológica central (core, dados, algoritmos e IA) | Holding tecnológica sobre todas as verticais | 🟢 CONFIRMADO |
| **SMG Platform** | Ecossistema e infraestrutura técnica compartilhada (multi-tenant, Auth, Billing, Outbox, Observabilidade) | Usar ao se referir à plataforma completa | 🟢 CONFIRMADO |
| **SMG Core** | Motor técnico interno (Application Services, Event Bus, Repository Pattern) | **Nunca** usar como produto comercial nem isoladamente como "Core" | 🟢 CONFIRMADO |
| **SMG Barber** | Único produto/vertical comercial ativo (*The Barbershop Intelligence*) | Nunca abreviar para `Barber` ou `SMG B`; subdomínio `barber.soumanager.com` | 🟢 CONFIRMADO |
| **SMG Auto** | Vertical planejada (*Automotive Business Intelligence*) | Estrutura arquitetural existe no registry (`auto`, `club`, `estetica`), porém congelada comercialmente sem decisão do PO | 🟢 CONFIRMADO |
| **Club dos Chefes** | Módulo de assinaturas e créditos recorrentes do **SMG Barber** | Nunca abreviar para `Club`, `Chefes` ou `CC`; nunca tratar como SaaS independente | 🟢 CONFIRMADO |
| **Domínios Oficiais** | `barber.soumanager.com`, `admin.soumanager.com`, `docs.soumanager.com`, `status.soumanager.com` | **Proibido** usar `app.soumanager.com`; *White Label* cancelado do roadmap; termo oficial é **Multi-Tenant** (não *Multi-App*) | 🟢 CONFIRMADO |

*(Nota de achado no código: embora a taxonomia proíba o termo `Multi-App` em materiais comerciais e mantenha apenas o SMG Barber ativo, a camada técnica interna em `src/lib/apps/` e `domain/shared/app.ts` implementa roteamento por `AppSlug` `'barber' | 'auto' | 'club' | 'estetica'`, incluindo lógica defensiva em `App.tsx` e `Sidebar.tsx` para `estetica` — mantida sem produto comercial ativo.)* 🟢 CONFIRMADO

### 1.2 Termos Operacionais, Financeiros e de SaaS

| Termo | Definição | Distinção Crítica / Regra | Confiança |
|---|---|---|---|
| **Tenant** | Unidade organizacional isolada (barbearia) vinculada a `tenants.id` | Todo dado de domínio possui `tenant_id` isolado por RLS | 🟢 CONFIRMADO |
| **Comanda** | Registro operacional de serviços e produtos de um atendimento ou venda balcão | Pode nascer vinculada a `appointments` ou avulsa no PDV Rápido | 🟢 CONFIRMADO |
| **Comissão (Teórica)** | Apuração de produção por item e participante em `domain/commission/` (`commission_records`) | **ADR-001:** distinta do Fechamento de Caixa e do Repasse | 🟢 CONFIRMADO |
| **Fechamento / Settlement** | Conferência de caixa diário e apuração efetiva de liquidação (`application/cashClosing/`) + pagamento periódico ao profissional (`application/payout/`) | Considera sangrias, suprimentos, fiado retido, adiantamentos FIFO e estornos | 🟢 CONFIRMADO |
| **Tenant Subscription vs Club** | Assinatura SaaS do tenant (`subscriptions`) vs assinatura de cliente final do Clube (`customer_subscriptions`) | Eventos SaaS usam prefixo `TenantSubscription*` | 🟢 CONFIRMADO |
| **Trial (`7d` vs `14d`)** | Período inicial de avaliação no onboarding | 🟡 **INFERIDO / DIVERGÊNCIA:** `TAXONOMY.md` cita **14 dias**, mas a migration `20261120203000_gtm_trial_7d_pro_provisioning.sql` (Decisão PO 2026-11-20, PR `#355`) alterou o trial de novos cadastros para **7 dias no plano `pro`** (com `draft → trial → active` obrigatório — regra F10) | 🟢 CONFIRMADO |
| **Grace Period** | Janela de tolerância em `past_due` antes da suspensão automática | **`5` dias** (`GRACE_PERIOD_DAYS = 5` em `domain/billing/types.ts` e `20261120203000`) | 🟢 CONFIRMADO |
| **Planos Oficiais** | `free` (`maxStaff=1`, 14 features), `pro` (`maxStaff=5`, 15 features), `premium` (`maxStaff=∞`, 20 features) | Slug `elite` foi deprecado e normalizado para `premium` (decisão D1) | 🟢 CONFIRMADO |
| **5 Ambientes** | `Development → Preview → Demo → Staging → Production` | `MERGE ≠ DEPLOY PROD` (ADR-026 / ADR-049) | 🟢 CONFIRMADO |

---

## 2. Regras de Negócio Implícitas por Domínio

### 2.1 Multi-Tenant, Sessão, Ciclo de Vida e Segurança (`auth-access-tenant`)
1. **Resolução determinística de aplicação (`src/middleware/resolveApp.ts`):** precedência fixa `VITE_APP_HOSTNAME_MAP` → host local (`VITE_LOCAL_APP_SLUG`) → segmento/prefixo do domínio → fallback `'barber'`. 🟢 CONFIRMADO
2. **Segregação Core vs Domínio (`src/lib/supabase/schemas.ts`):** `CORE_PUBLIC_TABLES` (23 tabelas centrais) sempre acessam `public`; `DOMAIN_TABLES` (20 tabelas de negócio) permanecem em `public` salvo quando `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` está ativo; chamadas `.rpc()` usam sempre `public`. 🟢 CONFIRMADO
3. **Prioridade do Provisionamento Pendente (`App.tsx:154-163`):** se `user_metadata.shop_name` existir e `!tenantId && !tenantError`, o usuário é direcionado a `/onboarding/provision` *antes* das travas de `profileStatus` e `TenantStatus`. 🟢 CONFIRMADO
4. **Fonte Confiável de SuperAdmin e Atividade (F03 & F6-8):** `current_is_super_admin_from_auth_uid()` e `current_tenant_id_from_auth_uid()` leem estritamente `profiles` / `staff` com `status = 'active'` no PostgreSQL — jamais `user_metadata` editável pelo cliente; em fallback de RPC, o client **nunca** promove `superadmin` (SEC-10). 🟢 CONFIRMADO
5. **Regra F10 (`domain/tenant/tenantLifecycleService.ts`):** `draft` transiciona apenas para `trial` ou `cancelled` (nunca `draft → active` direto); `cancelled` só pode ir para `archived` (terminal), impedindo reativação após cancelamento definitivo. 🟢 CONFIRMADO
6. **Expulsão apenas em `401` (`AuthContext.tsx`):** `401`/`PGRST301` executa `signOut({ scope: 'local' })` (1 vez por token); `403`/`42501` interrompe fallbacks sem deslogar usuários em onboarding/convite. 🟢 CONFIRMADO
7. **Modo Demo Local Silencioso (`src/lib/supabase/client.ts`):** em `localhost`/`127.0.0.1`/`0.0.0.0` sem env Supabase configurada, emula sessão e banco em `localStorage` (`soumanager.local.demo.session` / `soumanager.local.demo.db`, credenciais `teste@soumanager.local` / `12345678`). Em produção sem env, bloqueia o boot. 🟢 CONFIRMADO

### 2.2 Agenda Operacional & Agendamento Público (`schedule-public-booking`)
8. **Grade Âncora + Buffer Híbrido 1x (`20261129044000_public_booking_shorter_slots_hint.sql`):** slots públicos aplicam antecedência mínima (`min_booking_notice_minutes`, fallback `30`), horizonte (`horizon_days`, fallback `30`), passo da grade (`30` min) e buffer 1x; quando nenhum slot cabe para os serviços pedidos, `has_shorter_slots` verifica em early-exit se o serviço ativo mais curto teria encaixe. 🟢 CONFIRMADO
9. **Duração Nominal Mínima (`src/utils/scheduleDuration.ts`):** cada serviço soma duração + buffer, aplicando piso mínimo de `30` minutos quando vazio ou `<= 0`. 🟢 CONFIRMADO
10. **Conflito ignorando cancelados/faltas (`application/appointment/movement.ts`):** `checkTimeConflict` desconsidera agendamentos em `cancelled` e `no_show`; status finais `cancelled`/`no_show` não podem ser reabertos via `changeStatus`. 🟢 CONFIRMADO
11. **Regra do Cancelamento com Pagamento Prévio (`application/appointment/lifecycle.ts`):** comandas `open`/`blocked` com pagamento válido via `check_comanda_has_valid_payments` exigem decisão explícita `PAYMENT_DECISION_REQUIRED` (`remarcar` preserva a comanda paga; `estornar` executa `reverse_comanda_payment` com `internal_credit` antes de cancelar). 🟢 CONFIRMADO
12. **Ocultamento na Grade (`application/appointment/lifecycle.ts:267`):** cancelamentos por `registration_error` ou `test` setam `hidden_from_schedule = true`. 🟢 CONFIRMADO
13. **Trava Pós-Checkout (`ADR-035`):** comanda vinculada em status `paid`, `closed` ou `billed` bloqueia edição de profissional, serviços ou preços do agendamento (`status = 'blocked_closed'`), permitindo apenas edição de `notes`. 🟢 CONFIRMADO
14. **Anomalia de Múltiplos `in_progress` (`src/utils/barberQueue.ts`):** apenas o primeiro atendimento `in_progress` (mais antigo) ocupa a cadeira; excedentes são rebaixados ao topo de espera (`next`/`upcoming`). 🟢 CONFIRMADO
15. **Token Público Efêmero e Isolamento Anônimo (`bookingService.ts`):** portal público usa `getPublicAnonymousClient()` (`persistSession: false`); `public_token` é retornado uma única vez na criação (`null` em retries idempotentes); mocks são bloqueados em `PROD`. 🟢 CONFIRMADO

### 2.3 Checkout, PDV Rápido, Maquininhas & Financeiro (`comandas-checkout-pdv` & `finance-cash-closing`)
16. **Integridade Matemática SEC-02 (`application/checkout.ts`):** rejeita discrepância entre total informado e `sum(itens) - desconto - voucherDiscount` maior que `R$ 0,05` (salvo `isLegacyClubSettlement` ou `shouldSettleZeroWithAudit`). 🟢 CONFIRMADO
17. **Ordem de Desconto no PDV Rápido (`quickPdv.ts`):** deduz primeiro `voucherDiscount` (limitado ao bruto) e depois `manualDiscount` (limitado ao saldo remanescente), preservando `netTotal >= 0`. 🟢 CONFIRMADO
18. **Pagamentos Parciais e Split (`register_comanda_payment`, `finance_settle_comanda_split`):** pagamento parcial não fecha a comanda nem gera comissão antecipada; fechamento split abate somente o saldo faltante e quita quando acumulado atinge o total. 🟢 CONFIRMADO
19. **Competência Retroativa em `12:00` (`quickPdv.ts` / `ADR-039`):** conversões de data de competência usam `12:00` local (`competenceDateToIso`) para impedir deslocamento de dia ao converter para UTC. 🟢 CONFIRMADO
20. **Rateio de Taxa de Maquininha (`cardFeeSplitEngine.ts` / `ADR-036`):** prioridade `staffPolicy → tenantDefaultPolicy → 'gross'`; `'gross'` isenta profissional, `'split'` rateia proporcional à comissão (`feeAmount * rate/100`), `'deducted'` desconta `min(baseCommission, feeAmount)`. Snapshot da taxa é gravado em `comanda_payments` no checkout (best-effort não-bloqueante). 🟢 CONFIRMADO
21. **Separação Canônica ADR-001:** `domain/commission/` (teórica), `application/cashClosing/` (fechamento diário + `totalExpected = saldoAtual + suprimentos - sangrias`) e `application/payout/` (pagamento em regime de caixa) são domínios separados e não substituíveis entre si. 🟢 CONFIRMADO
22. **Tolerâncias Contábeis e Conciliação (`cashCloseUtils.ts`, `bankReconciliation.ts`):** fechamento físico aceita diferença `<= R$ 0,01`; conciliação OFX/CSV considera apenas débitos dentro de `±R$ 0,01` e janela de `±3` dias com chave determinística FNV-1a quando `FITID` falta. 🟢 CONFIRMADO
23. **Fiado Segregado & Offline Bloqueado (`cashCloseUtils.ts`, `mark_comanda_as_fiado`, `offlineQueue.ts`):** fiado exige `client_id` + advisory lock e fica retido em `pendingTotal` fora do `totalReceived`; mutações financeiras na fila IndexedDB ficam bloqueadas (`status: 'blocked'`) na Fase 1. 🟢 CONFIRMADO
24. **Central de Regras Financeiras (`src/lib/finance/businessRules.ts`):** defaults conservadores por tenant (`partial_payment_commission_policy: 'proportional_cash'`, `discount_commission_base: 'net_after_discount'`, `default_fiado_due_days: 15`, `discount_above_pct: 20`, PIN obrigatório em `refund` e `zero_close`). 🟢 CONFIRMADO

### 2.4 Comissões, Folha, Vales & Metas (`commissions-payroll-goals`)
25. **Imutabilidade D8 (Amendment-04):** `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts` e `supabaseOutbox.ts` são canônicos congelados; alteração divergente bloqueia `npm run d8:verify`. 🟢 CONFIRMADO
26. **Base Financeira e Comissão Zero Auditável (`FIX-001`):** `receivedValue = min(max(0, grossValue - discount), paidAmount)`; créditos do Club dos Chefes (`unit_price = 0`) produzem `receivedValue = 0` e gravam `zeroReason = 'clube_do_chefe'`. 🟢 CONFIRMADO
27. **Elegibilidade por Papel (`calculate.ts`):** `barber` e `seller` sempre comissionáveis (`50%` default); `manager` só recebe comissão se tiver alíquota explícita `> 0`; inferência de participante em `participants.ts` nunca promove staff não comissionável. 🟢 CONFIRMADO
28. **Regime de Caixa, FIFO Estrito & `staff_id` (`PayoutService`, `advanceDeduction.ts`):** consolida por `comanda_payments.created_at`; aplica `roundCents` antes de `sumCents` para honrar `CHECK` SQL; consome vales em FIFO por `issuedAt` e **para no primeiro vale que exceda a margem** (sem dedução parcial); referencia exclusivamente `public.staff.id`. 🟢 CONFIRMADO
29. **Faixas Não-Cumulativas de Meta (`evaluateProductGoalTiers.ts` / `ADR-052`):** premia apenas a maior faixa atingida, não somando faixas inferiores. 🟢 CONFIRMADO

### 2.5 CRM, Club dos Chefes, Estoque 360, Kiosk, BI/IA & Ecossistema (Módulos 6–12)
30. **Dependentes Familiares & Clube (`clientCreditCheck.ts`, `20261119190000`):** trigger SQL limita árvore familiar a **1 nível** (`parent_client_id`); dependente herda assinatura do titular no Clube; qualquer `product_id` na comanda impede `isFullyCoveredByCredits = true`. 🟢 CONFIRMADO
31. **Estoque Negativo Proibido & Kiosk (`20260602031543`, `stockEngine.ts`, `KioskPage.tsx`):** `apply_inventory_sale_for_comanda` usa lock `FOR UPDATE` e aborta se `stock_quantity < item.quantity`; inventário de bancada exige `validate_audit_pin`; Kiosk ativa screensaver aos `15s` (slides a cada `8s`) e reseta pelo timeout do add-on `TOTEM_QR`. 🟢 CONFIRMADO
32. **IA Zero-Alucinação & BI (`ai-analyst`, `gemini-assistant`, `biCockpitService.ts`):** prompts usam `gemini-3.5-flash-lite` somente sobre métricas SQL da RPC `get_tenant_weekly_metrics`, com cache diário em `ai_insights`, cold-start estático sem tokens e teto de `20`/dia/tenant; despesas `'pessoal*'` não distorcem margem operacional no BI. 🟢 CONFIRMADO
33. **Worker D8 sem `service_role` & Vault Zero-Idle Webhooks (`worker-dispatcher`, `webhook-dispatcher`, `20261205001000`):** D8 processa outbox sob role NOLOGIN `worker_dispatcher` via JWT `EDGE_JWT_SECRET`; webhooks usam cron `* * * * *` com short-circuit SQL antes de `net.http_post`, HMAC `X-SMG-Signature`, timeout `8000ms` e 5 tentativas exponenciais; API Pública autentica prefixos `smg_live_`/`smg_test_` via hash SHA-256 + 10 escopos. 🟢 CONFIRMADO
34. **Billing Fail-Closed & Redação PII (`billingEngine.ts`, `tenant_has_feature`, `redact.ts`):** `suspended`/`cancelled` sempre retornam `{ type: 'none' }`; `tenant_has_feature` bloqueia trial vencido mesmo antes do sync de status; redactor de observabilidade preserva `tenantId`/`tenant_id` para correlação. 🟢 CONFIRMADO
35. **Resiliência de Chunks & Tema Padrão (`lazyWithRetry.ts`, `ThemeContext.tsx`, `index.css`):** reload automático único em erro de chunk com cooldown de `15_000ms` (`smg:chunk_reload_at`); tema default explícito `'light'` (Decisão PO 2026-10-29) e paleta Warm Cream/Gold sem azul/navy. 🟢 CONFIRMADO

---

## 3. Evidências de Comentários, TODOs, Código Deprecado e Logs

| Tipo | Localização | Evidência Observada | Interpretação / Impacto | Confiança |
|---|---|---|---|---|
| `TODO` único em código não-teste | `src/hooks/useCashClosing.ts:466` | `// TODO [FASE]: Adicionar campo needs_reconciliation BOOLEAN DEFAULT false` | Flag futura para sinalizar divergências pendentes de conciliação no fechamento | 🟢 CONFIRMADO |
| Comentário de feature suspensa | `App.tsx:343` | `Frente 6 / FIN-003 (#396): rota /fiscal e import lazy removidos até integração de provedor NFS-e real.` | `domain/fiscal/fiscalTrigger.ts` permanece plugado de forma não-bloqueante sem tela `/fiscal` | 🟢 CONFIRMADO |
| Monitoramento reativado com guarda | `App.tsx:73` | `GTM-009 (#401): monitoramento real reativado exclusivamente sob <SuperAdminRoute> (sem fallback mock).` | `SupabaseMonitoring` exige superadmin + autenticação JWT (`_shared/usage-monitor-auth.ts`) | 🟢 CONFIRMADO |
| Stack legado deprecado | `services/platformBillingService.ts:15-20` | `platform_plans`, `platform_subscriptions`, `platform_invoices` depreciadas pelo `ADR-055` | Stack A (`plans`, `subscriptions`, `invoices`) é a única fonte oficial ativa | 🟢 CONFIRMADO |
| Divergência de chave RBAC | `src/lib/permissions/presets.ts:98, 125` vs `definitions.ts:50` | Presets `barber_basic`/`barber_experienced` listam `'services.register_services'`; catálogo define `'services.sell_services'` | Barbeiros que aplicam preset podem não ativar `'services.sell_services'` esperado na UI | 🟡 INFERIDO |
| Logs no repositório | `.playwright-cli/console-*.log`, `.codegraph/daemon.log` | Artefatos locais de captura Playwright/tooling (sem logs de produção no Git) | Em runtime, erros recorrentes/eventos vão para Supabase (`audit_logs`, `worker_heartbeat`, `ai_usage_logs`) e logger redigido (`src/lib/observability/`) | 🟢 CONFIRMADO |

---

## 4. Lacunas para Validação Humana (`🔴 LACUNA`)

1. **Duração oficial do Trial (`14` vs `7` dias):** confirmar atualização de `docs/TAXONOMY.md` §8.1 (`14 dias`) para refletir a Decisão PO de `2026-11-20` (`7 dias` no plano `pro` — migration `20261120203000`).
2. **Chave `services.register_services` nos presets de Barbeiro (`presets.ts`):** validar se deve ser alinhada para `services.sell_services` ou adicionada em `definitions.ts`.
3. **Migrations/RPCs de segurança pendentes no histórico:** confirmar o status em produção de `20260831120000_seguranca_fix_bulk_close_comandas_admin.sql` (marcada como não aplicada em `SECURITY_AUDIT_RPC.md`) e dos 3 RPCs cron/admin (`detect_no_show_appointments`, `validate_and_fix_comandas`, `backfill_service_execution_participants`), além da política atual em `plan_change_requests`, `ticket_messages`, `kiosk_addons`, `otp_requests` e `portal_sessions` descritas no audit de `2026-07-23`.
4. **Provedor NFS-e e Persistência Física de Inventário:** confirmar quando `fiscalService.issueNfse` receberá integração real (`/fiscal` hoje removida) e quando `adjustInventoryWithPin`/`listStockMovements` em `domain/stock/stockRepository.ts` migrarão integralmente de `localStorage`/memória para o PostgreSQL.

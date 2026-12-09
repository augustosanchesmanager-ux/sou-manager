# `agendamento-online-publico` — Tarefas de Implementação

> Unit `5/36` · Caso de uso aninhado em `agenda-agendamento-publico/`.

## Pré-requisitos
- [ ] Unit pai `agenda-agendamento-publico` mapeada e tabelas `appointments`, `services`, `staff`, `clients`, `schedule_blocks`, `online_booking_settings`, `tenant_settings` e `public_booking_tokens` disponíveis
- [ ] RPCs públicas `get_public_tenant_profile`, `get_public_showcase_products`, `get_public_available_slots`, `create_public_booking`, `cancel_public_booking`, `lookup_public_booking_client` e helper `resolve_public_booking_tenant_id` aplicadas
- [ ] `getPublicAnonymousClient()` configurado com `persistSession: false` em `src/lib/supabase/client.ts`

## Tarefas

- [ ] T-01, Implementar cliente de RPCs públicas (`bookingService.ts`) com isolamento anônimo, bloqueio de mock em `PROD` e `mapPostgresError`
  - Origem no legado: `src/pages/public/booking/hooks/bookingService.ts:6, 34-68, 74-420`, `src/pages/public/booking/hooks/types.ts:1-281`
  - Critério de pronto: todas as RPCs anônimas usam `getPublicAnonymousClient()`, mocks nunca rodam quando `import.meta.env.PROD === true`, espaços no token de cancelamento viram `+`, e `23P01` + `10` códigos retornam `PublicBookingError`
  - Confiança: 🟢

- [ ] T-02, Implementar RPC `get_public_available_slots` com grade âncora, buffer híbrido 1x e `has_shorter_slots`
  - Origem no legado: `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql:15-522`
  - Critério de pronto: resolve slug/UUID, respeita `is_active`, horizonte e antecedência no fuso do tenant, aceita chaves longas e curtas em `business_hours`, soma `SUM(duration) + MAX(buffer)` e devolve `has_shorter_slots` quando vazio
  - Confiança: 🟢

- [ ] T-03, Implementar hook `usePublicBooking`, normalização E.164 e `groupSlotsByPeriod`
  - Origem no legado: `src/pages/public/booking/hooks/usePublicBooking.ts:36-200`
  - Critério de pronto: gera `idempotencyKey` (`crypto.randomUUID()`), suporta `ANY_STAFF_ID = 'any'` deduplicando timestamps iguais e agrupa slots em `Manhã`/`Tarde`/`Noite` no timezone da loja
  - Confiança: 🟢

- [ ] T-04, Implementar experiência mobile-first `PublicBookingPage` com modais guiados, upsell, lookup mascarado, banner ativo e voucher WhatsApp
  - Origem no legado: `src/pages/public/booking/PublicBookingPage.tsx:1-100`
  - Critério de pronto: cliente completa reserva sem autenticação com suporte a dependentes no mesmo dia, modal promocional (`PromoLeadModal`), cancelamento (`PublicBookingCancelModal`) e mensagem WhatsApp estruturada
  - Confiança: 🟢

- [ ] T-05, Implementar tela gerencial `/booking-settings` protegida por `ModuleRoute('portal')` + `ManagerRoute`
  - Origem no legado: `pages/portal/OnlineBookingSettings.tsx:1-100`, `App.tsx:298-300, 325-326`, `src/lib/apps/publicUrl.ts:70-85`
  - Critério de pronto: sanitiza `slug`, hex color, Instagram, WhatsApp (`55...`) e Maps (`https://`), configura vitrine e renderiza QR Codes em `BookingQrCodePanel`
  - Confiança: 🟢

## Tarefas de Teste

- [ ] TT-01, Testar `mapPostgresError` (`bookingService.ts`) com SQLSTATE `23P01` (`slot_occupied`) e todos os códigos de janela, token e limite diário
- [ ] TT-02, Testar `groupSlotsByPeriod` e `parsePhoneToE164`/`formatPhoneForDisplay` (`usePublicBooking.ts`) com deduplicação `'any'` e fusos distintos
- [ ] TT-03, Testar `get_public_available_slots` SQL (`horizon_days`, `min_booking_notice_minutes`, dia `null` fechado, buffer 1x e early-exit de `has_shorter_slots`)
- [ ] TT-04, Testar idempotência em `create_public_booking` (`public_token` plaintext apenas na 1ª resposta, `null` na retentativa) e fluxo de dependentes no mesmo dia
- [ ] TT-05, Testar sanitização de URLs (`sanitizeInstagramUrl`, `sanitizeWhatsAppNumber`, `sanitizeMapsUrl`) em `OnlineBookingSettings.tsx`

## Ordem Sugerida
1. Camada SQL pública (`resolve_public_booking_tenant_id`, `get_public_available_slots`, `create_public_booking`, `cancel_public_booking`, `lookup_public_booking_client` — T-02).
2. Tipos, `bookingService.ts` e `usePublicBooking.ts` com unitários de erros e agrupamento (T-01, T-03).
3. UI pública `PublicBookingPage` e painel admin `OnlineBookingSettings` + redirects (T-04, T-05).

## Lacunas Pendentes (🔴)
- Completar leitura das linhas restantes de `PublicBookingPage.tsx` (101–989), `OnlineBookingSettings.tsx` (101–1538) e cauda da migration `20261129044000` (201–522) caso seja necessário detalhar regras visuais dos modais e intervalos de almoço no nível de campo.

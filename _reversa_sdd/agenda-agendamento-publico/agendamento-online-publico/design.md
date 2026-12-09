# `agendamento-online-publico` — Design Técnico

> Unit `5/36` · Caso de uso aninhado em `agenda-agendamento-publico/`.

## Interface

### Hook & Serviços de Domínio Públicos (`src/pages/public/booking/hooks/`) (`🟢 CONFIRMADO`)

| Símbolo | Assinatura / Entrada | Retorno | Observação |
|---|---|---|---|
| `usePublicBooking` | `()` (lê slug de route params / query params) | Estado do fluxo + handlers (`toggleService`, `selectStaff`, `selectDate`, `selectSlot`, `submitBooking`, etc.) | Controla as `5` etapas (`services → staff → datetime → client → success`) e `idempotencyKey`. |
| `groupSlotsByPeriod` | `(slots: PublicSlot[], timezone?: string)` | `TimePeriodGroup[]` | Deduplica timestamps iguais no modo `'any'` e divide em `Manhã` (`0–12`), `Tarde` (`12–18`), `Noite` (`18–24`). |
| `parsePhoneToE164` / `formatPhoneForDisplay` | `(phoneDisplay: string)` / `(phoneE164: string)` | `string` | Converte formato nacional `(XX) XXXXX-XXXX` ↔ `+55...`. |
| `getPublicTenantProfile` | `(tenantIdentifier: string)` | `Promise<PublicTenantProfile \| null>` | RPC `get_public_tenant_profile` via `getPublicAnonymousClient()`. |
| `getPublicShowcaseProducts` | `(slug: string)` | `Promise<PublicShowcaseProduct[]>` | RPC `get_public_showcase_products`. |
| `getPublicAvailableSlots` | `(tenantIdentifier, staffId \| null, serviceIds, date)` | `Promise<PublicAvailableSlotsResponse>` | RPC `get_public_available_slots` retorna `slots` e `has_shorter_slots`. |
| `createPublicBooking` | `(request: CreatePublicBookingRequest)` | `Promise<CreatePublicBookingResult>` | RPC `create_public_booking` com `idempotency_key` e campos de dependente/terceiro. |
| `cancelPublicBooking` | `(tenantIdentifier: string, publicToken: string)` | `Promise<CancelPublicBookingResult>` | Normaliza `' '` → `'+'` no token antes da RPC `cancel_public_booking`. |
| `lookupPublicBookingClient` | `(tenantIdentifier, clientPhone, targetDate?)` | `Promise<PublicClientLookupResult>` | Falha graciosamente como `{ found: false, masked_name: null }`. |
| `registerPublicBookingPromoLead` | `(request: PromoLeadRegistrationRequest)` | `Promise<PromoLeadRegistrationResult>` | Registra lead promocional em `PromoLeadModal`. |

## Fluxo Principal
1. **Descoberta & Carregamento (`PublicBookingPage` + `usePublicBooking`):**
   - URL `/agendar/:tenantSlug` (ou redirects `/booking/:tenantSlug`, `/c/:tenantSlug*` via `BookingSlugRedirect`) monta `PublicBookingPage`.
   - Hook dispara `getPublicTenantProfile(slug)` + `getPublicShowcaseProducts(slug)` com `getPublicAnonymousClient()` (`persistSession: false`).
   - Tela renderiza hero header (`BookingHeader` com links sanitizados Instagram/WhatsApp/Maps), abas (`ServicesCatalogTab`, `AboutUsTab`), vitrine (`PublicProductsShowcase`) e barra fixa inferior (`BookingStickyBottomBar`).
2. **Fluxo Guiado de Agendamento (`3` modais visuais sobre `5` passos do hook):**
   - **Fase 1 (`ServiceSpecificationModal` + `LeadCaptureModal`):** escolha dos serviços (com upsell `BookingUpsellBottomSheet`) e captura antecipada de Nome + WhatsApp acionando `lookupPublicBookingClient` para detectar cliente existente, dependentes e reserva no mesmo dia.
   - **Fase 2 (`StaffSelectionModal`):** escolha de barbeiro específico (`PublicStaff`) ou `'any'` (`ANY_STAFF_ID`, "Qualquer Profissional Disponível").
   - **Fase 3 (`DateTimeBookingModal`):** usuário seleciona data dentro de `[hoje_tz, hoje_tz + horizon_days]`; cliente invoca `get_public_available_slots`, que calcula expediente (priorizando `online_booking_settings.weekly_schedule` → `tenant_settings.business_hours` → `08h–20h`), intervalos âncora, buffer híbrido 1x (`SUM(duration) + MAX(buffer)`) e retorna `slots` (agrupados por `groupSlotsByPeriod`) + `has_shorter_slots`.
3. **Efetivação e Voucher (`BookingSuccessVoucher`):**
   - Envia `createPublicBooking` com `idempotency_key = crypto.randomUUID()`.
   - Sucesso grava localmente resumo em `ActiveBookingBanner` (`saveActiveBooking`), exibe voucher com `public_token` e oferece link estruturado de confirmação para WhatsApp (`buildStructuredWhatsAppConfirmationUrl`).
4. **Configuração Gerencial (`/booking-settings` → `OnlineBookingSettings.tsx`):**
   - Gestor autenticado edita cores (`BRAND_COLOR_PRESETS`), modo dark/light, slug público (`sanitizeBookingSlug`), links sociais sanitizados, vitrine de produtos (`ProductShowcaseSelector`) e gera QR Codes individuais/gerais (`BookingQrCodePanel`).

## Fluxos Alternativos
- **Sem horários no dia (`has_shorter_slots` e Encaixe):** se `slots` retorna vazio, exibe sugestão de serviço mais curto quando `has_shorter_slots === true` e botão de solicitação de encaixe via WhatsApp (`buildFitInWhatsAppMessage`).
- **Reserva duplicada no mesmo dia:** `lookupPublicBookingClient` sinaliza `has_same_day_booking` ou `create_public_booking` retorna `same_day_booking_limit` / `same_day_beneficiary_required`, orientando selecionar dependente existente (`dependent_client_id`) ou informar beneficiário (`is_for_other` + `beneficiary_name` + `link_as_dependent`).
- **Erro de concorrência (`23P01`):** corrida simultânea no mesmo slot é convertida em `PublicBookingError('slot_occupied')` preservando seleção para nova tentativa sem perda de dados.
- **Cancelamento pelo cliente (`PublicBookingCancelModal`):** chama `cancelPublicBooking` com token normalizado e trata janela expirada (`cancellation_window_closed`) ou token inválido/revogado.
- **Modo mock em DEV:** `bookingService.ts` usa import dinâmico preguiçoso (`loadMockService()`) apenas quando `VITE_ENABLE_BOOKING_MOCK` / `VITE_BOOKING_MOCK` ativo fora de `PROD`.

## Dependências
- **Cliente Supabase Anônimo:** `getPublicAnonymousClient` (`src/lib/supabase/client.ts`).
- **Repositórios no painel administrativo (`OnlineBookingSettings.tsx`):** `tenantSettingsRepository`, `staffRepository`, `shouldAppearOnSchedule` (`src/lib/staff/roles`), `invalidateTenantCommunicationCache`.
- **SQL & Helpers no banco:** `public.resolve_public_booking_tenant_id`, `public.get_public_available_slots` (`20261129044000`), `public.create_public_booking`, `public.cancel_public_booking`, `public.lookup_public_booking_client`, tabelas `online_booking_settings`, `tenant_settings`, `public_booking_tokens`, `services`, `staff`, `appointments`, `schedule_blocks`.

## Decisões de Design Identificadas

| Decisão | Evidência no código | Confiança |
|---|---|---|
| Contratos TypeScript em `types.ts` espelham `SPEC_RPC_AGENDAMENTO_ONLINE_PUBLICO.md` garantindo paridade JSON com PostgreSQL | `src/pages/public/booking/hooks/types.ts:1-5` | 🟢 |
| Cliente anônimo com `persistSession: false` evita acoplamento com cookie de sessão administrativa | `src/pages/public/booking/hooks/bookingService.ts:6, 83` | 🟢 |
| Buffer híbrido aplicado `1x` sobre o máximo da seleção (em vez de somar por serviço) e lookup rápido `has_shorter_slots` em `STABLE SECURITY DEFINER` | `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql:5-12, 23-25, 180-190` | 🟢 |
| Fallback de dias longos (`sunday..saturday`) e curtos (`sun..sat`) em `business_hours` para compatibilidade retroativa com onboarding | `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql:122-156` | 🟢 |
| Sanitização defensiva obrigando `https://` em links externos cadastrados em `/booking-settings` | `pages/portal/OnlineBookingSettings.tsx:47-99` | 🟢 |

## Estado Interno
- **`usePublicBooking`:** mantém `tenantProfile`, `showcaseProducts`, `selectedServiceIds`, `selectedStaffId`, `selectedDate`, `selectedSlot`, `slotsResponse`, `clientName`, `clientPhone`, `clientPhoneDisplay`, `clientNotes`, `idempotencyKey`, `bookingResult`, `currentStep`, `isLoading`, `error`.
- **Browser Local (`ActiveBookingBanner`):** armazena resumo da reserva recém-criada (`saveActiveBooking` / `clearActiveBooking`) para o cliente acompanhar sem estar logado.

## Observabilidade
- Logs console `[BookingService]` apenas para alertas de fallback mock em ambiente de desenvolvimento (`bookingService.ts:90, 101, 188, etc.`).
- Erros de negócio no fluxo público são estruturados em `PublicBookingError.code` (`10` variantes padronizadas).

## Riscos e Lacunas
- 🟡 **Divergência no fluxo entre etapas do hook (`5` steps) e modais (`3` fases):** `usePublicBooking` define `STEPS = ['services', 'staff', 'datetime', 'client', 'success']`, enquanto `PublicBookingPage.tsx:7-11` combina captura de cliente na Fase 1 (`ServiceSpecificationModal` + `LeadCaptureModal`), exigindo atenção ao adaptar fluxos sem quebrar sincronização do hook.
- 🔴 **Corpo completo do JSX de `PublicBookingPage.tsx` (linhas 101–989), `OnlineBookingSettings.tsx` (101–1538) e cauda SQL `20261129044000` (201–522):** detalhes específicos dos campos de formulário da vitrine e sub-filtros de almoço/bloqueio em SQL foram parcialmente resumidos na Fase 2 e requerem leitura complementar caso se reimplemente UI pixel-a-pixel.

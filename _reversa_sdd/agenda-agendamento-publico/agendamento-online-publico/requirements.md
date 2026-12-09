# `agendamento-online-publico` — Requisitos

> Unit `5/36` (Caso de uso aninhado em `agenda-agendamento-publico/`, layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação operacional derivada de `src/pages/public/booking/{PublicBookingPage.tsx,hooks/bookingService.ts,hooks/usePublicBooking.ts,hooks/types.ts}`, `pages/portal/OnlineBookingSettings.tsx`, `src/lib/apps/publicUrl.ts`, `App.tsx`, e `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql`.

## Visão Geral
Oferecer uma vitrine e jornada autônoma de agendamento online sem login para o cliente final da barbearia (`/agendar/:tenantSlug`), somada ao painel gerencial de customização visual e links/QR Codes do portal (`/booking-settings`). Opera em sessão anônima isolada com proteção contra corrida de horários, prevenção de duplicidade no mesmo dia com suporte a dependentes e sugestão proativa quando apenas serviços mais curtos cabem na grade.

## Responsabilidades
- Carregar perfil público, catálogo de serviços, barbeiros ativos, vitrine de produtos (`get_public_tenant_profile`, `get_public_showcase_products`) e redirecionar URLs legadas (`/c/:slug*`, `/booking/:slug`) para `/agendar/:slug`. 🟢
- Conduzir o cliente pelo fluxo progressivo de `5` etapas (`services → staff → datetime → client → success`) com captura antecipada de lead/cliente, seleção `'any'` ("Qualquer Profissional Disponível"), deduplicação/agrupamento de horários (`Manhã`, `Tarde`, `Noite`) e voucher de confirmação com envio estruturado para WhatsApp. 🟢
- Calcular disponibilidade no servidor via `get_public_available_slots` aplicando grade âncora, antecedência mínima, horizonte de dias, buffer híbrido 1x e indicador `has_shorter_slots`. 🟢
- Consultar cliente recorrente por telefone de forma mascarada (`lookup_public_booking_client`) exibindo agendamentos do mesmo dia e dependentes cadastrados, além de registrar leads promocionais (`PromoLeadModal`). 🟢
- Permitir ao gestor configurar aparência, tema, slug sanitizado, links sociais HTTPS, vitrine de produtos e QR Codes do portal em `/booking-settings` protegido por `ModuleRoute('portal')` + `ManagerRoute`. 🟢

## Regras de Negócio
- **RN-01 (Isolamento anônimo estrito e bloqueio de mock em produção):** toda chamada do portal público usa `getPublicAnonymousClient()` (`persistSession: false`), evitando herdar sessão administrativa no mesmo navegador; fallback/flags de mock (`VITE_ENABLE_BOOKING_MOCK`, `VITE_BOOKING_MOCK`) são terminantemente bloqueados quando `import.meta.env.PROD === true` (`bookingService.ts:6, 34-68, 83`). 🟢
- **RN-02 (Resolução multi-identificador e prioridade de regras):** `resolve_public_booking_tenant_id` aceita `online_booking_settings.slug`, `tenants.slug` ou `UUID`; ativação respeita `COALESCE(obs.is_active, settings.booking_enabled, false)`; expediente prioriza `online_booking_settings.weekly_schedule`, depois `tenant_settings.business_hours` (suportando chaves longas `'sunday'..'saturday'` e curtas `'sun'..'sat'`) e por último `'08:00:00'`..`'20:00:00'`; valor `null` explícito no JSON do dia fecha a loja (`v_shop_closed_today = true`) (`20261129044000:75-178`). 🟢
- **RN-03 (Horizonte, antecedência e buffer híbrido 1x):** datas fora de `[hoje_tz, hoje_tz + horizon_days]` (`30` dias padrão, fallback `America/Sao_Paulo`) retornam slots vazios; slots respeitam `v_notice_target = now() + min_booking_notice_minutes` (`30` min padrão) e passo `interval_minutes` (`30` min padrão); duração soma `SUM(s.duration)` apenas de serviços ativos do próprio `tenant_id` somado **uma única vez** ao maior buffer (`MAX(buffer)` vs buffer do tenant) (`20261129044000:92-120, 180-200`). 🟢
- **RN-04 (Hint `has_shorter_slots` sem vazar agenda):** quando `slots` resulta vazio para o combo pedido, a RPC busca com early-exit se existe ao menos 1 janela livre na mesma data para o serviço ativo mais curto do tenant respeitando buffer 1x, expediente, almoço e bloqueios, expondo apenas `has_shorter_slots: boolean` (`20261129044000:9-13, 68`). 🟢
- **RN-05 (Agrupamento de horários e modo `'any'`):** `groupSlotsByPeriod` ordena por `start_time`, remove timestamps duplicados (caso de múltiplos barbeiros no modo `ANY_STAFF_ID = 'any'`) e classifica por `Manhã` (`0–11h`), `Tarde` (`12–17h`) e `Noite` (`18–23h`) no fuso da barbearia (`usePublicBooking.ts:53, 144-188`). 🟢
- **RN-06 (Idempotência, token plaintext-once e trava de mesmo dia):** `usePublicBooking` gera `idempotencyKey = crypto.randomUUID()`; `create_public_booking` garante não duplicar reserva e retorna `public_token` em texto claro **somente na criação inicial** (`null` em retry idempotente); dupla reserva no mesmo dia exige indicar terceiro/dependente (`is_for_other`, `beneficiary_name`, `dependent_client_id`, `link_as_dependent`), caso contrário lança `same_day_booking_limit` ou `same_day_beneficiary_required` (`types.ts:123-141`, `bookingService.ts:220-265, 346-352`, `usePublicBooking.ts:59-61`). 🟢
- **RN-07 (Normalização de telefone E.164 e token de cancelamento):** telefones BR (10, 11 ou 13 dígitos) são normalizados para `+55...` (`parsePhoneToE164`); `cancelPublicBooking` converte espaços em `'+'` no `public_token` (`bookingService.ts:275`, `usePublicBooking.ts:63-103`). 🟢
- **RN-08 (Sanitização no painel `/booking-settings`):** gestor sanitiza slug (`sanitizeBookingSlug`), cor primária (`sanitizeHexColor`), URLs Instagram (`https://instagram.com/<handle>`) e Maps (exige `https://`), e WhatsApp (`55` + 10/11 dígitos), invalidando o cache de comunicação (`invalidateTenantCommunicationCache`) ao salvar (`OnlineBookingSettings.tsx:4-100`). 🟢

## Requisitos Funcionais

| ID | Requisito | Prioridade | Critério de Aceite |
|---|---|---|---|
| RF-01 | Redirecionar rotas legadas `/booking/:tenantSlug` e `/c/:tenantSlug*` para `/agendar/:tenantSlug` | Must | Navegação resolve corretamente via `resolveBookingRedirectPath` mantendo acesso sem autenticação. |
| RF-02 | Exibir perfil público, aba de serviços, vitrine de produtos e links de contato da barbearia | Must | Carrega dados de `get_public_tenant_profile` + `get_public_showcase_products` via cliente anônimo; desabilita booking quando `booking_enabled === false`. |
| RF-03 | Permitir escolha de múltiplos serviços e barbeiro específico ou `'any'` | Must | Passo `services` e `staff` atualizam `selectedServiceIds`, `selectedStaffId` e opções sugeridas de upsell. |
| RF-04 | Consultar e exibir slots agrupados por período com fallback de `has_shorter_slots` | Must | `getPublicAvailableSlots` retorna horários disponíveis e alerta quando só existem vagas para serviços menores. |
| RF-05 | Capturar dados do cliente com lookup LGPD mascarado e suporte a dependentes | Should | `lookupPublicBookingClient` informa `masked_name`, detecta `has_same_day_booking` e lista dependentes sem expor cadastro completo sem correspondência. |
| RF-06 | Efetivar reserva com `idempotency_key` e exibir voucher com botão WhatsApp e token único | Must | `createPublicBooking` retorna confirmação (`confirmed` ou `pending`), `public_token` (1ª vez) e persiste banner local (`ActiveBookingBanner`). |
| RF-07 | Mapear exceções do PostgreSQL (`23P01` e erros de negócio) para mensagens tipadas | Must | Todos os `10` códigos em `PublicBookingErrorCode` são traduzidos para feedback claro ao usuário final. |
| RF-08 | Configurar aparência, horários, slug, vitrine e QR Codes em `/booking-settings` | Should | Gestor (`ModuleRoute('portal')` + `ManagerRoute`) edita configurações sanitizando Instagram/WhatsApp/Maps e visualiza painel `BookingQrCodePanel`. |
| RF-09 | Suportar cancelamento por token público (`cancelPublicBooking` + `PublicBookingCancelModal`) | Could | Normaliza token, respeita janela `public_cancel_window_minutes` e retorna cancelamento idempotente. |

## Requisitos Não Funcionais

| Tipo | Requisito inferido | Evidência no código | Confiança |
|---|---|---|---|
| Segurança / Privacidade | Cliente anônimo separado sem sessão persistida (`persistSession: false`), sanitização explícita para `https://` em links externos e mascaramento de nome em `lookup_public_booking_client` | `src/pages/public/booking/hooks/bookingService.ts:6, 83`, `pages/portal/OnlineBookingSettings.tsx:47-99`, `types.ts:174-192` | 🟢 |
| Concorrência / Idempotência | `idempotency_key` baseado em `crypto.randomUUID()`, proteção por exclusão SQL `23P01` (`slot_occupied`) e retorno `public_token` único na criação | `src/pages/public/booking/hooks/usePublicBooking.ts:59-61`, `bookingService.ts:228, 325-327`, `types.ts:134` | 🟢 |
| Segurança de Ambiente | Mocks bloqueados em runtime quando `import.meta.env.PROD === true` | `src/pages/public/booking/hooks/bookingService.ts:34-68` | 🟢 |

> Inferido a partir do código. Validar SLA de resposta da RPC `get_public_available_slots` em picos com grande volume de profissionais.

## Critérios de Aceitação

```gherkin
Dado que o cliente acessa /agendar/:slug de uma barbearia com booking_enabled = true
Quando seleciona um ou mais serviços, escolhe "Qualquer Profissional Disponível" e uma data dentro do horizonte
Então get_public_available_slots retorna slots agrupados em Manhã, Tarde e Noite respeitando buffer 1x e antecedência mínima sem duplicar horários iguais.

Dado que a barbearia está sem horários para um combo de 90 minutos na data escolhida, mas tem vaga para o serviço ativo mais curto
Quando get_public_available_slots processa a grade
Então slots volta vazio com has_shorter_slots = true permitindo orientar o cliente.

Dado que o cliente digita seu telefone e já possui agendamento na mesma data
Quando tenta confirmar nova reserva sem informar beneficiário ou dependente
Então a RPC rejeita e mapPostgresError devolve PublicBookingError com code "same_day_booking_limit" ou "same_day_beneficiary_required".

Dado que o cliente repete acidentalmente o envio com o mesmo idempotency_key após timeout de rede
Quando create_public_booking processa a segunda chamada
Então não cria novo agendamento e retorna idempotent = true com public_token = null.

Dado que o gestor tenta salvar um link de Instagram ou Maps sem HTTPS válido em /booking-settings
Quando sanitizeInstagramUrl ou sanitizeMapsUrl normaliza o campo
Então força protocolo https:// ou retorna null bloqueando links inseguros.
```

## Prioridade (MoSCoW)

| Requisito | MoSCoW | Justificativa |
|---|---|---|
| Fluxo anônimo isolado, cálculo de slots + buffer 1x e criação idempotente (RF-01..RF-04, RF-06, RF-07) | Must | Caminho principal de aquisição e autoatendimento externo sujeito a corrida de horários |
| Lookup mascarado com dependentes e painel `/booking-settings` (RF-05, RF-08) | Should | Reduz atrito de retorno, evita duplicidade de reservas e permite autogestão pelo dono |
| Modal/chamada de cancelamento público via token (RF-09) | Could | Suporte complementar sujeito à janela configurada de cancelamento |

## Rastreabilidade de Código

| Arquivo | Função / Classe | Cobertura |
|---|---|---|
| `src/pages/public/booking/PublicBookingPage.tsx` | `PublicBookingPage` (abas, modais 3 fases, banner ativo, upsell) | 🟢 |
| `src/pages/public/booking/hooks/usePublicBooking.ts` | `usePublicBooking`, `groupSlotsByPeriod`, `parsePhoneToE164`, `formatPhoneForDisplay` | 🟢 |
| `src/pages/public/booking/hooks/bookingService.ts` | 7 chamadas RPC públicas + `mapPostgresError` (`10` códigos) + guard `PROD` mock | 🟢 |
| `src/pages/public/booking/hooks/types.ts` | `PublicTenantProfile`, `PublicBookingRules`, `PublicAvailableSlotsResponse`, `CreatePublicBookingRequest`/`Result`, `PublicClientLookupResult` | 🟢 |
| `pages/portal/OnlineBookingSettings.tsx` | `OnlineBookingSettings`, `sanitizeInstagramUrl`, `sanitizeWhatsAppNumber`, `sanitizeMapsUrl`, `BRAND_COLOR_PRESETS` | 🟢 |
| `src/lib/apps/publicUrl.ts` | `resolveBookingRedirectPath`, `buildPublicBookingUrl` | 🟢 |
| `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql` | `public.get_public_available_slots` (`has_shorter_slots`, grade âncora, buffer 1x) | 🟢 |

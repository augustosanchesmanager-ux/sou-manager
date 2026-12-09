# Requisitos — Sub-unidade: Autoatendimento Kiosk (Totem)

> **Sub-unidade:** `catalogo-estoque-kiosk/autoatendimento-kiosk` (Unidade 21/36)
> **Módulo Pai:** `catalogo-estoque-kiosk`
> **Fontes de Evidência:** `domain/kiosk/repository.ts:1-220`, `pages/kiosk/KioskPage.tsx:1-160`, `_reversa_sdd/flowcharts/catalog-stock-kiosk.md`.

---

## 1. Escopo Funcional

Esta sub-unidade especifica o canal presencial de autoatendimento (Kiosk/Totem) para barbearias, englobando a resolução do tenant via slug/ID, gestão de dispositivos físicos (`kiosk_devices`), limites de QR dinâmico do totem e interface touchscreen com descanso de tela ambiente (`ambient_images`). `🟢 CONFIRMADO`.

---

## 2. Regras de Negócio (RN)

### RN-07B.01 — Resolução do Tenant no Totem (`getTenantBySlugOrId`) `🟢 CONFIRMADO`
- Implementada em `domain/kiosk/repository.ts:134-140`.
- O Totem recebe um identificador (`slug` ou `id`) pela rota e resolve os dados públicos do tenant (nome, branding, `ambient_images`, configurações de totem).
- **Bug Identificado (`R-07.H1`):** A query atual usa `.or('slug.eq.${identifier},id.eq.${identifier}')` (`line 137`). Quando `identifier` é um slug não-UUID, o PostgreSQL tenta fazer cast da coluna `id` (tipo `uuid`) gerando erro `22P02`, além de expor risco de quebra de sintaxe/injeção de filtro PostgREST se o identificador contiver vírgulas ou parênteses.

### RN-07B.02 — Gestão de Dispositivos Kiosk e Limites de QR `🟢 CONFIRMADO`
- Implementada em `domain/kiosk/repository.ts:150-210`.
- Permite criar dispositivos (`createDevice`), alternar status ativo/inativo (`toggleDeviceActive`), excluir dispositivos (`deleteDevice`) e atualizar limites de QR do totem (`updateTotemQrLimits`).
- **Falhas Identificadas (`R-07.H1`):**
  - `toggleDeviceActive` (`lines 200-204`) e `deleteDevice` (`lines 206-208`) filtram apenas por `.eq('id', deviceId)`, omitindo `.eq('tenant_id', tenantId)` no cliente (defesa em profundidade ausente; depende 100% de RLS).
  - As 4 operações de escrita não verificam nem lançam o `{ error }` retornado pelo Supabase, silenciando falhas de permissão ou rede.

### RN-07B.03 — Modo Ambiente (Screensaver) por Inatividade de 15 Segundos `🟢 CONFIRMADO`
- Implementada em `pages/kiosk/KioskPage.tsx:100-160`.
- Quando a visualização atual (`view`) é `'home'` e `tenant.ambient_images` possui imagens configuradas, um timer de 15 segundos ativa `showAmbient = true`.
- Ao detectar toque/interação (`handleActivity`), o sistema desativa `showAmbient = false`.
- **Bug Identificado (`R-07.M1`):** Em `pages/kiosk/KioskPage.tsx:106-117`, o `useEffect` que agenda o timer depende apenas de `[view, tenant.ambient_images]`, não incluindo `showAmbient`. Assim, após sair do modo ambiente na tela `'home'`, o timer de 15 segundos não é rearmado até que o usuário troque de `view` e volte para `'home'`.

---

## 3. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Autoatendimento Presencial (Kiosk / Totem)

  Cenário: Resolução segura de tenant por slug no Kiosk
    Dado que o Totem acessa a URL com o identificador "barbearia-vintage"
    Quando KioskRepositoryImpl.getTenantBySlugOrId("barbearia-vintage") é executado
    Então deve consultar exclusivamente a coluna slug (sem cast UUID em id)
    E retornar os dados do tenant sem erro 22P02

  Cenário: Propagação de erro ao alternar status de dispositivo Kiosk
    Dado que o banco retorna erro de permissão RLS ao chamar toggleDeviceActive
    Quando o gerente tenta desativar o dispositivo
    Então o repositório deve lançar o erro para exibição na UI e aplicar filtro explícito de tenant_id

  Cenário: Rearmamento do modo ambiente após toque na tela inicial
    Dado que o Kiosk saiu do modo ambiente após toque do cliente na tela "home"
    Quando se passam 15 segundos sem novas interações na tela "home"
    Então o modo ambiente (showAmbient) deve voltar a ser ativado automaticamente
```

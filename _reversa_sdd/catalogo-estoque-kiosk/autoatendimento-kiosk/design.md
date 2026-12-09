# Design Técnico — Sub-unidade: Autoatendimento Kiosk (Totem)

> **Sub-unidade:** `catalogo-estoque-kiosk/autoatendimento-kiosk` (Unidade 21/36)
> **Artefatos de Código:** `domain/kiosk/repository.ts`, `pages/kiosk/KioskPage.tsx`.

---

## 1. Máquina de Estados da Interface do Totem (`KioskPage.tsx`)

```mermaid
stateDiagram-v2
    [*] --> Loading: "Acesso a rota Kiosk"
    Loading --> Home: "Tenant carregado"
    Loading --> ErrorState: "Tenant nao encontrado / falha"
    Home --> AmbientMode: "15s inativo + ambient_images > 0"
    AmbientMode --> Home: "Toque na tela (handleActivity)"
    Home --> ServiceFlow: "Cliente inicia atendimento / agendamento"
    ServiceFlow --> Home: "Conclusao ou cancelamento"
```

> **Nota Forense (`R-07.M1`):** Na implementação atual (`pages/kiosk/KioskPage.tsx:106-117`), a transição `AmbientMode → Home` via `handleActivity` não reativa o `useEffect` do timer de 15s porque `showAmbient` não está no array de dependências. `🟢 CONFIRMADO`.

---

## 2. Análise do Repositório (`domain/kiosk/repository.ts`)

| Método | Linhas | Problema Detectado | Correção Recomendada |
|---|---|---|---|
| `getTenantBySlugOrId` | `134-140` | `.or('slug.eq.${identifier},id.eq.${identifier}')` causa `22P02` para slugs e risco de injeção PostgREST `🟢 CONFIRMADO` | Testar regex UUID v4: se UUID usar `.eq('id', identifier)`, senão `.eq('slug', identifier)` |
| `updateTotemQrLimits` | `150-175` | Ignora `{ error }` retornado pelo Supabase `🟢 CONFIRMADO` | Verificar `if (error) throw error` |
| `createDevice` | `176-199` | Ignora `{ error }` retornado pelo Supabase `🟢 CONFIRMADO` | Verificar `if (error) throw error` |
| `toggleDeviceActive` | `200-204` | Omite `.eq('tenant_id', tenantId)` e ignora `{ error }` `🟢 CONFIRMADO` | Exigir `tenantId`, filtrar `.eq('tenant_id', tenantId).eq('id', deviceId)` e lançar `error` |
| `deleteDevice` | `206-208` | Omite `.eq('tenant_id', tenantId)` e ignora `{ error }` `🟢 CONFIRMADO` | Exigir `tenantId`, filtrar `.eq('tenant_id', tenantId).eq('id', deviceId)` e lançar `error` |

---

## 3. Segurança e Defesa em Profundidade

- Mesmo com RLS ativa em `kiosk_devices`, o padrão obrigatório do projeto (`AGENTS.md` §2) exige filtro explícito de `tenant_id` em toda query do front-end. `🟢 CONFIRMADO`.
- Sanitizar/validar `identifier` antes de qualquer consulta PostgREST elimina tanto falhas funcionais (`22P02`) quanto manipulação de operadores lógicos no parâmetro `.or()`. `🟢 CONFIRMADO`.

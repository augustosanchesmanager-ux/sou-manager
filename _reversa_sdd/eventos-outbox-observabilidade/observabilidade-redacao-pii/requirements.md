# Requisitos — Sub-unidade: Observabilidade e Redação PII

> **Sub-unidade:** `eventos-outbox-observabilidade/observabilidade-redacao-pii` (Unidade 27/36)
> **Módulo Pai:** `eventos-outbox-observabilidade`
> **Fontes de Evidência:** `src/lib/observability/redact.ts:13-52`, `domain/events/app-bus.ts:16`, `domain/events/replayEngine.ts`, `pages/Observability.tsx`, `_reversa_sdd/code-analysis.md:486-498, 506-507`.

---

## 1. Regras de Negócio (RN)

### RN-09B.01 — Redação PII Fail-Open e Ordem Fixa de Regex `🟢 CONFIRMADO`
- Implementada em `src/lib/observability/redact.ts:13-52`.
- Chaves sensíveis (senhas, tokens, credenciais, CPF, e-mail, telefone) são substituídas por `'[REDACTED]'`.
- Padrões inline aplicados em ordem fixa (`redact.ts:27-38`):
  1. `Bearer ...`
  2. JWT `eyJ...`
  3. Parâmetros sensíveis em query string URL
  4. E-mail
  5. CPF
  6. Telefone brasileiro
- Marcadores padronizados (`redact.ts:17-20`): `'[REDACTED]'`, `'[TRUNCATED]'`, `'[UNREDACTABLE]'`, `'[Circular]'`.

### RN-09B.02 — Preservação de `tenantId` e Limite de Profundidade `🟢 CONFIRMADO`
- `tenantId` e `tenant_id` são explicitamente preservados (UUID não PII) para permitir correlação multi-tenant de incidentes (`redact.ts:13-15, 23-29`).
- Profundidade máxima de recursão `MAX_REDACT_DEPTH = 4` (além disso retorna `'[TRUNCATED]'`); referências circulares são detectadas com `WeakSet` (`'[Circular]'`).
- Comportamento fail-open: erro inesperado na redação nunca derruba a operação de negócio principal (retorna marcador seguro `'[UNREDACTABLE]'`).

### RN-09B.03 — Dashboard de Observabilidade e Replay Controlado `🟢 CONFIRMADO`
- Dashboard operacional acessível em `/#/observability` (`pages/Observability.tsx`), exibindo logs do barramento (`maxLogSize = 500`), métricas e alertas.
- `ReplayEngine` (`domain/events/replayEngine.ts`) permite reprocessamento em lotes (`100` padrão) com modo `dryRun` e deduplicação financeira.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Pipeline de Observabilidade e Redação PII

  Cenário: Proteção contra objetos circulares e profundidade excessiva
    Dado um payload de log com referência circular e aninhamento de 6 níveis
    Quando redactInternal sanitiza o objeto
    Então a referência circular deve ser substituída por "[Circular]"
    E nós além da profundidade 4 devem ser substituídos por "[TRUNCATED]"

  Cenário: Replay em modo dryRun sem efeitos colaterais
    Dado um histórico de eventos no EventStore
    Quando ReplayEngine executa com dryRun = true
    Então deve retornar ReplayReport simulando o processamento sem persistir alterações financeiras
```

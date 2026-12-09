# Design Técnico — Sub-unidade: Observabilidade e Redação PII

> **Sub-unidade:** `eventos-outbox-observabilidade/observabilidade-redacao-pii` (Unidade 27/36)
> **Artefatos de Código:** `src/lib/observability/redact.ts`, `src/lib/observability/`, `domain/events/replayEngine.ts`, `pages/Observability.tsx`.

---

## 1. Fluxo de Redação PII (`redactInternal` / `redactString`)

```mermaid
flowchart TD
    In["Payload de Log / Evento"] --> Depth{"depth > 4?"}
    Depth -->|"Sim"| Trunc["Retorna [TRUNCATED]"]
    Depth -->|"Nao"| Circ{"Objeto ja no WeakSet?"}
    Circ -->|"Sim"| MarkCirc["Retorna [Circular]"]
    Circ -->|"Nao"| KeyCheck{"Chave sensivel? (exceto tenantId/tenant_id)"}
    KeyCheck -->|"Sim"| Redact["Substitui por [REDACTED]"]
    KeyCheck -->|"Nao"| StrCheck{"Valor e string?"}
    StrCheck -->|"Sim"| Regex["Regex inline: Bearer -> JWT -> URL -> Email -> CPF -> Tel BR"]
    StrCheck -->|"Nao"| Recurse["Recursao depth + 1"]
```

---

## 2. Invariantes de Segurança e Performance `🟢 CONFIRMADO`

- **Não-bloqueante:** nenhuma falha de serialização/redação interrompe checkout, agendamento ou autenticação.
- **Buffer limitado:** `app-bus.ts:16` limita histórico em memória a `maxLogSize = 500` eventos para prevenir vazamento de memória no navegador.

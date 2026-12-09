# Tarefas — Sub-unidade: API Gateway Pública (`v1.8.0`)

> **Sub-unidade:** `api-publica-webhooks-ecossistema/api-gateway-publica` (Unidade 32/36)

---

## Backlog de Execução

- [ ] **ST-11A.01 — Testes de Contrato contra `_reversa_sdd/openapi/api-gateway-v1.yaml`**
  - Validar `/v1/health`, `/v1/auth/verify`, `/v1/appointments`, `/v1/comandas`, `/v1/services` e `/v1/products`.
- [ ] **ST-11A.02 — Auditoria de Isolamento `tenant_id` em Todas as Queries do `adminClient`**
  - Garantir por teste automatizado que nenhum parâmetro de query/body permite acessar registros de outro tenant.
- [ ] **ST-11A.03 — Implementar Rate Limiting por API Key (pendente Q-11.01 com PO)**
  - Definir janela e limite por plano antes de abrir acesso público amplo.

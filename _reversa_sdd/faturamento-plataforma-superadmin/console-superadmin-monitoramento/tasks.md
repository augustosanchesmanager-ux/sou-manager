# Tarefas — Sub-unidade: Console SuperAdmin e Monitoramento

> **Sub-unidade:** `faturamento-plataforma-superadmin/console-superadmin-monitoramento` (Unidade 30/36)

---

## Backlog de Execução

- [ ] **ST-10B.01 — Testes Unitários para `usage-monitor-auth.ts`**
  - Cobrir `validateMetricsPayload` (limite 100, whitelist de 6 recursos, tipos numéricos inválidos) e rejeição de `user_metadata` falso.
- [ ] **ST-10B.02 — Auditoria de Ações Destrutivas no `SuperAdmin.tsx`**
  - Confirmar registro em `audit_logs` para toda alteração de plano (`activateAssistedPlanUpgrade`) ou suspensão de tenant executada pelo SuperAdmin.

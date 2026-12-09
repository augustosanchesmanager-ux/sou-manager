# `autenticacao-acesso-tenant` — Questões Abertas (`🔴 LACUNA`)

> Unit `1/36` · Itens que dependem de validação humana com o Product Owner antes de eventual reimplementação ou migração.

1. **Divergência no catálogo RBAC de Barbeiro (`src/lib/permissions/presets.ts:98, 125` vs `definitions.ts:50`):**
   - Os presets `barber_basic` e `barber_experienced` listam a permissão `'services.register_services'`, porém `PERMISSION_DEFINITIONS` define apenas `'services.sell_services'` ("Vender servicos (em comanda)").
   - **Pergunta:** o comportamento intencional é renomear `'services.register_services'` para `'services.sell_services'` nos presets ou adicionar `'services.register_services'` como permissão separada?

2. **Duração oficial do Trial (`7` dias vs `14` dias):**
   - A migration `20261120203000_gtm_trial_7d_pro_provisioning.sql` registra decisão do PO (`2026-11-20`) reduzindo o trial de `14` para `7` dias no plano `pro`, enquanto `docs/TAXONOMY.md` (§8.1) ainda documenta `14` dias.
   - **Pergunta:** `7` dias em `pro` é a regra definitiva vigente a consolidar também na documentação oficial?

3. **Políticas RLS secundárias reportadas no audit `docs/security/SECURITY_AUDIT_RLS.md` (`2026-07-23`):**
   - O documento histórico apontou lacunas em tabelas secundárias (`plan_change_requests`, `ticket_messages`, `kiosk_addons`, `otp_requests`, `portal_sessions`).
   - **Pergunta:** todas essas tabelas já receberam hardening isolado por `tenant_id` em migrations posteriores em produção ou alguma segue intencionalmente aberta/em revisão?

# Dependências e Stack Tecnológica — sou-manager

> **Gerado por:** Reversa Scout (`v1.0.0`)
> **Data:** 2026-12-05
> **Gerenciador de pacotes:** `npm` (`package-lock.json`, módulo ESM `"type": "module"`)

---

## 1. Dependências de Runtime (`package.json` → `dependencies`)

| Pacote | Versão Declarada | Categoria | Papel no Projeto | Confiança |
|---|---|---|---|:---:|
| `react` | `^19.3.1` | Core UI | Biblioteca principal de interface React 19 | 🟢 CONFIRMADO |
| `react-dom` | `^19.3.1` | Core UI | Renderização DOM da SPA | 🟢 CONFIRMADO |
| `react-router-dom` | `^7.18.7` | Roteamento | `HashRouter` e roteamento client-side (`App.tsx`) | 🟢 CONFIRMADO |
| `@supabase/supabase-js` | `^2.119.2` | BaaS / Dados | Cliente Auth, PostgREST, RPCs, Realtime e Storage | 🟢 CONFIRMADO |
| `@google/generative-ai` | `^0.24.1` | Inteligência Artificial | SDK oficial do Google Gemini no cliente/serviços | 🟢 CONFIRMADO |
| `@vercel/analytics` | `^2.0.1` | Telemetria | Telemetria de uso na Vercel | 🟢 CONFIRMADO |
| `dexie` | `^4.4.7` | Armazenamento Local | IndexedDB para suporte e sincronização offline (`OfflineSync`) | 🟢 CONFIRMADO |
| `recharts` | `^3.11.3` | Visualização de Dados | Gráficos de Dashboard, BI e Performance | 🟢 CONFIRMADO |
| `lucide-react` | `^0.577.0` | Ícones | Biblioteca padrão de ícones React | 🟢 CONFIRMADO |
| `jspdf` | `^4.2.1` | Exportação PDF | Geração de recibos e relatórios em PDF | 🟢 CONFIRMADO |
| `jspdf-autotable` | `^5.0.9` | Exportação PDF | Tabelas formatadas para `jspdf` | 🟢 CONFIRMADO |
| `papaparse` | `^5.7.1` | Dados / CSV | Parse/exportação de CSV (importação e relatórios) | 🟢 CONFIRMADO |
| `react-qr-code` | `^2.2.0` | UI / QR Code | Geração de QR Codes (placas de balcão / links públicos) | 🟢 CONFIRMADO |

---

## 2. Dependências de Desenvolvimento & Qualidade (`devDependencies`)

| Pacote | Versão Declarada | Categoria | Papel no Projeto | Confiança |
|---|---|---|---|:---:|
| `vite` | `^6.2.0` | Bundler / Dev Server | Compilação Vite 6 e servidor local (`npm run dev`) | 🟢 CONFIRMADO |
| `@vitejs/plugin-react` | `^5.0.0` | Build React | Suporte JSX / Fast Refresh no Vite | 🟢 CONFIRMADO |
| `typescript` | `~5.8.2` | Linguagem | Verificação de tipos estrita (`tsc --noEmit`) | 🟢 CONFIRMADO |
| `tailwindcss` | `^4.2.0` | Estilização | Tailwind CSS v4 (configuração CSS-first, sem `tailwind.config`) | 🟢 CONFIRMADO |
| `@tailwindcss/vite` | `^4.3.5` | Estilização | Integração nativa Tailwind v4 com Vite | 🟢 CONFIRMADO |
| `@biomejs/biome` | `^2.6.9` | Linter | Lint estático (`npm run lint` / `lint:root`) | 🟢 CONFIRMADO |
| `vitest` | `^4.1.10` | Testes | Executor de testes unitários, segurança e certificação | 🟢 CONFIRMADO |
| `@playwright/test` | `^1.65.1` | Testes E2E | Suíte E2E (`tests/e2e/`) e captura de telas de docs | 🟢 CONFIRMADO |
| `dependency-cruiser` | `^18.9.0` | Arquitetura | Análise de dependências e validação arquitetural | 🟢 CONFIRMADO |
| `madge` | `^8.0.0` | Arquitetura | Detecção de dependências circulares (`guard-circular`) | 🟢 CONFIRMADO |
| `supabase` | `^2.95.6` | Infra / CLI | CLI oficial Supabase para desenvolvimento/verificação local | 🟢 CONFIRMADO |
| `@types/node` | `^22.14.0` | Tipagens | Tipos Node.js para scripts e testes | 🟢 CONFIRMADO |
| `@types/react` | `^19.3.3` | Tipagens | Tipos React 19 | 🟢 CONFIRMADO |
| `@types/react-dom` | `^19.3.0` | Tipagens | Tipos React DOM 19 | 🟢 CONFIRMADO |
| `@types/papaparse` | `^5.5.2` | Tipagens | Tipos do parser CSV `papaparse` | 🟢 CONFIRMADO |

---

## 3. Dependências do Runtime Deno (Supabase Edge Functions)

Observadas diretamente nas funções em `supabase/functions/`:

| Dependência / Runtime | Onde é usada | Papel | Confiança |
|---|---|---|---|
| `jsr:@supabase/functions-js/edge-runtime.d.ts` | `api-gateway`, `worker-dispatcher`, etc. | Tipagens do Edge Runtime (Deno / `EdgeRuntime.waitUntil`) | 🟢 CONFIRMADO |
| `jsr:@supabase/supabase-js@2` / `esm.sh/@supabase/supabase-js@2.48.1` / `2.38.4` | Edge Functions em geral | Cliente Supabase server-side no Deno | 🟢 CONFIRMADO |
| Web Crypto API (`crypto.subtle`) | `webhook-dispatcher`, `api-gateway`, `worker-dispatcher` | Assinatura HMAC-SHA256, hash SHA-256 de API keys e JWT D8 | 🟢 CONFIRMADO |
| `npm:exceljs@4.4.0` | `import-export` | Geração assíncrona de planilhas `.xlsx` para bucket privado `exports` | 🟢 CONFIRMADO |

---

## 4. Scripts Principais (`package.json`)

| Comando | Ação Executada | Uso |
|---|---|---|
| `npm run dev` | `vite` | Desenvolvimento local (porta 3000) |
| `npm run build` | `vite build` | Build de produção em `dist/` |
| `npm run typecheck` | `tsc --noEmit` | Checagem estrita de tipos |
| `npm run lint` / `lint:root` | `biome check ...` | Lint em `src/` e na árvore raiz |
| `npm test` | `vitest run` | Suíte unitária, segurança e certificação |
| `npm run test:e2e` / `test:e2e:smoke` | `playwright test` | Testes E2E / suíte `@smoke` |
| `npm run architecture:ci` | `node scripts/architecture/check.mjs --ci --baseline` | Guard arquitetural contra baseline `0` |
| `npm run d8:verify` | `node scripts/d8/export-core.mjs --verify` | Integridade do core exportado para `worker-dispatcher` |
| `npm run smg:verify` | `node scripts/validation/checklist.mjs` | Checklist mestre (6 gates: `tsc`, arquitetura, unit, segredos, RLS migrations, Biome) |

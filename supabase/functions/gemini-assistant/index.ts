import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MODEL_NAME = 'gemini-3.5-flash-lite';
const ASSISTANT_DAILY_LIMIT = 50;

const jsonResponse = (payload: unknown, status: number) =>
    new Response(JSON.stringify(payload), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

function getSaoPauloDateKey(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    if (req.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed. Only POST is accepted.' }, 405);
    }

    const startedAt = Date.now();

    try {
        // 1. Autenticação — exige Bearer JWT do usuário ativo
        const authHeader = req.headers.get('Authorization');
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return jsonResponse({ error: 'Missing or invalid authorization header' }, 401);
        }

        const token = authHeader.slice('Bearer '.length).trim();
        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

        if (!supabaseUrl || !anonKey) {
            console.error('[gemini-assistant] SUPABASE_URL ou SUPABASE_ANON_KEY ausentes.');
            return jsonResponse({ error: 'Internal configuration error' }, 500);
        }

        const supabaseClient = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: authHeader } },
            auth: { autoRefreshToken: false, persistSession: false },
        });

        const { data: { user: caller }, error: authError } = await supabaseClient.auth.getUser(token);
        if (authError || !caller) {
            return jsonResponse({ error: 'Unauthorized: invalid or expired token' }, 401);
        }

        // 1b. Resolução de tenant e rate-limit diário por tenant (RLS-backed via ai_usage_logs)
        const { data: accessCtx, error: ctxErr } = await supabaseClient.rpc('get_auth_access_context');
        if (ctxErr || !accessCtx) {
            return jsonResponse({ error: 'Forbidden: unable to resolve tenant access context' }, 403);
        }

        const resolved = Array.isArray(accessCtx) ? accessCtx[0] : accessCtx;
        const tenantId: string | null = resolved?.effective_tenant_id || resolved?.tenant_id || null;
        if (!tenantId) {
            return jsonResponse({ error: 'Forbidden: tenant not found for authenticated user' }, 403);
        }

        const dayStartIso = `${getSaoPauloDateKey()}T00:00:00-03:00`;
        const { count: usedToday, error: usageErr } = await supabaseClient
            .from('ai_usage_logs')
            .select('id', { count: 'exact', head: true })
            .eq('tenant_id', tenantId)
            .eq('feature', 'gemini_assistant')
            .eq('status', 'success')
            .gte('created_at', dayStartIso);

        if (usageErr) {
            console.error('[gemini-assistant] Falha ao consultar ai_usage_logs:', usageErr.message);
            return jsonResponse({ error: 'Unable to verify assistant rate limit' }, 503);
        }

        const usedCount = Number(usedToday || 0);
        if (usedCount >= ASSISTANT_DAILY_LIMIT) {
            return jsonResponse(
                {
                    error: 'QUOTA_EXCEEDED',
                    message: `Limite diário de ${ASSISTANT_DAILY_LIMIT} consultas do assistente atingido hoje. Tente novamente amanhã.`,
                },
                429
            );
        }

        // 2. Chave de API do Gemini — mantida como secret seguro exclusivamente no servidor
        const geminiApiKey = (
            Deno.env.get('GEMINI_API_KEY') ||
            Deno.env.get('VITE_GEMINI_API_KEY') ||
            ''
        ).trim();

        if (!geminiApiKey || geminiApiKey === 'PLACEHOLDER_API_KEY') {
            console.error('[gemini-assistant] GEMINI_API_KEY não configurada no ambiente da Edge Function.');
            return jsonResponse({ error: 'Gemini API is not configured on server' }, 503);
        }

        const body = await req.json().catch(() => ({}));
        const mode = body.mode || 'support';

        let prompt = '';

        if (mode === 'insights') {
            const metrics = body.metrics || {};
            const m = {
                revenue: metrics.revenue || 0,
                growth: metrics.growth || 0,
                avgTicket: metrics.avgTicket || 0,
                retention: metrics.retentionRate || 'N/A',
                noShow: metrics.noShowRate || 0,
                topService: metrics.topService || 'Geral',
            };
            prompt = `Analise estes dados de barbearia (Faturamento R$ ${m.revenue}, Crescimento ${m.growth}%, Ticket R$ ${m.avgTicket}, Retenção ${m.retention}%, No-Show ${m.noShow}%, Top: ${m.topService}) e dê um conselho estratégico curto em Português do Brasil.`;
        } else {
            const userQuestion = String(body.userQuestion || '').trim();
            if (!userQuestion) {
                return jsonResponse({ error: 'Missing required field: userQuestion' }, 400);
            }

            const isEsteticaApp = body.appSlug === 'estetica';
            const productName = isEsteticaApp ? 'SMG | Sou.Manager | Estética' : 'SMG | Sou.Manager | Barber';
            const operationName = isEsteticaApp ? 'clínicas, studios e profissionais de estética' : 'barbearias e centros de estética';
            const professionalName = isEsteticaApp ? 'Profissional' : 'Barbeiro/Profissional';
            const scheduleName = isEsteticaApp ? 'Agenda de atendimentos' : 'Agendamentos e Agenda';
            const checkoutName = isEsteticaApp ? 'Finalização de atendimento' : 'Checkout, PDV e Pagamentos';

            const knowledgeBase = `
Você é o assistente virtual oficial do ${productName}, um sistema de gestão completo para ${operationName}.
Base de Conhecimento do Sistema:
1. Cadastro de Clientes: Na aba Clientes (+ Novo Cliente para adicionar nome, telefone e e-mail).
2. ${scheduleName}: Na aba Agenda, clique em qualquer horário vazio para criar um atendimento. ${professionalName}s visualizam a própria agenda conforme perfil.
3. Equipe e Profissionais: Na aba Profissionais/Equipe para cadastrar equipe, especialidades e comissões.
4. ${checkoutName}: ${isEsteticaApp ? 'Finalize o atendimento registrando o pagamento.' : 'O Checkout/PDV registra vendas rápidas e pagamentos em dinheiro, cartão e PIX.'}
5. Serviços e Produtos: Cadastro de serviços e controle de estoque de produtos e insumos.
6. Financeiro: Fechamento de caixa, fluxo de recebimentos e relatórios de comissões.
7. Perfis de Acesso: Super Admin (acesso total), Gerente/Admin (gestão completa da unidade), Barbeiro/Profissional (agenda e comandas próprias), Recepcionista (agenda e caixa).
`;
            prompt = `${knowledgeBase}\n\nPergunta do usuário: "${userQuestion}"\n\nResponda de forma concisa, amigável, prestativa e estritamente profissional em Português do Brasil.`;
        }

        // 3. Chamada direta à REST API do Google Gemini no backend
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent?key=${geminiApiKey}`;

        const geminiResponse = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [
                    {
                        parts: [{ text: prompt }]
                    }
                ],
                generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 600,
                }
            })
        });

        if (!geminiResponse.ok) {
            const errorDetails = await geminiResponse.text();
            console.error('[gemini-assistant] Falha na API Gemini:', geminiResponse.status, errorDetails);
            if (geminiResponse.status === 429) {
                return jsonResponse({ error: 'QUOTA_EXCEEDED', message: 'Cota de uso excedida.' }, 429);
            }
            return jsonResponse({ error: 'GEMINI_UPSTREAM_ERROR', status: geminiResponse.status }, 502);
        }

        const data = await geminiResponse.json();
        const responseText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const usage = data?.usageMetadata || {};
        const promptTokens = Number(usage.promptTokenCount || 0);
        const completionTokens = Number(usage.candidatesTokenCount || 0);
        const totalTokens = Number(usage.totalTokenCount || promptTokens + completionTokens);

        const { error: logErr } = await supabaseClient.from('ai_usage_logs').insert({
            tenant_id: tenantId,
            user_id: caller.id,
            feature: 'gemini_assistant',
            model: MODEL_NAME,
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: totalTokens,
            latency_ms: Date.now() - startedAt,
            cached: false,
            status: 'success',
        });

        if (logErr) {
            console.warn('[gemini-assistant] Falha ao registrar uso em ai_usage_logs:', logErr.message);
        }

        return jsonResponse(
            {
                text: responseText,
                remainingToday: Math.max(0, ASSISTANT_DAILY_LIMIT - (usedCount + 1)),
            },
            200
        );
    } catch (err: unknown) {
        const error = err as Error;
        console.error('[gemini-assistant] Erro não tratado:', error?.message);
        return jsonResponse({ error: 'Internal server error', message: error?.message }, 500);
    }
});

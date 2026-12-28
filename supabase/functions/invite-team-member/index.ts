import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const supabaseAdmin = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
            { auth: { autoRefreshToken: false, persistSession: false } }
        );

        const authHeader = req.headers.get('Authorization');
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return new Response(JSON.stringify({ error: 'Missing or invalid authorization header' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        const token = authHeader.slice('Bearer '.length).trim();
        const { data: { user: caller }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !caller) {
            return new Response(JSON.stringify({ error: 'Unauthorized: invalid token' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        // Validar chamador (owner/manager/admin do tenant) via RPC com o JWT do
        // chamador no header Authorization, para que toda a logica de negocio
        // (D2 role, D3 limite, dedupe) rode no banco com auth.uid() correto.
        const callerClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_ANON_KEY') ?? '',
            {
                auth: { persistSession: false, autoRefreshToken: false },
                global: { headers: { Authorization: `Bearer ${token}` } },
            }
        );

        const { action, invitation_id, email, role, tenant_id, redirect_url } = await req.json();
        const isResend = action === 'resend';

        if (isResend) {
            if (!invitation_id) {
                return new Response(JSON.stringify({ error: 'Missing required field: invitation_id' }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                });
            }
        } else if (!email || !role || !tenant_id) {
            return new Response(JSON.stringify({ error: 'Missing required fields: email, role, tenant_id' }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        // A expiração de convites pendentes vencidos ocorre atomicamente na RPC
        // public.invite_team_member (após validar que o chamador é gestor do tenant),
        // e public.resend_invite renova token e expires_at para convites pendentes.
        const { data: invite, error: inviteError } = isResend
            ? await callerClient.rpc('resend_invite', {
                p_invitation_id: invitation_id,
            }).single()
            : await callerClient.rpc('invite_team_member', {
                p_tenant_id: tenant_id,
                p_email: email,
                p_role: role,
            }).single();

        if (inviteError || !invite) {
            console.error(isResend ? 'resend_invite rpc error:' : 'invite_team_member rpc error:', JSON.stringify(inviteError, null, 2));
            return new Response(JSON.stringify({
                error: inviteError?.message || (isResend ? 'Convite não encontrado, expirado ou não está mais pendente. Crie um novo convite.' : 'Falha ao criar convite'),
                code: inviteError?.code || null,
                details: inviteError?.details || null,
                hint: inviteError?.hint || null,
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        // D4: envio do email pelo canal SMTP da Supabase Auth + link compartilhável.
        // redirect_to deve estar na lista de "Redirect URLs" do projeto (aceite da 6.0.3).
        // O token do convite (team_invitations) e anexado a URL para que o link do email
        // desembarque em /#/accept-invite/<token> e tambem fique disponivel ao gestor para copia.
        const appUrl = (redirect_url as string | undefined)?.trim() || Deno.env.get('APP_URL') || '';
        const inviteUrl = appUrl ? `${appUrl.replace(/\/+$/, '')}/#/accept-invite/${invite.token}` : null;
        let emailError: { message?: string } | null = null;

        if (inviteUrl) {
            const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(String(invite.email), {
                redirectTo: inviteUrl,
                data: { invite_role: invite.role },
            });
            emailError = error;
            if (emailError) {
                console.error('inviteUserByEmail error:', JSON.stringify(emailError, null, 2));
            }
        } else {
            emailError = { message: 'APP_URL not configured — invite link must be shared manually' };
        }

        return new Response(JSON.stringify({
            invite: {
                id: invite.id,
                email: invite.email,
                role: invite.role,
                status: invite.status,
                expires_at: invite.expires_at,
                token: invite.token,
                invite_url: inviteUrl,
            },
            email: emailError ? { sent: false, error: emailError.message } : { sent: true },
        }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

    } catch (err: any) {
        console.error('Unexpected error:', JSON.stringify(err, null, 2));
        return new Response(JSON.stringify({
            error: err.message || 'Internal server error',
        }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }
});

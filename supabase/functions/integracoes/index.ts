// Mostra no painel QUAIS chaves estão configuradas (nunca o valor). Só ADMIN.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

function env(name: string, required = true): string {
  const v = Deno.env.get(name) ?? "";
  if (required && !v) throw new HttpError(503, `Configuração pendente: defina o segredo ${name} em Edge Functions > Secrets.`);
  return v;
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Cliente com service_role (ignora RLS) — use só depois de checar permissão. */
function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
}

/** Usuário logado + papel, a partir do JWT enviado pelo site. */
async function currentUser(req: Request): Promise<{ id: string; role: string; email: string } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const admin = adminClient();
  const { data } = await admin.auth.getUser(auth.slice(7));
  if (!data.user) return null;
  const { data: profile } = await admin.from("profiles").select("role, status").eq("id", data.user.id).maybeSingle();
  if (!profile || profile.status === "BLOQUEADO") return null;
  return { id: data.user.id, role: profile.role, email: data.user.email ?? "" };
}

async function requireRole(req: Request, roles: string[]) {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Entre na sua conta.");
  if (!roles.includes(user.role)) throw new HttpError(403, "Seu usuário não tem acesso a esta função.");
  return user;
}

const CHECKS: Record<string, string[]> = {
  melhor_envio: ["MELHOR_ENVIO_TOKEN", "MELHOR_ENVIO_CEP_ORIGEM"],
  mercado_pago: ["MP_ACCESS_TOKEN"],
  mp_webhook: ["MP_WEBHOOK_SECRET"],
  site_url: ["SITE_URL"],
  email: ["RESEND_API_KEY", "EMAIL_FROM"],
  whatsapp: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"],
  nfe: ["FOCUS_NFE_TOKEN", "FOCUS_NFE_CNPJ"],
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    await requireRole(req, ["ADMIN"]);
    const status: Record<string, boolean> = {};
    for (const [k, names] of Object.entries(CHECKS)) status[k] = names.every((n) => !!Deno.env.get(n));
    status.ia = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"].some((n) => !!Deno.env.get(n));
    status.nfe_producao = Deno.env.get("FOCUS_NFE_AMBIENTE") === "producao";
    return json({ status });
  } catch (e) {
    const err = e as HttpError;
    return json({ error: err.message ?? "Erro" }, err.status ?? 500);
  }
});

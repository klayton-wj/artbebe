// Aviso de pagamento do Mercado Pago (webhook). Público, mas confere tudo na API do Mercado Pago.
// ---------- utilitários (iguais nas 3 funções; arquivo único para colar no painel do Supabase) ----------
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function env(name: string, required = true): string {
  const v = Deno.env.get(name) ?? "";
  if (required && !v) throw new HttpError(503, `Configuração pendente: defina o segredo ${name} em Edge Functions > Secrets.`);
  return v;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Cliente com service_role (ignora RLS) — use só depois de checar permissão. */
export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
}

/** Usuário logado + papel, a partir do JWT enviado pelo site. */
export async function currentUser(req: Request): Promise<{ id: string; role: string; email: string } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const admin = adminClient();
  const { data } = await admin.auth.getUser(auth.slice(7));
  if (!data.user) return null;
  const { data: profile } = await admin.from("profiles").select("role, status").eq("id", data.user.id).maybeSingle();
  if (!profile || profile.status === "BLOQUEADO") return null;
  return { id: data.user.id, role: profile.role, email: data.user.email ?? "" };
}

export async function requireRole(req: Request, roles: string[]) {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Entre na sua conta.");
  if (!roles.includes(user.role)) throw new HttpError(403, "Seu usuário não tem acesso a esta função.");
  return user;
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      return await fn(req);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      console.error(err);
      return json({ error: err instanceof Error ? err.message : String(err) }, status);
    }
  };
}
// ---------- função ----------
// Recebe o aviso do Mercado Pago, confere o pagamento direto na API dele e confirma o pedido no banco.
// Nunca confia no corpo do aviso: sempre busca o pagamento pelo id com o token.
// Segredos: MP_ACCESS_TOKEN; MP_WEBHOOK_SECRET (assinatura secreta do painel do Mercado Pago; recomendado).

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(handle(async (req) => {
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({}));
  const type = body.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const id = String(body.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "");
  if (type !== "payment" || !id) return json({ ignored: true });

  const secret = Deno.env.get("MP_WEBHOOK_SECRET");
  if (secret) {
    const sig = Object.fromEntries((req.headers.get("x-signature") ?? "").split(",").map((p) => p.trim().split("=")));
    const manifest = `id:${id.toLowerCase()};request-id:${req.headers.get("x-request-id") ?? ""};ts:${sig.ts ?? ""};`;
    if (!sig.v1 || (await hmacHex(secret, manifest)) !== sig.v1) throw new HttpError(401, "Assinatura inválida.");
  }

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, { headers: { Authorization: `Bearer ${env("MP_ACCESS_TOKEN")}` } });
  const p = await res.json();
  if (!res.ok) throw new HttpError(502, "Não consegui consultar o pagamento no Mercado Pago.");
  if (p.status !== "approved" || !p.external_reference) return json({ status: p.status });

  const method = ["bank_transfer", "pix"].includes(p.payment_type_id) || p.payment_method_id === "pix" ? "PIX"
    : p.payment_type_id === "ticket" ? "BOLETO" : "CARTAO";
  const fee = Math.round(((p.fee_details ?? []) as { amount: number }[]).reduce((s, f) => s + Number(f.amount || 0), 0) * 100);
  const { data, error } = await adminClient().rpc("confirm_order_payment", {
    p_order_id: p.external_reference, p_provider: "MERCADO_PAGO", p_provider_payment_id: String(p.id), p_method: method,
    p_amount_cents: Math.round(Number(p.transaction_amount) * 100), p_fee_cents: fee,
    p_raw: { id: p.id, status: p.status, payment_type_id: p.payment_type_id, installments: p.installments, date_approved: p.date_approved },
  });
  if (error) throw error;
  return json(data);
}));

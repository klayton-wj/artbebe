// Pagamento do pedido pelo Mercado Pago. Só o dono do pedido (ou a equipe).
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
// Cria o pagamento do pedido no Mercado Pago (Checkout Pro: Pix, cartão em até N vezes, boleto).
// O cliente é levado para a página segura do Mercado Pago; o aviso de "pago" chega na função mp-webhook.
// Segredos: MP_ACCESS_TOKEN (produção ou teste), SITE_URL (ex.: https://artbebe.com.br).
// Sem MP_ACCESS_TOKEN o site mostra "Finalizar pelo WhatsApp".

Deno.serve(handle(async (req) => {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Entre na sua conta.");
  const { order_id } = await req.json().catch(() => ({}));
  if (!order_id) throw new HttpError(400, "Pedido não informado.");

  const db = adminClient();
  const { data: o, error } = await db.from("orders")
    .select("id, number, customer_id, status, total_cents, customer_snapshot, order_items(product_name, variant_name, quantity)")
    .eq("id", order_id).maybeSingle();
  if (error) throw error;
  if (!o) throw new HttpError(404, "Pedido não encontrado.");
  const staff = ["ADMIN", "ATENDIMENTO"].includes(user.role);
  if (o.customer_id !== user.id && !staff) throw new HttpError(403, "Este pedido não é seu.");
  if (o.status !== "AGUARDANDO_PAGAMENTO") throw new HttpError(409, "Este pedido já foi pago ou foi cancelado.");

  const token = Deno.env.get("MP_ACCESS_TOKEN");
  const { data: s } = await db.from("settings").select("payments_online_enabled, max_installments, unpaid_order_expiry_minutes").maybeSingle();
  if (!token || !s?.payments_online_enabled) {
    return json({ configured: false, message: "O pagamento online ainda não está ligado. Finalize pelo WhatsApp." });
  }

  const site = (Deno.env.get("SITE_URL") || req.headers.get("origin") || "").replace(/\/$/, "");
  const back = (r: string) => `${site}/pedido/?n=${encodeURIComponent(o.number)}&r=${r}`;
  const expires = new Date(Date.now() + (s.unpaid_order_expiry_minutes ?? 60) * 60000).toISOString();
  const name = String(o.customer_snapshot?.name ?? "");
  const description = (o.order_items ?? []).map((i: { quantity: number; product_name: string; variant_name: string | null }) =>
    `${i.quantity}x ${i.product_name}${i.variant_name ? ` (${i.variant_name})` : ""}`).join(", ").slice(0, 250);

  const pref = {
    items: [{ id: o.number, title: `Pedido ${o.number} - Art Bebê`, description, quantity: 1, currency_id: "BRL", unit_price: o.total_cents / 100 }],
    payer: { name: name.split(" ")[0], surname: name.split(" ").slice(1).join(" "), email: o.customer_snapshot?.email || user.email },
    external_reference: o.id,
    statement_descriptor: "ARTBEBE",
    notification_url: `${env("SUPABASE_URL")}/functions/v1/mp-webhook`,
    back_urls: { success: back("ok"), pending: back("pendente"), failure: back("erro") },
    auto_return: "approved",
    payment_methods: { installments: s.max_installments ?? 3 },
    expires: true, expiration_date_to: expires, date_of_expiration: expires,
  };
  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Idempotency-Key": `${o.id}-${Date.now()}` },
    body: JSON.stringify(pref),
  });
  const body = await res.json();
  if (!res.ok) { console.error(body); throw new HttpError(502, "O Mercado Pago recusou o pagamento. Tente de novo ou finalize pelo WhatsApp."); }
  const sandbox = token.startsWith("TEST-");
  return json({ configured: true, url: sandbox ? body.sandbox_init_point : body.init_point });
}));

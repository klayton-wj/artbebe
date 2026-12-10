// Pedidos e estoque dos marketplaces via integrador (Bling, Tiny, Make, Zapier).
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
// Porta de entrada para pedidos e estoque dos marketplaces (Mercado Livre, Shopee, Magalu) por um integrador:
// Bling, Tiny/Olist, Make ou Zapier. Assim a Art Bebê não precisa de uma integração própria com cada marketplace.
// Segredo: o painel mostra (Integrações > "Segredo do integrador"); mande no cabeçalho x-integration-secret.
//
// POST { "action": "pedido", "channel": "MERCADO_LIVRE" | "SHOPEE" | "MAGALU",
//        "external_order_id": "2000123", "buyer": {"name","document","email","phone"},
//        "shipping_address": {"cep","street","number","complement","district","city","state"},
//        "items": [{"sku":"KIT-LINHO-AZUL","quantity":1,"unit_price_cents":55000,"external_item_id":"MLB123","external_variation_id":""}],
//        "ship_by": "2026-12-12T18:00:00-03:00", "total_cents": 55000, "marketplace_fee_cents": 7000, "shipping_cost_cents": 0 }
// POST { "action": "estoque" }  -> lista SKU e quantidade disponível para o integrador atualizar os anúncios.
// POST { "action": "enviado", "channel": "...", "external_order_id": "...", "tracking_code": "..." }

const CHANNELS = ["MERCADO_LIVRE", "SHOPEE", "MAGALU"];

Deno.serve(handle(async (req) => {
  const db = adminClient();
  const { data: secret } = await db.rpc("internal_secret", { p_name: "integration_secret" });
  if (!secret || req.headers.get("x-integration-secret") !== secret) throw new HttpError(401, "Segredo inválido.");
  const b = await req.json().catch(() => ({}));

  if (b.action === "estoque") {
    const { data: vs, error } = await db.from("product_variants").select("id, sku, active, products!inner(active)").eq("active", true);
    if (error) throw error;
    const ids = (vs ?? []).filter((v: { products: { active: boolean } }) => v.products?.active).map((v: { id: string }) => v.id);
    const { data: av } = await db.rpc("get_availability", { p_variant_ids: ids });
    return json({ items: (vs ?? []).map((v: { id: string; sku: string }) => ({ sku: v.sku, available: (av ?? []).find((a: { variant_id: string }) => a.variant_id === v.id)?.available ?? null })) });
  }

  if (!CHANNELS.includes(b.channel)) throw new HttpError(400, `Canal inválido. Use ${CHANNELS.join(", ")}.`);

  if (b.action === "enviado") {
    const { data: o } = await db.from("orders").select("id").eq("channel", b.channel).eq("external_order_id", String(b.external_order_id)).maybeSingle();
    if (!o) throw new HttpError(404, "Pedido não encontrado.");
    await db.from("orders").update({ status: "ENVIADO", tracking_code: b.tracking_code ?? null, shipped_at: new Date().toISOString() }).eq("id", o.id);
    return json({ ok: true });
  }

  if (b.action !== "pedido") throw new HttpError(400, "Ação inválida.");
  if (!b.external_order_id || !Array.isArray(b.items) || !b.items.length) throw new HttpError(400, "Pedido sem número ou sem itens.");
  const { data, error } = await db.rpc("import_marketplace_order", {
    p_channel: b.channel, p_external_order_id: String(b.external_order_id), p_buyer: b.buyer ?? {},
    p_shipping_address: b.shipping_address ?? null, p_items: b.items, p_ship_by: b.ship_by ?? null,
    p_total_cents: Number(b.total_cents ?? 0), p_marketplace_fee_cents: Number(b.marketplace_fee_cents ?? 0),
    p_shipping_cost_cents: Number(b.shipping_cost_cents ?? 0), p_paid_at: b.paid_at ?? new Date().toISOString(),
  });
  if (error) throw error;
  return json(data);
}));

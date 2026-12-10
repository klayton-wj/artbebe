// Gera a etiqueta de envio de um pedido no Melhor Envio (compra com o saldo da carteira).
// Só equipe (ADMIN, ATENDIMENTO, PRODUCAO). Teste primeiro com MELHOR_ENVIO_SANDBOX=true.
// Segredos: MELHOR_ENVIO_TOKEN, MELHOR_ENVIO_REMETENTE (JSON com os dados da fábrica:
// {"name","phone","email","company_document","address","number","complement","district","city","state_abbr","postal_code"})
// Sem nota fiscal, o envio sai com declaração de conteúdo (non_commercial = true).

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
const host = () => (Deno.env.get("MELHOR_ENVIO_SANDBOX") === "true" ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br");

async function me(path: string, body: unknown) {
  const res = await fetch(`${host()}/api/v2/me/${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${env("MELHOR_ENVIO_TOKEN")}`,
      "User-Agent": `Art Bebe (${env("MELHOR_ENVIO_EMAIL", false) || "contato@artbebe.com.br"})`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Melhor Envio (${path}): ${data?.message ?? JSON.stringify(data?.errors ?? res.status)}`);
  return data;
}

Deno.serve(handle(async (req) => {
  await requireRole(req, ["ADMIN", "ATENDIMENTO", "PRODUCAO"]);
  const { order_id, service_id } = (await req.json()) as { order_id: string; service_id: number };
  if (!order_id || !service_id) throw new HttpError(400, "Informe o pedido e o serviço de envio.");

  const db = adminClient();
  const { data: order } = await db.from("orders")
    .select("id, number, customer_snapshot, shipping_address, total_cents, order_items(quantity, product_name, unit_price_cents, variant_id)")
    .eq("id", order_id).single();
  if (!order) throw new HttpError(404, "Pedido não encontrado.");
  const a = order.shipping_address as Record<string, string> | null;
  if (!a?.cep) throw new HttpError(400, "O pedido não tem endereço de entrega.");
  const c = order.customer_snapshot as Record<string, string>;

  const ids = order.order_items.map((i: { variant_id: string }) => i.variant_id);
  const { data: variants } = await db.from("product_variants").select("id, weight_grams, length_cm, width_cm, height_cm").in("id", ids);
  const weight = order.order_items.reduce((s: number, i: { variant_id: string; quantity: number }) =>
    s + (variants?.find((v) => v.id === i.variant_id)?.weight_grams || 500) * i.quantity, 0) / 1000;

  const doc = String(c.document ?? "").replace(/\D/g, "");
  const cart = await me("cart", {
    service: service_id,
    from: JSON.parse(env("MELHOR_ENVIO_REMETENTE")),
    to: {
      name: c.name, phone: String(c.phone ?? "").replace(/\D/g, ""), email: c.email ?? undefined,
      ...(doc.length === 14 ? { company_document: doc } : doc.length === 11 ? { document: doc } : {}),
      address: a.street, number: a.number, complement: a.complement ?? "", district: a.district,
      city: a.city, state_abbr: a.state, postal_code: String(a.cep).replace(/\D/g, ""), country_id: "BR",
    },
    products: order.order_items.map((i: { product_name: string; quantity: number; unit_price_cents: number }) =>
      ({ name: i.product_name, quantity: i.quantity, unitary_value: i.unit_price_cents / 100 })),
    volumes: [{ height: 15, width: 30, length: 40, weight: Math.max(weight, 0.3) }],
    options: { insurance_value: order.total_cents / 100, receipt: false, own_hand: false, reverse: false, non_commercial: true, tags: [{ tag: order.number }] },
  });

  await me("shipment/checkout", { orders: [cart.id] });
  await me("shipment/generate", { orders: [cart.id] });
  const printed = await me("shipment/print", { mode: "public", orders: [cart.id] });

  const { data: ship, error } = await db.from("shipments").insert({
    order_id, provider: "melhorenvio", external_id: cart.id, service: String(service_id),
    carrier: cart?.service?.company?.name ?? null, label_url: printed.url, price_cents: Math.round(Number(cart.price ?? 0) * 100),
    status: "GERADA", raw: cart,
  }).select("id, label_url").single();
  if (error) throw error;
  await db.from("orders").update({ shipping_cost_cents: Math.round(Number(cart.price ?? 0) * 100) }).eq("id", order_id);

  return json({ shipment_id: ship.id, label_url: ship.label_url });
}));

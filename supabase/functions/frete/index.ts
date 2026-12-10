// Cotação de frete (Melhor Envio). Público: o carrinho chama sem login.
// Segredos: MELHOR_ENVIO_TOKEN, MELHOR_ENVIO_CEP_ORIGEM (CEP da fábrica),
// MELHOR_ENVIO_EMAIL (contato no User-Agent), MELHOR_ENVIO_SANDBOX=true para testes.
// Grava a cotação em shipping_quotes: o pedido usa o preço gravado, nunca o do navegador.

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
type Item = { variant_id: string; quantity: number };

Deno.serve(handle(async (req) => {
  const { cep, items } = (await req.json()) as { cep: string; items: Item[] };
  const to = String(cep ?? "").replace(/\D/g, "");
  if (to.length !== 8) throw new HttpError(400, "CEP inválido.");
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, "Carrinho vazio.");

  const db = adminClient();
  const { data: variants, error } = await db.from("product_variants")
    .select("id, retail_price_cents, weight_grams, length_cm, width_cm, height_cm")
    .in("id", items.map((i) => i.variant_id));
  if (error) throw error;
  const { data: settings } = await db.from("settings").select("free_shipping_min_cents").single();

  const subtotal = items.reduce((s, i) => s + (variants?.find((v) => v.id === i.variant_id)?.retail_price_cents ?? 0) * i.quantity, 0);
  const products = items.map((i) => {
    const v = variants?.find((x) => x.id === i.variant_id);
    return {
      id: i.variant_id,
      width: Number(v?.width_cm) || 20,
      height: Number(v?.height_cm) || 10,
      length: Number(v?.length_cm) || 30,
      weight: Math.max((v?.weight_grams || 500) / 1000, 0.1),
      insurance_value: (v?.retail_price_cents ?? 0) / 100,
      quantity: i.quantity,
    };
  });

  const host = Deno.env.get("MELHOR_ENVIO_SANDBOX") === "true" ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br";
  const res = await fetch(`${host}/api/v2/me/shipment/calculate`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${env("MELHOR_ENVIO_TOKEN")}`,
      "User-Agent": `Art Bebe (${env("MELHOR_ENVIO_EMAIL", false) || "contato@artbebe.com.br"})`,
    },
    body: JSON.stringify({ from: { postal_code: env("MELHOR_ENVIO_CEP_ORIGEM") }, to: { postal_code: to }, products }),
  });
  const data = await res.json();
  if (!res.ok) throw new HttpError(502, `Não foi possível calcular o frete agora (${data?.message ?? res.status}).`);

  type Service = { id: number; name: string; price?: string; custom_price?: string; delivery_time?: number; custom_delivery_time?: number; error?: string; company?: { name: string; picture?: string } };
  const free = settings?.free_shipping_min_cents != null && subtotal >= settings.free_shipping_min_cents;
  let options = (data as Service[])
    .filter((s) => !s.error && (s.custom_price || s.price))
    .map((s) => {
      const cost = Math.round(Number(s.custom_price ?? s.price) * 100);
      return {
        code: String(s.id),
        name: `${s.company?.name ?? ""} ${s.name}`.trim(),
        carrier: s.company?.name ?? "",
        logo: s.company?.picture ?? null,
        price_cents: cost,
        carrier_cost_cents: cost,
        days: s.custom_delivery_time ?? s.delivery_time ?? null,
      };
    })
    .sort((a, b) => a.price_cents - b.price_cents);

  if (free && options.length) options = options.map((o, idx) => (idx === 0 ? { ...o, name: `${o.name} — Frete grátis`, price_cents: 0 } : o));

  const user = await currentUser(req);
  const { data: quote, error: qErr } = await db.from("shipping_quotes")
    .insert({ cep: to, options, profile_id: user?.id ?? null }).select("id, expires_at").single();
  if (qErr) throw qErr;

  return json({ quote_id: quote.id, expires_at: quote.expires_at, free_shipping: free, options });
}));

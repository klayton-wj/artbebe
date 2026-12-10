// Nota fiscal eletrônica (NF-e) do pedido pela Focus NFe.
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
// Emite e consulta a NF-e do pedido pela Focus NFe (https://focusnfe.com.br). Só dono e atendimento.
// Segredos: FOCUS_NFE_TOKEN, FOCUS_NFE_CNPJ (CNPJ da Art Bebê, só dígitos), FOCUS_NFE_AMBIENTE = homologacao | producao.
// Opcionais (confirme com o contador): NFE_CSOSN (padrão 102, Simples Nacional sem crédito),
//   NFE_UF_EMITENTE (padrão SP), NFE_NATUREZA (padrão "Venda de mercadoria").
// Teste SEMPRE em homologação antes: a nota de homologação não tem valor fiscal.

const base = () => Deno.env.get("FOCUS_NFE_AMBIENTE") === "producao" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br";
const authz = () => "Basic " + btoa(`${env("FOCUS_NFE_TOKEN")}:`);
const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");

async function emitir(orderId: string) {
  const db = adminClient();
  const { data: s } = await db.from("settings").select("nfe_enabled, default_ncm").maybeSingle();
  if (!s?.nfe_enabled) throw new HttpError(409, "A emissão de nota está desligada em Configurações.");
  const { data: o, error } = await db.from("orders")
    .select("id, number, status, pricing_mode, customer_snapshot, shipping_address, shipping_cents, discount_cents, total_cents, order_items(sku, product_name, variant_name, quantity, unit_price_cents, variant_id)")
    .eq("id", orderId).maybeSingle();
  if (error) throw error;
  if (!o) throw new HttpError(404, "Pedido não encontrado.");
  if (["AGUARDANDO_PAGAMENTO", "CANCELADO"].includes(o.status)) throw new HttpError(409, "Só pedidos pagos recebem nota.");
  const addr = o.shipping_address;
  if (!addr?.cep) throw new HttpError(409, "Pedido sem endereço: a nota precisa do endereço do cliente.");
  const doc = digits(o.customer_snapshot?.document);
  if (doc.length !== 11 && doc.length !== 14) throw new HttpError(409, "Pedido sem CPF ou CNPJ do cliente.");

  const variantIds = o.order_items.map((i: { variant_id: string }) => i.variant_id).filter(Boolean);
  const { data: ncms } = await db.from("product_variants").select("id, products(ncm)").in("id", variantIds);
  const ncmOf = (vid: string) => digits((ncms ?? []).find((n: { id: string }) => n.id === vid)?.products?.ncm) || digits(s.default_ncm);
  const ufEmit = Deno.env.get("NFE_UF_EMITENTE") || "SP";
  const interna = addr.state === ufEmit;
  const consumidorFinal = o.pricing_mode === "VAREJO" || doc.length === 11;
  const cfop = interna ? "5102" : consumidorFinal ? "6108" : "6102";
  const csosn = Deno.env.get("NFE_CSOSN") || "102";

  const { data: inv } = await db.from("invoices").select("reference, status").eq("order_id", o.id).maybeSingle();
  if (inv?.status === "AUTORIZADA") throw new HttpError(409, "Este pedido já tem nota autorizada.");
  const ref = inv?.reference ?? `${o.number}-${Date.now().toString(36)}`;

  const payload = {
    natureza_operacao: Deno.env.get("NFE_NATUREZA") || "Venda de mercadoria",
    data_emissao: new Date().toISOString(),
    tipo_documento: 1, finalidade_emissao: 1, presenca_comprador: 2,
    local_destino: interna ? 1 : 2, consumidor_final: consumidorFinal ? 1 : 0,
    cnpj_emitente: env("FOCUS_NFE_CNPJ"),
    nome_destinatario: o.customer_snapshot?.name,
    ...(doc.length === 11 ? { cpf_destinatario: doc } : { cnpj_destinatario: doc }),
    indicador_inscricao_estadual_destinatario: 9,
    telefone_destinatario: digits(o.customer_snapshot?.phone) || undefined,
    email_destinatario: o.customer_snapshot?.email || undefined,
    logradouro_destinatario: addr.street, numero_destinatario: addr.number, complemento_destinatario: addr.complement || undefined,
    bairro_destinatario: addr.district, municipio_destinatario: addr.city, uf_destinatario: addr.state, cep_destinatario: digits(addr.cep),
    valor_frete: (o.shipping_cents ?? 0) / 100, valor_desconto: (o.discount_cents ?? 0) / 100,
    modalidade_frete: o.shipping_cents > 0 ? 0 : 9,
    items: o.order_items.map((i: { sku: string; product_name: string; variant_name: string | null; quantity: number; unit_price_cents: number; variant_id: string }, n: number) => ({
      numero_item: n + 1, codigo_produto: i.sku,
      descricao: `${i.product_name}${i.variant_name ? ` - ${i.variant_name}` : ""}`.slice(0, 120),
      cfop, unidade_comercial: "UN", quantidade_comercial: i.quantity, valor_unitario_comercial: i.unit_price_cents / 100,
      unidade_tributavel: "UN", quantidade_tributavel: i.quantity, valor_unitario_tributavel: i.unit_price_cents / 100,
      valor_bruto: (i.unit_price_cents * i.quantity) / 100, codigo_ncm: ncmOf(i.variant_id),
      icms_origem: 0, icms_situacao_tributaria: csosn, pis_situacao_tributaria: "07", cofins_situacao_tributaria: "07",
    })),
  };

  const res = await fetch(`${base()}/v2/nfe?ref=${encodeURIComponent(ref)}`, {
    method: "POST", headers: { Authorization: authz(), "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  const ok = res.ok || res.status === 202;
  await db.from("invoices").upsert({
    order_id: o.id, provider: "FOCUS_NFE", reference: ref,
    status: ok ? "PROCESSANDO" : "ERRO", error: ok ? null : (body.mensagem ?? JSON.stringify(body)).slice(0, 800), raw: body,
  }, { onConflict: "order_id" });
  if (!ok) throw new HttpError(502, `A nota foi recusada: ${body.mensagem ?? res.status}`);
  return { status: "PROCESSANDO", reference: ref };
}

async function consultar(orderId: string) {
  const db = adminClient();
  const { data: inv } = await db.from("invoices").select("reference").eq("order_id", orderId).maybeSingle();
  if (!inv) throw new HttpError(404, "Este pedido ainda não tem nota.");
  const res = await fetch(`${base()}/v2/nfe/${encodeURIComponent(inv.reference)}?completa=0`, { headers: { Authorization: authz() } });
  const b = await res.json().catch(() => ({}));
  const st = b.status === "autorizado" ? "AUTORIZADA" : b.status === "cancelado" ? "CANCELADA"
    : String(b.status ?? "").startsWith("erro") ? "ERRO" : "PROCESSANDO";
  const abs = (p?: string) => (p ? (p.startsWith("http") ? p : `${base()}${p}`) : null);
  const row = {
    status: st, number: b.numero ?? null, series: b.serie ?? null, access_key: b.chave_nfe ?? null,
    pdf_url: abs(b.caminho_danfe), xml_url: abs(b.caminho_xml_nota_fiscal),
    error: st === "ERRO" ? (b.mensagem_sefaz ?? b.mensagem ?? null) : null, raw: b,
  };
  await db.from("invoices").update(row).eq("order_id", orderId);
  return row;
}

Deno.serve(handle(async (req) => {
  await requireRole(req, ["ADMIN", "ATENDIMENTO"]);
  const { action, order_id } = await req.json().catch(() => ({}));
  if (!order_id) throw new HttpError(400, "Pedido não informado.");
  if (action === "emitir") return json(await emitir(order_id));
  if (action === "consultar") return json(await consultar(order_id));
  throw new HttpError(400, "Ação inválida.");
}));

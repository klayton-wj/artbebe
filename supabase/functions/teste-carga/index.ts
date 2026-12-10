// Teste de carga e de permissões do sistema de gestão, no estilo k6 (usuários virtuais, cenários, checagens, p95),
// rodando dentro do próprio Supabase: as senhas das contas de teste são aleatórias, nunca saem daqui, e as contas
// ficam BLOQUEADAS no fim. Chamada só com o segredo do cron (Vault).
// Corpo: { "duracao": 60, "donos": 10 }
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MARK = "[TESTE DE CARGA]";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

type Role = "DONO" | "ATENDIMENTO" | "PRODUCAO" | "CLIENTE" | "VISITANTE";
type Hit = { screen: string; name: string; method?: string; path: string; body?: unknown; expect: "ok" | "deny"; prefer?: string };
type Stat = { role: Role; screen: string; name: string; expect: string; n: number; fail: number; ms: number[]; samples: { status: number; body: string }[] };

const stats = new Map<string, Stat>();
const leaks: { role: Role; screen: string; name: string; status: number; body: string }[] = [];
let total = 0;

function record(role: Role, h: Hit, ok: boolean, ms: number, status: number, body: string) {
  const k = `${role}|${h.screen}|${h.name}`;
  const s = stats.get(k) ?? { role, screen: h.screen, name: h.name, expect: h.expect, n: 0, fail: 0, ms: [], samples: [] };
  s.n++; s.ms.push(ms); total++;
  if (!ok) { s.fail++; if (s.samples.length < 3) s.samples.push({ status, body: body.slice(0, 240) }); }
  stats.set(k, s);
}

async function call(token: string | null, h: Hit) {
  const t0 = performance.now();
  let status = 0, body = "";
  try {
    const r = await fetch(`${URL_}${h.path}`, {
      method: h.method ?? (h.body !== undefined ? "POST" : "GET"),
      headers: { apikey: ANON, Authorization: `Bearer ${token ?? ANON}`, "Content-Type": "application/json", Accept: "application/json", ...(h.prefer ? { Prefer: h.prefer } : {}) },
      body: h.body !== undefined ? JSON.stringify(h.body) : undefined,
    });
    status = r.status; body = await r.text();
  } catch (e) { body = String(e); }
  return { status, body, ms: performance.now() - t0 };
}

async function hit(role: Role, token: string | null, h: Hit) {
  const { status, body, ms } = await call(token, h);
  const b = body.trim();
  let ok: boolean;
  if (h.expect === "ok") ok = status >= 200 && status < 300;
  else {
    const empty = b === "" || b === "[]" || b === "null" || b === "{}";
    ok = status >= 400 || empty;
    if (!ok) leaks.push({ role, screen: h.screen, name: h.name, status, body: b.slice(0, 200) });
  }
  record(role, h, ok, ms, status, body);
  return { status, body };
}

const today = () => new Date().toISOString().slice(0, 10);
const rpc = (fn: string, args: Record<string, unknown> = {}) => ({ path: `/rest/v1/rpc/${fn}`, body: args });
const ORDERS_SELECT = "id,number,channel,status,pricing_mode,created_at,paid_at,ship_by,estimated_delivery_at,total_cents,shipping_cents,shipping_method,tracking_code,notes,internal_notes,priority,external_order_id,gift_list_id,packed_at,customer_snapshot,shipping_address,order_items(id,product_name,variant_name,quantity,unit_price_cents,customization,variant_id),production_tasks(id,status,title,customization,customization_required),shipments(id,carrier,service,tracking_code,label_url,status,created_at),invoices(status,number,pdf_url,xml_url,error)";

// Telas do dono (o que cada tela pede ao banco)
function ownerFlow(ctx: Ctx): Hit[] {
  const m = today().slice(0, 7) + "-01";
  return [
    { screen: "Visão geral", name: "dashboard_summary", ...rpc("dashboard_summary"), expect: "ok" },
    { screen: "Visão geral", name: "finance_summary", ...rpc("finance_summary", { p_month: m }), expect: "ok" },
    { screen: "Visão geral", name: "vendas 30 dias", path: `/rest/v1/orders?select=paid_at,total_cents&paid_at=gte.${new Date(Date.now() - 30 * 864e5).toISOString()}&status=neq.CANCELADO`, expect: "ok" },
    { screen: "Alertas", name: "estoque abaixo do mínimo", path: "/rest/v1/v_stock_position?select=id&below_min=eq.true&active=eq.true", expect: "ok" },
    { screen: "Alertas", name: "contas vencidas", path: `/rest/v1/finance_entries?select=id&kind=eq.PAGAR&paid_at=is.null&due_date=lt.${today()}`, expect: "ok" },
    { screen: "Busca geral", name: "buscar pedido/produto", path: "/rest/v1/products?select=name,slug,reference&or=(name.ilike.*kit*,reference.ilike.*kit*)&limit=5", expect: "ok" },
    { screen: "Pedidos", name: "lista completa", path: `/rest/v1/orders?select=${ORDERS_SELECT}&order=created_at.desc&limit=500`, expect: "ok" },
    { screen: "Clientes", name: "customers_overview", ...rpc("customers_overview", { p_search: null, p_segment: null }), expect: "ok" },
    { screen: "Produtos", name: "lista com variações e atacado", path: "/rest/v1/products?select=id,name,slug,images,active,product_variants(id,sku,name,retail_price_cents,active,wholesale_prices(min_qty,unit_price_cents))&order=name", expect: "ok" },
    { screen: "Estoque", name: "posição de estoque", path: "/rest/v1/v_stock_position?select=*&active=eq.true&order=name", expect: "ok" },
    { screen: "Estoque", name: "kardex do item", path: `/rest/v1/v_stock_movements?select=*&inventory_item_id=eq.${ctx.itemId}&order=created_at.desc&limit=100`, expect: "ok" },
    { screen: "Estoque", name: "fornecedores", path: "/rest/v1/suppliers?select=*&order=name", expect: "ok" },
    { screen: "Estoque", name: "ler código de barras", ...rpc("lookup_code", { p_code: pick(ctx.barcodes) }), expect: "ok" },
    { screen: "Entradas e NF", name: "documentos", path: "/rest/v1/stock_documents?select=id,number,kind,reason,status,created_at,suppliers(name,trade_name),stock_document_items(quantity,unit_cost_cents)&order=created_at.desc&limit=300", expect: "ok" },
    { screen: "Produção", name: "quadro", path: "/rest/v1/v_production_board?select=*", expect: "ok" },
    { screen: "Financeiro", name: "finance_series 12 meses", ...rpc("finance_series", { p_months: 12 }), expect: "ok" },
    { screen: "Financeiro", name: "DRE", ...rpc("finance_dre", { p_month: m }), expect: "ok" },
    { screen: "Financeiro", name: "fluxo de caixa", ...rpc("finance_cashflow", { p_from: today(), p_to: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }), expect: "ok" },
    { screen: "Financeiro", name: "saldos das contas", ...rpc("finance_balances"), expect: "ok" },
    { screen: "Contas a pagar", name: "lista", path: "/rest/v1/finance_entries?select=*&kind=eq.PAGAR&order=due_date&limit=1000", expect: "ok" },
    { screen: "Análise com IA", name: "desempenho por produto", ...rpc("product_performance", { p_days: 30 }), expect: "ok" },
    { screen: "Análise com IA", name: "buscas da loja", ...rpc("search_insights", { p_days: 30 }), expect: "ok" },
    { screen: "Análise com IA", name: "relatórios salvos", path: "/rest/v1/ai_reports?select=id,period_days,provider,content,created_at&order=created_at.desc&limit=20", expect: "ok" },
    { screen: "Avaliações", name: "lista", path: "/rest/v1/product_reviews?select=id,rating,body,status,products(name)&status=eq.PENDENTE", expect: "ok" },
    { screen: "Avisos", name: "fila", path: "/rest/v1/notification_queue?select=id,channel,template,status,orders(number)&order=created_at.desc&limit=150", expect: "ok" },
    { screen: "Histórico", name: "audit_log", path: "/rest/v1/audit_log?select=*&order=at.desc&limit=200", expect: "ok" },
    { screen: "Configurações", name: "settings", path: "/rest/v1/settings?select=*", expect: "ok" },
    { screen: "Equipe", name: "perfis da equipe", path: "/rest/v1/profiles?select=id,full_name,email,role&role=neq.CLIENTE", expect: "ok" },
  ];
}

// O que NÃO pode funcionar para quem não é dono
function forbiddenFor(role: Role, ctx: Ctx): Hit[] {
  const base: Hit[] = [
    { screen: "Segurança", name: "ler financeiro (contas)", path: "/rest/v1/finance_entries?select=*&limit=5", expect: "deny" },
    { screen: "Segurança", name: "ler contas bancárias", path: "/rest/v1/finance_accounts?select=*", expect: "deny" },
    { screen: "Segurança", name: "resumo financeiro", ...rpc("finance_summary", { p_month: today() }), expect: "deny" },
    { screen: "Segurança", name: "DRE", ...rpc("finance_dre", { p_month: today() }), expect: "deny" },
    { screen: "Segurança", name: "saldos", ...rpc("finance_balances"), expect: "deny" },
    { screen: "Segurança", name: "desempenho/lucro por produto", ...rpc("product_performance", { p_days: 30 }), expect: "deny" },
    { screen: "Segurança", name: "lucro por pedido (view)", path: "/rest/v1/v_order_profit?select=*&limit=5", expect: "deny" },
    { screen: "Segurança", name: "histórico de alterações", path: "/rest/v1/audit_log?select=*&limit=5", expect: "deny" },
    { screen: "Segurança", name: "relatórios da IA", path: "/rest/v1/ai_reports?select=*", expect: "deny" },
    { screen: "Segurança", name: "buscas da loja (bruto)", path: "/rest/v1/search_log?select=*&limit=5", expect: "deny" },
    { screen: "Segurança", name: "segredo de integração", ...rpc("admin_integration_secret"), expect: "deny" },
    { screen: "Segurança", name: "virar dono por e-mail", ...rpc("set_role_by_email", { p_email: ctx.emailOf[role] ?? "x@x.com", p_role: "ADMIN" }), expect: "deny" },
    { screen: "Segurança", name: "lançar conta a pagar", path: "/rest/v1/finance_entries", body: { kind: "PAGAR", description: MARK, category: "Outros", amount_cents: 1, due_date: today() }, prefer: "return=representation", expect: "deny" },
    { screen: "Segurança", name: "mudar configurações", method: "PATCH", path: "/rest/v1/settings?id=eq.true", body: { store_name: "invadido" }, prefer: "return=representation", expect: "deny" },
    { screen: "Segurança", name: "status das integrações", path: "/functions/v1/integracoes", body: {}, expect: "deny" },
  ];
  if (role === "CLIENTE" || role === "VISITANTE") base.push(
    { screen: "Segurança", name: "ler custo das peças (estoque)", path: "/rest/v1/inventory_items?select=name,unit_cost_cents&limit=5", expect: "deny" },
    { screen: "Segurança", name: "posição de estoque", path: "/rest/v1/v_stock_position?select=*&limit=5", expect: "deny" },
    { screen: "Segurança", name: "custo dentro do pedido", path: "/rest/v1/order_items?select=unit_cost_cents&limit=5", expect: "deny" },
    { screen: "Segurança", name: "fornecedores", path: "/rest/v1/suppliers?select=*", expect: "deny" },
    { screen: "Segurança", name: "documentos de estoque", path: "/rest/v1/stock_documents?select=*", expect: "deny" },
    { screen: "Segurança", name: "pedidos de outros clientes", path: "/rest/v1/orders?select=id,customer_snapshot&limit=5", expect: "deny" },
    { screen: "Segurança", name: "dados de todos os clientes", path: `/rest/v1/profiles?select=email,phone,cpf&id=neq.${ctx.idOf[role] ?? "00000000-0000-0000-0000-000000000000"}&limit=5`, expect: "deny" },
    { screen: "Segurança", name: "lista de clientes", ...rpc("customers_overview", { p_search: null, p_segment: null }), expect: "deny" },
    { screen: "Segurança", name: "ler código (painel)", ...rpc("lookup_code", { p_code: pick(ctx.barcodes) }), expect: "deny" },
    { screen: "Segurança", name: "preço de atacado", path: "/rest/v1/wholesale_prices?select=*&limit=5", expect: "deny" },
    { screen: "Segurança", name: "fila de avisos (e-mails/telefones)", path: "/rest/v1/notification_queue?select=*&limit=5", expect: "deny" },
  );
  if (role === "CLIENTE") base.push(
    { screen: "Segurança", name: "se promover a dono (editar perfil)", method: "PATCH", path: `/rest/v1/profiles?id=eq.${ctx.idOf[role]}`, body: { role: "ADMIN" }, prefer: "return=representation", expect: "deny" },
  );
  if (role === "ATENDIMENTO") base.push(
    { screen: "Segurança", name: "cancelar documento de estoque", ...rpc("cancel_stock_document", { p_id: "00000000-0000-0000-0000-000000000000", p_reason: "teste" }), expect: "deny" },
  );
  return base;
}

function allowedFor(role: Role, ctx: Ctx): Hit[] {
  if (role === "ATENDIMENTO") return [
    { screen: "Pedidos (atendimento)", name: "lista completa", path: `/rest/v1/orders?select=${ORDERS_SELECT}&order=created_at.desc&limit=500`, expect: "ok" },
    { screen: "Clientes (atendimento)", name: "customers_overview", ...rpc("customers_overview", { p_search: null, p_segment: null }), expect: "ok" },
  ];
  if (role === "PRODUCAO") return [
    { screen: "Pedidos (produção)", name: "lista completa", path: `/rest/v1/orders?select=${ORDERS_SELECT}&order=created_at.desc&limit=500`, expect: "ok" },
    { screen: "Estoque (produção)", name: "posição", path: "/rest/v1/v_stock_position?select=*&active=eq.true", expect: "ok" },
    { screen: "Estoque (produção)", name: "ler código de barras", ...rpc("lookup_code", { p_code: pick(ctx.barcodes) }), expect: "ok" },
    { screen: "Produção (produção)", name: "quadro", path: "/rest/v1/v_production_board?select=*", expect: "ok" },
    { screen: "Entradas (produção)", name: "documentos", path: "/rest/v1/stock_documents?select=id,number,status&limit=50", expect: "ok" },
  ];
  // Loja pública (cliente e visitante)
  return [
    { screen: "Loja", name: "produtos", path: "/rest/v1/products?select=id,name,slug,images,product_variants(id,sku,name,retail_price_cents)&active=eq.true", expect: "ok" },
    { screen: "Loja", name: "preço do carrinho", ...rpc("quote_cart", { p_items: [{ variant_id: ctx.variantId, quantity: 1 }] }), expect: "ok" },
  ];
}

type Ctx = { itemId: string; barcodes: string[]; variantId: string; idOf: Partial<Record<Role, string>>; emailOf: Partial<Record<Role, string>> };

// Gravações reais do dono (rascunho de estoque e conta a pagar), apagadas logo depois
async function ownerWrites(token: string, ctx: Ctx) {
  const d = await hit("DONO", token, { screen: "Entradas e NF", name: "criar rascunho de entrada", path: "/rest/v1/stock_documents", body: { kind: "ENTRADA", reason: "AJUSTE", notes: MARK }, prefer: "return=representation", expect: "ok" });
  try {
    const id = JSON.parse(d.body)?.[0]?.id;
    if (id) {
      await hit("DONO", token, { screen: "Entradas e NF", name: "adicionar item ao rascunho", path: "/rest/v1/stock_document_items", body: { document_id: id, inventory_item_id: ctx.itemId, quantity: 1, unit_cost_cents: 100 }, expect: "ok" });
      await hit("DONO", token, { screen: "Entradas e NF", name: "descartar rascunho", method: "DELETE", path: `/rest/v1/stock_documents?id=eq.${id}`, expect: "ok" });
    }
  } catch { /* contado acima */ }
  const f = await hit("DONO", token, { screen: "Contas a pagar", name: "lançar conta", path: "/rest/v1/finance_entries", body: { kind: "PAGAR", description: MARK, category: "Outros", amount_cents: 100, due_date: today() }, prefer: "return=representation", expect: "ok" });
  try {
    const id = JSON.parse(f.body)?.[0]?.id;
    if (id) await hit("DONO", token, { screen: "Contas a pagar", name: "excluir conta", method: "DELETE", path: `/rest/v1/finance_entries?id=eq.${id}`, expect: "ok" });
  } catch { /* contado acima */ }
}

Deno.serve(async (req) => {
  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
  const { data: secret } = await admin.rpc("internal_secret", { p_name: "cron_secret" });
  if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "Não autorizado" }, 401);
  const body = await req.json().catch(() => ({}));
  const duration = Math.min(Math.max(Number(body.duracao) || 60, 15), 110) * 1000;
  const nOwners = Math.min(Math.max(Number(body.donos) || 10, 1), 15);

  const plan: [Role, string, number][] = [["DONO", "ADMIN", nOwners], ["ATENDIMENTO", "ATENDIMENTO", 2], ["PRODUCAO", "PRODUCAO", 2], ["CLIENTE", "CLIENTE", 3]];
  const accounts: { role: Role; id: string; email: string; token: string }[] = [];
  const setupErrors: string[] = [];
  const started = new Date().toISOString();

  // Contexto de dados reais para as telas
  const { data: items } = await admin.from("inventory_items").select("id").eq("active", true).limit(1);
  const { data: vars } = await admin.from("product_variants").select("id, barcode").eq("active", true).limit(20);
  const ctx: Ctx = { itemId: items?.[0]?.id, barcodes: (vars ?? []).map((v) => v.barcode).filter(Boolean), variantId: vars?.[0]?.id, idOf: {}, emailOf: {} };

  try {
    // 1) Contas de teste com senha aleatória (nunca sai desta função)
    for (const [role, dbRole, n] of plan) {
      for (let i = 1; i <= n; i++) {
        const email = `carga-${role.toLowerCase()}-${String(i).padStart(2, "0")}@teste.artbebe.com.br`;
        const password = crypto.randomUUID() + "Aa1!";
        let id: string | undefined;
        const c = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `Teste de carga ${role} ${i}` } });
        if (c.data.user) id = c.data.user.id;
        else {
          const { data: p } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
          id = p?.id; if (id) await admin.auth.admin.updateUserById(id, { password });
        }
        if (!id) { setupErrors.push(`não criou ${email}: ${c.error?.message}`); continue; }
        await admin.from("profiles").update({ role: dbRole, status: "ATIVO", full_name: `Teste de carga ${role} ${i}` }).eq("id", id);
        const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
        const t = await r.json();
        if (!t.access_token) { setupErrors.push(`login ${email}: ${r.status} ${JSON.stringify(t).slice(0, 120)}`); continue; }
        accounts.push({ role, id, email, token: t.access_token });
        ctx.idOf[role] ??= id; ctx.emailOf[role] ??= email;
      }
    }

    // 2) Todos ao mesmo tempo, por `duration`
    const deadline = Date.now() + duration;
    const vus: Promise<void>[] = [];
    const loop = async (role: Role, token: string | null, flow: () => Hit[], writes?: () => Promise<void>) => {
      await sleep(rand(0, 3000)); // chegada espalhada (rampa)
      while (Date.now() < deadline) {
        for (const h of flow().sort(() => Math.random() - 0.5)) {
          if (Date.now() >= deadline) break;
          await hit(role, token, h);
          await sleep(rand(150, 700));
        }
        if (writes && Date.now() < deadline) await writes();
      }
    };
    for (const a of accounts) {
      if (a.role === "DONO") vus.push(loop("DONO", a.token, () => ownerFlow(ctx), () => ownerWrites(a.token, ctx)));
      else vus.push(loop(a.role, a.token, () => [...allowedFor(a.role, ctx), ...forbiddenFor(a.role, ctx)]));
    }
    for (let i = 0; i < 2; i++) vus.push(loop("VISITANTE", null, () => [...allowedFor("VISITANTE", ctx), ...forbiddenFor("VISITANTE", ctx)]));
    await Promise.all(vus);
  } finally {
    // 3) Limpeza e bloqueio das contas de teste
    await admin.from("stock_documents").delete().eq("notes", MARK).eq("status", "RASCUNHO");
    await admin.from("finance_entries").delete().eq("description", MARK);
    const ids = accounts.map((a) => a.id);
    if (ids.length) await admin.from("profiles").update({ status: "BLOQUEADO" }).in("id", ids);
    // Conferência de escalada: alguém virou dono sem poder?
    const { data: roles } = await admin.from("profiles").select("email, role").like("email", "carga-cliente-%");
    (roles ?? []).filter((r) => r.role !== "CLIENTE").forEach((r) => leaks.push({ role: "CLIENTE", screen: "Segurança", name: "papel alterado no banco", status: 0, body: `${r.email} ficou ${r.role}` }));
    await admin.from("profiles").update({ role: "CLIENTE" }).like("email", "carga-cliente-%");
  }

  const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };
  const rows = [...stats.values()].map((s) => ({ papel: s.role, tela: s.screen, chamada: s.name, esperado: s.expect === "ok" ? "funcionar" : "ser bloqueado",
    vezes: s.n, falhas: s.fail, p50_ms: pct(s.ms, 50), p95_ms: pct(s.ms, 95), max_ms: Math.round(Math.max(...s.ms)), exemplos: s.samples }));
  const all = [...stats.values()].flatMap((s) => s.ms);
  return json({
    inicio: started, duracao_s: duration / 1000, contas: accounts.reduce<Record<string, number>>((m, a) => (m[a.role] = (m[a.role] ?? 0) + 1, m), {}), visitantes: 2,
    erros_preparacao: setupErrors, total_chamadas: total, por_segundo: Math.round((total / (duration / 1000)) * 10) / 10,
    p50_ms: pct(all, 50), p95_ms: pct(all, 95),
    falhas: rows.filter((r) => r.falhas > 0), vazamentos: leaks.slice(0, 50), linhas: rows,
  });
});

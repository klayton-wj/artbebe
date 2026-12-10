// Tira os prints do site publicado para a apresentação da Art Bebê.
// Entra com sessões de demonstração pedidas por um código de uso único; nenhuma senha passa por aqui.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = "https://klayton-wj.github.io/artbebe";
const FN = "https://qvzdqpvwnfydwhzgydhp.supabase.co/functions/v1/apresentacao";
const ANON = "sb_publishable_cIkkaRn7EUanqpLXP820dg_1bq_4bJT";
const KEY = "sb-qvzdqpvwnfydwhzgydhp-auth-token";
const OUT = "/tmp/prints";
const pedido = JSON.parse(fs.readFileSync(new URL("./pedido.json", import.meta.url)));
fs.mkdirSync(OUT, { recursive: true });
const log = [];
const note = (s) => { log.push(s); console.log(s); };

const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON }, body: JSON.stringify({ acao: "sessao", codigo: pedido.codigo }) });
const j = await r.json();
if (!j.ok) { note("Falha ao pegar sessões: " + JSON.stringify(j)); process.exit(1); }
const S = j.sessions;

const D = { width: 1440, height: 900 };
const M = { width: 390, height: 844 };
const browser = await chromium.launch();

async function ctx(viewport, who, extra = {}) {
  const c = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: "pt-BR", timezoneId: "America/Sao_Paulo", isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  await c.addInitScript(([key, sess, extra]) => {
    try {
      localStorage.setItem("artbebe:consent", "nao");
      if (sess) localStorage.setItem(key, JSON.stringify(sess));
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    } catch {}
  }, [KEY, who ? S[who] : null, extra]);
  return c;
}

async function shot(c, name, path, { full = false, wait = 2500, act } = {}) {
  if (pedido.only && !pedido.only.includes(name)) return;
  const p = await c.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 60000 });
    await p.waitForTimeout(wait);
    if (act) { await act(p); await p.waitForTimeout(1500); }
    await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
    note(`ok ${name} ${path}${errs.length ? " erros: " + errs.slice(0, 2).join(" | ") : ""}`);
  } catch (e) { note(`FALHOU ${name} ${path}: ${e.message.split("\n")[0]}`); }
  await p.close();
}

const kit = { key: "v-kit{}", variant_id: pedido.kit, sku: "AB-441", product_slug: "kit-de-berco-em-linho", product_name: "Kit de Berço em Linho",
  variant_name: "Padrão americano — 6 peças", image: null, unit_price_cents: 55000, quantity: 1 };
const ninho = { key: "v-ninho{}", variant_id: pedido.ninho, sku: "AB-301", product_slug: "ninho-redutor-realeza", product_name: "Ninho Redutor Realeza 2 Peças",
  variant_name: "Tamanho único", image: null, unit_price_cents: 19000, quantity: 1 };

// Loja: visitante
let c = await ctx(D, null);
await shot(c, "loja-home", "/");
await shot(c, "loja-home-inteira", "/", { full: true, wait: 4000 });
await shot(c, "loja-produtos", "/produtos/");
await shot(c, "loja-produto", "/produto/kit-de-berco-em-linho/");
await shot(c, "loja-revenda", "/revenda/", { full: true });
await shot(c, "loja-cadastro", "/cadastro/");
await shot(c, "loja-lista-cha", "/lista/?l=demo-cha-da-alice", { full: true });
await c.close();
c = await ctx(M, null);
await shot(c, "loja-home-celular", "/");
await shot(c, "loja-produto-celular", "/produto/kit-de-berco-em-linho/");
await c.close();

// Cliente de varejo
c = await ctx(D, "juliana", { "artbebe:cart": JSON.stringify([kit, ninho]) });
await shot(c, "cliente-carrinho", "/carrinho/", { wait: 4000 });
await shot(c, "cliente-minha-conta", "/minha-conta/", { full: true });
await shot(c, "cliente-pedido", `/pedido/?n=${pedido.pedido_cliente}`, { full: true });
await c.close();
c = await ctx(M, "juliana", { "artbebe:cart": JSON.stringify([kit]) });
await shot(c, "cliente-carrinho-celular", "/carrinho/", { wait: 4000 });
await shot(c, "cliente-pedido-celular", `/pedido/?n=${pedido.pedido_cliente}`);
await c.close();

// Revendedor aprovado (atacado)
c = await ctx(D, "revenda", { "artbebe:cart": JSON.stringify([{ ...kit, quantity: 1 }]) });
await shot(c, "revenda-produto", "/produto/kit-de-berco-em-linho/");
await shot(c, "revenda-carrinho", "/carrinho/", { wait: 4000 });
await c.close();

// Sistema de gestão (dono)
c = await ctx(D, "apresentacao", { "ab:ped:visao": JSON.stringify("cards") });
const erp = [
  ["erp-visao", "/painel/#visao", { full: true, wait: 4500 }],
  ["erp-pedidos", "/pedidos/", { wait: 4000 }],
  ["erp-pedido-detalhe", `/pedidos/?n=${pedido.pedido_atacado}`, { wait: 4000 }],
  ["erp-producao", "/painel/#producao"],
  ["erp-estoque", "/painel/#estoque", { wait: 3500 }],
  ["erp-estoque-item", `/painel/#estoque?item=${pedido.item_ninho}`, { wait: 3500 }],
  ["erp-etiquetas", "/painel/#estoque?aba=etiquetas"],
  ["erp-fornecedores", "/painel/#estoque?aba=fornecedores"],
  ["erp-ficha-tecnica", "/painel/#estoque?aba=ficha"],
  ["erp-compras", "/painel/#compras"],
  ["erp-nota-entrada", `/painel/#compras?doc=${pedido.nf_doc}`, { wait: 3500 }],
  ["erp-financeiro", "/painel/#financeiro", { full: true, wait: 4000 }],
  ["erp-dre", "/painel/#financeiro?aba=dre", { full: true, wait: 3500 }],
  ["erp-fluxo", "/painel/#financeiro?aba=fluxo", { wait: 3500 }],
  ["erp-contas", "/painel/#contas"],
  ["erp-ia", "/painel/#inteligencia", { full: true, wait: 3500 }],
  ["erp-ia-produtos", "/painel/#inteligencia", { wait: 3500, act: (p) => p.getByRole("tab", { name: /Desempenho por produto/ }).first().click() }],
  ["erp-ia-buscas", "/painel/#inteligencia", { wait: 3500, act: (p) => p.getByRole("tab", { name: /clientes buscam/ }).first().click() }],
  ["erp-catalogo", "/painel/#catalogo", { wait: 4000 }],
  ["erp-produtos", "/painel/#produtos"],
  ["erp-clientes", "/painel/#clientes"],
  ["erp-revendedores", "/painel/#revendedores"],
  ["erp-cupons", "/painel/#cupons"],
  ["erp-avaliacoes", "/painel/#avaliacoes"],
  ["erp-banners", "/painel/#banners"],
  ["erp-avisos", "/painel/#avisos"],
  ["erp-equipe", "/painel/#equipe"],
  ["erp-integracoes", "/painel/#integracoes"],
  ["erp-config", "/painel/#config"],
  ["erp-historico", "/painel/#historico"],
];
for (const [n, path, o] of erp) await shot(c, n, path, o ?? {});
await shot(c, "erp-pedidos-tabela", "/pedidos/", { wait: 4000, act: (p) => p.getByRole("radio", { name: "Tabela" }).click() });
await shot(c, "erp-busca", "/painel/#visao", { wait: 3500, act: async (p) => { await p.getByRole("combobox", { name: "Busca geral" }).fill("kit"); await p.waitForTimeout(1500); } });
await shot(c, "erp-alertas", "/painel/#visao", { wait: 3500, act: (p) => p.getByRole("button", { name: /^Alertas/ }).click() });
await c.close();

c = await ctx(M, "apresentacao", { "ab:ped:visao": JSON.stringify("cards") });
await shot(c, "erp-visao-celular", "/painel/#visao", { wait: 4500 });
await shot(c, "erp-pedidos-celular", "/pedidos/", { wait: 4000 });
await shot(c, "erp-estoque-celular", "/painel/#estoque", { wait: 3500 });
await shot(c, "erp-menu-celular", "/painel/#estoque", { wait: 3500, act: (p) => p.getByRole("button", { name: "Abrir menu" }).click() });
await shot(c, "erp-producao-celular", "/painel/#producao");
await c.close();

await browser.close();
fs.writeFileSync(`${OUT}/log.txt`, log.join("\n"));

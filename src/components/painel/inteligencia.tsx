"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Lightbulb, RefreshCw, Search, Sparkles, TrendingUp } from "lucide-react";
import { Alert } from "@/components/ui/field";
import { Badge } from "./ui";
import { Btn, DataTable, Empty, HelpTip, Kpi, PageHeader, Panel, Segmented, Tabs, downloadCsv, fmtDate, pct } from "@/components/erp/kit";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { callFunction } from "@/lib/functions";
import { imageUrl } from "@/lib/catalog";
import { brl, cn } from "@/lib/utils";

type Perf = { product_id: string; name: string; category: string | null; reference: string | null; image: string | null; units: number; orders: number; revenue_cents: number;
  profit_cents: number; margin_percent: number | null; units_prev: number; revenue_prev_cents: number; views: number; conversion_percent: number | null; carts: number;
  stock_units: number | null; days_since_last_sale: number | null; rating: number | null; reviews: number; retail_price_cents: number | null };
type Report = { resumo?: string; destaques?: { titulo: string; detalhe: string }[]; alertas?: { titulo: string; detalhe: string }[];
  produtos_parados?: { produto: string; motivo_provavel: string; acao: string }[]; buscas?: { termo: string; leitura: string; acao: string }[];
  acoes?: { prioridade: string; acao: string; porque: string }[] };
type Saved = { id: string; period_days: number; provider: string | null; content: Report; created_at: string };
type Term = { term: string; searches: number; avg_results: number; zero_results: number };

/** Diagnóstico automático de cada produto (regra simples, sem IA). */
function diagnose(p: Perf): { label: string; tone: "ok" | "info" | "warn" | "danger" | "pink" | "neutral"; why: string } {
  const growth = pct(p.revenue_cents, p.revenue_prev_cents);
  if (p.units === 0 && p.views < 10) return { label: "Pouco visto", tone: "neutral", why: "Quase ninguém abriu a página. Falta divulgar: destaque na vitrine, post no Instagram ou banner." };
  if (p.units === 0 && p.views >= 10) return { label: "Visto, não vende", tone: "danger", why: "Muita gente olha e ninguém compra. Reveja preço, fotos, descrição e frete." };
  if (p.carts >= 2 && (p.conversion_percent ?? 0) < 1) return { label: "Abandonado no carrinho", tone: "warn", why: "Colocam no carrinho e desistem. Costuma ser frete ou forma de pagamento." };
  if (growth != null && growth >= 30) return { label: "Crescendo", tone: "ok", why: `Vendeu ${Math.round(growth)}% mais que no período anterior. Garanta estoque e destaque.` };
  if (growth != null && growth <= -30) return { label: "Caindo", tone: "warn", why: `Vendeu ${Math.round(-growth)}% menos que no período anterior. Veja se mudou preço, foto ou se acabou estoque.` };
  if ((p.margin_percent ?? 100) < 25 && p.units > 0) return { label: "Vende, mas lucra pouco", tone: "pink", why: "A margem está baixa. Reveja o custo na ficha técnica ou o preço." };
  if (p.units > 0) return { label: "Saudável", tone: "info", why: "Vendendo com margem boa." };
  return { label: "Sem dados", tone: "neutral", why: "Ainda não há visitas nem vendas suficientes." };
}

export function Inteligencia() {
  const [tab, setTab] = useState<"ia" | "produtos" | "buscas">("ia");
  const [days, setDays] = useState<"7" | "30" | "90" | "180">("30");
  return (
    <div>
      <PageHeader title="Análise com IA" description="O que está vendendo, o que dá lucro, o que está parado e o que os clientes procuram na loja. A IA só recebe números por produto, nunca dados de clientes."
        actions={<Segmented label="Período" value={days} onChange={setDays} items={[["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"], ["180", "6 meses"]]} />}>
        <Tabs value={tab} onChange={setTab} items={[{ id: "ia", label: "Análise da IA" }, { id: "produtos", label: "Desempenho por produto" }, { id: "buscas", label: "O que os clientes buscam" }]} />
      </PageHeader>
      {tab === "ia" && <IaView days={Number(days)} />}
      {tab === "produtos" && <Produtos days={Number(days)} />}
      {tab === "buscas" && <Buscas days={Number(days)} />}
    </div>
  );
}

function IaView({ days }: { days: number }) {
  const [reports, setReports] = useState<Saved[]>([]);
  const [current, setCurrent] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const load = useCallback(() => getSupabase().from("ai_reports").select("id, period_days, provider, content, created_at").order("created_at", { ascending: false }).limit(20)
    .then(({ data }) => { const r = (data as Saved[]) ?? []; setReports(r); setCurrent((c) => c ?? r[0] ?? null); }), []);
  useEffect(() => { load(); }, [load]);
  async function generate() {
    setBusy(true); setMsg(null);
    try {
      const r = await callFunction<{ configured: boolean; message?: string; content?: Report; provider?: string; id?: string; created_at?: string }>("ia-analise", { days });
      if (!r.configured) setMsg({ tone: "info", text: r.message ?? "Configure uma chave de IA em Integrações." });
      else { setCurrent({ id: r.id ?? "novo", period_days: days, provider: r.provider ?? null, content: r.content ?? {}, created_at: r.created_at ?? new Date().toISOString() }); load(); }
    } catch (e) { setMsg({ tone: "error", text: friendlyError(e) }); }
    setBusy(false);
  }
  const c = current?.content;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Panel>
          <div className="flex flex-wrap items-center gap-3">
            <Sparkles className="size-6 text-rosa" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold">Gerar análise dos últimos {days} dias</p>
              <p className="text-sm text-tinta-soft">Leva de 10 a 30 segundos. Usa a primeira IA grátis disponível (Gemini, depois Groq, depois OpenRouter).</p>
            </div>
            <Btn onClick={generate} loading={busy}><RefreshCw className="size-4" aria-hidden /> {busy ? "Analisando..." : "Gerar análise"}</Btn>
          </div>
          {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        </Panel>
        {!c ? <Empty>Nenhuma análise ainda. Toque em <strong>Gerar análise</strong>. Com poucas vendas a IA avisa e sugere o que medir primeiro.</Empty> : (
          <>
            <Panel title="Resumo" description={`${current?.provider ?? ""} · ${fmtDate(current?.created_at, true)} · últimos ${current?.period_days} dias`}>
              <p className="whitespace-pre-line text-[1rem] leading-relaxed">{c.resumo}</p>
            </Panel>
            {!!c.acoes?.length && (
              <Panel title="O que fazer agora">
                <ol className="flex flex-col gap-3">
                  {c.acoes.map((a, i) => (
                    <li key={i} className="flex gap-3">
                      <Badge tone={a.prioridade?.startsWith("alt") ? "danger" : a.prioridade?.startsWith("m") ? "warn" : "neutral"}>{a.prioridade}</Badge>
                      <span><strong className="block">{a.acao}</strong><span className="text-sm text-tinta-soft">{a.porque}</span></span>
                    </li>))}
                </ol>
              </Panel>
            )}
            <div className="grid gap-4 xl:grid-cols-2">
              {!!c.destaques?.length && <ListPanel icon={<TrendingUp className="size-4 text-ok" aria-hidden />} title="O que está indo bem" items={c.destaques.map((d) => [d.titulo, d.detalhe])} />}
              {!!c.alertas?.length && <ListPanel icon={<AlertTriangle className="size-4 text-erro" aria-hidden />} title="Pontos de atenção" items={c.alertas.map((d) => [d.titulo, d.detalhe])} />}
              {!!c.produtos_parados?.length && <ListPanel icon={<Lightbulb className="size-4 text-[#8a5a00]" aria-hidden />} title="Produtos que não vendem e por quê" items={c.produtos_parados.map((d) => [d.produto, `${d.motivo_provavel} → ${d.acao}`])} />}
              {!!c.buscas?.length && <ListPanel icon={<Search className="size-4 text-elefante-600" aria-hidden />} title="Buscas dos clientes" items={c.buscas.map((d) => [`“${d.termo}”`, `${d.leitura} → ${d.acao}`])} />}
            </div>
            <p className="text-xs text-tinta-soft">A análise é uma sugestão baseada nos números do sistema. Confira antes de mudar preço ou produção.</p>
          </>
        )}
      </div>
      <Panel title="Análises anteriores" padded={false}>
        {reports.length ? (
          <ul className="divide-y divide-linha">
            {reports.map((r) => (
              <li key={r.id}><button onClick={() => setCurrent(r)} className={cn("w-full px-4 py-2.5 text-left text-sm hover:bg-nevoa", current?.id === r.id && "bg-elefante-100")}>
                <strong className="block">{fmtDate(r.created_at, true)}</strong><span className="text-tinta-soft">{r.period_days} dias · {r.provider?.split(" (")[0]}</span>
              </button></li>))}
          </ul>
        ) : <p className="p-4 text-sm text-tinta-soft">Nenhuma ainda.</p>}
      </Panel>
    </div>
  );
}
function ListPanel({ icon, title, items }: { icon: React.ReactNode; title: string; items: [string, string][] }) {
  return (
    <Panel title={<span className="flex items-center gap-2">{icon}{title}</span>}>
      <ul className="flex flex-col gap-3">{items.map(([t, d], i) => <li key={i}><strong className="block">{t}</strong><span className="text-sm text-tinta-soft">{d}</span></li>)}</ul>
    </Panel>
  );
}

function Produtos({ days }: { days: number }) {
  const [rows, setRows] = useState<Perf[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState("todos");
  useEffect(() => { setRows(null); getSupabase().rpc("product_performance", { p_days: days }).then(({ data, error }) => { if (error) setErr(friendlyError(error)); else setRows((data as Perf[]) ?? []); }); }, [days]);
  const enriched = useMemo(() => (rows ?? []).map((p) => ({ ...p, dx: diagnose(p) })), [rows]);
  // Curva ABC: A = produtos que somam 80% do faturamento
  const abc = useMemo(() => {
    const total = enriched.reduce((s, p) => s + Number(p.revenue_cents), 0); let acc = 0; const m: Record<string, string> = {};
    [...enriched].sort((a, b) => b.revenue_cents - a.revenue_cents).forEach((p) => { acc += Number(p.revenue_cents); m[p.product_id] = !total || !p.revenue_cents ? "C" : acc / total <= 0.8 ? "A" : acc / total <= 0.95 ? "B" : "C"; });
    return m;
  }, [enriched]);
  if (err) return <Alert tone="error">{err}</Alert>;
  if (!rows) return <p className="text-tinta-soft">Carregando...</p>;
  const labels = [...new Set(enriched.map((p) => p.dx.label))];
  const list = enriched.filter((p) => filter === "todos" || p.dx.label === filter);
  const rev = rows.reduce((s, p) => s + Number(p.revenue_cents), 0), prof = rows.reduce((s, p) => s + Number(p.profit_cents), 0);
  const views = rows.reduce((s, p) => s + p.views, 0), orders = rows.reduce((s, p) => s + p.orders, 0);
  const best = [...rows].sort((a, b) => b.profit_cents - a.profit_cents)[0];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Faturamento dos produtos" value={brl(rev)} />
        <Kpi label="Lucro bruto" value={brl(prof)} hint={rev ? `margem ${Math.round((prof / rev) * 100)}%` : undefined} help="Preço vendido menos o custo das peças (ficha técnica). Ainda não desconta taxas e despesas." />
        <Kpi label="Visitas nas páginas" value={views.toLocaleString("pt-BR")} help="Quantas vezes as páginas de produto foram abertas na loja (uma por pessoa por visita)." />
        <Kpi label="Mais lucrativo" value={best?.profit_cents ? best.name : "—"} hint={best?.profit_cents ? brl(best.profit_cents) : undefined} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Diagnóstico" value={filter} onChange={setFilter} items={[["todos", `Todos (${enriched.length})`], ...labels.map((l) => [l, `${l} (${enriched.filter((p) => p.dx.label === l).length})`] as [string, string])]} />
        <Btn variant="secondary" className="ml-auto" onClick={() => downloadCsv(`desempenho-${days}d.csv`, [["Produto", "Categoria", "Unidades", "Faturamento", "Lucro", "Margem %", "Visitas", "Conversão %", "Carrinhos", "Curva", "Diagnóstico"],
          ...list.map((p) => [p.name, p.category, p.units, (p.revenue_cents / 100).toFixed(2).replace(".", ","), (p.profit_cents / 100).toFixed(2).replace(".", ","), p.margin_percent, p.views, p.conversion_percent, p.carts, abc[p.product_id], p.dx.label])])}>Planilha</Btn>
      </div>
      <DataTable rows={list} rowKey={(p) => p.product_id} initialSort={{ key: "rev", dir: "desc" }}
        columns={[
          { key: "p", label: "Produto", sort: (p) => p.name, render: (p) => (
            <span className="flex items-center gap-3">{p.image ? <img src={imageUrl(p.image) ?? ""} alt="" className="size-9 rounded-md object-cover" loading="lazy" /> : <span className="size-9 rounded-md bg-nevoa" />}
              <span className="min-w-0"><strong className="block max-w-[16rem] truncate">{p.name}</strong><span className="text-xs text-tinta-soft">{p.category}</span></span></span>) },
          { key: "abc", label: <span className="inline-flex items-center">Curva<HelpTip text="Curva ABC: A = os produtos que juntos fazem 80% do seu faturamento (cuide deles primeiro). B = os próximos 15%. C = o resto." /></span>,
            align: "center", sort: (p) => abc[p.product_id], render: (p) => <Badge tone={abc[p.product_id] === "A" ? "ok" : abc[p.product_id] === "B" ? "info" : "neutral"}>{abc[p.product_id]}</Badge> },
          { key: "u", label: "Unid.", align: "right", sort: (p) => p.units, render: (p) => p.units },
          { key: "rev", label: "Faturamento", align: "right", sort: (p) => Number(p.revenue_cents), render: (p) => {
            const g = pct(p.revenue_cents, p.revenue_prev_cents);
            return <span>{brl(Number(p.revenue_cents))}{g != null && <span className={cn("block text-xs font-bold", g >= 0 ? "text-ok" : "text-erro")}>{g >= 0 ? "+" : ""}{Math.round(g)}%</span>}</span>; } },
          { key: "pr", label: "Lucro", align: "right", sort: (p) => Number(p.profit_cents), render: (p) => <span>{brl(Number(p.profit_cents))}{p.margin_percent != null && <span className="block text-xs text-tinta-soft">{p.margin_percent}%</span>}</span> },
          { key: "v", label: <span className="inline-flex items-center">Visitas<HelpTip text="Páginas do produto abertas na loja. Conversão = de cada 100 visitas, quantas viraram pedido." /></span>, align: "right", sort: (p) => p.views,
            render: (p) => <span>{p.views}{p.conversion_percent != null && <span className="block text-xs text-tinta-soft">{p.conversion_percent}% conv.</span>}</span> },
          { key: "c", label: "Carrinhos", align: "right", sort: (p) => p.carts, render: (p) => p.carts || "—" },
          { key: "d", label: "Diagnóstico", render: (p) => <span><Badge tone={p.dx.tone}>{p.dx.label}</Badge><span className="mt-0.5 block max-w-[18rem] text-xs leading-snug text-tinta-soft">{p.dx.why}</span></span> },
        ]}
        mobile={(p) => (
          <div>
            <div className="flex items-start justify-between gap-2"><strong className="min-w-0">{p.name}</strong><Badge tone={p.dx.tone}>{p.dx.label}</Badge></div>
            <p className="num mt-1 text-sm">{p.units} un · {brl(Number(p.revenue_cents))} · lucro {brl(Number(p.profit_cents))} · {p.views} visitas</p>
            <p className="mt-1 text-xs text-tinta-soft">{p.dx.why}</p>
          </div>)} />
    </div>
  );
}

function Buscas({ days }: { days: number }) {
  const [rows, setRows] = useState<Term[] | null>(null);
  useEffect(() => { setRows(null); getSupabase().rpc("search_insights", { p_days: days }).then(({ data }) => setRows((data as Term[]) ?? [])); }, [days]);
  if (!rows) return <p className="text-tinta-soft">Carregando...</p>;
  const zero = rows.filter((r) => r.zero_results > 0).sort((a, b) => b.zero_results - a.zero_results);
  const total = rows.reduce((s, r) => s + r.searches, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Buscas na loja" value={total} />
        <Kpi label="Termos diferentes" value={rows.length} />
        <Kpi label="Buscas sem resultado" value={zero.reduce((s, r) => s + r.zero_results, 0)} tone={zero.length ? "warn" : undefined}
          help="O cliente procurou e a loja não mostrou nada. Ou falta o produto, ou o nome/tag dele é diferente do que o cliente digita." />
      </div>
      {!rows.length ? <Empty>Ainda sem buscas registradas. Elas começam a aparecer conforme os clientes usam a busca da loja (só o termo digitado é guardado, sem nenhum dado pessoal).</Empty> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Mais buscados" padded={false}>
            <ul className="divide-y divide-linha">{rows.slice(0, 25).map((r) => (
              <li key={r.term} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-bold">{r.term}</span>
                <span className="h-2 w-24 overflow-hidden rounded-full bg-nevoa"><span className="block h-full rounded-full bg-[#2f7fb8]" style={{ width: `${(r.searches / rows[0].searches) * 100}%` }} /></span>
                <span className="num w-10 text-right">{r.searches}</span>
              </li>))}</ul>
          </Panel>
          <Panel title="Buscaram e não acharam" description="Oportunidades: crie o produto ou ajuste nome e tags" padded={false}>
            {zero.length ? <ul className="divide-y divide-linha">{zero.slice(0, 25).map((r) => (
              <li key={r.term} className="flex items-center justify-between gap-3 px-4 py-2 text-sm"><span className="font-bold">{r.term}</span><span className="num text-erro">{r.zero_results}×</span></li>))}</ul>
              : <p className="p-4 text-sm text-tinta-soft">Toda busca encontrou algum produto.</p>}
          </Panel>
        </div>
      )}
    </div>
  );
}

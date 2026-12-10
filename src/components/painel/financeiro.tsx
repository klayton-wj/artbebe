"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Download, Plus, Trash2 } from "lucide-react";
import { Alert, SelectField, TextField } from "@/components/ui/field";
import { Badge, CHANNEL_LABEL, Drawer, centsToInput, inputToCents } from "./ui";
import { BulkBar, Btn, DataTable, Empty, HelpTip, Kpi, PageHeader, Panel, SearchBox, Segmented, Tabs, downloadCsv, fmtDate, pct } from "@/components/erp/kit";
import { ColumnChart, LineChart, brlShort } from "@/components/erp/chart";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { brl, cn } from "@/lib/utils";

type Nav = { params: URLSearchParams; setParams: (p: Record<string, string | null>) => void; go?: (s: string, p?: Record<string, string>) => void };
type Summary = { orders: number; revenue_cents: number; product_cost_cents: number; fees_cents: number; shipping_cost_cents: number; gross_profit_cents: number;
  expenses_paid_cents: number; purchases_paid_cents: number; other_income_cents: number; payables_open_cents: number; payables_late: number; payables_week_cents: number;
  receivables_open_cents: number; net_result_cents: number; by_channel: Record<string, { orders: number; revenue_cents: number; profit_cents: number }>; by_category: Record<string, number> };
type Dre = { orders: number; gross_sales: number; discounts: number; shipping_charged: number; net_revenue: number; cmv: number; payment_fees: number; marketplace_fees: number;
  shipping_paid: number; contribution: number; expenses: number; other_income: number; result: number; expenses_by_category: Record<string, number> };
type Series = { month: string; revenue_cents: number; profit_cents: number; expenses_cents: number; result_cents: number; orders: number };
type Account = { account_id: string; name: string; kind: string; balance_cents: number };
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = (iso: string) => { const [y, m] = iso.split("-"); return `${MONTHS[Number(m) - 1]}/${y.slice(2)}`; };
const prevMonth = (m: string) => { const d = new Date(m + "-15"); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };

export function Financeiro({ params, setParams }: Nav) {
  const tab = (params.get("aba") as "resumo" | "dre" | "fluxo" | "bancos") || "resumo";
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  return (
    <div>
      <PageHeader title="Financeiro" description="Quanto entrou, quanto custou e quanto sobrou. Cada número tem um “?” explicando o que ele quer dizer."
        actions={<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mês" className="h-11 rounded-lg border border-linha bg-white px-3 font-bold" />}>
        <Tabs value={tab} onChange={(v) => setParams({ aba: v === "resumo" ? null : v })}
          items={[{ id: "resumo", label: "Resumo" }, { id: "dre", label: "Resultado do mês (DRE)" }, { id: "fluxo", label: "Fluxo de caixa" }, { id: "bancos", label: "Contas bancárias" }]} />
      </PageHeader>
      {tab === "resumo" && <Resumo month={month} />}
      {tab === "dre" && <DreView month={month} />}
      {tab === "fluxo" && <Fluxo />}
      {tab === "bancos" && <Bancos />}
    </div>
  );
}

function Resumo({ month }: { month: string }) {
  const [s, setS] = useState<Summary | null>(null);
  const [p, setP] = useState<Summary | null>(null);
  const [series, setSeries] = useState<Series[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const db = getSupabase();
    db.rpc("finance_summary", { p_month: `${month}-01` }).then(({ data, error }) => { if (error) setErr(friendlyError(error)); else setS(data as Summary); });
    db.rpc("finance_summary", { p_month: `${prevMonth(month)}-01` }).then(({ data }) => setP(data as Summary));
    db.rpc("finance_series", { p_months: 12 }).then(({ data }) => setSeries((data as Series[]) ?? []));
  }, [month]);
  if (err) return <Alert tone="error">{err}</Alert>;
  if (!s) return <p className="text-tinta-soft">Carregando...</p>;
  const margin = s.revenue_cents ? Math.round((s.gross_profit_cents / s.revenue_cents) * 1000) / 10 : null;
  const ticket = s.orders ? Math.round(s.revenue_cents / s.orders) : 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Vendas pagas" value={brl(s.revenue_cents)} delta={p ? pct(s.revenue_cents, p.revenue_cents) : null} hint={`${s.orders} pedidos · vs. mês anterior`}
          help="Tudo que os clientes pagaram no mês, somando site, atacado, WhatsApp e marketplaces." />
        <Kpi label="Lucro das vendas" value={brl(s.gross_profit_cents)} tone={s.gross_profit_cents < 0 ? "danger" : undefined} hint={margin != null ? `margem ${margin.toLocaleString("pt-BR")}%` : undefined}
          help="Vendas menos o custo das peças vendidas, as taxas (cartão, marketplace) e o frete pago. É o que sobrou das vendas antes das despesas da fábrica." />
        <Kpi label="Despesas pagas" value={brl(s.expenses_paid_cents)} delta={p ? pct(s.expenses_paid_cents, p.expenses_paid_cents) : null}
          help="Aluguel, salários, costureiras, energia, marketing e outras contas pagas no mês. Compra de tecido e mercadoria não entra aqui: ela já está no custo das peças vendidas." />
        <Kpi label="Resultado do mês" value={brl(s.net_result_cents)} tone={s.net_result_cents < 0 ? "danger" : "ok"}
          help="Lucro das vendas + outras entradas − despesas. Positivo: a fábrica ganhou dinheiro no mês. Negativo: gastou mais do que ganhou." />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Ticket médio" value={brl(ticket)} help="Valor médio de cada pedido. Kits e combos ajudam a aumentar." />
        <Kpi label="A pagar em aberto" value={brl(s.payables_open_cents)} hint={s.payables_late ? <span className="font-bold text-erro">{s.payables_late} vencida(s)</span> : `${brl(s.payables_week_cents)} nos próximos 7 dias`} tone={s.payables_late ? "danger" : undefined} />
        <Kpi label="A receber em aberto" value={brl(s.receivables_open_cents)} />
        <Kpi label="Compras de mercadoria pagas" value={brl(s.purchases_paid_cents)} help="Tecidos, aviamentos e peças compradas no mês. Viram estoque e entram no custo quando a peça é vendida." />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel><ColumnChart title="Vendas pagas por mês (12 meses)" valueLabel="Vendas" format={brlShort} data={series.map((m) => ({ label: monthLabel(m.month), value: Number(m.revenue_cents), hint: `${m.orders} pedidos` }))} /></Panel>
        <Panel><ColumnChart title="Resultado por mês (azul = sobrou, rosa = faltou)" valueLabel="Resultado" format={brlShort} data={series.map((m) => ({ label: monthLabel(m.month), value: Number(m.result_cents) }))} /></Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Vendas e lucro por canal" padded={false}>
          {Object.keys(s.by_channel).length ? (
            <table className="num w-full text-sm">
              <thead className="text-left text-xs text-tinta-soft"><tr><th className="px-4 py-2">Canal</th><th className="px-4 py-2 text-right">Pedidos</th><th className="px-4 py-2 text-right">Vendas</th><th className="px-4 py-2 text-right">Lucro</th><th className="px-4 py-2 text-right">Margem</th></tr></thead>
              <tbody>{Object.entries(s.by_channel).sort((a, b) => b[1].revenue_cents - a[1].revenue_cents).map(([c, v]) => (
                <tr key={c} className="border-t border-linha"><td className="px-4 py-2 font-bold">{CHANNEL_LABEL[c] ?? c}</td><td className="px-4 py-2 text-right">{v.orders}</td>
                  <td className="px-4 py-2 text-right">{brl(v.revenue_cents)}</td><td className={cn("px-4 py-2 text-right font-bold", v.profit_cents < 0 ? "text-erro" : "text-ok")}>{brl(v.profit_cents)}</td>
                  <td className="px-4 py-2 text-right">{v.revenue_cents ? `${Math.round((v.profit_cents / v.revenue_cents) * 100)}%` : "—"}</td></tr>))}</tbody>
            </table>
          ) : <p className="p-4 text-tinta-soft">Sem vendas pagas neste mês.</p>}
        </Panel>
        <Panel title="Para onde foi o dinheiro (despesas pagas)" padded={false}>
          {Object.keys(s.by_category).length ? (
            <ul className="divide-y divide-linha">{Object.entries(s.by_category).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
              <li key={k} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="w-32 shrink-0 font-bold">{k}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-nevoa"><span className="block h-full rounded-full bg-[#2f7fb8]" style={{ width: `${(v / s.expenses_paid_cents) * 100}%` }} /></span>
                <span className="num w-24 text-right font-bold">{brl(v)}</span>
              </li>))}</ul>
          ) : <p className="p-4 text-tinta-soft">Nenhuma despesa paga lançada no mês. Lance em <strong>Contas a pagar e receber</strong>.</p>}
        </Panel>
      </div>
    </div>
  );
}

function DreView({ month }: { month: string }) {
  const [d, setD] = useState<Dre | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { getSupabase().rpc("finance_dre", { p_month: `${month}-01` }).then(({ data, error }) => { if (error) setErr(friendlyError(error)); else setD(data as Dre); }); }, [month]);
  if (err) return <Alert tone="error">{err}</Alert>;
  if (!d) return <p className="text-tinta-soft">Carregando...</p>;
  const of = (v: number) => (d.net_revenue ? `${((v / d.net_revenue) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—");
  const rows: { label: string; v: number; sign?: "-" | "+"; total?: boolean; help: string; indent?: boolean }[] = [
    { label: "Vendas brutas", v: d.gross_sales, help: "Soma do preço dos produtos vendidos no mês (pedidos pagos), antes de descontos." },
    { label: "Descontos e cupons", v: d.discounts, sign: "-", indent: true, help: "O que foi dado de desconto em cupons e negociações." },
    { label: "Frete cobrado do cliente", v: d.shipping_charged, sign: "+", indent: true, help: "Valor do frete que o cliente pagou junto com o pedido." },
    { label: "Receita líquida", v: d.net_revenue, total: true, help: "O que realmente entrou pelas vendas: vendas − descontos + frete cobrado." },
    { label: "Custo das peças vendidas (CMV)", v: d.cmv, sign: "-", indent: true, help: "Quanto custou fazer as peças que saíram: tecido, aviamentos, embalagem e mão de obra (ficha técnica)." },
    { label: "Taxas de pagamento", v: d.payment_fees, sign: "-", indent: true, help: "Taxa do Mercado Pago, maquininha, Pix etc." },
    { label: "Comissões de marketplace", v: d.marketplace_fees, sign: "-", indent: true, help: "O que Mercado Livre, Shopee e Magalu ficam de cada venda." },
    { label: "Frete pago às transportadoras", v: d.shipping_paid, sign: "-", indent: true, help: "Custo real das etiquetas e envios." },
    { label: "Margem de contribuição", v: d.contribution, total: true, help: "O que sobra das vendas para pagar as contas fixas da fábrica. Quanto maior, melhor." },
    { label: "Despesas da fábrica", v: d.expenses, sign: "-", indent: true, help: "Aluguel, salários, costureiras, energia, internet, marketing... (contas pagas no mês)." },
    { label: "Outras entradas", v: d.other_income, sign: "+", indent: true, help: "Dinheiro que entrou e não é venda: rendimento, reembolso etc." },
    { label: "Resultado do mês", v: d.result, total: true, help: "Lucro ou prejuízo de verdade do mês." },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Panel title={`Demonstrativo de resultado · ${monthLabel(month)}`} description={`${d.orders} pedidos pagos no mês`} padded={false}>
        <table className="num w-full text-[0.95rem]">
          <tbody>{rows.map((r) => (
            <tr key={r.label} className={cn("border-t border-linha first:border-t-0", r.total && "bg-[#f8fafc]")}>
              <td className={cn("px-4 py-2.5", r.indent && "pl-8", r.total && "font-extrabold")}><span className="inline-flex items-center gap-1">{r.sign === "-" ? "(−) " : r.sign === "+" ? "(+) " : r.total ? "= " : ""}{r.label}<HelpTip text={r.help} /></span></td>
              <td className={cn("px-4 py-2.5 text-right", r.total && "font-extrabold", r.total && r.v < 0 && "text-erro", r.label === "Resultado do mês" && r.v >= 0 && "text-ok")}>{r.sign === "-" && r.v ? "−" : ""}{brl(Math.abs(r.v) * (r.v < 0 && !r.sign ? -1 : 1))}</td>
              <td className="w-16 px-4 py-2.5 text-right text-xs text-tinta-soft">{of(r.v)}</td>
            </tr>))}</tbody>
        </table>
      </Panel>
      <div className="flex flex-col gap-4">
        <Panel title="Como ler">
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
            <li><strong>Margem de contribuição</strong> acima de 40% da receita é saudável para confecção que vende direto.</li>
            <li>Se o <strong>CMV</strong> passar de 50%, revise preço ou custo na ficha técnica.</li>
            <li>Compra de tecido não aparece como despesa aqui: ela entra no CMV quando a peça é vendida. Assim o mês em que você compra muito tecido não parece prejuízo.</li>
            <li>A porcentagem ao lado de cada linha é em relação à receita líquida.</li>
          </ul>
        </Panel>
        {Object.keys(d.expenses_by_category).length > 0 && (
          <Panel title="Despesas por categoria" padded={false}>
            <ul className="divide-y divide-linha text-sm">{Object.entries(d.expenses_by_category).map(([k, v]) => <li key={k} className="num flex justify-between px-4 py-2"><span>{k}</span><strong>{brl(v)}</strong></li>)}</ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

function Fluxo() {
  const [days, setDays] = useState<"30" | "60" | "90">("30");
  const [rows, setRows] = useState<{ day: string; in_cents: number; out_cents: number }[]>([]);
  const [balance, setBalance] = useState(0);
  useEffect(() => {
    const db = getSupabase(); const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + Number(days) * 864e5).toISOString().slice(0, 10);
    db.rpc("finance_cashflow", { p_from: from, p_to: to }).then(({ data }) => setRows((data as typeof rows) ?? []));
    db.rpc("finance_balances").then(({ data }) => setBalance(((data as Account[]) ?? []).reduce((s, a) => s + Number(a.balance_cents), 0)));
  }, [days]);
  let run = balance;
  const pts = rows.map((r) => { run += Number(r.in_cents) - Number(r.out_cents); return { label: fmtDate(r.day).slice(0, 5), value: run, hint: `entra ${brl(Number(r.in_cents))} · sai ${brl(Number(r.out_cents))}` }; });
  const lowest = pts.reduce((m, p) => (p.value < m.value ? p : m), pts[0] ?? { label: "", value: 0 });
  const tin = rows.reduce((s, r) => s + Number(r.in_cents), 0), tout = rows.reduce((s, r) => s + Number(r.out_cents), 0);
  return (
    <div className="flex flex-col gap-4">
      <Segmented label="Período" value={days} onChange={setDays} items={[["30", "Próximos 30 dias"], ["60", "60 dias"], ["90", "90 dias"]]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Saldo hoje (todas as contas)" value={brl(balance)} help="Saldo inicial das contas bancárias + tudo que foi marcado como recebido − pago." />
        <Kpi label="Vai entrar" value={brl(tin)} tone="ok" help="Contas a receber com vencimento no período e vendas já pagas." />
        <Kpi label="Vai sair" value={brl(tout)} tone="danger" help="Contas a pagar com vencimento no período." />
        <Kpi label="Ponto mais baixo" value={brl(lowest?.value ?? 0)} hint={lowest?.label ? `em ${lowest.label}` : undefined} tone={(lowest?.value ?? 0) < 0 ? "danger" : undefined}
          help="O menor saldo previsto no período. Se ficar negativo, antecipe recebimentos ou renegocie um pagamento antes dessa data." />
      </div>
      <Panel>{pts.length ? <LineChart title="Saldo previsto dia a dia" format={brlShort} data={pts} /> : <Empty>Sem lançamentos no período.</Empty>}</Panel>
      <p className="text-sm text-tinta-soft">A previsão usa o saldo das contas bancárias e os vencimentos lançados em Contas a pagar e receber. Quanto mais completo o lançamento, mais certa a previsão.</p>
    </div>
  );
}

function Bancos() {
  const [rows, setRows] = useState<Account[]>([]);
  const [edit, setEdit] = useState<{ id?: string; name: string; kind: string; opening: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => getSupabase().rpc("finance_balances").then(({ data }) => setRows((data as Account[]) ?? [])), []);
  useEffect(() => { load(); }, [load]);
  async function save() {
    if (!edit?.name) return;
    const db = getSupabase(); const row = { name: edit.name, kind: edit.kind, opening_balance_cents: inputToCents(edit.opening) ?? 0 };
    const { error } = edit.id ? await db.from("finance_accounts").update(row).eq("id", edit.id) : await db.from("finance_accounts").insert(row);
    if (error) return setErr(friendlyError(error));
    setEdit(null); load();
  }
  async function editRow(a: Account) {
    const { data } = await getSupabase().from("finance_accounts").select("opening_balance_cents").eq("id", a.account_id).single();
    setEdit({ id: a.account_id, name: a.name, kind: a.kind, opening: centsToInput((data as { opening_balance_cents: number }).opening_balance_cents) });
  }
  const total = rows.reduce((s, a) => s + Number(a.balance_cents), 0);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-tinta-soft">Saldo total: <strong className="num text-tinta">{brl(total)}</strong></p>
        <Btn onClick={() => setEdit({ name: "", kind: "BANCO", opening: "0,00" })}><Plus className="size-4" aria-hidden /> Nova conta</Btn>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((a) => (
          <button key={a.account_id} onClick={() => editRow(a)} className="rounded-xl border border-linha bg-white p-4 text-left hover:border-tinta/40">
            <span className="text-xs font-bold text-tinta-soft">{a.kind === "CAIXA" ? "Dinheiro" : a.kind === "BANCO" ? "Banco" : "Carteira digital"}</span>
            <strong className="block text-lg">{a.name}</strong>
            <span className={cn("num block text-2xl font-extrabold", a.balance_cents < 0 && "text-erro")}>{brl(Number(a.balance_cents))}</span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-tinta-soft">Para o saldo bater com o banco, informe o saldo inicial da conta e, ao marcar uma conta como paga ou recebida, escolha de qual conta saiu ou entrou o dinheiro.</p>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Conta" : "Nova conta"} footer={<><Btn variant="secondary" onClick={() => setEdit(null)}>Cancelar</Btn><Btn onClick={save}>Salvar</Btn></>}>
        {edit && <div className="grid gap-4">
          <TextField label="Nome" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Ex.: Itaú PJ, Caixa da loja" />
          <SelectField label="Tipo" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>
            <option value="BANCO">Banco</option><option value="CAIXA">Dinheiro em caixa</option><option value="CARTEIRA_DIGITAL">Carteira digital (Mercado Pago, PagBank...)</option>
          </SelectField>
          <TextField label="Saldo inicial (R$)" inputMode="decimal" value={edit.opening} onChange={(e) => setEdit({ ...edit, opening: e.target.value })} hint="O saldo do extrato no dia em que você começou a usar o sistema" />
          {err && <Alert tone="error">{err}</Alert>}
        </div>}
      </Drawer>
    </div>
  );
}

// ======================================================================== Contas a pagar e receber
type Entry = { id: string; kind: "PAGAR" | "RECEBER"; description: string; category: string; counterpart: string | null; amount_cents: number; due_date: string; paid_at: string | null;
  notes: string | null; account_id: string | null; payment_method: string | null; document_number: string | null; recurrence_group: string | null; stock_document_id: string | null };
export const CATEGORIES_PAGAR = ["Compras de mercadoria", "Costureiras e facção", "Bordado", "Salários", "Pró-labore", "Aluguel", "Energia e água", "Internet e telefone", "Impostos",
  "Contador", "Frete", "Embalagens", "Marketing e anúncios", "Sistemas e assinaturas", "Manutenção", "Taxas bancárias", "Transferência", "Outros"];
export const CATEGORIES_RECEBER = ["Venda a prazo", "Revenda (boleto/fiado)", "Reembolso", "Rendimento", "Transferência", "Outros"];
const METHODS = ["Pix", "Boleto", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Transferência", "Débito automático"];

export function Contas({ params, setParams }: Nav) {
  const kind = (params.get("tipo") as "PAGAR" | "RECEBER") || "PAGAR";
  const [view, setView] = useState<"aberto" | "vencidas" | "semana" | "mes" | "pagas" | "todas">("aberto");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [rows, setRows] = useState<Entry[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<(Partial<Entry> & { months?: string }) | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [payAccount, setPayAccount] = useState("");
  const db = getSupabase();
  const today = new Date().toISOString().slice(0, 10);
  const load = useCallback(async () => {
    let qy = db.from("finance_entries").select("*").eq("kind", kind).order("due_date").limit(1000);
    const in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    const m0 = today.slice(0, 7) + "-01"; const m1 = new Date(new Date(m0).setMonth(new Date(m0).getMonth() + 1)).toISOString().slice(0, 10);
    if (view === "aberto") qy = qy.is("paid_at", null);
    if (view === "vencidas") qy = qy.is("paid_at", null).lt("due_date", today);
    if (view === "semana") qy = qy.is("paid_at", null).lte("due_date", in7);
    if (view === "mes") qy = qy.gte("due_date", m0).lt("due_date", m1);
    if (view === "pagas") qy = qy.not("paid_at", "is", null).gte("paid_at", new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
    const { data } = await qy; setRows((data as Entry[]) ?? []); setSel(new Set());
  }, [db, kind, view, today]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { db.from("finance_accounts").select("id, name").eq("active", true).order("sort").then(({ data }) => { const a = (data as { id: string; name: string }[]) ?? []; setAccounts(a); setPayAccount(a[0]?.id ?? ""); }); }, [db]);
  const list = rows.filter((r) => (!q || `${r.description} ${r.counterpart} ${r.document_number}`.toLowerCase().includes(q.toLowerCase())) && (!cat || r.category === cat));
  const openSum = list.filter((r) => !r.paid_at).reduce((s, r) => s + r.amount_cents, 0);
  const lateSum = list.filter((r) => !r.paid_at && r.due_date < today).reduce((s, r) => s + r.amount_cents, 0);
  const cats = kind === "PAGAR" ? CATEGORIES_PAGAR : CATEGORIES_RECEBER;

  async function save() {
    if (!edit?.description || !edit.amount_cents || !edit.due_date) return setMsg({ tone: "error", text: "Preencha descrição, valor e vencimento." });
    const row = { kind, description: edit.description, category: edit.category ?? "Outros", counterpart: edit.counterpart || null, amount_cents: edit.amount_cents, due_date: edit.due_date,
      paid_at: edit.paid_at || null, notes: edit.notes || null, account_id: edit.account_id || null, payment_method: edit.payment_method || null, document_number: edit.document_number || null };
    let error;
    if (edit.id) ({ error } = await db.from("finance_entries").update(row).eq("id", edit.id));
    else if (Number(edit.months) > 1) ({ error } = await db.rpc("create_recurring_entry", { p_entry: row, p_months: Number(edit.months) }));
    else ({ error } = await db.from("finance_entries").insert(row));
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setEdit(null); setMsg({ tone: "ok", text: "Conta salva." }); load();
  }
  async function bulkPay(paid: boolean) {
    const ids = [...sel];
    const { error } = await db.from("finance_entries").update(paid ? { paid_at: today, account_id: payAccount || null } : { paid_at: null }).in("id", ids);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setMsg({ tone: "ok", text: `${ids.length} conta(s) ${paid ? (kind === "PAGAR" ? "marcada(s) como paga(s)" : "marcada(s) como recebida(s)") : "reaberta(s)"}.` }); load();
  }
  async function del(e: Partial<Entry>) {
    if (!e.id) return;
    const all = e.recurrence_group && window.confirm("Apagar também as próximas parcelas desta conta repetida que ainda não foram pagas?");
    const { error } = all ? await db.from("finance_entries").delete().eq("recurrence_group", e.recurrence_group!).is("paid_at", null).gte("due_date", e.due_date!)
      : await db.from("finance_entries").delete().eq("id", e.id);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setEdit(null); load();
  }
  const status = (r: Entry) => r.paid_at ? <Badge tone="ok">{kind === "PAGAR" ? "Paga" : "Recebida"} {fmtDate(r.paid_at)}</Badge>
    : r.due_date < today ? <Badge tone="danger">Vencida</Badge> : r.due_date === today ? <Badge tone="warn">Vence hoje</Badge> : <Badge>Em aberto</Badge>;

  return (
    <div>
      <PageHeader title="Contas a pagar e receber" description="Lance as contas da fábrica com vencimento. O sistema avisa as vencidas e usa tudo no fluxo de caixa e no resultado do mês."
        actions={<>
          <Btn variant="secondary" onClick={() => downloadCsv(`contas-${kind.toLowerCase()}.csv`, [["Descrição", "Categoria", kind === "PAGAR" ? "Fornecedor" : "Cliente", "Vencimento", "Valor", "Pago em", "Documento"],
            ...list.map((r) => [r.description, r.category, r.counterpart, fmtDate(r.due_date), (r.amount_cents / 100).toFixed(2).replace(".", ","), fmtDate(r.paid_at), r.document_number])])}>
            <Download className="size-4" aria-hidden /> Planilha</Btn>
          <Btn onClick={() => setEdit({ kind, category: cats[0], due_date: today, account_id: accounts[0]?.id, months: "1" })}><Plus className="size-4" aria-hidden /> Nova conta</Btn>
        </>}>
        <Tabs value={kind} onChange={(v) => setParams({ tipo: v === "PAGAR" ? null : v })} items={[{ id: "PAGAR", label: "A pagar" }, { id: "RECEBER", label: "A receber" }]} />
      </PageHeader>
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label={kind === "PAGAR" ? "Em aberto na lista" : "A receber na lista"} value={brl(openSum)} />
        <Kpi label="Vencidas" value={brl(lateSum)} tone={lateSum ? "danger" : undefined} />
        <Kpi label="Contas na lista" value={list.length} />
      </div>
      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
        <Segmented label="Período" value={view} onChange={setView} items={[["aberto", "Em aberto"], ["vencidas", "Vencidas"], ["semana", "Próximos 7 dias"], ["mes", "Este mês"], ["pagas", kind === "PAGAR" ? "Pagas" : "Recebidas"], ["todas", "Todas"]]} />
        <SearchBox value={q} onChange={setQ} placeholder="Buscar descrição, fornecedor, documento" className="lg:ml-auto lg:w-80" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria" className="h-11 rounded-lg border border-linha bg-white px-3 text-sm font-bold">
          <option value="">Todas as categorias</option>{cats.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <DataTable rows={list} rowKey={(r) => r.id} selectable selected={sel} onSelect={setSel} onRowClick={(r) => setEdit({ ...r })}
        empty={<>Nenhuma conta aqui. Lance aluguel, salários e costureiras como <strong>conta repetida</strong> (12 meses de uma vez); as notas de compra entram sozinhas pela entrada de NF.</>}
        columns={[
          { key: "due", label: "Vencimento", sort: (r) => r.due_date, render: (r) => <span className={cn(!r.paid_at && r.due_date < today && "font-bold text-erro")}>{fmtDate(r.due_date)}</span> },
          { key: "d", label: "Descrição", sort: (r) => r.description, render: (r) => <span><strong>{r.description}</strong><span className="block text-xs text-tinta-soft">{r.category}{r.counterpart ? ` · ${r.counterpart}` : ""}</span></span> },
          { key: "doc", label: "Documento", render: (r) => r.document_number ?? (r.stock_document_id ? "NF de compra" : "—") },
          { key: "v", label: "Valor", align: "right", sort: (r) => r.amount_cents, render: (r) => <strong>{brl(r.amount_cents)}</strong> },
          { key: "s", label: "Situação", render: status },
        ]}
        initialSort={{ key: "due", dir: "asc" }}
        mobile={(r) => (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><strong className="block truncate">{r.description}</strong><span className="text-xs text-tinta-soft">{r.category} · vence {fmtDate(r.due_date)}</span><div className="mt-1">{status(r)}</div></div>
            <strong className="num shrink-0">{brl(r.amount_cents)}</strong>
          </div>)} />
      <BulkBar count={sel.size} onClear={() => setSel(new Set())}>
        <select value={payAccount} onChange={(e) => setPayAccount(e.target.value)} aria-label="Conta" className="h-10 rounded-lg bg-white/15 px-2 text-sm font-bold text-white">
          {accounts.map((a) => <option key={a.id} value={a.id} className="text-tinta">{a.name}</option>)}
        </select>
        <Btn variant="light" onClick={() => bulkPay(true)}><Check className="size-4" aria-hidden /> {kind === "PAGAR" ? "Marcar pagas hoje" : "Marcar recebidas hoje"}</Btn>
        <Btn variant="light" onClick={() => bulkPay(false)}>Reabrir</Btn>
      </BulkBar>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Editar conta" : kind === "PAGAR" ? "Nova conta a pagar" : "Nova conta a receber"}
        footer={<>{edit?.id && <Btn variant="danger" onClick={() => del(edit)}><Trash2 className="size-4" aria-hidden /> Excluir</Btn>}<Btn variant="secondary" onClick={() => setEdit(null)}>Cancelar</Btn><Btn onClick={save}>Salvar</Btn></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Descrição" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className="sm:col-span-2" placeholder={kind === "PAGAR" ? "Ex.: Aluguel do galpão" : "Ex.: Boleto revenda Maria"} />
            <TextField label="Valor (R$)" inputMode="decimal" value={centsToInput(edit.amount_cents)} onChange={(e) => setEdit({ ...edit, amount_cents: inputToCents(e.target.value) ?? 0 })} />
            <TextField label="Vencimento" type="date" value={edit.due_date ?? ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} />
            <SelectField label="Categoria" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{cats.map((c) => <option key={c}>{c}</option>)}</SelectField>
            <TextField label={kind === "PAGAR" ? "Fornecedor / a quem" : "Cliente / de quem"} optional value={edit.counterpart ?? ""} onChange={(e) => setEdit({ ...edit, counterpart: e.target.value })} />
            <TextField label="Nº do documento" optional value={edit.document_number ?? ""} onChange={(e) => setEdit({ ...edit, document_number: e.target.value })} hint="Boleto, NF, recibo" />
            <SelectField label="Forma de pagamento" value={edit.payment_method ?? ""} onChange={(e) => setEdit({ ...edit, payment_method: e.target.value })}>
              <option value="">—</option>{METHODS.map((m) => <option key={m}>{m}</option>)}
            </SelectField>
            <SelectField label="Conta" value={edit.account_id ?? ""} onChange={(e) => setEdit({ ...edit, account_id: e.target.value })}>
              <option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </SelectField>
            <TextField label={kind === "PAGAR" ? "Pago em" : "Recebido em"} optional type="date" value={edit.paid_at ?? ""} onChange={(e) => setEdit({ ...edit, paid_at: e.target.value || null })} />
            {!edit.id && (
              <SelectField label="Repetir" value={edit.months ?? "1"} onChange={(e) => setEdit({ ...edit, months: e.target.value })} hint="Cria uma conta por mês, com o mesmo dia de vencimento">
                {["1", "2", "3", "6", "12", "24"].map((m) => <option key={m} value={m}>{m === "1" ? "Não repetir" : `${m} meses`}</option>)}
              </SelectField>
            )}
            <TextField label="Observação" optional value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} className="sm:col-span-2" />
          </div>
        )}
      </Drawer>
    </div>
  );
}

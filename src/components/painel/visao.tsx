"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, FileUp, PackagePlus, Receipt, Sparkles } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge, CHANNEL_LABEL } from "./ui";
import { Kpi, Panel, fmtDate, pct } from "@/components/erp/kit";
import { ColumnChart, brlShort } from "@/components/erp/chart";
import { getSupabase } from "@/lib/supabase/client";
import { brl, cn } from "@/lib/utils";

type Dash = { orders_today: number; revenue_month_cents: number; to_ship: number; late: number; awaiting_payment: number; pending_resellers: number; active_products: number; low_stock: number };
type Fin = { revenue_cents: number; gross_profit_cents: number; net_result_cents: number; orders: number; payables_late: number; payables_week_cents: number;
  by_channel: Record<string, { orders: number; revenue_cents: number; profit_cents: number }> };
type O = { id: string; number: string; status: string; channel: string; total_cents: number; created_at: string; paid_at: string | null; customer_snapshot: { name?: string } | null };
const STATUS: Record<string, [string, "ok" | "warn" | "info" | "danger" | "neutral" | "pink"]> = {
  AGUARDANDO_PAGAMENTO: ["Aguardando pagamento", "warn"], PAGO: ["Pago", "info"], EM_PRODUCAO: ["Em produção", "pink"], PRONTO_ENVIO: ["Pronto", "ok"],
  ENVIADO: ["Enviado", "neutral"], ENTREGUE: ["Entregue", "ok"], CANCELADO: ["Cancelado", "danger"],
};

export function VisaoGeral({ go }: { go: (s: string, p?: Record<string, string>) => void }) {
  const { profile } = useAuth();
  const [d, setD] = useState<Dash | null>(null);
  const [fin, setFin] = useState<Fin | null>(null);
  const [prev, setPrev] = useState<Fin | null>(null);
  const [daily, setDaily] = useState<{ label: string; value: number; hint: string }[]>([]);
  const [today, setToday] = useState({ n: 0, cents: 0 });
  const [recent, setRecent] = useState<O[]>([]);
  const [top, setTop] = useState<{ name: string; units: number; revenue_cents: number; profit_cents: number }[]>([]);
  useEffect(() => {
    const db = getSupabase(); const now = new Date();
    const m = now.toISOString().slice(0, 7); const pm = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString().slice(0, 7);
    db.rpc("dashboard_summary").then(({ data }) => setD(data as Dash));
    db.rpc("finance_summary", { p_month: `${m}-01` }).then(({ data }) => setFin(data as Fin));
    db.rpc("finance_summary", { p_month: `${pm}-01` }).then(({ data }) => setPrev(data as Fin));
    db.rpc("product_performance", { p_days: 30 }).then(({ data }) => setTop(((data as typeof top) ?? []).filter((p) => p.units > 0).slice(0, 5)));
    db.from("orders").select("id, number, status, channel, total_cents, created_at, paid_at, customer_snapshot").order("created_at", { ascending: false }).limit(6).then(({ data }) => setRecent((data as O[]) ?? []));
    const since = new Date(Date.now() - 29 * 864e5); since.setHours(0, 0, 0, 0);
    db.from("orders").select("paid_at, total_cents").gte("paid_at", since.toISOString()).neq("status", "CANCELADO").then(({ data }) => {
      const byDay = new Map<string, { v: number; n: number }>();
      for (let i = 0; i < 30; i++) { const k = new Date(since.getTime() + i * 864e5).toLocaleDateString("pt-BR").slice(0, 5); byDay.set(k, { v: 0, n: 0 }); }
      ((data as { paid_at: string; total_cents: number }[]) ?? []).forEach((o) => { const k = new Date(o.paid_at).toLocaleDateString("pt-BR").slice(0, 5); const x = byDay.get(k); if (x) { x.v += o.total_cents; x.n++; } });
      setDaily([...byDay.entries()].map(([label, x]) => ({ label, value: x.v, hint: `${x.n} pedido(s)` })));
      const t = byDay.get(new Date().toLocaleDateString("pt-BR").slice(0, 5)); setToday({ n: t?.n ?? 0, cents: t?.v ?? 0 });
    });
  }, []);
  const hour = new Date().getHours();
  const hi = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const todo = [
    d?.late ? { n: d.late, t: "pedido(s) atrasado(s) para postar", href: "/pedidos/", tone: "danger" } : null,
    d?.to_ship ? { n: d.to_ship, t: "pedido(s) para separar e enviar", href: "/pedidos/", tone: "warn" } : null,
    d?.awaiting_payment ? { n: d.awaiting_payment, t: "pedido(s) aguardando pagamento", href: "/pedidos/", tone: "info" } : null,
    d?.low_stock ? { n: d.low_stock, t: "item(ns) abaixo do estoque mínimo", href: "/painel/#estoque?filtro=baixo", tone: "warn" } : null,
    fin?.payables_late ? { n: fin.payables_late, t: "conta(s) vencida(s)", href: "/painel/#contas?tipo=PAGAR", tone: "danger" } : null,
    d?.pending_resellers ? { n: d.pending_resellers, t: "revendedor(es) esperando aprovação", href: "/painel/#revendedores", tone: "info" } : null,
  ].filter(Boolean) as { n: number; t: string; href: string; tone: string }[];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-tinta-soft">{(() => { const t = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }); return t[0].toUpperCase() + t.slice(1); })()}</p>
          <h1 className="text-[1.75rem] sm:text-[2rem]">{hi}, {profile?.full_name?.split(" ")[0]}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { icon: PackagePlus, label: "Pedido manual", href: "/pedidos/?novo=1" },
            { icon: FileUp, label: "Entrada de NF", onClick: () => go("compras", { novo: "NF" }) },
            { icon: Receipt, label: "Lançar conta", onClick: () => go("contas") },
            { icon: Sparkles, label: "Análise com IA", onClick: () => go("inteligencia") },
          ].map((a) => a.href
            ? <Link key={a.label} href={a.href} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha bg-white px-3 text-sm font-bold hover:border-tinta/40"><a.icon className="size-4" aria-hidden />{a.label}</Link>
            : <button key={a.label} onClick={a.onClick} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha bg-white px-3 text-sm font-bold hover:border-tinta/40"><a.icon className="size-4" aria-hidden />{a.label}</button>)}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Vendas hoje" value={brl(today.cents)} hint={`${today.n} pedido(s) pagos`} />
        <Kpi label="Vendas no mês" value={brl(fin?.revenue_cents ?? 0)} delta={fin && prev ? pct(fin.revenue_cents, prev.revenue_cents) : null} hint="vs. mês passado" />
        <Kpi label="Para enviar" value={d?.to_ship ?? "—"} tone={d?.late ? "danger" : undefined} hint={d?.late ? <span className="font-bold text-erro">{d.late} atrasado(s)</span> : "nenhum atrasado"} />
        <Kpi label="Resultado do mês" value={brl(fin?.net_result_cents ?? 0)} tone={(fin?.net_result_cents ?? 0) < 0 ? "danger" : "ok"} help="Lucro das vendas menos as despesas pagas no mês. Detalhes em Financeiro." />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel><ColumnChart title="Vendas pagas por dia (30 dias)" valueLabel="Vendas" format={brlShort} data={daily.map((x) => ({ ...x, label: x.label }))} height={200} /></Panel>
        <Panel title="O que fazer hoje" padded={false}>
          {todo.length ? (
            <ul className="divide-y divide-linha">{todo.map((t) => (
              <li key={t.t}><Link href={t.href} className="flex items-center gap-3 px-4 py-3 hover:bg-nevoa">
                <span className={cn("num grid min-w-9 place-items-center rounded-md px-1.5 py-1 text-sm font-black", t.tone === "danger" ? "bg-[#fbe7eb] text-erro" : t.tone === "warn" ? "bg-[#fdf1dc] text-[#8a5a00]" : "bg-elefante-100 text-elefante-600")}>{t.n}</span>
                <span className="flex-1 text-sm font-semibold">{t.t}</span><ArrowRight className="size-4 text-tinta-soft" aria-hidden />
              </Link></li>))}</ul>
          ) : <p className="p-4 text-sm text-tinta-soft">Tudo em dia por aqui.</p>}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Mais vendidos (30 dias)" padded={false} actions={<button onClick={() => go("inteligencia")} className="text-sm font-bold text-elefante-600">Ver análise</button>}>
          {top.length ? <ol className="divide-y divide-linha">{top.map((p, i) => (
            <li key={p.name} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="num w-5 font-black text-tinta-soft">{i + 1}</span>
              <span className="min-w-0 flex-1"><strong className="block truncate">{p.name}</strong><span className="text-xs text-tinta-soft">{p.units} un · lucro {brl(p.profit_cents)}</span></span>
              <strong className="num">{brl(p.revenue_cents)}</strong></li>))}</ol>
            : <p className="p-4 text-sm text-tinta-soft">Sem vendas nos últimos 30 dias.</p>}
        </Panel>
        <Panel title="Vendas por canal (mês)" padded={false}>
          {fin && Object.keys(fin.by_channel).length ? <ul className="divide-y divide-linha">{Object.entries(fin.by_channel).sort((a, b) => b[1].revenue_cents - a[1].revenue_cents).map(([c, v]) => (
            <li key={c} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="flex-1 font-bold">{CHANNEL_LABEL[c] ?? c}</span><span className="text-tinta-soft">{v.orders} ped.</span>
              <strong className="num w-24 text-right">{brl(v.revenue_cents)}</strong></li>))}</ul>
            : <p className="p-4 text-sm text-tinta-soft">Sem vendas pagas no mês.</p>}
        </Panel>
        <Panel title="Últimos pedidos" padded={false} actions={<Link href="/pedidos/" className="text-sm font-bold text-elefante-600">Ver todos</Link>}>
          {recent.length ? <ul className="divide-y divide-linha">{recent.map((o) => (
            <li key={o.id}><Link href={`/pedidos/?n=${o.number}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-nevoa">
              <span className="min-w-0 flex-1"><strong>#{o.number}</strong> <span className="text-tinta-soft">{CHANNEL_LABEL[o.channel] ?? o.channel}</span>
                <span className="block truncate text-xs text-tinta-soft">{o.customer_snapshot?.name ?? "—"} · {fmtDate(o.created_at, true)}</span></span>
              <span className="text-right"><strong className="num block">{brl(o.total_cents)}</strong><Badge tone={STATUS[o.status]?.[1] ?? "neutral"}>{STATUS[o.status]?.[0] ?? o.status}</Badge></span>
            </Link></li>))}</ul> : <p className="p-4 text-sm text-tinta-soft">Nenhum pedido ainda.</p>}
        </Panel>
      </div>
    </div>
  );
}

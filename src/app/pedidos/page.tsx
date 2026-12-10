"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Copy, Download, ExternalLink, FileText, History, LayoutGrid, List, MapPin, MessageCircle, PackageCheck, Plus, Printer, RefreshCw, Search, SlidersHorizontal, Tag, Truck } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { Btn as Button, BulkBar, DataTable, PageHeader, Segmented, Tabs } from "@/components/erp/kit";
import { ErpShell } from "@/components/erp/shell";
import { ScanField, lookupCode, scanFeedback } from "@/components/erp/scanner";
import { Barcode } from "@/components/erp/codes";
import { Alert, CheckField, SelectField, TextField } from "@/components/ui/field";
import { Badge, CHANNEL_LABEL, Drawer, inputToCents } from "@/components/painel/ui";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { callFunction } from "@/lib/functions";
import { lookupCep } from "@/lib/brasil-api";
import { maskCep, maskPhone, onlyDigits } from "@/lib/validators/documents";
import { brl, cn } from "@/lib/utils";

type Task = { id: string; status: string; title: string; customization: Record<string, string> | null; customization_required: boolean };
type Item = { id: string; product_name: string; variant_name: string | null; quantity: number; unit_price_cents: number; customization: Record<string, string> | null; variant_id: string | null };
type Shipment = { id: string; carrier: string | null; service: string | null; tracking_code: string | null; label_url: string | null; status: string; created_at: string };
type Invoice = { status: string; number: string | null; pdf_url: string | null; xml_url: string | null; error: string | null };
type Order = {
  id: string; number: string; channel: string; status: string; pricing_mode: string; created_at: string; paid_at: string | null; ship_by: string | null;
  estimated_delivery_at: string | null; total_cents: number; shipping_cents: number; shipping_method: string | null; tracking_code: string | null; notes: string | null; internal_notes: string | null;
  priority: number; external_order_id: string | null; gift_list_id: string | null; packed_at: string | null;
  customer_snapshot: { name?: string; phone?: string; email?: string; document?: string };
  shipping_address: { cep?: string; street?: string; number?: string; complement?: string; district?: string; city?: string; state?: string } | null;
  order_items: Item[]; production_tasks: Task[]; shipments: Shipment[]; invoices: Invoice[] | Invoice | null;
};

// Canais (abas de cima) e situações (abas de baixo)
const CHANNELS = [
  { id: "TODOS", label: "Todos" }, { id: "SITE", label: "Site" }, { id: "ATACADO", label: "Atacado" },
  { id: "MERCADO_LIVRE", label: "Mercado Livre" }, { id: "SHOPEE", label: "Shopee" }, { id: "MAGALU", label: "Magalu" },
  { id: "WHATSAPP", label: "WhatsApp / manual" },
] as const;
const CHANNEL_COLOR: Record<string, string> = {
  SITE: "bg-elefante-100 text-elefante-600", ATACADO: "bg-algodao-100 text-rosa", MERCADO_LIVRE: "bg-[#fff3b0] text-[#6b5800]",
  SHOPEE: "bg-[#ffe3d6] text-[#b23c0f]", MAGALU: "bg-[#dcecff] text-[#0a58c2]", WHATSAPP: "bg-menta-100 text-ok",
};
const TABS = [
  { id: "todos", label: "Todos", statuses: [] as string[] },
  { id: "enviar", label: "Para enviar", statuses: ["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"] },
  { id: "pagamento", label: "Aguardando pagamento", statuses: ["AGUARDANDO_PAGAMENTO"] },
  { id: "producao", label: "Em produção", statuses: ["EM_PRODUCAO"] },
  { id: "enviados", label: "Enviados", statuses: ["ENVIADO"] },
  { id: "entregues", label: "Entregues", statuses: ["ENTREGUE"] },
  { id: "cancelados", label: "Cancelados", statuses: ["CANCELADO"] },
] as const;
const SORTS = [
  { id: "novos", label: "Data da compra: mais novos primeiro" },
  { id: "antigos", label: "Data da compra: mais antigos primeiro" },
  { id: "prazo", label: "Prazo de postagem: mais urgente primeiro" },
  { id: "entrega", label: "Previsão de entrega: mais cedo primeiro" },
  { id: "prioridade", label: "Prioridade: urgentes primeiro" },
  { id: "valor", label: "Valor: maior primeiro" },
] as const;
const PERIODS = [
  { id: "tudo", label: "Qualquer data" }, { id: "hoje", label: "Hoje" }, { id: "7", label: "Últimos 7 dias" },
  { id: "30", label: "Últimos 30 dias" }, { id: "mes", label: "Este mês" }, { id: "custom", label: "Escolher datas" },
] as const;
const PRIORITY = [
  { v: 0, label: "Normal", cls: "" },
  { v: 1, label: "Alta", cls: "bg-[#fdf1dc] text-[#8a5a00]" },
  { v: 2, label: "Urgente", cls: "bg-[#fbe7eb] text-erro" },
];

const STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "pink" }> = {
  AGUARDANDO_PAGAMENTO: { label: "Aguardando pagamento", tone: "warn" }, PAGO: { label: "Pago, separar", tone: "info" },
  EM_PRODUCAO: { label: "Em produção", tone: "pink" }, PRONTO_ENVIO: { label: "Pronto para envio", tone: "ok" },
  ENVIADO: { label: "Enviado", tone: "neutral" }, ENTREGUE: { label: "Entregue", tone: "ok" }, CANCELADO: { label: "Cancelado", tone: "danger" },
};
const TASK_FLOW = ["AGUARDANDO_DADOS", "NA_FILA_BORDADO", "COSTURA_ACABAMENTO", "PRONTO_ENVIO"];
const TASK_LABEL: Record<string, string> = { AGUARDANDO_DADOS: "Aguardando dados", NA_FILA_BORDADO: "Na fila do bordado", COSTURA_ACABAMENTO: "Costura e acabamento", PRONTO_ENVIO: "Pronto", ENVIADO: "Enviado", CANCELADO: "Cancelado" };

const SELECT = "id, number, channel, status, pricing_mode, created_at, paid_at, ship_by, estimated_delivery_at, total_cents, shipping_cents, shipping_method, tracking_code, notes, internal_notes, priority, external_order_id, gift_list_id, packed_at, customer_snapshot, shipping_address, order_items(id, product_name, variant_name, quantity, unit_price_cents, customization, variant_id), production_tasks(id, status, title, customization, customization_required), shipments(id, carrier, service, tracking_code, label_url, status, created_at), invoices(status, number, pdf_url, xml_url, error)";

const TZ = "America/Sao_Paulo";
const day = (d: Date) => new Date(d.toLocaleDateString("en-CA", { timeZone: TZ }) + "T00:00:00");
const isLate = (o: Order) => !!o.ship_by && new Date(o.ship_by).getTime() < Date.now() && ["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"].includes(o.status);
function bucket(o: Order): { key: string; label: string; order: number } {
  if (!o.ship_by) return { key: "sem", label: "Sem prazo", order: 5 };
  const due = new Date(o.ship_by); const diff = Math.round((day(due).getTime() - day(new Date()).getTime()) / 86400000);
  if (due.getTime() < Date.now()) return { key: "atrasado", label: "Atrasados", order: 0 };
  if (diff === 0) return { key: "hoje", label: "Postar hoje", order: 1 };
  if (diff === 1) return { key: "amanha", label: "Postar amanhã", order: 2 };
  return { key: "proximos", label: "Próximos dias", order: 3 };
}
const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: TZ }) : "—");
const fmtDateTime = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const toIsoStart = (d: string) => new Date(`${d}T00:00:00-03:00`).toISOString();
const toIsoEnd = (d: string) => new Date(`${d}T23:59:59-03:00`).toISOString();
const invoiceOf = (o: Order): Invoice | null => (Array.isArray(o.invoices) ? o.invoices[0] ?? null : o.invoices);

function periodRange(p: string, from: string, to: string): [string | null, string | null] {
  const now = new Date();
  const today = now.toLocaleDateString("en-CA", { timeZone: TZ });
  if (p === "hoje") return [toIsoStart(today), null];
  if (p === "7" || p === "30") return [new Date(now.getTime() - Number(p) * 86400000).toISOString(), null];
  if (p === "mes") return [toIsoStart(today.slice(0, 8) + "01"), null];
  if (p === "custom") return [from ? toIsoStart(from) : null, to ? toIsoEnd(to) : null];
  return [null, null];
}

// Filtros ficam na memória do aparelho (a equipe abre sempre do mesmo jeito)
function useStored<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* sem armazenamento */ } }, [key, v]);
  return [v, setV] as const;
}

function Central() {
  const { profile } = useAuth();
  const [view, setView] = useStored<"cards" | "tabela">("ab:ped:visao", "cards");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [printMode, setPrintMode] = useState<null | "separacao" | "pedidos">(null);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [channel, setChannel] = useStored<string>("ab:ped:canal", "TODOS");
  const [tab, setTab] = useStored<string>("ab:ped:aba", "enviar");
  const [sort, setSort] = useStored<string>("ab:ped:ordem", "prazo");
  const [period, setPeriod] = useStored<string>("ab:ped:periodo", "tudo");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [onlyLate, setOnlyLate] = useState(false);
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [onlyEmb, setOnlyEmb] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Order | null>(null);
  const [newOrder, setNewOrder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    const db = getSupabase();
    const statuses = TABS.find((t) => t.id === tab)?.statuses ?? [];
    const [start, end] = periodRange(period, from, to);
    let query = db.from("orders").select(SELECT);
    if (statuses.length) query = query.in("status", statuses as unknown as string[]);
    if (channel !== "TODOS") query = query.eq("channel", channel);
    if (start) query = query.gte("created_at", start);
    if (end) query = query.lte("created_at", end);
    if (onlyUrgent) query = query.gte("priority", 1);
    if (sort === "antigos") query = query.order("created_at", { ascending: true });
    else if (sort === "prazo") query = query.order("ship_by", { ascending: true, nullsFirst: false }).order("created_at", { ascending: true });
    else if (sort === "entrega") query = query.order("estimated_delivery_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: true });
    else if (sort === "prioridade") query = query.order("priority", { ascending: false }).order("ship_by", { ascending: true, nullsFirst: false });
    else if (sort === "valor") query = query.order("total_cents", { ascending: false });
    else query = query.order("created_at", { ascending: false });
    // Contagem por canal (mesma situação e período), para os números das abas
    let cq = db.from("orders").select("channel");
    if (statuses.length) cq = cq.in("status", statuses as unknown as string[]);
    if (start) cq = cq.gte("created_at", start);
    if (end) cq = cq.lte("created_at", end);
    const [{ data, error }, { data: cdata }] = await Promise.all([query.limit(500), cq.limit(5000)]);
    setLoading(false);
    if (error) return setError(friendlyError(error));
    setOrders((data as unknown as Order[]) ?? []);
    const c: Record<string, number> = { TODOS: cdata?.length ?? 0 };
    for (const r of (cdata ?? []) as { channel: string }[]) c[r.channel] = (c[r.channel] ?? 0) + 1;
    setCounts(c);
  }, [tab, channel, sort, period, from, to, onlyUrgent]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  // Links diretos: /pedidos/?n=1234 abre o pedido; ?novo=1 abre o pedido manual
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("novo")) setNewOrder(true);
    const n = sp.get("n");
    if (n) getSupabase().from("orders").select(SELECT).eq("number", n).maybeSingle().then(({ data }) => { if (data) setOpen(data as unknown as Order); });
  }, []);
  useEffect(() => {
    if (!printMode) return;
    const t = setTimeout(() => { window.print(); setPrintMode(null); }, 150);
    return () => clearTimeout(t);
  }, [printMode]);

  const filtered = orders.filter((o) => {
    if (onlyLate && !isLate(o)) return false;
    if (onlyEmb && !o.order_items.some((i) => i.customization && Object.keys(i.customization).length)) return false;
    const s = q.toLowerCase().trim();
    return !s || o.number.toLowerCase().includes(s) || (o.external_order_id ?? "").toLowerCase().includes(s) ||
      (o.customer_snapshot.name ?? "").toLowerCase().includes(s) || (o.customer_snapshot.phone ?? "").includes(s.replace(/\D/g, "") || "§") ||
      (o.tracking_code ?? "").toLowerCase().includes(s) ||
      o.order_items.some((i) => i.product_name.toLowerCase().includes(s) || JSON.stringify(i.customization ?? {}).toLowerCase().includes(s));
  });
  const groups = useMemo(() => {
    if (sort !== "prazo" || tab !== "enviar") return [{ key: "all", label: "", order: 0, items: filtered }];
    const m = new Map<string, { key: string; label: string; order: number; items: Order[] }>();
    for (const o of filtered) { const b = bucket(o); if (!m.has(b.key)) m.set(b.key, { ...b, items: [] }); m.get(b.key)!.items.push(o); }
    return [...m.values()].sort((a, b) => a.order - b.order);
  }, [filtered, tab, sort]);
  const totals = useMemo(() => ({
    value: filtered.filter((o) => o.status !== "CANCELADO").reduce((s, o) => s + o.total_cents, 0),
    late: filtered.filter(isLate).length,
    byState: Object.entries(filtered.reduce<Record<string, number>>((m, o) => { const uf = o.shipping_address?.state || "Retirada"; m[uf] = (m[uf] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]),
  }), [filtered]);
  const activeFilters = [period !== "tudo", onlyLate, onlyUrgent, onlyEmb].filter(Boolean).length;
  const clear = () => { setPeriod("tudo"); setFrom(""); setTo(""); setOnlyLate(false); setOnlyUrgent(false); setOnlyEmb(false); };

  function exportCsv() {
    const rows = [["Pedido", "Canal", "Situação", "Prioridade", "Data", "Postar até", "Cliente", "Telefone", "Cidade/UF", "Itens", "Total"]];
    for (const o of filtered) rows.push([o.number, CHANNEL_LABEL[o.channel] ?? o.channel, STATUS[o.status]?.label ?? o.status, PRIORITY[o.priority]?.label ?? "",
      fmtDateTime(o.created_at), fmtDate(o.ship_by), o.customer_snapshot.name ?? "", o.customer_snapshot.phone ?? "",
      o.shipping_address ? `${o.shipping_address.city}/${o.shipping_address.state}` : "Retirada",
      o.order_items.map((i) => `${i.quantity}x ${i.product_name}${i.customization?.nome ? ` [${i.customization.nome}]` : ""}`).join(" | "),
      (o.total_cents / 100).toFixed(2).replace(".", ",")]);
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `pedidos-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  const selected = filtered.filter((o) => sel.has(o.id));
  async function bulkStatus(status: string) {
    setBulkMsg(null);
    const db = getSupabase(); let ok = 0; const fails: string[] = [];
    for (const o of selected) { const { error } = await db.rpc("set_order_status", { p_order_id: o.id, p_status: status }); if (error) fails.push(`#${o.number}: ${friendlyError(error)}`); else ok++; }
    setBulkMsg(`${ok} pedido(s) atualizado(s).${fails.length ? ` Não deu em: ${fails.join("; ")}` : ""}`); setSel(new Set()); load();
  }
  async function bulkPriority(p: number) {
    const db = getSupabase();
    for (const o of selected) await db.rpc("set_order_priority", { p_order_id: o.id, p_priority: p });
    setSel(new Set()); load();
  }
  const statusTone = (o: Order) => <Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge>;

  return (
    <ErpShell active="pedidos">
      <div className={cn(printMode && "print:hidden")}>
        <PageHeader title="Pedidos" description="Todos os pedidos de todos os canais. Separe por canal e situação, filtre e ordene como precisar."
          actions={<>
            <Button variant="secondary" onClick={load} loading={loading} aria-label="Atualizar"><RefreshCw className="size-4" aria-hidden /></Button>
            <Button variant="secondary" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
              <SlidersHorizontal className="size-4" aria-hidden /> Filtros{activeFilters > 0 && <span className="rounded-full bg-rosa px-2 text-xs text-white">{activeFilters}</span>}
            </Button>
            {profile?.role !== "PRODUCAO" && <Button onClick={() => setNewOrder(true)}><Plus className="size-4" aria-hidden /> Pedido manual</Button>}
          </>}>
          <Tabs value={channel} onChange={setChannel} items={CHANNELS.map((c) => ({ id: c.id as string, label: c.label, count: counts[c.id] ?? 0 }))} />
        </PageHeader>

        <div className="flex flex-col gap-3 print:hidden">
          <Segmented label="Situação do pedido" value={tab} onChange={setTab} items={TABS.map((t) => [t.id, t.label] as [string, string])} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1 basis-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-soft" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pedido, cliente, telefone, produto, nome bordado ou rastreio" aria-label="Buscar pedidos"
                className="h-11 w-full rounded-lg border border-linha bg-white pl-9 pr-3 focus:border-elefante-600 focus:outline-none" />
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar por"
              className="h-11 min-w-0 flex-1 basis-56 rounded-lg border border-linha bg-white px-3 text-sm font-bold sm:flex-none">
              {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <div className="hidden rounded-lg border border-linha bg-white p-0.5 md:flex" role="radiogroup" aria-label="Visualização">
              <button role="radio" aria-checked={view === "cards"} onClick={() => setView("cards")} aria-label="Cartões" className={cn("grid size-10 place-items-center rounded-md", view === "cards" && "bg-tinta text-white")}><LayoutGrid className="size-4" /></button>
              <button role="radio" aria-checked={view === "tabela"} onClick={() => setView("tabela")} aria-label="Tabela" className={cn("grid size-10 place-items-center rounded-md", view === "tabela" && "bg-tinta text-white")}><List className="size-4" /></button>
            </div>
          </div>

          {showFilters && (
            <div className="grid gap-3 rounded-xl border border-linha bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
              <SelectField label="Data da compra" value={period} onChange={(e) => setPeriod(e.target.value)}>
                {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </SelectField>
              {period === "custom" && <>
                <TextField label="De" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                <TextField label="Até" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </>}
              <div className="flex flex-col justify-end gap-1 sm:col-span-2 lg:col-span-1">
                <CheckField label="Só atrasados" checked={onlyLate} onChange={(e) => setOnlyLate(e.target.checked)} />
                <CheckField label="Só prioridade alta ou urgente" checked={onlyUrgent} onChange={(e) => setOnlyUrgent(e.target.checked)} />
                <CheckField label="Só com bordado de nome" checked={onlyEmb} onChange={(e) => setOnlyEmb(e.target.checked)} />
              </div>
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
                <Button variant="ghost" onClick={clear}>Limpar filtros</Button>
                <Button variant="secondary" onClick={exportCsv}><Download className="size-4" aria-hidden /> Planilha (CSV)</Button>
                <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Imprimir lista</Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tinta-soft">
            <span><strong className="text-tinta">{filtered.length} pedido(s)</strong> · {brl(totals.value)}</span>
            {totals.late > 0 && <strong className="text-erro">{totals.late} atrasado(s)</strong>}
            {tab === "enviar" && totals.byState.length > 0 && <span>Por destino: {totals.byState.slice(0, 6).map(([uf, n]) => `${uf} ${n}`).join(", ")}</span>}
            {filtered.length > 0 && <button onClick={() => setSel(sel.size === filtered.length ? new Set() : new Set(filtered.map((o) => o.id)))} className="ml-auto min-h-9 font-bold text-elefante-600">
              {sel.size === filtered.length ? "Desmarcar todos" : "Selecionar todos"}</button>}
          </div>
          {bulkMsg && <Alert tone="info">{bulkMsg}</Alert>}
        </div>

        {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}

        {view === "tabela" ? (
          <div className="mt-4">
            <DataTable rows={filtered} rowKey={(o) => o.id} selectable selected={sel} onSelect={setSel} onRowClick={(o) => setOpen(o)} empty="Nenhum pedido com esses filtros."
              columns={[
                { key: "n", label: "Pedido", sort: (o) => o.number, render: (o) => <span><strong>#{o.number}</strong>{o.external_order_id && <span className="block text-xs text-tinta-soft">{o.external_order_id}</span>}</span> },
                { key: "c", label: "Canal", render: (o) => <span className={cn("rounded px-2 py-0.5 text-xs font-extrabold", CHANNEL_COLOR[o.channel] ?? "bg-nevoa")}>{CHANNEL_LABEL[o.channel] ?? o.channel}</span> },
                { key: "cl", label: "Cliente", sort: (o) => o.customer_snapshot.name ?? "", render: (o) => <span><strong>{o.customer_snapshot.name}</strong><span className="block text-xs text-tinta-soft">{o.shipping_address ? `${o.shipping_address.city}/${o.shipping_address.state}` : "Retirada"}</span></span> },
                { key: "i", label: "Itens", render: (o) => <span className="block max-w-[16rem] truncate text-xs">{o.order_items.map((i) => `${i.quantity}× ${i.product_name}${i.customization?.nome ? ` [${i.customization.nome}]` : ""}`).join(", ")}</span> },
                { key: "d", label: "Compra", sort: (o) => o.created_at, render: (o) => fmtDateTime(o.created_at) },
                { key: "sb", label: "Postar até", sort: (o) => o.ship_by ?? "9", render: (o) => <span className={cn(isLate(o) && "font-bold text-erro")}>{fmtDate(o.ship_by)}</span> },
                { key: "t", label: "Total", align: "right", sort: (o) => o.total_cents, render: (o) => <strong>{brl(o.total_cents)}</strong> },
                { key: "s", label: "Situação", render: (o) => <span className="flex flex-wrap gap-1">{statusTone(o)}{o.priority > 0 && <span className={cn("rounded px-1.5 text-xs font-extrabold", PRIORITY[o.priority].cls)}>{PRIORITY[o.priority].label}</span>}{o.packed_at && <Badge tone="ok">Conferido</Badge>}</span> },
              ]}
              mobile={(o) => <OrderSummary o={o} />} />
          </div>
        ) : groups.map((g) => (
          <section key={g.key} className="mt-4">
            {g.label && <h2 className={cn("mb-3 text-lg", g.key === "atrasado" && "text-erro")}>{g.label} <span className="text-tinta-soft">({g.items.length})</span></h2>}
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {g.items.map((o) => <OrderCard key={o.id} o={o} onOpen={() => setOpen(o)} selected={sel.has(o.id)} onSelect={() => { const n = new Set(sel); if (n.has(o.id)) n.delete(o.id); else n.add(o.id); setSel(n); }} />)}
            </ul>
          </section>
        ))}
        {!loading && filtered.length === 0 && view === "cards" && <p className="mt-10 rounded-xl border border-dashed border-linha bg-white p-8 text-center text-tinta-soft">Nenhum pedido com esses filtros.</p>}

        <BulkBar count={sel.size} onClear={() => setSel(new Set())}>
          <select defaultValue="" onChange={(e) => { if (e.target.value) bulkStatus(e.target.value); e.target.value = ""; }} aria-label="Mudar situação" className="h-10 rounded-lg bg-white/15 px-2 text-sm font-bold text-white">
            <option value="" disabled className="text-tinta">Mudar situação…</option>
            <option value="EM_PRODUCAO" className="text-tinta">Em produção</option><option value="PRONTO_ENVIO" className="text-tinta">Pronto para envio</option>
            <option value="ENTREGUE" className="text-tinta">Entregue</option>
          </select>
          <select defaultValue="" onChange={(e) => { if (e.target.value) bulkPriority(Number(e.target.value)); e.target.value = ""; }} aria-label="Prioridade" className="h-10 rounded-lg bg-white/15 px-2 text-sm font-bold text-white">
            <option value="" disabled className="text-tinta">Prioridade…</option>{PRIORITY.map((p) => <option key={p.v} value={p.v} className="text-tinta">{p.label}</option>)}
          </select>
          <Button variant="light" onClick={() => setPrintMode("separacao")}><PackageCheck className="size-4" aria-hidden /> Lista de separação</Button>
          <Button variant="light" onClick={() => setPrintMode("pedidos")}><Printer className="size-4" aria-hidden /> Imprimir pedidos</Button>
        </BulkBar>
      </div>

      {printMode === "separacao" && <PickingList orders={selected} />}
      {printMode === "pedidos" && <PrintOrders orders={selected} />}
      {open && <OrderDrawer order={open} onClose={() => { setOpen(null); if (window.location.search) history.replaceState(null, "", window.location.pathname); }} onChanged={async () => { await load(); const { data } = await getSupabase().from("orders").select(SELECT).eq("id", open.id).single(); setOpen(data as unknown as Order); }} canCancel={profile?.role !== "PRODUCAO"} canInvoice={profile?.role === "ADMIN" || profile?.role === "ATENDIMENTO"} isAdmin={profile?.role === "ADMIN"} />}
      {newOrder && <ManualOrder onClose={() => setNewOrder(false)} onCreated={() => { setNewOrder(false); setTab("enviar"); load(); }} />}
    </ErpShell>
  );
}

function OrderSummary({ o }: { o: Order }) {
  return (
    <div>
      <div className="flex items-center gap-2"><strong>#{o.number}</strong><span className={cn("rounded px-1.5 text-xs font-extrabold", CHANNEL_COLOR[o.channel] ?? "bg-nevoa")}>{CHANNEL_LABEL[o.channel] ?? o.channel}</span>
        <span className="ml-auto"><Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge></span></div>
      <p className="mt-1 text-sm font-semibold">{o.customer_snapshot.name}</p>
      <p className="num text-xs text-tinta-soft">{fmtDateTime(o.created_at)} · postar até <span className={cn(isLate(o) && "font-bold text-erro")}>{fmtDate(o.ship_by)}</span> · {brl(o.total_cents)}</p>
    </div>
  );
}

/** Lista de separação: soma o que precisa ser pego na prateleira para os pedidos marcados. */
function PickingList({ orders }: { orders: Order[] }) {
  const lines = new Map<string, { name: string; qty: number; orders: string[]; names: string[] }>();
  orders.forEach((o) => o.order_items.forEach((i) => {
    const k = `${i.product_name}|${i.variant_name ?? ""}`;
    const x = lines.get(k) ?? { name: `${i.product_name}${i.variant_name ? ` — ${i.variant_name}` : ""}`, qty: 0, orders: [], names: [] };
    x.qty += i.quantity; x.orders.push(`#${o.number}`); if (i.customization?.nome) x.names.push(`${i.customization.nome} (#${o.number})`);
    lines.set(k, x);
  }));
  return (
    <div className="hidden bg-white p-6 text-black print:block">
      <h1 className="text-2xl">Lista de separação</h1>
      <p className="text-sm">{new Date().toLocaleString("pt-BR")} · {orders.length} pedido(s): {orders.map((o) => `#${o.number}`).join(", ")}</p>
      <table className="mt-4 w-full border-collapse text-sm">
        <thead><tr className="border-b-2 border-black text-left"><th className="w-8 py-2">✓</th><th className="py-2">Produto</th><th className="py-2 text-right">Qtd.</th><th className="py-2 pl-4">Pedidos / bordados</th></tr></thead>
        <tbody>{[...lines.values()].sort((a, b) => a.name.localeCompare(b.name)).map((l) => (
          <tr key={l.name} className="border-b border-gray-300 align-top"><td className="py-2"><span className="inline-block size-4 border border-black" /></td><td className="py-2 font-bold">{l.name}</td>
            <td className="py-2 text-right text-lg font-black">{l.qty}</td><td className="py-2 pl-4">{l.orders.join(", ")}{l.names.length > 0 && <span className="block font-bold">Bordar: {l.names.join(", ")}</span>}</td></tr>))}</tbody>
      </table>
    </div>
  );
}

/** Uma folha por pedido: cliente, endereço, itens, bordados, observações (para colocar dentro da caixa). */
function PrintOrders({ orders }: { orders: Order[] }) {
  return (
    <div className="hidden text-black print:block">
      {orders.map((o) => {
        const a = o.shipping_address;
        return (
          <section key={o.id} className="break-after-page bg-white p-8">
            <div className="flex items-start justify-between border-b-2 border-black pb-3">
              <div><p className="font-display text-3xl">Art Bebê</p><p className="text-sm">Pedido #{o.number} · {CHANNEL_LABEL[o.channel] ?? o.channel}{o.external_order_id ? ` · ${o.external_order_id}` : ""}</p>
                <p className="text-sm">Comprado em {fmtDateTime(o.created_at)} · Postar até {fmtDate(o.ship_by)}</p></div>
              <Barcode value={o.number} height={40} className="h-14 w-48" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-6 text-sm">
              <div><p className="font-bold">Cliente</p><p>{o.customer_snapshot.name}</p><p>{o.customer_snapshot.phone}</p></div>
              <div><p className="font-bold">Entrega {o.shipping_method ? `· ${o.shipping_method}` : ""}</p>
                {a ? <p>{a.street}, {a.number}{a.complement ? ` - ${a.complement}` : ""}<br />{a.district} - {a.city}/{a.state}<br />CEP {maskCep(a.cep ?? "")}</p> : <p>Retirada na fábrica</p>}</div>
            </div>
            <table className="mt-5 w-full border-collapse text-sm">
              <thead><tr className="border-b-2 border-black text-left"><th className="w-8 py-2">✓</th><th className="py-2">Item</th><th className="py-2 text-right">Qtd.</th></tr></thead>
              <tbody>{o.order_items.map((i) => (
                <tr key={i.id} className="border-b border-gray-300"><td className="py-2"><span className="inline-block size-4 border border-black" /></td>
                  <td className="py-2">{i.product_name}{i.variant_name ? ` — ${i.variant_name}` : ""}{i.customization && Object.keys(i.customization).length > 0 && <span className="block font-bold">Bordado: {Object.entries(i.customization).filter(([, v]) => v).map(([k, v]) => `${k.replace("_", " ")}: ${v}`).join(" · ")}</span>}</td>
                  <td className="py-2 text-right text-lg font-black">{i.quantity}</td></tr>))}</tbody>
            </table>
            {o.notes && <p className="mt-4 rounded border border-black p-3 text-sm"><strong>Observação do cliente:</strong> {o.notes}</p>}
            <p className="mt-10 text-center font-script text-2xl">Obrigada por escolher a Art Bebê!</p>
          </section>
        );
      })}
    </div>
  );
}

function OrderCard({ o, onOpen, selected, onSelect }: { o: Order; onOpen: () => void; selected: boolean; onSelect: () => void }) {
  const late = isLate(o);
  const pr = PRIORITY[o.priority] ?? PRIORITY[0];
  return (
    <li className="relative">
      <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Selecionar pedido ${o.number}`} className="absolute right-3 top-3 z-10 size-5 accent-tinta print:hidden" />
      <button onClick={onOpen} className={cn("flex h-full w-full flex-col gap-2 rounded-xl border border-linha bg-white p-4 pr-10 text-left ring-2 ring-transparent hover:ring-elefante print:break-inside-avoid print:ring-tinta/20",
        late && "ring-erro/40", o.priority === 2 && "ring-erro/60", selected && "ring-tinta")}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-display text-lg">#{o.number}</span>
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-extrabold", CHANNEL_COLOR[o.channel] ?? "bg-nevoa")}>{CHANNEL_LABEL[o.channel] ?? o.channel}</span>
          {o.priority > 0 && <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-extrabold", pr.cls)}>{pr.label}</span>}
          {o.gift_list_id && <span className="rounded-full bg-sol-100 px-2.5 py-0.5 text-xs font-extrabold">Lista de presentes</span>}
          {o.packed_at && <span className="inline-flex items-center gap-1 rounded-full bg-menta-100 px-2.5 py-0.5 text-xs font-extrabold text-ok"><CheckCircle2 className="size-3.5" aria-hidden />Conferido</span>}
          <span className="ml-auto"><Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge></span>
        </div>
        <p className="font-bold">{o.customer_snapshot.name ?? "Cliente"}</p>
        <p className="flex items-center gap-1 text-sm text-tinta-soft"><MapPin className="size-4 shrink-0" aria-hidden />{o.shipping_address ? `${o.shipping_address.city}/${o.shipping_address.state}` : "Retirada na fábrica"}</p>
        <ul className="text-sm">
          {o.order_items.map((i) => (
            <li key={i.id}>{i.quantity}x {i.product_name}{i.variant_name ? ` (${i.variant_name})` : ""}
              {i.customization?.nome && <strong className="ml-1 rounded bg-algodao-100 px-1.5 text-rosa">{i.customization.nome}</strong>}</li>
          ))}
        </ul>
        <div className="mt-auto grid grid-cols-3 gap-2 border-t border-tinta/8 pt-2 text-xs">
          <span><span className="block text-tinta-soft">Compra</span><strong>{fmtDateTime(o.created_at)}</strong></span>
          <span className={cn(late && "text-erro")}><span className="block text-tinta-soft">Postar até</span><strong>{fmtDate(o.ship_by)}</strong></span>
          <span className="text-right"><span className="block text-tinta-soft">Total</span><strong>{brl(o.total_cents)}</strong></span>
        </div>
      </button>
    </li>
  );
}

// ------------------------------------------------------------------ Conferência e histórico
/** Conferência da embalagem: lê o código de cada peça e confere com o pedido antes de fechar a caixa. */
function PackCheck({ order: o, onChanged }: { order: Order; onChanged: () => void }) {
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [read, setRead] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const ids = o.order_items.map((i) => i.variant_id).filter(Boolean) as string[];
    if (!ids.length) return;
    getSupabase().from("product_variants").select("id, barcode, sku").in("id", ids).then(({ data }) => {
      const m: Record<string, string> = {};
      ((data as { id: string; barcode: string | null; sku: string }[]) ?? []).forEach((v) => { if (v.barcode) m[v.barcode] = v.id; m[v.sku.toUpperCase()] = v.id; });
      setCodes(m);
    });
  }, [o.order_items]);
  const need = o.order_items.reduce<Record<string, number>>((m, i) => { if (i.variant_id) m[i.variant_id] = (m[i.variant_id] ?? 0) + i.quantity; return m; }, {});
  const done = Object.keys(need).length > 0 && Object.entries(need).every(([v, q]) => (read[v] ?? 0) >= q);
  const onCode = async (code: string) => {
    let vid = codes[code] ?? codes[code.toUpperCase()];
    if (!vid) { try { const hit = await lookupCode(code); if (hit?.variant_id && need[hit.variant_id]) vid = hit.variant_id; } catch { /* segue */ } }
    if (!vid || !need[vid]) { scanFeedback(false); return setMsg({ ok: false, text: `Peça errada: o código ${code} não é deste pedido.` }); }
    if ((read[vid] ?? 0) >= need[vid]) { scanFeedback(false); return setMsg({ ok: false, text: "Essa peça já foi conferida na quantidade do pedido." }); }
    scanFeedback(true); setRead((r) => ({ ...r, [vid!]: (r[vid!] ?? 0) + 1 })); setMsg({ ok: true, text: "Peça conferida." });
  };
  async function finish(packed: boolean) {
    const { error } = await getSupabase().rpc("mark_order_packed", { p_order_id: o.id, p_packed: packed });
    if (error) return setMsg({ ok: false, text: friendlyError(error) });
    setActive(false); onChanged();
  }
  if (["CANCELADO", "AGUARDANDO_PAGAMENTO"].includes(o.status)) return null;
  return (
    <section className="rounded-xl border border-linha p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[1rem]"><PackageCheck className="size-5" aria-hidden /> Conferência da embalagem</h3>
        {o.packed_at ? <span className="flex items-center gap-2 text-sm font-bold text-ok"><CheckCircle2 className="size-4" aria-hidden />Conferido em {fmtDateTime(o.packed_at)}
          <button onClick={() => finish(false)} className="font-semibold text-tinta-soft underline">desfazer</button></span>
          : !active && <Button variant="secondary" onClick={() => setActive(true)}>Conferir lendo os códigos</Button>}
      </div>
      {active && !o.packed_at && (
        <div className="mt-3 flex flex-col gap-3">
          <ScanField onCode={onCode} placeholder="Leia o código de cada peça que vai na caixa" />
          {msg && <p role="status" className={cn("text-sm font-bold", msg.ok ? "text-ok" : "text-erro")}>{msg.text}</p>}
          <ul className="flex flex-col gap-1 text-sm">
            {o.order_items.filter((i) => i.variant_id).map((i) => {
              const r = Math.min(read[i.variant_id!] ?? 0, need[i.variant_id!]); const ok = r >= need[i.variant_id!];
              return <li key={i.id} className={cn("flex items-center justify-between gap-2 rounded-lg px-3 py-2", ok ? "bg-menta-100" : "bg-nevoa")}>
                <span>{i.product_name}{i.variant_name ? ` — ${i.variant_name}` : ""}{i.customization?.nome && <strong className="ml-1 text-rosa">{i.customization.nome}</strong>}</span>
                <strong className="num">{r}/{need[i.variant_id!]}</strong></li>;
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => finish(true)} disabled={!done}><CheckCircle2 className="size-4" aria-hidden /> {done ? "Tudo certo, marcar conferido" : "Faltam peças"}</Button>
            <Button variant="ghost" onClick={() => finish(true)}>Marcar conferido sem ler</Button>
          </div>
        </div>
      )}
    </section>
  );
}

type Log = { id: number; at: string; actor_name: string | null; action: string; changes: Record<string, { de?: unknown; para?: unknown }> };
const FIELD: Record<string, string> = { status: "Situação", priority: "Prioridade", tracking_code: "Rastreio", internal_notes: "Nota interna", ship_by: "Postar até", total_cents: "Total", shipping_address: "Endereço", packed_at: "Conferência" };
function Timeline({ orderId }: { orderId: string }) {
  const [rows, setRows] = useState<Log[]>([]);
  useEffect(() => { getSupabase().from("audit_log").select("id, at, actor_name, action, changes").eq("entity", "orders").eq("entity_id", orderId).order("at", { ascending: false }).limit(50)
    .then(({ data }) => setRows((data as Log[]) ?? [])); }, [orderId]);
  if (!rows.length) return null;
  const show = (k: string, v: unknown) => v == null ? "—" : k === "status" ? (STATUS[String(v)]?.label ?? String(v)) : k === "priority" ? (PRIORITY[Number(v)]?.label ?? String(v))
    : k.endsWith("_cents") ? brl(Number(v)) : typeof v === "object" ? "alterado" : String(v).slice(0, 60);
  return (
    <section className="mt-6">
      <h3 className="flex items-center gap-2 text-[1rem]"><History className="size-5" aria-hidden /> Histórico do pedido</h3>
      <ol className="mt-2 border-l-2 border-dashed border-elefante pl-4">
        {rows.map((r) => (
          <li key={r.id} className="relative pb-3 text-sm">
            <span className="absolute -left-[1.4rem] top-1 size-2.5 rounded-full bg-elefante-600" aria-hidden />
            <p className="text-xs text-tinta-soft">{fmtDateTime(r.at)} · {r.actor_name ?? "Sistema"}</p>
            {r.action === "INSERT" ? <p className="font-semibold">Pedido criado</p> : Object.entries(r.changes).filter(([k]) => FIELD[k]).map(([k, c]) => (
              <p key={k}><strong>{FIELD[k]}:</strong> {show(k, c?.de)} → {show(k, c?.para)}</p>))}
          </li>))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------------ Detalhe
type Quote = { quote_id: string; options: { code: string; name: string; price_cents: number; carrier_cost_cents: number; days: number | null }[] };

function OrderDrawer({ order: o, onClose, onChanged, canCancel, canInvoice, isAdmin }: { order: Order; onClose: () => void; onChanged: () => void; canCancel: boolean; canInvoice: boolean; isAdmin: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [tracking, setTracking] = useState(o.tracking_code ?? "");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [notes, setNotes] = useState(o.internal_notes ?? "");
  const inv = invoiceOf(o);
  const a = o.shipping_address;
  const addressText = a ? `${a.street}, ${a.number}${a.complement ? ` - ${a.complement}` : ""}\n${a.district} - ${a.city}/${a.state}\nCEP ${maskCep(a.cep ?? "")}` : "Retirada na fábrica";
  const phone = onlyDigits(o.customer_snapshot.phone ?? "");

  async function run(label: string, fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(label); setError(null);
    const { error } = await fn();
    setBusy("");
    if (error) return setError(friendlyError(error));
    onChanged();
  }
  async function quoteShipping() {
    if (!a?.cep) return setError("Pedido sem endereço.");
    setBusy("quote"); setError(null);
    try { setQuote(await callFunction<Quote>("frete", { cep: a.cep, items: o.order_items.filter((i) => i.variant_id).map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })) })); }
    catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }
  async function invoice(action: "emitir" | "consultar") {
    setBusy("nfe"); setError(null);
    try { await callFunction("nfe", { action, order_id: o.id }); onChanged(); }
    catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }
  async function buyLabel(serviceId: string) {
    if (!confirm("Comprar a etiqueta com o saldo do Melhor Envio?")) return;
    setBusy("label"); setError(null);
    try { const r = await callFunction<{ label_url: string }>("etiqueta", { order_id: o.id, service_id: Number(serviceId) }); window.open(r.label_url, "_blank"); onChanged(); }
    catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }

  return (
    <Drawer open onClose={onClose} title={`Pedido #${o.number}`}>
      <div className="flex flex-col gap-6">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge>
          <Badge tone="info">{CHANNEL_LABEL[o.channel] ?? o.channel}</Badge>
          {o.pricing_mode === "ATACADO" && <Badge tone="pink">Preço de atacado</Badge>}
          {o.external_order_id && <Badge tone="neutral">Nº no canal: {o.external_order_id}</Badge>}
          <span className="text-sm text-tinta-soft">Comprado em {fmtDateTime(o.created_at)}</span>
        </div>

        <section className="flex flex-wrap items-center gap-2" aria-label="Prioridade">
          <span className="text-sm font-bold">Prioridade:</span>
          {PRIORITY.map((p) => (
            <button key={p.v} onClick={() => run("prio", () => getSupabase().rpc("set_order_priority", { p_order_id: o.id, p_priority: p.v }))}
              aria-pressed={o.priority === p.v}
              className={cn("min-h-11 rounded-full px-4 text-sm font-extrabold ring-2", o.priority === p.v ? "ring-tinta " + (p.cls || "bg-white") : "bg-nevoa ring-transparent text-tinta-soft")}>{p.label}</button>
          ))}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-nevoa p-4">
            <p className="text-sm text-tinta-soft">Cliente</p>
            <p className="font-bold">{o.customer_snapshot.name}</p>
            {o.customer_snapshot.email && <p className="text-sm">{o.customer_snapshot.email}</p>}
            {phone && <a href={`https://wa.me/${phone.length <= 11 ? "55" + phone : phone}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-ok hover:underline"><MessageCircle className="size-4" aria-hidden /> {maskPhone(phone.slice(-11))}</a>}
          </div>
          <div className="rounded-2xl bg-nevoa p-4">
            <div className="flex items-center justify-between"><p className="text-sm text-tinta-soft">Entrega</p>
              <button onClick={() => navigator.clipboard.writeText(`${o.customer_snapshot.name}\n${addressText}`)} className="flex items-center gap-1 text-sm font-bold text-elefante-600"><Copy className="size-4" aria-hidden /> Copiar</button></div>
            <p className="whitespace-pre-line">{addressText}</p>
            <p className="mt-1 text-sm text-tinta-soft">{o.shipping_method ?? ""}</p>
          </div>
        </section>

        <section className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl border border-linha bg-white p-3 ring-1 ring-tinta/10"><p className="text-xs text-tinta-soft">Pago em</p><p className="font-bold">{fmtDate(o.paid_at)}</p></div>
          <div className="rounded-xl border border-linha bg-white p-3 ring-1 ring-tinta/10"><p className="text-xs text-tinta-soft">Postar até</p><p className="font-bold">{fmtDate(o.ship_by)}</p></div>
          <div className="rounded-xl border border-linha bg-white p-3 ring-1 ring-tinta/10"><p className="text-xs text-tinta-soft">Previsão de entrega</p><p className="font-bold">{fmtDate(o.estimated_delivery_at)}</p></div>
        </section>

        <section>
          <h3 className="text-xl">Itens</h3>
          <ul className="mt-2 divide-y divide-tinta/8">
            {o.order_items.map((i) => (
              <li key={i.id} className="flex justify-between gap-4 py-2">
                <span>{i.quantity}x {i.product_name}{i.variant_name ? ` — ${i.variant_name}` : ""}
                  {i.customization && Object.keys(i.customization).length > 0 && (
                    <span className="mt-1 block rounded-xl bg-algodao-100 px-3 py-2 text-sm">Bordado: <strong className="text-lg text-rosa">{i.customization.nome}</strong>{i.customization.cor_linha && <> · linha {i.customization.cor_linha}</>}{i.customization.observacao && <> · {i.customization.observacao}</>}</span>
                  )}
                </span>
                <span className="shrink-0 font-bold">{brl(i.unit_price_cents * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-right">Frete {brl(o.shipping_cents)} · <strong>Total {brl(o.total_cents)}</strong></p>
          {o.notes && <p className="mt-2 rounded-xl bg-[#fdf1dc] p-3 text-sm"><strong>Observação do cliente:</strong> {o.notes}</p>}
        </section>

        <PackCheck order={o} onChanged={onChanged} />

        <section>
          <label htmlFor="nota-interna" className="text-sm font-bold">Nota interna (só a equipe vê)</label>
          <textarea id="nota-interna" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
            className="mt-1 w-full rounded-2xl border-2 border-tinta/10 p-3 focus:border-elefante-600 focus:outline-none" placeholder="Ex.: cliente pediu para entregar depois do dia 20" />
          {notes !== (o.internal_notes ?? "") && <Button variant="secondary" className="mt-2" loading={busy === "notes"} onClick={() => run("notes", () => getSupabase().rpc("set_order_internal_notes", { p_order_id: o.id, p_notes: notes }))}>Salvar nota</Button>}
        </section>

        {o.production_tasks.length > 0 && (
          <section>
            <h3 className="text-xl">Produção</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {o.production_tasks.map((t) => {
                const idx = TASK_FLOW.indexOf(t.status);
                const next = idx >= 0 && idx < TASK_FLOW.length - 1 ? TASK_FLOW[idx + 1] : null;
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-nevoa p-3">
                    <span className="flex-1 text-sm"><strong>{t.title}</strong><span className="block text-tinta-soft">{TASK_LABEL[t.status]}</span></span>
                    {next && <Button variant="secondary" loading={busy === t.id} onClick={() => run(t.id, () => getSupabase().from("production_tasks").update({ status: next }).eq("id", t.id))}>Mover para: {TASK_LABEL[next]}</Button>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"].includes(o.status) && (
          <section className="rounded-xl bg-elefante-100 p-5">
            <h3 className="flex items-center gap-2 text-xl"><Truck className="size-5" aria-hidden /> Envio</h3>
            {a?.cep && (
              <div className="mt-3">
                {!quote ? (
                  <Button variant="secondary" onClick={quoteShipping} loading={busy === "quote"}><Tag className="size-4" aria-hidden /> Ver fretes e gerar etiqueta</Button>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {quote.options.map((op) => (
                      <li key={op.code} className="flex items-center gap-3 rounded-xl border border-linha bg-white p-3">
                        <span className="flex-1"><strong>{op.name}</strong><span className="block text-sm text-tinta-soft">{op.days ? `${op.days} dias úteis` : ""}</span></span>
                        <span className="font-bold">{brl(op.carrier_cost_cents)}</span>
                        <Button onClick={() => buyLabel(op.code)} loading={busy === "label"}>Gerar etiqueta</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <TextField label="Código de rastreio" value={tracking} onChange={(e) => setTracking(e.target.value.toUpperCase())} placeholder="Ex.: BR123456789BR" />
              <Button className="mb-0.5" loading={busy === "ship"} onClick={() => run("ship", () => getSupabase().rpc("mark_order_shipped", { p_order_id: o.id, p_tracking_code: tracking }))}>Marcar como enviado</Button>
            </div>
            {o.status !== "PRONTO_ENVIO" && <Button variant="ghost" className="mt-3" onClick={() => run("ready", () => getSupabase().rpc("set_order_status", { p_order_id: o.id, p_status: "PRONTO_ENVIO" }))}>Marcar como pronto para envio</Button>}
          </section>
        )}

        {o.shipments.length > 0 && (
          <section>
            <h3 className="text-xl">Etiquetas</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {o.shipments.map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-nevoa p-3 text-sm">
                  <span className="flex-1">{s.carrier} {s.service} · {s.status}{s.tracking_code && ` · ${s.tracking_code}`}</span>
                  {s.label_url && <a href={s.label_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-bold text-elefante-600"><ExternalLink className="size-4" aria-hidden /> Imprimir</a>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {canInvoice && !["AGUARDANDO_PAGAMENTO", "CANCELADO"].includes(o.status) && (
          <section className="rounded-xl bg-nevoa p-5">
            <h3 className="flex items-center gap-2 text-xl"><FileText className="size-5" aria-hidden /> Nota fiscal</h3>
            {!inv && <p className="mt-1 text-sm text-tinta-soft">Ainda sem nota. Confira o CPF/CNPJ e o endereço antes de emitir.</p>}
            {inv && <p className="mt-1 text-sm"><Badge tone={inv.status === "AUTORIZADA" ? "ok" : inv.status === "ERRO" ? "danger" : "warn"}>{inv.status}</Badge>{inv.number && <> Nº {inv.number}</>}</p>}
            {inv?.error && <p className="mt-2 rounded-xl bg-[#fbe7eb] p-3 text-sm text-erro">{inv.error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {(!inv || inv.status === "ERRO") && <Button variant="secondary" loading={busy === "nfe"} onClick={() => invoice("emitir")}>Emitir NF-e</Button>}
              {inv && inv.status !== "AUTORIZADA" && <Button variant="ghost" loading={busy === "nfe"} onClick={() => invoice("consultar")}>Atualizar situação</Button>}
              {inv?.pdf_url && <a href={inv.pdf_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-bold text-elefante-600"><ExternalLink className="size-4" aria-hidden /> DANFE (PDF)</a>}
              {inv?.xml_url && <a href={inv.xml_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-bold text-elefante-600"><ExternalLink className="size-4" aria-hidden /> XML</a>}
            </div>
          </section>
        )}

        <div className="flex flex-wrap gap-3 border-t border-tinta/8 pt-4">
          {o.status === "ENVIADO" && <Button variant="secondary" loading={busy === "deliv"} onClick={() => run("deliv", () => getSupabase().rpc("set_order_status", { p_order_id: o.id, p_status: "ENTREGUE" }))}>Marcar como entregue</Button>}
          {canCancel && !["CANCELADO", "ENVIADO", "ENTREGUE"].includes(o.status) && (
            <Button variant="ghost" className="text-erro" onClick={() => confirm("Cancelar o pedido e devolver o estoque?") && run("cancel", () => getSupabase().rpc("set_order_status", { p_order_id: o.id, p_status: "CANCELADO" }))}>Cancelar pedido</Button>
          )}
        </div>
      </div>
      {isAdmin && <Timeline orderId={o.id} />}
    </Drawer>
  );
}

// ------------------------------------------------------------------ Pedido manual
type VariantOpt = { id: string; sku: string; name: string; retail_price_cents: number; products: { name: string; is_customizable: boolean } };
type Line = { variant: VariantOpt; quantity: number; nome: string; cor: string };

function ManualOrder({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [variants, setVariants] = useState<VariantOpt[]>([]);
  const [pick, setPick] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [c, setC] = useState({ name: "", phone: "", email: "", document: "" });
  const [pickup, setPickup] = useState(false);
  const [addr, setAddr] = useState({ cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" });
  const [shipping, setShipping] = useState("");
  const [paid, setPaid] = useState(true);
  const [orderChannel, setOrderChannel] = useState("WHATSAPP");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSupabase().from("product_variants").select("id, sku, name, retail_price_cents, products!inner(name, is_customizable, active)").eq("active", true).eq("products.active", true).order("sku")
      .then(({ data }) => setVariants((data as unknown as VariantOpt[]) ?? []));
  }, []);
  const total = lines.reduce((s, l) => s + l.variant.retail_price_cents * l.quantity, 0) + (inputToCents(shipping) ?? 0);

  async function cep(v: string) {
    const m = maskCep(v); setAddr((x) => ({ ...x, cep: m }));
    if (onlyDigits(m).length === 8) { const r = await lookupCep(m); if (r) setAddr((x) => ({ ...x, ...r })); }
  }
  async function create() {
    setError(null);
    if (!c.name.trim()) return setError("Informe o nome do cliente.");
    if (!lines.length) return setError("Adicione pelo menos um produto.");
    if (!pickup && (onlyDigits(addr.cep).length !== 8 || !addr.street || !addr.number || !addr.city || !addr.state)) return setError("Complete o endereço ou marque retirada.");
    setBusy(true);
    const { error } = await getSupabase().rpc("create_manual_order", {
      p_customer: { ...c, phone: onlyDigits(c.phone) },
      p_address: pickup ? null : { ...addr, cep: onlyDigits(addr.cep) },
      p_items: lines.map((l) => ({ variant_id: l.variant.id, quantity: l.quantity, customization: l.variant.products.is_customizable ? { nome: l.nome, cor_linha: l.cor } : null })),
      p_shipping_cents: inputToCents(shipping) ?? 0, p_paid: paid, p_notes: notes || null, p_channel: orderChannel,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    onCreated();
  }

  return (
    <Drawer open onClose={onClose} title="Pedido manual (WhatsApp, Instagram, balcão)"
      footer={<><span className="mr-auto self-center font-bold">Total {brl(total)}</span><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={create} loading={busy}>Lançar pedido</Button></>}>
      <div className="flex flex-col gap-6">
        {error && <Alert tone="error">{error}</Alert>}
        <section className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nome do cliente" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
          <TextField label="WhatsApp" value={c.phone} onChange={(e) => setC({ ...c, phone: maskPhone(e.target.value) })} />
          <TextField label="E-mail" optional value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
          <TextField label="CPF/CNPJ" optional value={c.document} onChange={(e) => setC({ ...c, document: onlyDigits(e.target.value) })} hint="Necessário para a etiqueta" />
        </section>
        <section>
          <h3 className="text-xl">Produtos</h3>
          <div className="mt-2 flex gap-2">
            <SelectField label="Produto" value={pick} onChange={(e) => setPick(e.target.value)} className="flex-1">
              <option value="">Escolha</option>
              {variants.map((v) => <option key={v.id} value={v.id}>{v.products.name} — {v.name} ({brl(v.retail_price_cents)})</option>)}
            </SelectField>
            <Button className="self-end" variant="secondary" onClick={() => { const v = variants.find((x) => x.id === pick); if (v) { setLines([...lines, { variant: v, quantity: 1, nome: "", cor: "" }]); setPick(""); } }}>Adicionar</Button>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {lines.map((l, i) => (
              <li key={i} className="grid gap-2 rounded-2xl bg-nevoa p-3 sm:grid-cols-[1fr_80px_auto] sm:items-end">
                <p className="font-bold">{l.variant.products.name} — {l.variant.name}</p>
                <TextField label="Qtd" inputMode="numeric" value={String(l.quantity)} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)))} />
                <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="mb-3 text-sm font-bold text-erro">Remover</button>
                {l.variant.products.is_customizable && (
                  <div className="grid gap-2 sm:col-span-3 sm:grid-cols-2">
                    <TextField label="Nome bordado" value={l.nome} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
                    <TextField label="Cor da linha" value={l.cor} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, cor: e.target.value } : x)))} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          <CheckField label="Cliente vai retirar na fábrica" checked={pickup} onChange={(e) => setPickup(e.target.checked)} className="sm:col-span-2" />
          {!pickup && <>
            <TextField label="CEP" value={addr.cep} onChange={(e) => cep(e.target.value)} />
            <TextField label="Número" value={addr.number} onChange={(e) => setAddr({ ...addr, number: e.target.value })} />
            <TextField label="Rua" value={addr.street} onChange={(e) => setAddr({ ...addr, street: e.target.value })} className="sm:col-span-2" />
            <TextField label="Complemento" optional value={addr.complement} onChange={(e) => setAddr({ ...addr, complement: e.target.value })} />
            <TextField label="Bairro" value={addr.district} onChange={(e) => setAddr({ ...addr, district: e.target.value })} />
            <TextField label="Cidade" value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} />
            <TextField label="UF" value={addr.state} maxLength={2} onChange={(e) => setAddr({ ...addr, state: e.target.value.toUpperCase() })} />
          </>}
          <TextField label="Frete cobrado (R$)" inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder="0,00" />
          <TextField label="Observação" optional value={notes} onChange={(e) => setNotes(e.target.value)} />
          <SelectField label="De onde veio o pedido" value={orderChannel} onChange={(e) => setOrderChannel(e.target.value)} hint="Use para lançar à mão pedidos do Mercado Livre, Shopee ou Magalu enquanto a integração não estiver ligada.">
            <option value="WHATSAPP">WhatsApp / Instagram / balcão</option>
            <option value="MERCADO_LIVRE">Mercado Livre</option><option value="SHOPEE">Shopee</option><option value="MAGALU">Magalu</option>
            <option value="SITE">Site</option><option value="ATACADO">Atacado</option>
          </SelectField>
          <CheckField label="Pagamento já recebido (vai direto para a fila)" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="sm:col-span-2" />
        </section>
      </div>
    </Drawer>
  );
}

export default function PedidosPage() {
  return <RequireAuth roles={["ADMIN", "ATENDIMENTO", "PRODUCAO"]}><Central /></RequireAuth>;
}


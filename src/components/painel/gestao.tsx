"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download, MessageCircle, Plus, Printer, RefreshCw, Search, Send, Star, Trash2 } from "lucide-react";
import { Btn as Button } from "@/components/erp/kit";
import { Alert, SelectField, TextField } from "@/components/ui/field";
import { Badge, CHANNEL_LABEL, Drawer, SectionHeader, Stat, centsToInput, inputToCents } from "./ui";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { callFunction } from "@/lib/functions";
import { fetchWholesalePrices, imageUrl } from "@/lib/catalog";
import { maskPhone } from "@/lib/validators/documents";
import { brl, cn } from "@/lib/utils";

type Msg = { tone: "ok" | "error"; text: string } | null;
const Pills = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
  <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label={label}>
    {options.map(([v, l]) => (
      <button key={v} role="tab" aria-selected={value === v} onClick={() => onChange(v)}
        className={cn("min-h-11 shrink-0 rounded-full px-4 text-sm font-bold", value === v ? "bg-tinta text-white" : "bg-white text-tinta-soft")}>{l}</button>
    ))}
  </div>
);
const fmtQty = (n: number) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
function downloadCsv(name: string, rows: (string | number | null)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click();
}

type Item = { id: string; name: string; unit: string };
type VariantRow = { id: string; sku: string; name: string; products: { name: string } };
type Bom = { inventory_item_id: string; quantity: number; inventory_items: { name: string; unit: string; unit_cost_cents: number } };
export function Ficha() {
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [vid, setVid] = useState("");
  const [bom, setBom] = useState<Bom[]>([]);
  const [available, setAvailable] = useState<number | null>(null);
  const [add, setAdd] = useState({ item: "", qty: "1" });
  const [err, setErr] = useState<string | null>(null);
  const db = getSupabase();
  useEffect(() => {
    db.from("product_variants").select("id, sku, name, products!inner(name)").eq("active", true).order("sku").then(({ data }) => setVariants((data as unknown as VariantRow[]) ?? []));
    db.from("inventory_items").select("*").eq("active", true).order("name").then(({ data }) => setItems((data as Item[]) ?? []));
  }, [db]);
  const load = useCallback(async () => {
    if (!vid) return;
    const { data } = await db.from("bom_lines").select("inventory_item_id, quantity, inventory_items(name, unit, unit_cost_cents)").eq("variant_id", vid);
    setBom((data as unknown as Bom[]) ?? []);
    const { data: q } = await db.rpc("variant_available_qty", { p_variant_id: vid });
    setAvailable(q as number | null);
  }, [db, vid]);
  useEffect(() => { load(); }, [load]);
  async function addLine() {
    setErr(null);
    const n = Number(add.qty.replace(",", "."));
    if (!add.item || !n) return setErr("Escolha o item e a quantidade.");
    const { error } = await db.from("bom_lines").upsert({ variant_id: vid, inventory_item_id: add.item, quantity: n });
    if (error) return setErr(friendlyError(error));
    setAdd({ item: "", qty: "1" }); load();
  }
  async function remove(itemId: string) { await db.from("bom_lines").delete().eq("variant_id", vid).eq("inventory_item_id", itemId); load(); }
  const cost = bom.reduce((s, b) => s + b.quantity * b.inventory_items.unit_cost_cents, 0);
  return (
    <div className="mt-6 flex flex-col gap-4">
      <SelectField label="Produto (variação)" value={vid} onChange={(e) => setVid(e.target.value)}>
        <option value="">Escolha</option>
        {variants.map((v) => <option key={v.id} value={v.id}>{v.products.name} — {v.name} ({v.sku})</option>)}
      </SelectField>
      {vid && (
        <div className="rounded-xl border border-linha bg-white p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label="Custo de material" value={brl(Math.round(cost))} />
            <Stat label="Dá para vender agora" value={available == null ? "Sob encomenda" : `${available} un.`} />
          </div>
          <ul className="mt-4 divide-y divide-tinta/8">
            {bom.map((b) => (
              <li key={b.inventory_item_id} className="flex items-center gap-3 py-3">
                <span className="flex-1"><strong>{b.inventory_items.name}</strong><span className="block text-sm text-tinta-soft">{fmtQty(b.quantity)} {b.inventory_items.unit} · {brl(Math.round(b.quantity * b.inventory_items.unit_cost_cents))}</span></span>
                <button onClick={() => remove(b.inventory_item_id)} aria-label="Tirar da ficha" className="grid size-11 place-items-center rounded-full text-tinta-soft hover:text-erro"><Trash2 className="size-5" /></button>
              </li>
            ))}
            {!bom.length && <li className="py-4 text-tinta-soft">Sem ficha: o produto é vendido como sob encomenda, sem limite de estoque.</li>}
          </ul>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl bg-nevoa p-4 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end">
            <SelectField label="Consome" value={add.item} onChange={(e) => setAdd({ ...add, item: e.target.value })}>
              <option value="">Escolha o item</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
            </SelectField>
            <TextField label="Quantidade" inputMode="decimal" value={add.qty} onChange={(e) => setAdd({ ...add, qty: e.target.value })} />
            <Button onClick={addLine} className="mb-0.5"><Plus className="size-4" aria-hidden /> Pôr na ficha</Button>
          </div>
          {err && <div className="mt-3"><Alert tone="error">{err}</Alert></div>}
        </div>
      )}
    </div>
  );
}

// ============================================================ Produção (quadro)
type Task = { id: string; status: string; title: string; customization: Record<string, string> | null; customization_required: boolean; number: string; channel: string; ship_by: string | null; order_priority: number; customer_name: string | null };
const COLS: [string, string, string][] = [
  ["AGUARDANDO_DADOS", "Conferir dados", "bg-sol-100"], ["NA_FILA_BORDADO", "Bordado", "bg-lilas-100"],
  ["COSTURA_ACABAMENTO", "Costura e acabamento", "bg-elefante-100"], ["PRONTO_ENVIO", "Pronto para enviar", "bg-menta-100"],
];
export function Producao() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [col, setCol] = useState(COLS[0][0]);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => getSupabase().from("v_production_board").select("*").order("order_priority", { ascending: false }).order("ship_by", { ascending: true, nullsFirst: false })
    .then(({ data }) => setTasks((data as Task[]) ?? [])), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  async function moveTo(t: Task, dir: 1 | -1) {
    const idx = COLS.findIndex((c) => c[0] === t.status);
    const next = COLS[idx + dir]?.[0];
    if (!next) return;
    setErr(null);
    const { error } = await getSupabase().from("production_tasks").update({ status: next }).eq("id", t.id);
    if (error) return setErr(friendlyError(error));
    load();
  }
  const today = new Date().toISOString().slice(0, 10);
  const card = (t: Task) => {
    const late = t.ship_by && t.ship_by < today;
    const idx = COLS.findIndex((c) => c[0] === t.status);
    return (
      <li key={t.id} className={cn("rounded-xl border border-linha bg-white p-3 shadow-sm", t.order_priority > 0 && "ring-2 ring-rosa")}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
          <span>#{t.number}</span><Badge>{CHANNEL_LABEL[t.channel] ?? t.channel}</Badge>
          {t.order_priority === 2 && <Badge tone="danger">Urgente</Badge>}{t.order_priority === 1 && <Badge tone="pink">Alta</Badge>}
        </div>
        <p className="mt-1 font-bold leading-snug">{t.title}</p>
        {t.customization?.nome && <p className="text-lg font-black text-rosa">{t.customization.nome}{t.customization.cor_linha ? <span className="ml-1 text-sm font-bold text-tinta-soft">linha {t.customization.cor_linha}</span> : null}</p>}
        <p className={cn("text-sm", late ? "font-bold text-erro" : "text-tinta-soft")}>{t.customer_name}{t.ship_by ? ` · postar até ${new Date(t.ship_by + "T12:00:00").toLocaleDateString("pt-BR")}` : ""}</p>
        <div className="mt-2 flex gap-2">
          {idx > 0 && <button onClick={() => moveTo(t, -1)} aria-label="Voltar etapa" className="grid size-11 place-items-center rounded-full bg-nevoa"><ArrowLeft className="size-5" /></button>}
          {idx < COLS.length - 1 && <button onClick={() => moveTo(t, 1)} className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full bg-tinta px-3 text-sm font-bold text-white">{COLS[idx + 1][1]} <ArrowRight className="size-4" aria-hidden /></button>}
        </div>
      </li>
    );
  };
  return (
    <div>
      <SectionHeader title="Produção" text="Cada peça de cada pedido pago. Urgentes e com prazo mais curto ficam no topo; atrasadas em vermelho.">
        <Button variant="secondary" onClick={load}><RefreshCw className="size-4" aria-hidden /> Atualizar</Button>
      </SectionHeader>
      {err && <div className="mt-4"><Alert tone="error">{err}</Alert></div>}
      <div className="mt-6 lg:hidden"><Pills label="Etapa" value={col} onChange={setCol} options={COLS.map(([s, l]) => [s, `${l} (${tasks.filter((t) => t.status === s).length})`] as [string, string])} /></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-4">
        {COLS.map(([s, l, bg]) => (
          <section key={s} className={cn("rounded-xl p-3", bg, col !== s && "hidden lg:block")}>
            <h2 className="hidden px-1 pb-2 font-sans text-base font-extrabold lg:block">{l} <span className="text-tinta-soft">({tasks.filter((t) => t.status === s).length})</span></h2>
            <ul className="flex flex-col gap-2">{tasks.filter((t) => t.status === s).map(card)}</ul>
            {!tasks.some((t) => t.status === s) && <p className="p-4 text-center text-sm text-tinta-soft">Nada aqui.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

// ============================================================ Clientes e recompra
type Customer = { key: string; name: string | null; customer_type: string; phone: string | null; email: string | null; city: string | null; orders_count: number; total_cents: number; last_order_at: string; days_since: number; segment: string };
const SEG: [string, string][] = [["", "Todos"], ["NOVO", "Novos"], ["RECORRENTE", "Recorrentes"], ["INATIVO", "Sumidos (+120 dias)"], ["REVENDA_PARADA", "Revenda parada (+60 dias)"]];
export function Clientes() {
  const [rows, setRows] = useState<Customer[]>([]);
  const [seg, setSeg] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      getSupabase().rpc("customers_overview", { p_search: q || null, p_segment: seg || null }).then(({ data, error }) => {
        if (error) setErr(friendlyError(error)); else setRows((data as Customer[]) ?? []);
      });
    }, 300);
    return () => clearTimeout(t);
  }, [q, seg]);
  const wa = (c: Customer) => {
    const first = (c.name ?? "").split(" ")[0];
    const text = c.segment === "REVENDA_PARADA" ? `Oi, ${first}! Aqui é da Art Bebê. Chegaram novidades no atacado, quer que eu mande as fotos para repor sua loja?`
      : c.segment === "INATIVO" ? `Oi, ${first}! Aqui é da Art Bebê. Sentimos sua falta! Temos peças novas de enxoval, posso te mostrar?`
      : `Oi, ${first}! Aqui é da Art Bebê.`;
    const phone = (c.phone ?? "").replace(/\D/g, "");
    return `https://wa.me/${phone.startsWith("55") ? phone : "55" + phone}?text=${encodeURIComponent(text)}`;
  };
  const total = rows.reduce((s, r) => s + Number(r.total_cents), 0);
  return (
    <div>
      <SectionHeader title="Clientes" text="Todo mundo que já comprou, de qualquer canal. Use os filtros para chamar quem sumiu ou revendedora que não repõe há tempo.">
        <Button variant="secondary" onClick={() => downloadCsv("clientes-artbebe.csv", [["Nome", "Tipo", "Telefone", "E-mail", "Cidade", "Pedidos", "Total", "Último pedido", "Segmento"],
          ...rows.map((r) => [r.name, r.customer_type, r.phone, r.email, r.city, r.orders_count, (Number(r.total_cents) / 100).toFixed(2).replace(".", ","), new Date(r.last_order_at).toLocaleDateString("pt-BR"), r.segment])])}>
          <Download className="size-4" aria-hidden /> Baixar planilha
        </Button>
      </SectionHeader>
      {err && <div className="mt-4"><Alert tone="error">{err}</Alert></div>}
      <div className="mt-6 flex flex-col gap-3">
        <label className="relative"><span className="sr-only">Buscar cliente</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-tinta-soft" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, telefone ou e-mail" className="h-12 w-full rounded-full border-2 border-tinta/10 bg-white pl-12 pr-4 focus:border-elefante-600 focus:outline-none" />
        </label>
        <Pills label="Segmento" value={seg} onChange={setSeg} options={SEG} />
      </div>
      <p className="mt-4 text-sm text-tinta-soft">{rows.length} cliente(s) · {brl(total)} em compras</p>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((c) => (
          <li key={c.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-linha bg-white px-4 py-3">
            <span className="min-w-0 flex-1">
              <strong className="flex flex-wrap items-center gap-2">{c.name ?? "Sem nome"} {c.customer_type === "ATACADO" && <Badge tone="pink">Revenda</Badge>}</strong>
              <span className="block text-sm text-tinta-soft">{c.orders_count} pedido(s) · {brl(Number(c.total_cents))} · último há {c.days_since} dia(s){c.city ? ` · ${c.city}` : ""}</span>
            </span>
            {c.phone && <a href={wa(c)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1 rounded-full bg-[#1f9d55] px-4 text-sm font-bold text-white"><MessageCircle className="size-4" aria-hidden /> {maskPhone(c.phone.replace(/^55/, ""))}</a>}
          </li>
        ))}
        {!rows.length && <li className="rounded-xl border border-linha bg-white p-8 text-center text-tinta-soft">Ninguém com esse filtro.</li>}
      </ul>
    </div>
  );
}

// ============================================================ Avaliações
type Review = { id: string; rating: number; body: string | null; author_name: string; author_city: string | null; status: string; reply: string | null; created_at: string; products: { name: string } | null };
export function Avaliacoes() {
  const [status, setStatus] = useState("PENDENTE");
  const [rows, setRows] = useState<Review[]>([]);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => getSupabase().from("product_reviews").select("id, rating, body, author_name, author_city, status, reply, created_at, products(name)").eq("status", status).order("created_at", { ascending: false }).limit(100)
    .then(({ data }) => setRows((data as unknown as Review[]) ?? [])), [status]);
  useEffect(() => { load(); }, [load]);
  async function moderate(r: Review, st: string) {
    setErr(null);
    const { error } = await getSupabase().rpc("moderate_review", { p_id: r.id, p_status: st, p_reply: reply[r.id] ?? r.reply });
    if (error) return setErr(friendlyError(error));
    load();
  }
  return (
    <div>
      <SectionHeader title="Avaliações" text="Só clientes que compraram conseguem avaliar. Nada aparece na loja antes de você aprovar." />
      <div className="mt-6"><Pills label="Situação" value={status} onChange={setStatus} options={[["PENDENTE", "Para aprovar"], ["APROVADA", "Publicadas"], ["RECUSADA", "Recusadas"]]} /></div>
      {err && <div className="mt-4"><Alert tone="error">{err}</Alert></div>}
      <ul className="mt-4 flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-linha bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex" aria-label={`${r.rating} estrelas`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={cn("size-4", n <= r.rating ? "fill-sol text-sol" : "text-tinta/20")} />)}</span>
              <strong>{r.author_name}</strong><span className="text-sm text-tinta-soft">{r.products?.name} · {new Date(r.created_at).toLocaleDateString("pt-BR")}</span>
            </div>
            {r.body && <p className="mt-2">{r.body}</p>}
            <textarea value={reply[r.id] ?? r.reply ?? ""} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} rows={2} placeholder="Resposta da loja (opcional, aparece embaixo da avaliação)" aria-label="Resposta da loja"
              className="mt-3 w-full rounded-2xl border-2 border-tinta/10 p-3 text-[0.95rem] focus:border-elefante-600 focus:outline-none" />
            <div className="mt-2 flex flex-wrap gap-2">
              {r.status !== "APROVADA" && <Button onClick={() => moderate(r, "APROVADA")}>Publicar</Button>}
              {r.status === "APROVADA" && <Button onClick={() => moderate(r, "APROVADA")}>Salvar resposta</Button>}
              {r.status !== "RECUSADA" && <Button variant="secondary" onClick={() => moderate(r, "RECUSADA")}>Recusar</Button>}
            </div>
          </li>
        ))}
        {!rows.length && <li className="rounded-xl border border-linha bg-white p-8 text-center text-tinta-soft">Nenhuma avaliação aqui.</li>}
      </ul>
    </div>
  );
}

// ============================================================ Avisos (e-mail e WhatsApp)
type Notice = { id: number; channel: string; template: string; recipient: string; status: string; attempts: number; last_error: string | null; send_after: string; sent_at: string | null; created_at: string; orders: { number: string } | null };
const TEMPLATE: Record<string, string> = { PEDIDO_RECEBIDO: "Pedido recebido", PAGAMENTO_APROVADO: "Pagamento aprovado", PEDIDO_PRONTO: "Pedido pronto", PEDIDO_ENVIADO: "Pedido enviado", AVALIAR: "Pedido de avaliação", CARRINHO_ABANDONADO: "Carrinho abandonado", REVENDA_APROVADA: "Revenda aprovada" };
export function Avisos() {
  const [status, setStatus] = useState("PENDENTE");
  const [rows, setRows] = useState<Notice[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => getSupabase().from("notification_queue").select("id, channel, template, recipient, status, attempts, last_error, send_after, sent_at, created_at, orders(number)")
    .eq("status", status).order("created_at", { ascending: false }).limit(150).then(({ data }) => setRows((data as unknown as Notice[]) ?? [])), [status]);
  useEffect(() => { load(); }, [load]);
  async function sendNow() {
    setBusy(true); setMsg(null);
    try { const r = await callFunction<{ message?: string; sent?: number }>("notificar", {}); setMsg({ tone: "ok", text: r.message ?? `Enviados: ${r.sent ?? 0}` }); }
    catch (e) { setMsg({ tone: "error", text: friendlyError(e) }); }
    setBusy(false); load();
  }
  async function retry(id: number) { const { error } = await getSupabase().rpc("retry_notification", { p_id: id }); if (error) setMsg({ tone: "error", text: friendlyError(error) }); load(); }
  return (
    <div>
      <SectionHeader title="Avisos automáticos" text="E-mails e mensagens de WhatsApp que o site manda sozinho a cada 2 minutos. Ligue os canais em Configurações e as chaves em Integrações.">
        <Button onClick={sendNow} loading={busy}><Send className="size-4" aria-hidden /> Enviar agora</Button>
      </SectionHeader>
      {msg && <div className="mt-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="mt-6"><Pills label="Situação" value={status} onChange={setStatus} options={[["PENDENTE", "Na fila"], ["ENVIADO", "Enviados"], ["ERRO", "Com erro"], ["CANCELADO", "Cancelados"]]} /></div>
      <ul className="mt-4 flex flex-col gap-2">
        {rows.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-linha bg-white px-4 py-3">
            <Badge tone={n.channel === "EMAIL" ? "info" : "ok"}>{n.channel === "EMAIL" ? "E-mail" : "WhatsApp"}</Badge>
            <span className="min-w-0 flex-1">
              <strong>{TEMPLATE[n.template] ?? n.template}</strong>{n.orders && <span className="text-tinta-soft"> · pedido #{n.orders.number}</span>}
              <span className="block truncate text-sm text-tinta-soft">{n.recipient} · {new Date(n.sent_at ?? n.send_after).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
              {n.last_error && <span className="block text-sm text-erro">{n.last_error}</span>}
            </span>
            {(n.status === "ERRO" || n.status === "CANCELADO") && <Button variant="secondary" onClick={() => retry(n.id)}><RefreshCw className="size-4" aria-hidden /> Tentar de novo</Button>}
          </li>
        ))}
        {!rows.length && <li className="rounded-xl border border-linha bg-white p-8 text-center text-tinta-soft">Nada aqui.</li>}
      </ul>
    </div>
  );
}

// ============================================================ Histórico de alterações
type Log = { id: number; at: string; actor_name: string | null; entity: string; label: string | null; action: string; changes: Record<string, { de?: unknown; para?: unknown } | unknown> };
const ENTITY: Record<string, string> = { orders: "Pedido", products: "Produto", product_variants: "Variação", coupons: "Cupom", profiles: "Cadastro", wholesale_prices: "Preço de atacado" };
const ACTION: Record<string, string> = { INSERT: "criou", UPDATE: "alterou", DELETE: "apagou" };
export function Historico() {
  const [entity, setEntity] = useState("");
  const [rows, setRows] = useState<Log[]>([]);
  useEffect(() => {
    let q = getSupabase().from("audit_log").select("*").order("at", { ascending: false }).limit(200);
    if (entity) q = q.eq("entity", entity);
    q.then(({ data }) => setRows((data as Log[]) ?? []));
  }, [entity]);
  const show = (v: unknown) => v == null ? "vazio" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return (
    <div>
      <SectionHeader title="Histórico" text="Quem mudou o quê: preços, status de pedido, cupons, acessos. Ninguém consegue apagar este registro." />
      <div className="mt-6"><Pills label="Tipo" value={entity} onChange={setEntity} options={[["", "Tudo"], ...Object.entries(ENTITY)] as [string, string][]} /></div>
      <ul className="mt-4 flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-linha bg-white px-4 py-3 text-[0.95rem]">
            <p><strong>{r.actor_name ?? "Sistema"}</strong> {ACTION[r.action] ?? r.action} {ENTITY[r.entity]?.toLowerCase() ?? r.entity} <strong>{r.label}</strong>
              <span className="ml-2 text-sm text-tinta-soft">{new Date(r.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span></p>
            {r.action === "UPDATE" && (
              <ul className="mt-1 text-sm text-tinta-soft">
                {Object.entries(r.changes).map(([k, v]) => {
                  const c = v as { de?: unknown; para?: unknown };
                  return <li key={k} className="break-words"><span className="font-bold">{k}</span>: {show(c?.de)} → {show(c?.para)}</li>;
                })}
              </ul>
            )}
          </li>
        ))}
        {!rows.length && <li className="rounded-xl border border-linha bg-white p-8 text-center text-tinta-soft">Sem registros ainda.</li>}
      </ul>
    </div>
  );
}


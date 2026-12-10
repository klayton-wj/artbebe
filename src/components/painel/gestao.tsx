"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download, MessageCircle, Plus, Printer, RefreshCw, Search, Send, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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

// ============================================================ Estoque e ficha técnica
type Item = { id: string; sku: string | null; name: string; kind: string; unit: string; on_hand: number; min_stock: number; unit_cost_cents: number; track_stock: boolean; active: boolean };
const KIND: Record<string, string> = { MATERIA_PRIMA: "Matéria-prima", PECA_BASE: "Peça pronta", EMBALAGEM: "Embalagem" };

export function Estoque() {
  const [tab, setTab] = useState<"itens" | "ficha">("itens");
  return (
    <div>
      <SectionHeader title="Estoque e ficha técnica" text="Peças, tecidos e embalagens. A ficha técnica diz o que cada produto consome: o site calcula o disponível e baixa o estoque sozinho a cada venda." />
      <div className="mt-6"><Pills label="Estoque" value={tab} onChange={setTab} options={[["itens", "Itens do estoque"], ["ficha", "Ficha técnica"]]} /></div>
      {tab === "itens" ? <Itens /> : <Ficha />}
    </div>
  );
}

function Itens() {
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [move, setMove] = useState<Item | null>(null);
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => getSupabase().from("inventory_items").select("*").eq("active", true).order("name").then(({ data }) => setItems((data as Item[]) ?? [])), []);
  useEffect(() => { load(); }, [load]);
  const list = items.filter((i) => (!q || `${i.name} ${i.sku}`.toLowerCase().includes(q.toLowerCase())) && (!onlyLow || (i.track_stock && i.on_hand <= i.min_stock)));
  const low = items.filter((i) => i.track_stock && i.on_hand <= i.min_stock).length;
  const value = items.reduce((s, i) => s + Math.max(i.on_hand, 0) * i.unit_cost_cents, 0);

  async function saveItem() {
    if (!edit?.name) return setMsg({ tone: "error", text: "Dê um nome para o item." });
    const row = { sku: edit.sku || null, name: edit.name, kind: edit.kind ?? "PECA_BASE", unit: edit.unit || "un", min_stock: edit.min_stock ?? 0, unit_cost_cents: edit.unit_cost_cents ?? 0, track_stock: edit.track_stock ?? true };
    const db = getSupabase();
    const { error } = edit.id ? await db.from("inventory_items").update(row).eq("id", edit.id) : await db.from("inventory_items").insert(row);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setEdit(null); setMsg({ tone: "ok", text: "Item salvo." }); load();
  }

  return (
    <div className="mt-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Itens controlados" value={items.length} />
        <Stat label="Abaixo do mínimo" value={low} tone={low ? "danger" : undefined} />
        <Stat label="Valor em estoque (custo)" value={brl(value)} />
      </div>
      {msg && <div className="mt-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Buscar item</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-tinta-soft" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou SKU" className="h-12 w-full rounded-full border-2 border-tinta/10 bg-white pl-12 pr-4 focus:border-elefante-600 focus:outline-none" />
        </label>
        <button onClick={() => setOnlyLow(!onlyLow)} aria-pressed={onlyLow} className={cn("min-h-12 rounded-full px-4 font-bold", onlyLow ? "bg-erro text-white" : "bg-white")}>Só abaixo do mínimo</button>
        <Button onClick={() => setEdit({ kind: "PECA_BASE", unit: "un", track_stock: true })}><Plus className="size-4" aria-hidden /> Novo item</Button>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {list.map((i) => {
          const isLow = i.track_stock && i.on_hand <= i.min_stock;
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-white px-4 py-3">
              <button onClick={() => setEdit(i)} className="min-w-0 flex-1 text-left">
                <strong className="block truncate">{i.name}</strong>
                <span className="text-sm text-tinta-soft">{KIND[i.kind]}{i.sku ? ` · ${i.sku}` : ""} · {brl(i.unit_cost_cents)}/{i.unit}</span>
              </button>
              {i.track_stock ? (
                <span className={cn("text-right font-display text-2xl", isLow && "text-erro")}>{fmtQty(i.on_hand)} <span className="font-sans text-sm text-tinta-soft">{i.unit}</span>
                  <span className="block font-sans text-xs text-tinta-soft">mín. {fmtQty(i.min_stock)}</span></span>
              ) : <Badge>Sob encomenda</Badge>}
              <Button variant="secondary" onClick={() => setMove(i)}>Lançar</Button>
            </li>
          );
        })}
        {list.length === 0 && <li className="rounded-2xl bg-white p-8 text-center text-tinta-soft">{items.length ? "Nada com esse filtro." : "Cadastre as peças e materiais que você controla. Ex.: Lençol 70x130 pronto, Tecido percal (m), Caixa presente."}</li>}
      </ul>
      {move && <Movement item={move} onClose={() => setMove(null)} onDone={() => { setMove(null); load(); }} />}
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Editar item" : "Novo item do estoque"}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={saveItem}>Salvar</Button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Nome" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="sm:col-span-2" />
            <TextField label="SKU" optional value={edit.sku ?? ""} onChange={(e) => setEdit({ ...edit, sku: e.target.value.toUpperCase() })} />
            <SelectField label="Tipo" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>
              {Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </SelectField>
            <SelectField label="Unidade" value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })}>
              {["un", "m", "kg", "par", "rolo", "cx"].map((u) => <option key={u}>{u}</option>)}
            </SelectField>
            <TextField label="Estoque mínimo" inputMode="decimal" value={String(edit.min_stock ?? 0)} onChange={(e) => setEdit({ ...edit, min_stock: Number(e.target.value.replace(",", ".")) || 0 })} />
            <TextField label="Custo por unidade (R$)" inputMode="decimal" value={centsToInput(edit.unit_cost_cents)} onChange={(e) => setEdit({ ...edit, unit_cost_cents: inputToCents(e.target.value) ?? 0 })} />
            <label className="flex min-h-12 items-center gap-3 font-semibold sm:col-span-2">
              <input type="checkbox" className="size-5 accent-rosa" checked={edit.track_stock ?? true} onChange={(e) => setEdit({ ...edit, track_stock: e.target.checked })} /> Controlar quantidade (desmarque se é feito sob encomenda)
            </label>
            {!edit.id && <p className="text-sm text-tinta-soft sm:col-span-2">O saldo começa em zero. Depois de salvar, use &ldquo;Lançar&rdquo; para registrar a contagem inicial.</p>}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function Movement({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<"PRODUCAO" | "COMPRA" | "AJUSTE">("PRODUCAO");
  const [qty, setQty] = useState("");
  const [sign, setSign] = useState<1 | -1>(1);
  const [cost, setCost] = useState(centsToInput(item.unit_cost_cents));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; delta: number; reason: string; note: string | null; created_at: string }[]>([]);
  useEffect(() => {
    getSupabase().from("stock_movements").select("id, delta, reason, note, created_at").eq("inventory_item_id", item.id).order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => setHistory((data as typeof history) ?? []));
  }, [item.id]);
  async function send() {
    const n = Number(qty.replace(",", "."));
    if (!n) return setErr("Informe a quantidade.");
    setBusy(true); setErr(null);
    const { error } = await getSupabase().rpc("register_stock_movement", {
      p_item_id: item.id, p_delta: reason === "AJUSTE" ? sign * n : n, p_reason: reason, p_note: note || null,
      p_unit_cost_cents: reason === "COMPRA" ? inputToCents(cost) : null,
    });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    onDone();
  }
  const R: Record<string, string> = { VENDA: "Venda no site", MARKETPLACE: "Venda marketplace", CANCELAMENTO: "Cancelamento", PRODUCAO: "Produção", COMPRA: "Compra", AJUSTE: "Ajuste" };
  return (
    <Drawer open onClose={onClose} title={`Lançar: ${item.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={send} loading={busy}>Registrar</Button></>}>
      <p className="mb-4">Saldo atual: <strong>{fmtQty(item.on_hand)} {item.unit}</strong></p>
      <Pills label="Motivo" value={reason} onChange={setReason} options={[["PRODUCAO", "Produzi"], ["COMPRA", "Comprei"], ["AJUSTE", "Ajuste / contagem"]]} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {reason === "AJUSTE" && (
          <SelectField label="Entrada ou saída" value={String(sign)} onChange={(e) => setSign(Number(e.target.value) as 1 | -1)}>
            <option value="1">Somar ao estoque</option><option value="-1">Tirar do estoque (perda, defeito)</option>
          </SelectField>
        )}
        <TextField label={`Quantidade (${item.unit})`} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
        {reason === "COMPRA" && <TextField label="Custo por unidade (R$)" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} hint="Atualiza o custo do item" />}
        <TextField label="Observação" optional value={note} onChange={(e) => setNote(e.target.value)} className="sm:col-span-2" />
      </div>
      {err && <div className="mt-4"><Alert tone="error">{err}</Alert></div>}
      <h3 className="mt-8 font-sans text-lg font-extrabold">Últimos movimentos</h3>
      <ul className="mt-2 divide-y divide-tinta/8 text-sm">
        {history.map((h) => (
          <li key={h.id} className="flex gap-3 py-2"><span className={cn("w-16 font-bold", h.delta < 0 ? "text-erro" : "text-ok")}>{h.delta > 0 ? "+" : ""}{fmtQty(h.delta)}</span>
            <span className="flex-1">{R[h.reason] ?? h.reason}{h.note ? ` · ${h.note}` : ""}</span><span className="text-tinta-soft">{new Date(h.created_at).toLocaleDateString("pt-BR")}</span></li>
        ))}
        {!history.length && <li className="py-2 text-tinta-soft">Sem movimentos ainda.</li>}
      </ul>
    </Drawer>
  );
}

type VariantRow = { id: string; sku: string; name: string; products: { name: string } };
type Bom = { inventory_item_id: string; quantity: number; inventory_items: { name: string; unit: string; unit_cost_cents: number } };
function Ficha() {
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
        <div className="rounded-3xl bg-white p-5">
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
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl bg-nuvem p-4 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end">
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
      <li key={t.id} className={cn("rounded-2xl bg-white p-3 shadow-sm", t.order_priority > 0 && "ring-2 ring-rosa")}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
          <span>#{t.number}</span><Badge>{CHANNEL_LABEL[t.channel] ?? t.channel}</Badge>
          {t.order_priority === 2 && <Badge tone="danger">Urgente</Badge>}{t.order_priority === 1 && <Badge tone="pink">Alta</Badge>}
        </div>
        <p className="mt-1 font-bold leading-snug">{t.title}</p>
        {t.customization?.nome && <p className="text-lg font-black text-rosa">{t.customization.nome}{t.customization.cor_linha ? <span className="ml-1 text-sm font-bold text-tinta-soft">linha {t.customization.cor_linha}</span> : null}</p>}
        <p className={cn("text-sm", late ? "font-bold text-erro" : "text-tinta-soft")}>{t.customer_name}{t.ship_by ? ` · postar até ${new Date(t.ship_by + "T12:00:00").toLocaleDateString("pt-BR")}` : ""}</p>
        <div className="mt-2 flex gap-2">
          {idx > 0 && <button onClick={() => moveTo(t, -1)} aria-label="Voltar etapa" className="grid size-11 place-items-center rounded-full bg-nuvem"><ArrowLeft className="size-5" /></button>}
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
          <section key={s} className={cn("rounded-3xl p-3", bg, col !== s && "hidden lg:block")}>
            <h2 className="hidden px-1 pb-2 font-sans text-base font-extrabold lg:block">{l} <span className="text-tinta-soft">({tasks.filter((t) => t.status === s).length})</span></h2>
            <ul className="flex flex-col gap-2">{tasks.filter((t) => t.status === s).map(card)}</ul>
            {!tasks.some((t) => t.status === s) && <p className="p-4 text-center text-sm text-tinta-soft">Nada aqui.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

// ============================================================ Financeiro
type Summary = { orders: number; revenue_cents: number; product_cost_cents: number; fees_cents: number; shipping_cost_cents: number; gross_profit_cents: number;
  expenses_paid_cents: number; other_income_cents: number; payables_open_cents: number; payables_late: number; receivables_open_cents: number; net_result_cents: number;
  by_channel: Record<string, { orders: number; revenue_cents: number; profit_cents: number }>; by_category: Record<string, number> };
type Entry = { id: string; kind: "PAGAR" | "RECEBER"; description: string; category: string; counterpart: string | null; amount_cents: number; due_date: string; paid_at: string | null; notes: string | null };
const CATEGORIES = ["Tecido", "Aviamentos", "Embalagem", "Costureiras", "Bordado", "Frete", "Aluguel", "Salários", "Impostos", "Marketing", "Sistemas", "Outros"];

export function Financeiro() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [sum, setSum] = useState<Summary | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [view, setView] = useState<"abertas" | "pagas" | "todas">("abertas");
  const [edit, setEdit] = useState<Partial<Entry> | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const db = getSupabase();
  const load = useCallback(async () => {
    const { data, error } = await db.rpc("finance_summary", { p_month: `${month}-01` });
    if (error) setMsg({ tone: "error", text: friendlyError(error) }); else setSum(data as Summary);
    let q = db.from("finance_entries").select("*").order("due_date");
    if (view === "abertas") q = q.is("paid_at", null);
    if (view === "pagas") q = q.gte("paid_at", `${month}-01`).lte("paid_at", `${month}-31`);
    const { data: e } = await q.limit(300);
    setEntries((e as Entry[]) ?? []);
  }, [db, month, view]);
  useEffect(() => { load(); }, [load]);
  async function save() {
    if (!edit?.description || !edit.amount_cents || !edit.due_date) return setMsg({ tone: "error", text: "Preencha descrição, valor e vencimento." });
    const row = { kind: edit.kind ?? "PAGAR", description: edit.description, category: edit.category ?? "Outros", counterpart: edit.counterpart || null, amount_cents: edit.amount_cents, due_date: edit.due_date, paid_at: edit.paid_at || null, notes: edit.notes || null };
    const { error } = edit.id ? await db.from("finance_entries").update(row).eq("id", edit.id) : await db.from("finance_entries").insert(row);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setEdit(null); load();
  }
  async function pay(e: Entry) { await db.from("finance_entries").update({ paid_at: e.paid_at ? null : new Date().toISOString().slice(0, 10) }).eq("id", e.id); load(); }
  async function del(id: string) { await db.from("finance_entries").delete().eq("id", id); setEdit(null); load(); }
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <SectionHeader title="Financeiro" text="Lucro das vendas (já descontando custo das peças, taxas e frete) mais as contas da fábrica.">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mês" className="h-12 rounded-full border-2 border-tinta/10 bg-white px-4 font-bold" />
      </SectionHeader>
      {msg && <div className="mt-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {sum && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Vendas (${sum.orders} pedidos)`} value={brl(sum.revenue_cents)} />
            <Stat label="Lucro das vendas" value={brl(sum.gross_profit_cents)} tone={sum.gross_profit_cents < 0 ? "danger" : undefined} />
            <Stat label="Despesas pagas" value={brl(sum.expenses_paid_cents)} />
            <Stat label="Resultado do mês" value={brl(sum.net_result_cents)} tone={sum.net_result_cents < 0 ? "danger" : undefined} />
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="rounded-2xl bg-white p-5">
              <h2 className="font-sans text-lg font-extrabold">Por canal</h2>
              <ul className="mt-2 divide-y divide-tinta/8 text-[0.95rem]">
                {Object.entries(sum.by_channel).map(([c, v]) => (
                  <li key={c} className="flex justify-between gap-3 py-2"><span>{CHANNEL_LABEL[c] ?? c} <span className="text-tinta-soft">({v.orders})</span></span>
                    <span>{brl(v.revenue_cents)} · <strong className={v.profit_cents < 0 ? "text-erro" : "text-ok"}>{brl(v.profit_cents)}</strong></span></li>
                ))}
                {!Object.keys(sum.by_channel).length && <li className="py-2 text-tinta-soft">Sem vendas pagas no mês.</li>}
              </ul>
              <p className="mt-2 text-xs text-tinta-soft">Custo das peças {brl(sum.product_cost_cents)} · taxas {brl(sum.fees_cents)} · frete {brl(sum.shipping_cost_cents)}</p>
            </div>
            <div className="rounded-2xl bg-white p-5">
              <h2 className="font-sans text-lg font-extrabold">Contas em aberto</h2>
              <p className="mt-2">A pagar: <strong>{brl(sum.payables_open_cents)}</strong>{sum.payables_late > 0 && <span className="ml-2 font-bold text-erro">{sum.payables_late} vencida(s)</span>}</p>
              <p>A receber: <strong>{brl(sum.receivables_open_cents)}</strong></p>
              {Object.keys(sum.by_category).length > 0 && <p className="mt-2 text-sm text-tinta-soft">Gastos do mês: {Object.entries(sum.by_category).map(([k, v]) => `${k} ${brl(v)}`).join(" · ")}</p>}
            </div>
          </div>
        </>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Pills label="Contas" value={view} onChange={setView} options={[["abertas", "Em aberto"], ["pagas", "Pagas no mês"], ["todas", "Todas"]]} />
        <Button onClick={() => setEdit({ kind: "PAGAR", category: "Tecido", due_date: today })} className="ml-auto"><Plus className="size-4" aria-hidden /> Nova conta</Button>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {entries.map((e) => {
          const late = !e.paid_at && e.due_date < today;
          return (
            <li key={e.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3">
              <button onClick={() => setEdit(e)} className="min-w-0 flex-1 text-left">
                <strong className="block truncate">{e.description}</strong>
                <span className={cn("text-sm", late ? "font-bold text-erro" : "text-tinta-soft")}>{e.category}{e.counterpart ? ` · ${e.counterpart}` : ""} · vence {new Date(e.due_date + "T12:00:00").toLocaleDateString("pt-BR")}</span>
              </button>
              <strong className={e.kind === "PAGAR" ? "text-erro" : "text-ok"}>{e.kind === "PAGAR" ? "−" : "+"}{brl(e.amount_cents)}</strong>
              <button onClick={() => pay(e)} className={cn("flex min-h-11 items-center gap-1 rounded-full px-4 text-sm font-bold", e.paid_at ? "bg-menta-100" : "bg-nuvem")}>
                <Check className="size-4" aria-hidden /> {e.paid_at ? (e.kind === "PAGAR" ? "Paga" : "Recebida") : e.kind === "PAGAR" ? "Marcar paga" : "Marcar recebida"}
              </button>
            </li>
          );
        })}
        {!entries.length && <li className="rounded-2xl bg-white p-8 text-center text-tinta-soft">Nenhuma conta aqui. Lance tecido, aviamentos, costureiras, aluguel... para ver o resultado real do mês.</li>}
      </ul>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Editar conta" : "Nova conta"}
        footer={<>{edit?.id && <Button variant="secondary" onClick={() => del(edit.id!)}>Excluir</Button>}<Button onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Pills label="Tipo" value={edit.kind ?? "PAGAR"} onChange={(v) => setEdit({ ...edit, kind: v })} options={[["PAGAR", "A pagar"], ["RECEBER", "A receber"]]} /></div>
            <TextField label="Descrição" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className="sm:col-span-2" />
            <TextField label="Valor (R$)" inputMode="decimal" value={centsToInput(edit.amount_cents)} onChange={(e) => setEdit({ ...edit, amount_cents: inputToCents(e.target.value) ?? 0 })} />
            <TextField label="Vencimento" type="date" value={edit.due_date ?? ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} />
            <SelectField label="Categoria" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectField>
            <TextField label={edit.kind === "RECEBER" ? "De quem" : "Fornecedor"} optional value={edit.counterpart ?? ""} onChange={(e) => setEdit({ ...edit, counterpart: e.target.value })} />
            <TextField label="Pago em" optional type="date" value={edit.paid_at ?? ""} onChange={(e) => setEdit({ ...edit, paid_at: e.target.value || null })} />
            <TextField label="Observação" optional value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
          </div>
        )}
      </Drawer>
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
          <li key={c.key} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3">
            <span className="min-w-0 flex-1">
              <strong className="flex flex-wrap items-center gap-2">{c.name ?? "Sem nome"} {c.customer_type === "ATACADO" && <Badge tone="pink">Revenda</Badge>}</strong>
              <span className="block text-sm text-tinta-soft">{c.orders_count} pedido(s) · {brl(Number(c.total_cents))} · último há {c.days_since} dia(s){c.city ? ` · ${c.city}` : ""}</span>
            </span>
            {c.phone && <a href={wa(c)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1 rounded-full bg-[#1f9d55] px-4 text-sm font-bold text-white"><MessageCircle className="size-4" aria-hidden /> {maskPhone(c.phone.replace(/^55/, ""))}</a>}
          </li>
        ))}
        {!rows.length && <li className="rounded-2xl bg-white p-8 text-center text-tinta-soft">Ninguém com esse filtro.</li>}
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
          <li key={r.id} className="rounded-2xl bg-white p-4">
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
        {!rows.length && <li className="rounded-2xl bg-white p-8 text-center text-tinta-soft">Nenhuma avaliação aqui.</li>}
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
          <li key={n.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3">
            <Badge tone={n.channel === "EMAIL" ? "info" : "ok"}>{n.channel === "EMAIL" ? "E-mail" : "WhatsApp"}</Badge>
            <span className="min-w-0 flex-1">
              <strong>{TEMPLATE[n.template] ?? n.template}</strong>{n.orders && <span className="text-tinta-soft"> · pedido #{n.orders.number}</span>}
              <span className="block truncate text-sm text-tinta-soft">{n.recipient} · {new Date(n.sent_at ?? n.send_after).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
              {n.last_error && <span className="block text-sm text-erro">{n.last_error}</span>}
            </span>
            {(n.status === "ERRO" || n.status === "CANCELADO") && <Button variant="secondary" onClick={() => retry(n.id)}><RefreshCw className="size-4" aria-hidden /> Tentar de novo</Button>}
          </li>
        ))}
        {!rows.length && <li className="rounded-2xl bg-white p-8 text-center text-tinta-soft">Nada aqui.</li>}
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
          <li key={r.id} className="rounded-2xl bg-white px-4 py-3 text-[0.95rem]">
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
        {!rows.length && <li className="rounded-2xl bg-white p-8 text-center text-tinta-soft">Sem registros ainda.</li>}
      </ul>
    </div>
  );
}

// ============================================================ Catálogo para revendedoras (PDF)
type CatProduct = { id: string; name: string; images: string[]; reference: string | null; dimensions: string | null; categories: { name: string } | null;
  product_variants: { id: string; sku: string; name: string; retail_price_cents: number; active: boolean }[] };
export function Catalogo() {
  const [products, setProducts] = useState<CatProduct[]>([]);
  const [wholesale, setWholesale] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<"atacado" | "varejo" | "ambos">("atacado");
  useEffect(() => {
    getSupabase().from("products").select("id, name, images, reference, dimensions, categories(name), product_variants(id, sku, name, retail_price_cents, active)").eq("active", true).order("name")
      .then(async ({ data }) => {
        const list = ((data as unknown as CatProduct[]) ?? []).map((p) => ({ ...p, product_variants: p.product_variants.filter((v) => v.active) }));
        setProducts(list);
        setWholesale(await fetchWholesalePrices(list.flatMap((p) => p.product_variants.map((v) => v.id))));
      });
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, CatProduct[]>();
    products.forEach((p) => { const k = p.categories?.name ?? "Outros"; m.set(k, [...(m.get(k) ?? []), p]); });
    return [...m.entries()];
  }, [products]);
  return (
    <div>
      <div className="print:hidden">
        <SectionHeader title="Catálogo em PDF" text="Para mandar às revendedoras. Toque em Imprimir e escolha “Salvar como PDF”. Preços de atacado saem só deste painel.">
          <Button onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Imprimir / PDF</Button>
        </SectionHeader>
        <div className="mt-6"><Pills label="Preços" value={mode} onChange={setMode} options={[["atacado", "Preço de atacado"], ["varejo", "Preço de varejo"], ["ambos", "Os dois"]]} /></div>
      </div>
      <article className="mt-6 rounded-3xl bg-white p-6 print:mt-0 print:rounded-none print:p-0">
        <header className="flex items-center justify-between gap-4 border-b-2 border-dashed border-elefante pb-4">
          <div><p className="font-display text-4xl">Art Bebê</p><p className="text-tinta-soft">Catálogo {mode === "varejo" ? "" : "de revenda "}· {new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</p></div>
          <p className="text-right text-sm">WhatsApp (11) 96324-8173<br />@artbebeenxoval{mode !== "varejo" && <><br />Pedido mínimo de atacado: R$ 500</>}</p>
        </header>
        {groups.map(([cat, list]) => (
          <section key={cat} className="mt-6 break-inside-avoid-page">
            <h2 className="text-2xl">{cat}</h2>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 print:grid-cols-3">
              {list.map((p) => (
                <div key={p.id} className="break-inside-avoid rounded-2xl border border-tinta/10 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.images[0] && <img src={imageUrl(p.images[0]) ?? ""} alt={p.name} className="aspect-square w-full rounded-xl object-cover" loading="lazy" />}
                  <p className="mt-2 font-bold leading-snug">{p.name}</p>
                  {(p.reference || p.dimensions) && <p className="text-xs text-tinta-soft">{[p.reference && `Ref. ${p.reference}`, p.dimensions].filter(Boolean).join(" · ")}</p>}
                  <ul className="mt-1 text-sm">
                    {p.product_variants.map((v) => (
                      <li key={v.id} className="flex justify-between gap-2">
                        <span className="truncate">{p.product_variants.length > 1 ? v.name : v.sku}</span>
                        <span className="shrink-0 text-right">
                          {mode !== "varejo" && <strong>{wholesale[v.id] ? brl(wholesale[v.id]) : "—"}</strong>}
                          {mode === "ambos" && <span className="text-tinta-soft"> / </span>}
                          {mode !== "atacado" && <span className={mode === "ambos" ? "text-tinta-soft" : "font-bold"}>{brl(v.retail_price_cents)}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))}
        {mode === "ambos" && <p className="mt-6 text-sm text-tinta-soft">Preços: atacado / varejo sugerido.</p>}
      </article>
    </div>
  );
}

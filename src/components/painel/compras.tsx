"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardList, FileUp, Minus, Plus, Printer, Trash2, X } from "lucide-react";
import { Alert, SelectField, TextField } from "@/components/ui/field";
import { Badge, Drawer, centsToInput, inputToCents } from "./ui";
import { REASON } from "./estoque";
import { Btn, DataTable, Empty, Kpi, PageHeader, Panel, Segmented, Tabs, fmtDate, fmtQty } from "@/components/erp/kit";
import { ScanField, lookupCode, scanFeedback, type CodeHit } from "@/components/erp/scanner";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { parseNfeXml, type Nfe } from "@/lib/nfe-xml";
import { brl, cn } from "@/lib/utils";

type Kind = "ENTRADA" | "SAIDA" | "INVENTARIO";
type Doc = { id: string; number: number; kind: Kind; reason: string; status: string; supplier_id: string | null; invoice_number: string | null; invoice_series: string | null;
  invoice_key: string | null; invoice_date: string | null; invoice_total_cents: number | null; freight_cents: number; notes: string | null; created_at: string; confirmed_at: string | null;
  suppliers: { name: string; trade_name: string | null } | null; stock_document_items: { quantity: number; unit_cost_cents: number }[] };
const LABEL = (k: Kind, n: number) => `${k === "ENTRADA" ? "ENT" : k === "SAIDA" ? "SAI" : "INV"}-${String(n).padStart(5, "0")}`;
const KIND_LABEL: Record<Kind, string> = { ENTRADA: "Entrada", SAIDA: "Saída", INVENTARIO: "Inventário" };
const REASONS: Record<Kind, string[]> = {
  ENTRADA: ["COMPRA", "PRODUCAO", "DEVOLUCAO_CLIENTE", "AJUSTE"],
  SAIDA: ["PERDA", "CONSUMO", "AMOSTRA", "DEVOLUCAO_FORNECEDOR", "AJUSTE"],
  INVENTARIO: ["INVENTARIO"],
};
type Nav = { params: URLSearchParams; setParams: (p: Record<string, string | null>) => void };

export function Compras({ params, setParams }: Nav) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [tab, setTab] = useState<"todos" | Kind | "RASCUNHO">("todos");
  const novo = params.get("novo") as Kind | "NF" | null;
  const open = params.get("doc");
  const load = useCallback(() => getSupabase().from("stock_documents")
    .select("id, number, kind, reason, status, supplier_id, invoice_number, invoice_series, invoice_key, invoice_date, invoice_total_cents, freight_cents, notes, created_at, confirmed_at, suppliers(name, trade_name), stock_document_items(quantity, unit_cost_cents)")
    .order("created_at", { ascending: false }).limit(300).then(({ data }) => setDocs((data as unknown as Doc[]) ?? [])), []);
  useEffect(() => { load(); }, [load]);
  const list = (docs ?? []).filter((d) => tab === "todos" || (tab === "RASCUNHO" ? d.status === "RASCUNHO" : d.kind === tab));
  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = (docs ?? []).filter((d) => d.status === "CONFIRMADO" && (d.confirmed_at ?? "").startsWith(month));
  const docTotal = (d: Doc) => d.invoice_total_cents ?? d.stock_document_items.reduce((s, i) => s + Number(i.quantity) * i.unit_cost_cents, 0);

  return (
    <div>
      <PageHeader title="Entradas, saídas e NF de compra" description="Tudo que entra e sai do estoque fica registrado num documento com número, data e quem lançou. Dá para cancelar, e o sistema desfaz o movimento."
        actions={<>
          <Btn variant="secondary" onClick={() => setParams({ novo: "INVENTARIO", doc: null })}><ClipboardList className="size-4" aria-hidden /> Inventário</Btn>
          <Btn variant="secondary" onClick={() => setParams({ novo: "SAIDA", doc: null })}><ArrowUpFromLine className="size-4" aria-hidden /> Saída</Btn>
          <Btn variant="secondary" onClick={() => setParams({ novo: "ENTRADA", doc: null })}><ArrowDownToLine className="size-4" aria-hidden /> Entrada manual</Btn>
          <Btn onClick={() => setParams({ novo: "NF", doc: null })}><FileUp className="size-4" aria-hidden /> Entrada por XML da NF</Btn>
        </>}>
        <Tabs value={tab} onChange={setTab} items={[
          { id: "todos", label: "Todos", count: docs?.length }, { id: "ENTRADA", label: "Entradas" }, { id: "SAIDA", label: "Saídas" },
          { id: "INVENTARIO", label: "Inventários" }, { id: "RASCUNHO", label: "Rascunhos", count: (docs ?? []).filter((d) => d.status === "RASCUNHO").length },
        ]} />
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Compras no mês" value={brl(thisMonth.filter((d) => d.kind === "ENTRADA" && d.reason === "COMPRA").reduce((s, d) => s + docTotal(d), 0))} />
        <Kpi label="Notas lançadas no mês" value={thisMonth.filter((d) => d.invoice_number).length} />
        <Kpi label="Saídas no mês" value={thisMonth.filter((d) => d.kind === "SAIDA").length} hint="perdas, consumo, amostras" />
        <Kpi label="Rascunhos abertos" value={(docs ?? []).filter((d) => d.status === "RASCUNHO").length} tone={(docs ?? []).some((d) => d.status === "RASCUNHO") ? "warn" : undefined} />
      </div>
      {!docs ? <p className="text-tinta-soft">Carregando...</p> : (
        <DataTable rows={list} rowKey={(d) => d.id} onRowClick={(d) => setParams({ doc: d.id, novo: null })}
          empty={<>Nenhum documento ainda. Comece pela <strong>Entrada por XML da NF</strong>: o sistema lê a nota, cadastra o fornecedor, soma no estoque, calcula o custo e lança as parcelas no contas a pagar.</>}
          columns={[
            { key: "n", label: "Número", sort: (d) => d.number, render: (d) => <strong>{LABEL(d.kind, d.number)}</strong> },
            { key: "k", label: "Tipo", render: (d) => <span>{KIND_LABEL[d.kind]}<span className="block text-xs text-tinta-soft">{REASON[d.reason] ?? d.reason}</span></span> },
            { key: "s", label: "Fornecedor / NF", render: (d) => d.suppliers ? <span>{d.suppliers.trade_name || d.suppliers.name}{d.invoice_number && <span className="block text-xs text-tinta-soft">NF {d.invoice_number}{d.invoice_series ? `/${d.invoice_series}` : ""}</span>}</span> : <span className="text-tinta-soft">—</span> },
            { key: "i", label: "Itens", align: "right", render: (d) => d.stock_document_items.length },
            { key: "t", label: "Valor", align: "right", sort: (d) => docTotal(d), render: (d) => d.kind === "INVENTARIO" ? "—" : brl(docTotal(d)) },
            { key: "st", label: "Situação", render: (d) => <Badge tone={d.status === "CONFIRMADO" ? "ok" : d.status === "RASCUNHO" ? "warn" : "danger"}>{d.status === "CONFIRMADO" ? "Confirmado" : d.status === "RASCUNHO" ? "Rascunho" : "Cancelado"}</Badge> },
            { key: "d", label: "Data", sort: (d) => d.created_at, render: (d) => fmtDate(d.confirmed_at ?? d.created_at, true) },
          ]}
          initialSort={{ key: "d", dir: "desc" }}
          mobile={(d) => (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><strong>{LABEL(d.kind, d.number)}</strong> <span className="text-sm text-tinta-soft">{REASON[d.reason] ?? d.reason}</span>
                <span className="block truncate text-sm">{d.suppliers ? (d.suppliers.trade_name || d.suppliers.name) : `${d.stock_document_items.length} item(ns)`}{d.invoice_number ? ` · NF ${d.invoice_number}` : ""}</span>
                <span className="text-xs text-tinta-soft">{fmtDate(d.confirmed_at ?? d.created_at, true)}</span></div>
              <div className="text-right"><Badge tone={d.status === "CONFIRMADO" ? "ok" : d.status === "RASCUNHO" ? "warn" : "danger"}>{d.status === "CONFIRMADO" ? "OK" : d.status === "RASCUNHO" ? "Rascunho" : "Cancelado"}</Badge>
                {d.kind !== "INVENTARIO" && <span className="num mt-1 block font-bold">{brl(docTotal(d))}</span>}</div>
            </div>)} />
      )}
      {(novo || open) && (
        <DocEditor key={open ?? novo} id={open} kind={novo === "NF" ? "ENTRADA" : (novo ?? "ENTRADA")} nf={novo === "NF"} preItem={params.get("item")}
          onClose={() => setParams({ novo: null, doc: null, item: null })} onSaved={(id) => { load(); setParams({ novo: null, doc: id, item: null }); }} onDone={() => { load(); }} />
      )}
    </div>
  );
}

type Line = { key: string; inventory_item_id: string | null; name: string; sku: string | null; unit: string; on_hand: number | null; quantity: string;
  unit_cost: string; supplier_code: string | null; description: string | null; nf_unit?: string; ean?: string | null; factor: string };
type ItemOpt = { id: string; name: string; sku: string | null; unit: string; on_hand: number; unit_cost_cents: number; barcode: string | null };
const newKey = () => Math.random().toString(36).slice(2);

function DocEditor({ id, kind: initialKind, nf, preItem, onClose, onSaved, onDone }: { id: string | null; kind: Kind; nf: boolean; preItem: string | null; onClose: () => void; onSaved: (id: string) => void; onDone: () => void }) {
  const { profile } = useAuth();
  const admin = profile?.role === "ADMIN";
  const db = getSupabase();
  const [docId, setDocId] = useState<string | null>(id);
  const [head, setHead] = useState<{ kind: Kind; reason: string; status: string; number: number | null; supplier_id: string | null; supplier_label: string | null;
    invoice_number: string; invoice_series: string; invoice_key: string; invoice_date: string; invoice_total: string; notes: string }>({
    kind: initialKind, reason: REASONS[initialKind][0], status: "RASCUNHO", number: null, supplier_id: null, supplier_label: null,
    invoice_number: "", invoice_series: "", invoice_key: "", invoice_date: "", invoice_total: "", notes: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [installments, setInstallments] = useState<{ due_date: string; amount: string }[]>([]);
  const [items, setItems] = useState<ItemOpt[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; trade_name: string | null }[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [nfData, setNfData] = useState<Nfe | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const readOnly = head.status !== "RASCUNHO";

  useEffect(() => {
    db.from("inventory_items").select("id, name, sku, unit, on_hand, unit_cost_cents, barcode").eq("active", true).order("name").then(({ data }) => setItems((data as ItemOpt[]) ?? []));
    db.from("suppliers").select("id, name, trade_name").eq("active", true).order("name").then(({ data }) => setSuppliers((data as typeof suppliers) ?? []));
  }, [db]);
  // Documento existente
  useEffect(() => {
    if (!id) return;
    (async () => {
      const { data } = await db.from("stock_documents").select("*, suppliers(name, trade_name), stock_document_items(*, inventory_items(name, sku, unit, on_hand))").eq("id", id).maybeSingle();
      if (!data) return;
      type DocItem = { id: string; inventory_item_id: string; quantity: number; unit_cost_cents: number; system_qty: number | null; supplier_code: string | null; description: string | null;
        inventory_items: { name: string; sku: string | null; unit: string; on_hand: number } };
      const d = data as unknown as Omit<Doc, "stock_document_items"> & { stock_document_items: DocItem[] };
      setHead({ kind: d.kind, reason: d.reason, status: d.status, number: d.number, supplier_id: d.supplier_id, supplier_label: d.suppliers ? (d.suppliers.trade_name || d.suppliers.name) : null,
        invoice_number: d.invoice_number ?? "", invoice_series: d.invoice_series ?? "", invoice_key: d.invoice_key ?? "", invoice_date: d.invoice_date ?? "",
        invoice_total: centsToInput(d.invoice_total_cents), notes: d.notes ?? "" });
      setLines(d.stock_document_items.map((i) => ({ key: i.id, inventory_item_id: i.inventory_item_id, name: i.inventory_items.name, sku: i.inventory_items.sku, unit: i.inventory_items.unit,
        on_hand: i.system_qty ?? i.inventory_items.on_hand, quantity: String(Number(i.quantity)), unit_cost: centsToInput(i.unit_cost_cents), supplier_code: i.supplier_code, description: i.description, factor: "1" })));
    })();
  }, [db, id]);
  // Veio de "Dar entrada/saída" de um item
  useEffect(() => {
    if (!preItem || id || !items.length) return;
    const it = items.find((i) => i.id === preItem);
    if (it) setLines((l) => l.some((x) => x.inventory_item_id === it.id) ? l : [...l, toLine(it)]);
  }, [preItem, items, id]);
  useEffect(() => { if (nf && !id) setTimeout(() => file.current?.click(), 200); }, [nf, id]);

  const toLine = (it: ItemOpt): Line => ({ key: newKey(), inventory_item_id: it.id, name: it.name, sku: it.sku, unit: it.unit, on_hand: Number(it.on_hand),
    quantity: head.kind === "INVENTARIO" ? String(Number(it.on_hand)) : "1", unit_cost: centsToInput(it.unit_cost_cents), supplier_code: null, description: null, factor: "1" });

  const addHit = useCallback((hit: CodeHit) => {
    if (!hit.inventory_item_id) return;
    setLines((l) => {
      const i = l.findIndex((x) => x.inventory_item_id === hit.inventory_item_id);
      if (i >= 0) { const c = [...l]; c[i] = { ...c[i], quantity: String((Number(c[i].quantity.replace(",", ".")) || 0) + 1) }; return c; }
      return [...l, { key: newKey(), inventory_item_id: hit.inventory_item_id, name: hit.name, sku: hit.sku, unit: hit.unit, on_hand: hit.on_hand,
        quantity: "1", unit_cost: centsToInput(hit.unit_cost_cents ?? 0), supplier_code: null, description: null, factor: "1" }];
    });
  }, []);
  const onCode = async (code: string) => {
    setMsg(null);
    try { const hit = await lookupCode(code); scanFeedback(!!hit); if (hit) addHit(hit); else setMsg({ tone: "error", text: `Código ${code} não encontrado. Cadastre o item no Estoque.` }); }
    catch (e) { setMsg({ tone: "error", text: (e as Error).message }); }
  };

  async function importXml(f: File) {
    setMsg(null);
    try {
      const n = parseNfeXml(await f.text());
      if (n.key) {
        const { data: dup } = await db.from("stock_documents").select("number, status").eq("invoice_key", n.key).neq("status", "CANCELADO").maybeSingle();
        if (dup) return setMsg({ tone: "error", text: `Esta nota já foi lançada no documento ENT-${String((dup as { number: number }).number).padStart(5, "0")}.` });
      }
      setBusy(true);
      const { data: sid, error } = await db.rpc("upsert_supplier", { p_cnpj: n.supplier.cnpj, p_name: n.supplier.name, p_trade_name: n.supplier.trade_name, p_phone: n.supplier.phone, p_email: n.supplier.email, p_city: n.supplier.city });
      setBusy(false);
      if (error) return setMsg({ tone: "error", text: friendlyError(error) });
      // Itens já conhecidos deste fornecedor
      const { data: maps } = await db.from("supplier_items").select("supplier_code, inventory_item_id, unit_factor").eq("supplier_id", sid as string);
      const known = new Map(((maps as { supplier_code: string; inventory_item_id: string; unit_factor: number }[]) ?? []).map((m) => [m.supplier_code, m]));
      const nl: Line[] = [];
      for (const it of n.items) {
        let match: ItemOpt | undefined; let factor = 1;
        const k = known.get(it.code);
        if (k) { match = items.find((x) => x.id === k.inventory_item_id); factor = Number(k.unit_factor) || 1; }
        if (!match && it.ean) { try { const hit = await lookupCode(it.ean); if (hit?.inventory_item_id) match = items.find((x) => x.id === hit.inventory_item_id); } catch { /* segue sem vínculo */ } }
        nl.push({ key: newKey(), inventory_item_id: match?.id ?? null, name: match?.name ?? it.description, sku: match?.sku ?? null, unit: match?.unit ?? it.unit, on_hand: match ? Number(match.on_hand) : null,
          quantity: String(it.quantity), unit_cost: centsToInput(it.unit_cost_cents), supplier_code: it.code, description: it.description, nf_unit: it.unit, ean: it.ean, factor: String(factor) });
      }
      setNfData(n);
      setHead((h) => ({ ...h, kind: "ENTRADA", reason: "COMPRA", supplier_id: sid as string, supplier_label: n.supplier.trade_name || n.supplier.name, invoice_number: n.number, invoice_series: n.series,
        invoice_key: n.key ?? "", invoice_date: n.date ?? "", invoice_total: centsToInput(n.total_cents) }));
      setLines(nl);
      setInstallments(n.installments.map((i) => ({ due_date: i.due_date, amount: centsToInput(i.amount_cents) })));
      const missing = nl.filter((l) => !l.inventory_item_id).length;
      setMsg({ tone: missing ? "info" : "ok", text: missing
        ? `Nota lida: ${nl.length} item(ns). Ligue ${missing} item(ns) da nota a um item do seu estoque (ou crie). Na próxima nota deste fornecedor isso será automático.`
        : `Nota lida: ${nl.length} item(ns), todos reconhecidos. Confira e confirme.` });
    } catch (e) { setBusy(false); setMsg({ tone: "error", text: (e as Error).message }); }
  }

  async function createItemFor(l: Line) {
    const { data, error } = await db.from("inventory_items").insert({ name: l.description ?? l.name, unit: l.nf_unit ?? "un", kind: "MATERIA_PRIMA", track_stock: true,
      supplier_id: head.supplier_id, unit_cost_cents: 0 }).select("id, name, sku, unit, on_hand, unit_cost_cents, barcode").single();
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    const it = data as ItemOpt; setItems((s) => [...s, it].sort((a, b) => a.name.localeCompare(b.name)));
    setLines((ls) => ls.map((x) => x.key === l.key ? { ...x, inventory_item_id: it.id, name: it.name, sku: it.sku, unit: it.unit, on_hand: 0 } : x));
  }

  // Linhas com conversão de unidade (ex.: NF em caixa de 100 un)
  const effective = (l: Line) => {
    const f = Number(l.factor.replace(",", ".")) || 1;
    const q = Number(l.quantity.replace(",", ".")) || 0;
    const c = inputToCents(l.unit_cost) ?? 0;
    return { qty: q * f, cost: f ? Math.round(c / f) : c };
  };
  const total = lines.reduce((s, l) => { const e = effective(l); return s + e.qty * e.cost; }, 0);

  async function persist(): Promise<string | null> {
    setMsg(null);
    if (!lines.length) { setMsg({ tone: "error", text: "Adicione pelo menos um item." }); return null; }
    if (lines.some((l) => !l.inventory_item_id)) { setMsg({ tone: "error", text: "Ligue todos os itens da nota a um item do estoque." }); return null; }
    const row = { kind: head.kind, reason: head.reason, supplier_id: head.supplier_id, invoice_number: head.invoice_number || null, invoice_series: head.invoice_series || null,
      invoice_key: head.invoice_key.replace(/\D/g, "") || null, invoice_date: head.invoice_date || null, invoice_total_cents: inputToCents(head.invoice_total), notes: head.notes || null,
      freight_cents: nfData?.freight_cents ?? 0 };
    let did = docId;
    if (did) { const { error } = await db.from("stock_documents").update(row).eq("id", did); if (error) { setMsg({ tone: "error", text: friendlyError(error) }); return null; } }
    else {
      const { data, error } = await db.from("stock_documents").insert(row).select("id, number").single();
      if (error) { setMsg({ tone: "error", text: friendlyError(error) }); return null; }
      did = (data as { id: string }).id; setDocId(did); setHead((h) => ({ ...h, number: (data as { number: number }).number }));
    }
    await db.from("stock_document_items").delete().eq("document_id", did);
    // junta repetidos (mesmo item lido várias vezes)
    const merged = new Map<string, { quantity: number; cost: number; supplier_code: string | null; description: string | null }>();
    lines.forEach((l) => { const e = effective(l); const m = merged.get(l.inventory_item_id!);
      merged.set(l.inventory_item_id!, m ? { ...m, quantity: m.quantity + e.qty, cost: Math.round((m.cost * m.quantity + e.cost * e.qty) / ((m.quantity + e.qty) || 1)) } : { quantity: e.qty, cost: e.cost, supplier_code: l.supplier_code, description: l.description }); });
    const { error } = await db.from("stock_document_items").insert([...merged.entries()].map(([item, v], i) => ({ document_id: did, inventory_item_id: item, quantity: v.quantity,
      unit_cost_cents: head.kind === "ENTRADA" ? v.cost : 0, supplier_code: v.supplier_code, description: v.description, sort: i })));
    if (error) { setMsg({ tone: "error", text: friendlyError(error) }); return null; }
    return did;
  }
  async function saveDraft() { setBusy(true); const did = await persist(); setBusy(false); if (did) { setMsg({ tone: "ok", text: "Rascunho salvo." }); onSaved(did); } }
  async function confirm() {
    setBusy(true);
    const did = await persist();
    if (!did) return setBusy(false);
    const inst = head.kind === "ENTRADA" && installments.length ? installments.map((i) => ({ due_date: i.due_date, amount_cents: inputToCents(i.amount) ?? 0 })) : null;
    const { error } = await db.rpc("confirm_stock_document", { p_id: did, p_installments: inst });
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setHead((h) => ({ ...h, status: "CONFIRMADO" }));
    setMsg({ tone: "ok", text: head.kind === "ENTRADA" ? `Entrada confirmada: estoque somado e custo médio atualizado${inst && admin ? "; parcelas lançadas no contas a pagar" : ""}.` : head.kind === "SAIDA" ? "Saída confirmada." : "Inventário confirmado: saldos ajustados." });
    onDone();
  }
  async function cancel() {
    const reason = window.prompt("Motivo do cancelamento (o estoque volta ao que era antes):");
    if (reason === null) return;
    setBusy(true);
    const { error } = await db.rpc("cancel_stock_document", { p_id: docId, p_reason: reason || null });
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setHead((h) => ({ ...h, status: "CANCELADO" })); onDone();
  }
  async function discard() {
    if (docId) await db.from("stock_documents").delete().eq("id", docId);
    onDone(); onClose();
  }

  const title = head.number ? `${LABEL(head.kind, head.number)} · ${KIND_LABEL[head.kind]}` : nf ? "Entrada por XML da NF" : `Nova ${KIND_LABEL[head.kind].toLowerCase()}`;
  const set = (k: string, v: Partial<Line>) => setLines((ls) => ls.map((x) => (x.key === k ? { ...x, ...v } : x)));
  const diff = (l: Line) => (Number(l.quantity.replace(",", ".")) || 0) - (l.on_hand ?? 0);

  return (
    <Drawer open onClose={onClose} title={title} footer={readOnly ? <>
      <Btn variant="secondary" onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Imprimir</Btn>
      {admin && head.status === "CONFIRMADO" && <Btn variant="danger" onClick={cancel} loading={busy}>Cancelar documento</Btn>}
      <Btn onClick={onClose}>Fechar</Btn>
    </> : <>
      <Btn variant="danger" onClick={discard}>Descartar</Btn>
      <Btn variant="secondary" onClick={saveDraft} loading={busy}>Salvar rascunho</Btn>
      <Btn onClick={confirm} loading={busy}>Confirmar {KIND_LABEL[head.kind].toLowerCase()}</Btn>
    </>}>
      {readOnly && <div className="mb-4"><Alert tone={head.status === "CANCELADO" ? "error" : "ok"}>{head.status === "CANCELADO" ? "Documento cancelado: o estoque foi devolvido ao saldo anterior." : "Documento confirmado. Para corrigir, cancele e lance outro."}</Alert></div>}
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      {!readOnly && !docId && (
        <div className="mb-4">
          <Segmented label="Tipo" value={head.kind} onChange={(k) => setHead({ ...head, kind: k, reason: REASONS[k][0] })} items={[["ENTRADA", "Entrada"], ["SAIDA", "Saída"], ["INVENTARIO", "Inventário (contagem)"]]} />
        </div>
      )}
      {head.kind === "INVENTARIO" && !readOnly && (
        <p className="mb-4 rounded-lg bg-elefante-100 p-3 text-sm">Conte as peças na prateleira e digite (ou leia o código de cada peça). Ao confirmar, o sistema corrige o saldo e registra a diferença.</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {head.kind !== "INVENTARIO" && (
          <SelectField label="Motivo" value={head.reason} disabled={readOnly} onChange={(e) => setHead({ ...head, reason: e.target.value })}>
            {REASONS[head.kind].map((r) => <option key={r} value={r}>{REASON[r]}</option>)}
          </SelectField>
        )}
        {head.kind === "ENTRADA" && (
          <SelectField label="Fornecedor" value={head.supplier_id ?? ""} disabled={readOnly} onChange={(e) => setHead({ ...head, supplier_id: e.target.value || null })}>
            <option value="">{head.supplier_label ?? "Sem fornecedor"}</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.trade_name || s.name}</option>)}
          </SelectField>
        )}
        {head.kind === "ENTRADA" && head.reason === "COMPRA" && <>
          <TextField label="Número da NF" optional value={head.invoice_number} readOnly={readOnly} onChange={(e) => setHead({ ...head, invoice_number: e.target.value })} />
          <TextField label="Data de emissão" optional type="date" value={head.invoice_date} readOnly={readOnly} onChange={(e) => setHead({ ...head, invoice_date: e.target.value })} />
          <TextField label="Chave de acesso (44 números)" optional inputMode="numeric" value={head.invoice_key} readOnly={readOnly} onChange={(e) => setHead({ ...head, invoice_key: e.target.value.replace(/\D/g, "").slice(0, 44) })} className="sm:col-span-2" />
        </>}
        <TextField label="Observação" optional value={head.notes} readOnly={readOnly} onChange={(e) => setHead({ ...head, notes: e.target.value })} className={head.kind === "INVENTARIO" ? "sm:col-span-2" : ""} />
      </div>

      {!readOnly && (
        <div className="mt-5 grid gap-3 rounded-xl border border-linha bg-nevoa p-3">
          {head.kind === "ENTRADA" && (
            <div className="flex flex-wrap items-center gap-2">
              <input ref={file} type="file" accept=".xml,text/xml,application/xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importXml(f); e.target.value = ""; }} />
              <Btn variant="secondary" onClick={() => file.current?.click()} loading={busy}><FileUp className="size-4" aria-hidden /> Ler XML da nota</Btn>
              <span className="text-sm text-tinta-soft">O arquivo .xml que o fornecedor manda por e-mail junto com o PDF (DANFE).</span>
            </div>
          )}
          <ScanField onCode={onCode} autoFocus={!nf} />
          <ItemPicker items={items} onPick={(it) => setLines((l) => l.some((x) => x.inventory_item_id === it.id) ? l : [...l, toLine(it)])} />
        </div>
      )}

      <div className="mt-4">
        {lines.length ? (
          <ul className="flex flex-col gap-2">
            {lines.map((l) => (
              <li key={l.key} className={cn("rounded-xl border bg-white p-3", l.inventory_item_id ? "border-linha" : "border-[#e8b44c]")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <strong className="block">{l.name}</strong>
                    <span className="text-xs text-tinta-soft">{[l.sku, l.supplier_code && `cód. fornecedor ${l.supplier_code}`, l.on_hand != null && `saldo atual ${fmtQty(l.on_hand)} ${l.unit}`].filter(Boolean).join(" · ")}</span>
                    {l.description && l.description !== l.name && <span className="block text-xs text-tinta-soft">Na nota: {l.description}</span>}
                  </div>
                  {!readOnly && <button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Tirar item" className="grid size-10 shrink-0 place-items-center rounded-lg text-tinta-soft hover:text-erro"><Trash2 className="size-4" /></button>}
                </div>
                {!l.inventory_item_id && !readOnly && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <select aria-label="Ligar a um item do estoque" defaultValue="" onChange={(e) => { const it = items.find((x) => x.id === e.target.value); if (it) set(l.key, { inventory_item_id: it.id, name: it.name, sku: it.sku, unit: it.unit, on_hand: Number(it.on_hand) }); }}
                      className="h-11 rounded-lg border border-linha bg-white px-3 text-sm">
                      <option value="" disabled>Ligar a qual item do estoque?</option>
                      {items.map((it) => <option key={it.id} value={it.id}>{it.name}{it.sku ? ` (${it.sku})` : ""}</option>)}
                    </select>
                    {admin && <Btn variant="secondary" onClick={() => createItemFor(l)}><Plus className="size-4" aria-hidden /> Criar item novo</Btn>}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <label className="flex flex-col text-xs font-bold text-tinta-soft">{head.kind === "INVENTARIO" ? "Contado" : "Quantidade"}{l.nf_unit ? ` (${l.nf_unit})` : ` (${l.unit})`}
                    <span className="mt-1 flex items-center">
                      {!readOnly && <button onClick={() => set(l.key, { quantity: String(Math.max(0, (Number(l.quantity.replace(",", ".")) || 0) - 1)) })} aria-label="Menos" className="grid size-10 place-items-center rounded-l-lg border border-linha"><Minus className="size-4" /></button>}
                      <input value={l.quantity} readOnly={readOnly} inputMode="decimal" onChange={(e) => set(l.key, { quantity: e.target.value })} aria-label="Quantidade"
                        className={cn("num h-10 w-20 border-y border-linha text-center text-base font-bold text-tinta", readOnly && "rounded-lg border")} />
                      {!readOnly && <button onClick={() => set(l.key, { quantity: String((Number(l.quantity.replace(",", ".")) || 0) + 1) })} aria-label="Mais" className="grid size-10 place-items-center rounded-r-lg border border-linha"><Plus className="size-4" /></button>}
                    </span>
                  </label>
                  {l.nf_unit && !readOnly && (
                    <label className="flex flex-col text-xs font-bold text-tinta-soft">1 {l.nf_unit} = quantos {l.unit}?
                      <input value={l.factor} inputMode="decimal" onChange={(e) => set(l.key, { factor: e.target.value })} className="num mt-1 h-10 w-24 rounded-lg border border-linha px-2 text-base font-bold text-tinta" />
                    </label>
                  )}
                  {head.kind === "ENTRADA" && (
                    <label className="flex flex-col text-xs font-bold text-tinta-soft">Custo unitário (R$)
                      <input value={l.unit_cost} readOnly={readOnly} inputMode="decimal" onChange={(e) => set(l.key, { unit_cost: e.target.value })} className="num mt-1 h-10 w-28 rounded-lg border border-linha px-2 text-base font-bold text-tinta" />
                    </label>
                  )}
                  {head.kind === "INVENTARIO" && l.on_hand != null && (
                    <span className={cn("num ml-auto text-sm font-bold", diff(l) < 0 ? "text-erro" : diff(l) > 0 ? "text-ok" : "text-tinta-soft")}>
                      {diff(l) === 0 ? "Bate com o sistema" : `${diff(l) > 0 ? "Sobra" : "Falta"} ${fmtQty(Math.abs(diff(l)))} ${l.unit}`}
                    </span>
                  )}
                  {head.kind === "ENTRADA" && <span className="num ml-auto text-sm font-bold">{brl(effective(l).qty * effective(l).cost)}</span>}
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>{head.kind === "ENTRADA" ? "Leia o XML da nota, leia os códigos das peças ou escolha os itens acima." : "Leia os códigos das peças ou escolha os itens acima."}</Empty>}
      </div>

      {head.kind === "ENTRADA" && lines.length > 0 && (
        <Panel className="mt-4" title="Valores">
          <dl className="num grid gap-1 text-[0.95rem]">
            <div className="flex justify-between"><dt>Total dos itens (custo)</dt><dd className="font-bold">{brl(Math.round(total))}</dd></div>
            {head.invoice_total && <div className="flex justify-between"><dt>Total da nota</dt><dd className="font-bold">R$ {head.invoice_total}</dd></div>}
          </dl>
          {head.reason === "COMPRA" && (
            <div className="mt-3">
              <p className="text-sm font-bold">Parcelas (contas a pagar){!admin && " — lançadas só quando o dono confirmar"}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {installments.map((i, n) => (
                  <li key={n} className="flex flex-wrap items-center gap-2">
                    <span className="w-8 text-sm font-bold">{n + 1}ª</span>
                    <input type="date" value={i.due_date} readOnly={readOnly} onChange={(e) => setInstallments((s) => s.map((x, k) => k === n ? { ...x, due_date: e.target.value } : x))} aria-label="Vencimento" className="h-10 rounded-lg border border-linha px-2" />
                    <input value={i.amount} readOnly={readOnly} inputMode="decimal" onChange={(e) => setInstallments((s) => s.map((x, k) => k === n ? { ...x, amount: e.target.value } : x))} aria-label="Valor" className="num h-10 w-28 rounded-lg border border-linha px-2 font-bold" />
                    {!readOnly && <button onClick={() => setInstallments((s) => s.filter((_, k) => k !== n))} aria-label="Tirar parcela" className="grid size-10 place-items-center rounded-lg text-tinta-soft hover:text-erro"><X className="size-4" /></button>}
                  </li>
                ))}
              </ul>
              {!readOnly && <Btn variant="ghost" className="mt-1" onClick={() => setInstallments((s) => [...s, { due_date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), amount: centsToInput(Math.round(total)) }])}><Plus className="size-4" aria-hidden /> Parcela</Btn>}
            </div>
          )}
        </Panel>
      )}
    </Drawer>
  );
}

function ItemPicker({ items, onPick }: { items: ItemOpt[]; onPick: (i: ItemOpt) => void }) {
  const [q, setQ] = useState("");
  const found = useMemo(() => q.trim().length < 2 ? [] : items.filter((i) => `${i.name} ${i.sku}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8), [items, q]);
  return (
    <div className="relative">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ou procure pelo nome do item" aria-label="Procurar item"
        className="h-11 w-full rounded-lg border border-linha bg-white px-3 focus:border-elefante-600 focus:outline-none" />
      {found.length > 0 && (
        <ul className="absolute inset-x-0 top-12 z-20 max-h-72 overflow-y-auto rounded-lg border border-linha bg-white p-1 shadow-lg">
          {found.map((i) => (
            <li key={i.id}><button onClick={() => { onPick(i); setQ(""); }} className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left hover:bg-nevoa">
              <span className="min-w-0 truncate font-semibold">{i.name}</span><span className="num shrink-0 text-sm text-tinta-soft">{fmtQty(i.on_hand)} {i.unit}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

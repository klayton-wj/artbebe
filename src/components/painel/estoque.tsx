"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Download, MessageCircle, Plus, Printer, Tag } from "lucide-react";
import { Alert, CheckField, SelectField, TextField } from "@/components/ui/field";
import { Badge, Drawer, centsToInput, inputToCents } from "./ui";
import { Ficha } from "./gestao";
import { BulkBar, Btn, DataTable, Empty, HelpTip, Kpi, PageHeader, Panel, SearchBox, Segmented, Tabs, downloadCsv, fmtDate, fmtQty, type Column } from "@/components/erp/kit";
import { Barcode, QrCode } from "@/components/erp/codes";
import { ScanField, lookupCode, scanFeedback } from "@/components/erp/scanner";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { imageUrl } from "@/lib/catalog";
import { SITE_URL } from "@/lib/site-url";
import { brl, cn } from "@/lib/utils";

export type Position = {
  id: string; sku: string | null; name: string; kind: string; unit: string; on_hand: number; min_stock: number; unit_cost_cents: number;
  track_stock: boolean; active: boolean; location: string | null; variant_id: string | null; barcode: string | null; variant_sku: string | null;
  reference: string | null; product_name: string | null; product_id: string | null; image: string | null; supplier_id: string | null; supplier_name: string | null;
  value_cents: number; below_min: boolean; out_30d: number; coverage_days: number | null; last_movement_at: string | null;
};
export const KIND: Record<string, string> = { PECA_BASE: "Produto acabado", MATERIA_PRIMA: "Matéria-prima", EMBALAGEM: "Embalagem" };
export const REASON: Record<string, string> = {
  VENDA: "Venda no site", MARKETPLACE: "Venda marketplace", CANCELAMENTO: "Pedido cancelado", PRODUCAO: "Produção", COMPRA: "Compra",
  AJUSTE: "Ajuste", PERDA: "Perda / defeito", CONSUMO: "Consumo interno", AMOSTRA: "Amostra / brinde", DEVOLUCAO_FORNECEDOR: "Devolução ao fornecedor",
  DEVOLUCAO_CLIENTE: "Devolução de cliente", INVENTARIO: "Inventário",
};

type Nav = { params: URLSearchParams; setParams: (p: Record<string, string | null>) => void; go: (s: string, p?: Record<string, string>) => void };

export function Estoque({ params, setParams, go }: Nav) {
  const { profile } = useAuth();
  const admin = profile?.role === "ADMIN";
  const tab = (params.get("aba") as "posicao" | "etiquetas" | "fornecedores" | "ficha") || "posicao";
  const [rows, setRows] = useState<Position[] | null>(null);
  const load = useCallback(() => getSupabase().from("v_stock_position").select("*").eq("active", true).order("name").then(({ data }) => setRows((data as Position[]) ?? [])), []);
  useEffect(() => { load(); }, [load]);
  const openItem = params.get("item");
  const label = params.get("etiqueta");
  useEffect(() => { if (label) setParams({ aba: "etiquetas" }); }, [label, setParams]);

  return (
    <div>
      <PageHeader title="Estoque" description="Saldo de cada produto e material, quanto vale, quanto sai por mês e para quantos dias ainda dá."
        actions={<>
          <Btn variant="secondary" onClick={() => go("compras", { novo: "SAIDA" })}><ArrowUpFromLine className="size-4" aria-hidden /> Saída</Btn>
          <Btn onClick={() => go("compras", { novo: "ENTRADA" })}><ArrowDownToLine className="size-4" aria-hidden /> Entrada</Btn>
        </>}>
        <Tabs value={tab} onChange={(v) => setParams({ aba: v === "posicao" ? null : v, etiqueta: null })}
          items={[{ id: "posicao", label: "Posição de estoque" }, { id: "etiquetas", label: "Etiquetas e códigos" }, { id: "fornecedores", label: "Fornecedores" }, { id: "ficha", label: "Ficha técnica" }]} />
      </PageHeader>
      {tab === "posicao" && <Posicao rows={rows} admin={admin} filter={params.get("filtro")} onOpen={(id) => setParams({ item: id })} />}
      {tab === "etiquetas" && <Etiquetas rows={rows ?? []} preselect={label} admin={admin} onChanged={load} />}
      {tab === "fornecedores" && <Fornecedores admin={admin} />}
      {tab === "ficha" && <Ficha />}
      {openItem && rows && <ItemDrawer id={openItem} row={rows.find((r) => r.id === openItem)} admin={admin} onClose={() => setParams({ item: null })}
        onChanged={load} go={go} />}
    </div>
  );
}

function Posicao({ rows, admin, filter, onOpen }: { rows: Position[] | null; admin: boolean; filter: string | null; onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [only, setOnly] = useState<"todos" | "controlados" | "baixo" | "parados">(filter === "baixo" ? "baixo" : "todos");
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => (rows ?? []).filter((r) =>
    (!q || `${r.name} ${r.sku} ${r.barcode} ${r.reference} ${r.location}`.toLowerCase().includes(q.toLowerCase())) && (!kind || r.kind === kind) &&
    (only === "todos" || (only === "controlados" && r.track_stock) || (only === "baixo" && r.below_min) ||
     (only === "parados" && r.on_hand > 0 && (!r.last_movement_at || Date.now() - new Date(r.last_movement_at).getTime() > 60 * 864e5)))), [rows, q, kind, only]);
  if (!rows) return <p className="text-tinta-soft">Carregando estoque...</p>;
  const value = rows.reduce((s, r) => s + Number(r.value_cents), 0);
  const low = rows.filter((r) => r.below_min).length;
  const controlled = rows.filter((r) => r.track_stock).length;
  const cols: Column<Position>[] = [
    { key: "name", label: "Item", sort: (r) => r.name, render: (r) => (
      <span className="flex items-center gap-3">
        {r.image ? <img src={imageUrl(r.image) ?? ""} alt="" className="size-9 shrink-0 rounded-md object-cover" loading="lazy" /> : <span className="size-9 shrink-0 rounded-md bg-nevoa" />}
        <span className="min-w-0"><strong className="block max-w-[22rem] truncate">{r.name}</strong>
          <span className="text-xs text-tinta-soft">{KIND[r.kind]}{r.reference ? ` · Ref. ${r.reference}` : ""}</span></span>
      </span>) },
    { key: "sku", label: "SKU / código", sort: (r) => r.sku, render: (r) => <span className="text-xs"><span className="block font-bold">{r.variant_sku ?? r.sku}</span><span className="text-tinta-soft">{r.barcode}</span></span> },
    { key: "loc", label: "Local", render: (r) => r.location ?? <span className="text-tinta-soft">—</span>, hideOnMobile: true },
    { key: "qty", label: "Saldo", align: "right", sort: (r) => Number(r.on_hand), render: (r) => r.track_stock
      ? <strong className={cn(r.below_min && "text-erro")}>{fmtQty(r.on_hand)} <span className="font-normal text-tinta-soft">{r.unit}</span></strong>
      : <span title="Feito sob encomenda" className="text-tinta-soft">{fmtQty(r.on_hand)} · encomenda</span> },
    { key: "min", label: "Mínimo", align: "right", sort: (r) => Number(r.min_stock), render: (r) => r.track_stock ? fmtQty(r.min_stock) : "—" },
    ...(admin ? [
      { key: "cost", label: "Custo médio", align: "right" as const, sort: (r: Position) => r.unit_cost_cents, render: (r: Position) => brl(r.unit_cost_cents) },
      { key: "value", label: "Valor", align: "right" as const, sort: (r: Position) => Number(r.value_cents), render: (r: Position) => brl(Number(r.value_cents)) },
    ] : []),
    { key: "out", label: "Saiu (30 dias)", align: "right", sort: (r) => Number(r.out_30d), render: (r) => fmtQty(r.out_30d) },
    { key: "cov", label: <span className="inline-flex items-center">Dá para<HelpTip text="Quantos dias o saldo atual aguenta no ritmo de saída dos últimos 30 dias. Abaixo de 15 dias, é hora de produzir ou comprar." /></span>,
      align: "right", sort: (r) => r.coverage_days ?? 9999,
      render: (r) => r.coverage_days == null ? "—" : <span className={cn(r.coverage_days < 15 && "font-bold text-erro")}>{r.coverage_days} dias</span> },
  ];
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Itens cadastrados" value={rows.length} hint={`${controlled} com saldo controlado`} />
        {admin && <Kpi label="Valor em estoque" value={brl(value)} help="Soma de saldo × custo médio de cada item. É o dinheiro parado em mercadoria." />}
        <Kpi label="Abaixo do mínimo" value={low} tone={low ? "danger" : undefined} help="Itens com saldo igual ou menor que o mínimo que você definiu. Hora de produzir ou comprar." />
        <Kpi label="Sem movimento há 60 dias" value={rows.filter((r) => r.on_hand > 0 && (!r.last_movement_at || Date.now() - new Date(r.last_movement_at).getTime() > 60 * 864e5)).length}
          help="Mercadoria parada: não vendeu nem foi usada em 2 meses. Pense em promoção ou kit." />
      </div>
      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchBox value={q} onChange={setQ} placeholder="Buscar por nome, SKU, código, referência ou local" className="lg:max-w-md lg:flex-1" />
        <Segmented label="Filtro" value={only} onChange={setOnly} items={[["todos", "Todos"], ["controlados", "Controlados"], ["baixo", "Abaixo do mínimo"], ["parados", "Parados"]]} />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo" className="h-10 rounded-lg border border-linha bg-white px-3 text-sm font-bold">
          <option value="">Todos os tipos</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="flex gap-2 lg:ml-auto">
          <Btn variant="secondary" onClick={() => downloadCsv("estoque-artbebe.csv", [["Item", "Tipo", "SKU", "Código", "Local", "Saldo", "Unidade", "Mínimo", ...(admin ? ["Custo médio", "Valor"] : []), "Saída 30 dias"],
            ...list.map((r) => [r.name, KIND[r.kind], r.variant_sku ?? r.sku, r.barcode, r.location, fmtQty(r.on_hand), r.unit, fmtQty(r.min_stock),
              ...(admin ? [(r.unit_cost_cents / 100).toFixed(2).replace(".", ","), (Number(r.value_cents) / 100).toFixed(2).replace(".", ",")] : []), fmtQty(r.out_30d)])])}>
            <Download className="size-4" aria-hidden /> Planilha
          </Btn>
          {admin && <Btn onClick={() => setCreating(true)}><Plus className="size-4" aria-hidden /> Novo item</Btn>}
        </div>
      </div>
      <DataTable rows={list} columns={cols} rowKey={(r) => r.id} onRowClick={(r) => onOpen(r.id)} initialSort={{ key: "name", dir: "asc" }}
        empty="Nada com esse filtro."
        mobile={(r) => (
          <div className="flex items-center gap-3">
            {r.image ? <img src={imageUrl(r.image) ?? ""} alt="" className="size-12 shrink-0 rounded-md object-cover" loading="lazy" /> : <span className="size-12 shrink-0 rounded-md bg-nevoa" />}
            <div className="min-w-0 flex-1"><strong className="block truncate">{r.name}</strong>
              <span className="text-xs text-tinta-soft">{r.variant_sku ?? r.sku}{r.location ? ` · ${r.location}` : ""}</span></div>
            <div className="num text-right"><strong className={cn("block text-lg", r.below_min && "text-erro")}>{fmtQty(r.on_hand)}</strong>
              <span className="text-xs text-tinta-soft">{r.track_stock ? r.unit : "encomenda"}</span></div>
          </div>)} />
      {creating && <ItemDrawer id="novo" admin={admin} onClose={() => setCreating(false)} onChanged={() => { setCreating(false); location.reload(); }} go={() => {}} />}
    </>
  );
}

type Mov = { id: number; delta: number; reason: string; note: string | null; created_at: string; created_by_name: string | null; order_number: string | null; document_kind: string | null; document_number: number | null };

function ItemDrawer({ id, row, admin, onClose, onChanged, go }: { id: string; row?: Position; admin: boolean; onClose: () => void; onChanged: () => void; go: Nav["go"] }) {
  const isNew = id === "novo";
  const [f, setF] = useState({ name: row?.name ?? "", sku: row?.sku ?? "", kind: row?.kind ?? "MATERIA_PRIMA", unit: row?.unit ?? "un", min_stock: String(row?.min_stock ?? 0),
    location: row?.location ?? "", track_stock: row?.track_stock ?? true, unit_cost: centsToInput(row?.unit_cost_cents ?? 0), supplier_id: row?.supplier_id ?? "" });
  const [movs, setMovs] = useState<Mov[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const db = getSupabase();
  useEffect(() => {
    db.from("suppliers").select("id, name").eq("active", true).order("name").then(({ data }) => setSuppliers((data as typeof suppliers) ?? []));
    if (!isNew) db.from("v_stock_movements").select("*").eq("inventory_item_id", id).order("created_at", { ascending: false }).limit(100).then(({ data }) => setMovs((data as Mov[]) ?? []));
  }, [db, id, isNew]);
  async function save() {
    if (f.name.trim().length < 2) return setMsg({ tone: "error", text: "Dê um nome para o item." });
    setBusy(true); setMsg(null);
    const row2 = { name: f.name.trim(), sku: f.sku.trim().toUpperCase() || null, kind: f.kind, unit: f.unit, min_stock: Number(f.min_stock.replace(",", ".")) || 0,
      location: f.location.trim() || null, track_stock: f.track_stock, supplier_id: f.supplier_id || null, ...(isNew ? { unit_cost_cents: inputToCents(f.unit_cost) ?? 0 } : {}) };
    const { error } = isNew ? await db.from("inventory_items").insert(row2) : await db.from("inventory_items").update(row2).eq("id", id);
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: friendlyError(error) });
    setMsg({ tone: "ok", text: "Salvo." }); onChanged();
  }
  // Kardex: saldo depois de cada movimento (do mais novo para o mais antigo)
  let running = Number(row?.on_hand ?? 0);
  const kardex = movs.map((m) => { const after = running; running -= Number(m.delta); return { ...m, after }; });
  return (
    <Drawer open onClose={onClose} title={isNew ? "Novo item de estoque" : row?.name ?? "Item"}
      footer={admin ? <><Btn variant="secondary" onClick={onClose}>Fechar</Btn><Btn onClick={save} loading={busy}>Salvar</Btn></> : undefined}>
      {!isNew && row && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Saldo" value={`${fmtQty(row.on_hand)} ${row.unit}`} tone={row.below_min ? "danger" : undefined} />
          {admin && <Kpi label="Custo médio" value={brl(row.unit_cost_cents)} />}
          <Kpi label="Saiu em 30 dias" value={fmtQty(row.out_30d)} />
          <Kpi label="Dá para" value={row.coverage_days == null ? "—" : `${row.coverage_days} dias`} />
        </div>
      )}
      {!isNew && (
        <div className="mb-5 flex flex-wrap gap-2">
          <Btn onClick={() => go("compras", { novo: "ENTRADA", item: id })}><ArrowDownToLine className="size-4" aria-hidden /> Dar entrada</Btn>
          <Btn variant="secondary" onClick={() => go("compras", { novo: "SAIDA", item: id })}><ArrowUpFromLine className="size-4" aria-hidden /> Dar saída</Btn>
          <Btn variant="secondary" onClick={() => go("estoque", { aba: "etiquetas", etiqueta: id })}><Tag className="size-4" aria-hidden /> Etiqueta</Btn>
        </div>
      )}
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <fieldset disabled={!admin} className="grid gap-4 sm:grid-cols-2">
        <TextField label="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="sm:col-span-2" />
        <TextField label="SKU interno" optional value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} hint={row?.variant_id ? "O código de barras é o da variação do produto" : "O código de barras é gerado sozinho"} />
        <SelectField label="Tipo" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectField>
        <SelectField label="Unidade" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{["un", "m", "cm", "kg", "g", "par", "rolo", "cx", "pct", "cone"].map((u) => <option key={u}>{u}</option>)}</SelectField>
        <TextField label="Estoque mínimo" inputMode="decimal" value={f.min_stock} onChange={(e) => setF({ ...f, min_stock: e.target.value })} hint="Abaixo disso o sistema avisa" />
        <TextField label="Local (prateleira, caixa)" optional value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Ex.: A3, prateleira 2" />
        <SelectField label="Fornecedor principal" value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}>
          <option value="">Nenhum</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SelectField>
        {isNew && <TextField label="Custo por unidade (R$)" inputMode="decimal" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} hint="Depois, as entradas de compra recalculam o custo médio" />}
        <div className="sm:col-span-2 rounded-lg bg-nevoa p-3">
          <CheckField label="Controlar saldo deste item" checked={f.track_stock} onChange={(e) => setF({ ...f, track_stock: e.target.checked })} />
          <p className="mt-1 text-sm text-tinta-soft">
            {row?.variant_id ? "Ligado: a loja só vende o que tem em estoque (pronta entrega) e mostra “esgotado” no zero. Desligado: vende sob encomenda, sem limite." : "Ligado: o sistema acompanha o saldo e avisa quando ficar abaixo do mínimo."}
          </p>
        </div>
      </fieldset>
      {!isNew && (
        <>
          <h3 className="mb-2 mt-8 text-[1rem]">Movimentações (kardex)</h3>
          {kardex.length ? (
            <div className="overflow-x-auto rounded-lg border border-linha">
              <table className="num w-full text-left text-sm">
                <thead className="bg-[#f8fafc] text-xs font-extrabold text-tinta-soft"><tr>
                  <th className="px-3 py-2">Data</th><th className="px-3 py-2">Motivo</th><th className="px-3 py-2">Documento</th><th className="px-3 py-2 text-right">Qtd.</th><th className="px-3 py-2 text-right">Saldo</th>
                </tr></thead>
                <tbody>{kardex.map((m) => (
                  <tr key={m.id} className="border-t border-linha">
                    <td className="whitespace-nowrap px-3 py-2">{fmtDate(m.created_at, true)}</td>
                    <td className="px-3 py-2">{REASON[m.reason] ?? m.reason}<span className="block text-xs text-tinta-soft">{m.created_by_name ?? "Sistema"}</span></td>
                    <td className="px-3 py-2 text-xs">{m.order_number ? `Pedido #${m.order_number}` : m.note ?? "—"}</td>
                    <td className={cn("px-3 py-2 text-right font-bold", m.delta < 0 ? "text-erro" : "text-ok")}>{m.delta > 0 ? "+" : ""}{fmtQty(m.delta)}</td>
                    <td className="px-3 py-2 text-right">{fmtQty(m.after)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          ) : <Empty>Sem movimentações ainda.</Empty>}
        </>
      )}
    </Drawer>
  );
}

// ------------------------------------------------------------------ Etiquetas
type LabelFormat = "a4" | "termica" | "termica-dupla";
function Etiquetas({ rows, preselect, admin, onChanged }: { rows: Position[]; preselect: string | null; admin: boolean; onChanged: () => void }) {
  const [qty, setQty] = useState<Record<string, number>>(() => (preselect ? { [preselect]: 1 } : {}));
  const [q, setQ] = useState("");
  const [format, setFormat] = useState<LabelFormat>("a4");
  const [show, setShow] = useState({ price: true, qr: true, ref: true });
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [ean, setEan] = useState<{ id: string; variant_id: string; value: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (preselect) setQty((s) => ({ ...s, [preselect]: s[preselect] || 1 })); }, [preselect]);
  useEffect(() => {
    getSupabase().from("product_variants").select("id, retail_price_cents, products(slug)").then(({ data }) =>
      setPrices(Object.fromEntries(((data as { id: string; retail_price_cents: number }[]) ?? []).map((v) => [v.id, v.retail_price_cents]))));
  }, []);
  const [slugs, setSlugs] = useState<Record<string, string>>({});
  useEffect(() => {
    getSupabase().from("product_variants").select("id, products(slug)").then(({ data }) =>
      setSlugs(Object.fromEntries(((data as unknown as { id: string; products: { slug: string } | null }[]) ?? []).map((v) => [v.id, v.products?.slug ?? ""]))));
  }, []);
  const list = rows.filter((r) => !q || `${r.name} ${r.sku} ${r.barcode}`.toLowerCase().includes(q.toLowerCase()));
  const labels = rows.flatMap((r) => Array.from({ length: qty[r.id] ?? 0 }, (_, i) => ({ r, i })));
  const addByCode = async (code: string) => {
    setErr(null);
    try {
      const hit = await lookupCode(code); scanFeedback(!!hit);
      if (hit?.inventory_item_id) setQty((s) => ({ ...s, [hit.inventory_item_id!]: (s[hit.inventory_item_id!] ?? 0) + 1 }));
      else setErr(`Código ${code} não encontrado.`);
    } catch (e) { setErr((e as Error).message); }
  };
  async function saveEan() {
    if (!ean) return;
    const v = ean.value.replace(/\D/g, "");
    const { error } = await getSupabase().from("product_variants").update(v ? { barcode: v, barcode_kind: "GS1" } : { barcode: null }).eq("id", ean.variant_id);
    if (error) return setErr(friendlyError(error));
    setEan(null); onChanged();
  }
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] print:block">
        <div className="flex flex-col gap-3 print:hidden">
          <Panel title="Escolha o que imprimir" description="Leia o código para somar uma etiqueta, ou ajuste a quantidade.">
            <ScanField onCode={addByCode} autoFocus={false} placeholder="Leia ou digite o código para adicionar" />
            {err && <p className="mt-2 text-sm font-semibold text-erro">{err}</p>}
            <SearchBox value={q} onChange={setQ} placeholder="Buscar item" className="mt-3" />
            <ul className="mt-2 max-h-[28rem] divide-y divide-linha overflow-y-auto">
              {list.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{r.name}</strong>
                    <span className="text-xs text-tinta-soft">{r.barcode}{r.variant_id && <> · {r.barcode?.startsWith("2") ? "código interno" : "EAN GS1"}{admin && <button onClick={() => setEan({ id: r.id, variant_id: r.variant_id!, value: r.barcode?.startsWith("2") ? "" : r.barcode ?? "" })} className="ml-1 font-bold text-elefante-600 underline">trocar por EAN</button>}</>}</span></span>
                  <input type="number" min={0} max={500} inputMode="numeric" aria-label={`Quantidade de etiquetas de ${r.name}`} value={qty[r.id] ?? 0}
                    onChange={(e) => setQty({ ...qty, [r.id]: Math.max(0, Math.min(500, Number(e.target.value) || 0)) })}
                    className="h-10 w-16 rounded-lg border border-linha text-center font-bold" />
                </li>))}
            </ul>
          </Panel>
          <Panel title="Modelo">
            <Segmented label="Formato" value={format} onChange={setFormat} items={[["a4", "Folha A4 (3 × 8)"], ["termica", "Térmica 50 × 30 mm"], ["termica-dupla", "Térmica 2 colunas"]]} />
            <div className="mt-3 flex flex-wrap gap-x-5">
              <CheckField label="Preço de varejo" checked={show.price} onChange={(e) => setShow({ ...show, price: e.target.checked })} />
              <CheckField label="QR Code" checked={show.qr} onChange={(e) => setShow({ ...show, qr: e.target.checked })} />
              <CheckField label="Referência" checked={show.ref} onChange={(e) => setShow({ ...show, ref: e.target.checked })} />
            </div>
            <p className="mt-2 text-sm text-tinta-soft">O QR abre a página do produto na loja e também é lido pelo sistema na entrada e saída.</p>
            <Btn className="mt-3 w-full" disabled={!labels.length} onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Imprimir {labels.length} etiqueta(s)</Btn>
          </Panel>
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-sm font-bold text-tinta-soft print:hidden">Prévia</p>
          {labels.length ? (
            <div className={cn("labels", `labels-${format}`)}>
              {labels.map(({ r, i }) => {
                const price = r.variant_id ? prices[r.variant_id] : null;
                const slug = r.variant_id ? slugs[r.variant_id] : null;
                const url = slug ? `${SITE_URL}/produto/${slug}/?v=${r.barcode}` : r.barcode ?? r.sku ?? r.id;
                return (
                  <div key={`${r.id}-${i}`} className="label">
                    <div className="label-top">
                      <div className="min-w-0">
                        <p className="label-brand">Art Bebê</p>
                        <p className="label-name">{r.product_name ?? r.name}</p>
                        <p className="label-meta">{[r.name.includes("—") ? r.name.split("—").pop()?.trim() : null, show.ref && r.reference ? `Ref. ${r.reference}` : null].filter(Boolean).join(" · ")}</p>
                        {show.price && price ? <p className="label-price">{brl(price)}</p> : null}
                      </div>
                      {show.qr && <QrCode value={url} size={44} className="label-qr" />}
                    </div>
                    {r.barcode && <Barcode value={r.barcode} height={30} className="label-bar" />}
                  </div>
                );
              })}
            </div>
          ) : <Empty>Escolha itens à esquerda para ver as etiquetas.</Empty>}
        </div>
      </div>
      {ean && (
        <Drawer open onClose={() => setEan(null)} title="EAN oficial (GS1)" footer={<><Btn variant="secondary" onClick={() => setEan(null)}>Cancelar</Btn><Btn onClick={saveEan}>Salvar</Btn></>}>
          <p className="mb-4">Quando a Art Bebê tiver o cadastro na GS1 Brasil, cole aqui o EAN de 13 dígitos desta variação. Ele passa a sair nas etiquetas e é aceito pelos marketplaces. Deixe vazio para voltar ao código interno.</p>
          <TextField label="EAN-13" inputMode="numeric" maxLength={14} value={ean.value} onChange={(e) => setEan({ ...ean, value: e.target.value })} />
          {err && <div className="mt-3"><Alert tone="error">{err}</Alert></div>}
        </Drawer>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Fornecedores
type Supplier = { id: string; cnpj: string | null; name: string; trade_name: string | null; phone: string | null; email: string | null; contact: string | null; city: string | null; notes: string | null; active: boolean };
function Fornecedores({ admin }: { admin: boolean }) {
  const [rows, setRows] = useState<Supplier[]>([]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Partial<Supplier> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState<Record<string, { docs: number; total: number; last: string | null }>>({});
  const db = getSupabase();
  const load = useCallback(() => {
    db.from("suppliers").select("*").order("name").then(({ data }) => setRows((data as Supplier[]) ?? []));
    db.from("stock_documents").select("supplier_id, invoice_total_cents, created_at").eq("status", "CONFIRMADO").not("supplier_id", "is", null).then(({ data }) => {
      const s: typeof stats = {};
      ((data as { supplier_id: string; invoice_total_cents: number | null; created_at: string }[]) ?? []).forEach((d) => {
        const x = s[d.supplier_id] ?? { docs: 0, total: 0, last: null }; x.docs++; x.total += d.invoice_total_cents ?? 0;
        if (!x.last || d.created_at > x.last) x.last = d.created_at; s[d.supplier_id] = x;
      });
      setStats(s);
    });
  }, [db]);
  useEffect(() => { load(); }, [load]);
  async function save() {
    if (!edit?.name) return setErr("Informe o nome.");
    const row = { name: edit.name, trade_name: edit.trade_name || null, cnpj: edit.cnpj ? edit.cnpj.replace(/[^0-9A-Za-z]/g, "").toUpperCase() : null, phone: edit.phone || null,
      email: edit.email || null, contact: edit.contact || null, city: edit.city || null, notes: edit.notes || null, active: edit.active ?? true };
    const { error } = edit.id ? await db.from("suppliers").update(row).eq("id", edit.id) : await db.from("suppliers").insert(row);
    if (error) return setErr(friendlyError(error));
    setEdit(null); load();
  }
  const list = rows.filter((r) => !q || `${r.name} ${r.trade_name} ${r.cnpj} ${r.city}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Buscar fornecedor" className="min-w-0 flex-1 sm:max-w-md" />
        {admin && <Btn onClick={() => setEdit({ active: true })}><Plus className="size-4" aria-hidden /> Novo fornecedor</Btn>}
      </div>
      <DataTable rows={list} rowKey={(r) => r.id} onRowClick={admin ? (r) => setEdit(r) : undefined}
        empty="Nenhum fornecedor ainda. Eles também são criados sozinhos quando você importa o XML de uma nota de compra."
        columns={[
          { key: "n", label: "Fornecedor", sort: (r) => r.name, render: (r) => <span><strong>{r.trade_name || r.name}</strong>{r.trade_name && <span className="block text-xs text-tinta-soft">{r.name}</span>}</span> },
          { key: "c", label: "CNPJ", render: (r) => r.cnpj ?? "—" },
          { key: "city", label: "Cidade", render: (r) => r.city ?? "—" },
          { key: "docs", label: "Compras", align: "right", sort: (r) => stats[r.id]?.total ?? 0, render: (r) => stats[r.id] ? <span>{brl(stats[r.id].total)}<span className="block text-xs text-tinta-soft">{stats[r.id].docs} nota(s)</span></span> : "—" },
          { key: "last", label: "Última compra", render: (r) => fmtDate(stats[r.id]?.last) },
          { key: "wa", label: "", render: (r) => r.phone ? <a onClick={(e) => e.stopPropagation()} href={`https://wa.me/55${r.phone.replace(/\D/g, "").replace(/^55/, "")}`} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[#1f9d55] px-3 text-xs font-bold text-white"><MessageCircle className="size-3.5" aria-hidden /> WhatsApp</a> : null },
        ]}
        mobile={(r) => <div><strong>{r.trade_name || r.name}</strong><span className="block text-xs text-tinta-soft">{r.cnpj ?? "sem CNPJ"}{r.city ? ` · ${r.city}` : ""}{stats[r.id] ? ` · ${brl(stats[r.id].total)} em compras` : ""}</span></div>} />
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Fornecedor" : "Novo fornecedor"} footer={<><Btn variant="secondary" onClick={() => setEdit(null)}>Cancelar</Btn><Btn onClick={save}>Salvar</Btn></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Razão social" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="sm:col-span-2" />
            <TextField label="Nome fantasia" optional value={edit.trade_name ?? ""} onChange={(e) => setEdit({ ...edit, trade_name: e.target.value })} />
            <TextField label="CNPJ" optional value={edit.cnpj ?? ""} onChange={(e) => setEdit({ ...edit, cnpj: e.target.value })} />
            <TextField label="WhatsApp / telefone" optional inputMode="tel" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
            <TextField label="E-mail" optional type="email" value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            <TextField label="Contato" optional value={edit.contact ?? ""} onChange={(e) => setEdit({ ...edit, contact: e.target.value })} />
            <TextField label="Cidade" optional value={edit.city ?? ""} onChange={(e) => setEdit({ ...edit, city: e.target.value })} />
            <TextField label="Observações" optional value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} className="sm:col-span-2" hint="Prazo de entrega, pedido mínimo, condições..." />
            <CheckField label="Ativo" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
            {err && <div className="sm:col-span-2"><Alert tone="error">{err}</Alert></div>}
          </div>
        )}
      </Drawer>
    </>
  );
}

export function StockBadge({ r }: { r: Pick<Position, "track_stock" | "below_min"> }) {
  return !r.track_stock ? <Badge>Encomenda</Badge> : r.below_min ? <Badge tone="danger">Baixo</Badge> : <Badge tone="ok">OK</Badge>;
}
export { BulkBar };

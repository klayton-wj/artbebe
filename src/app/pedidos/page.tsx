"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, MapPin, MessageCircle, Plus, Printer, RefreshCw, Search, Tag, Truck } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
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
type Order = {
  id: string; number: string; channel: string; status: string; pricing_mode: string; created_at: string; paid_at: string | null; ship_by: string | null;
  estimated_delivery_at: string | null; total_cents: number; shipping_cents: number; shipping_method: string | null; tracking_code: string | null; notes: string | null; internal_notes: string | null;
  customer_snapshot: { name?: string; phone?: string; email?: string; document?: string };
  shipping_address: { cep?: string; street?: string; number?: string; complement?: string; district?: string; city?: string; state?: string } | null;
  order_items: Item[]; production_tasks: Task[]; shipments: Shipment[];
};

const TABS = [
  { id: "enviar", label: "Para enviar", statuses: ["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"] },
  { id: "pagamento", label: "Aguardando pagamento", statuses: ["AGUARDANDO_PAGAMENTO"] },
  { id: "enviados", label: "Enviados", statuses: ["ENVIADO", "ENTREGUE"] },
  { id: "cancelados", label: "Cancelados", statuses: ["CANCELADO"] },
] as const;

const STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "pink" }> = {
  AGUARDANDO_PAGAMENTO: { label: "Aguardando pagamento", tone: "warn" }, PAGO: { label: "Pago — separar", tone: "info" },
  EM_PRODUCAO: { label: "Em produção", tone: "pink" }, PRONTO_ENVIO: { label: "Pronto para envio", tone: "ok" },
  ENVIADO: { label: "Enviado", tone: "neutral" }, ENTREGUE: { label: "Entregue", tone: "ok" }, CANCELADO: { label: "Cancelado", tone: "danger" },
};
const TASK_FLOW = ["AGUARDANDO_DADOS", "NA_FILA_BORDADO", "COSTURA_ACABAMENTO", "PRONTO_ENVIO"];
const TASK_LABEL: Record<string, string> = { AGUARDANDO_DADOS: "Aguardando dados", NA_FILA_BORDADO: "Na fila do bordado", COSTURA_ACABAMENTO: "Costura e acabamento", PRONTO_ENVIO: "Pronto", ENVIADO: "Enviado", CANCELADO: "Cancelado" };

const SELECT = "id, number, channel, status, pricing_mode, created_at, paid_at, ship_by, estimated_delivery_at, total_cents, shipping_cents, shipping_method, tracking_code, notes, internal_notes, customer_snapshot, shipping_address, order_items(id, product_name, variant_name, quantity, unit_price_cents, customization, variant_id), production_tasks(id, status, title, customization, customization_required), shipments(id, carrier, service, tracking_code, label_url, status, created_at)";

const day = (d: Date) => new Date(d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) + "T00:00:00");
function bucket(o: Order): { key: string; label: string; order: number } {
  if (!o.ship_by) return { key: "sem", label: "Sem prazo", order: 5 };
  const due = new Date(o.ship_by); const today = day(new Date()); const d = day(due);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (due.getTime() < Date.now()) return { key: "atrasado", label: "Atrasados", order: 0 };
  if (diff === 0) return { key: "hoje", label: "Postar hoje", order: 1 };
  if (diff === 1) return { key: "amanha", label: "Postar amanhã", order: 2 };
  return { key: "proximos", label: "Próximos dias", order: 3 };
}
const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");

function Central() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("enviar");
  const [orders, setOrders] = useState<Order[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Order | null>(null);
  const [newOrder, setNewOrder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const statuses = TABS.find((t) => t.id === tab)!.statuses;
    const { data, error } = await getSupabase().from("orders").select(SELECT).in("status", statuses as unknown as string[])
      .order("ship_by", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(200);
    setLoading(false);
    if (error) return setError(friendlyError(error));
    setOrders((data as unknown as Order[]) ?? []);
  }, [tab]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const filtered = orders.filter((o) => {
    const s = q.toLowerCase().trim();
    return !s || o.number.toLowerCase().includes(s) || (o.customer_snapshot.name ?? "").toLowerCase().includes(s) ||
      o.order_items.some((i) => JSON.stringify(i.customization ?? {}).toLowerCase().includes(s));
  });
  const groups = useMemo(() => {
    if (tab !== "enviar") return [{ key: "all", label: "", order: 0, items: filtered }];
    const m = new Map<string, { key: string; label: string; order: number; items: Order[] }>();
    for (const o of filtered) { const b = bucket(o); if (!m.has(b.key)) m.set(b.key, { ...b, items: [] }); m.get(b.key)!.items.push(o); }
    return [...m.values()].sort((a, b) => a.order - b.order);
  }, [filtered, tab]);
  const byState = useMemo(() => {
    const m: Record<string, number> = {};
    for (const o of filtered) { const uf = o.shipping_address?.state || "Retirada"; m[uf] = (m[uf] ?? 0) + 1; }
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  return (
    <div className="min-h-dvh bg-nuvem">
      <header className="sticky top-0 z-30 border-b border-tinta/8 bg-white print:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 sm:gap-4 sm:px-5 sm:py-3">
          <Logo size={40} />
          <span className="rounded-full bg-tinta px-3 py-1 text-sm font-extrabold text-white"><span className="sm:hidden">Pedidos</span><span className="hidden sm:inline">Central de Pedidos</span></span>
          <div className="ml-auto flex items-center gap-1 text-sm sm:gap-4">
            {profile?.role === "ADMIN" && <Link href="/painel/" className="inline-flex min-h-11 items-center rounded-full px-3 font-bold text-elefante-600 hover:underline">Painel</Link>}
            <span className="hidden text-tinta-soft sm:inline">{profile?.full_name}</span>
            <button onClick={signOut} className="min-h-11 rounded-full px-3 font-bold text-elefante-600 hover:underline">Sair</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-5 sm:py-8">
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <div className="no-scrollbar -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 text-sm font-bold sm:mx-0 sm:w-auto sm:rounded-full sm:bg-white sm:p-1" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={cn("min-h-11 whitespace-nowrap rounded-full px-4", tab === t.id ? "bg-tinta text-white" : "bg-white text-tinta-soft hover:text-tinta sm:bg-transparent")}>{t.label}</button>
            ))}
          </div>
          <label className="relative w-full sm:ml-auto sm:max-w-xs">
            <Search className="absolute left-3.5 top-3.5 size-5 text-tinta-soft" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pedido, cliente ou nome bordado" aria-label="Buscar pedidos"
              className="h-12 w-full rounded-full border-2 border-tinta/10 bg-white pl-10 pr-4 text-base focus:border-elefante-600 focus:outline-none" />
          </label>
          <Button variant="secondary" onClick={load} loading={loading} aria-label="Atualizar"><RefreshCw className="size-4" aria-hidden /></Button>
          <Button variant="secondary" onClick={() => window.print()} aria-label="Imprimir lista"><Printer className="size-4" aria-hidden /> <span className="hidden sm:inline">Imprimir lista</span></Button>
          {profile?.role !== "PRODUCAO" && <Button onClick={() => setNewOrder(true)}><Plus className="size-4" aria-hidden /> Pedido manual</Button>}
        </div>

        {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}

        {tab === "enviar" && filtered.length > 0 && (
          <p className="mt-6 text-sm text-tinta-soft print:hidden">
            <strong className="text-tinta">{filtered.length} pedido(s) para enviar.</strong> Por destino: {byState.map(([uf, n]) => `${uf} ${n}`).join(" · ")}
          </p>
        )}

        {groups.map((g) => (
          <section key={g.key} className="mt-6">
            {g.label && <h2 className={cn("mb-3 text-xl", g.key === "atrasado" && "text-erro")}>{g.label} <span className="text-tinta-soft">({g.items.length})</span></h2>}
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {g.items.map((o) => (
                <li key={o.id}>
                  <button onClick={() => setOpen(o)} className={cn("flex h-full w-full flex-col gap-2 rounded-2xl bg-white p-4 text-left ring-2 ring-transparent hover:ring-elefante print:break-inside-avoid print:ring-tinta/20",
                    g.key === "atrasado" && "ring-erro/40")}>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-lg">#{o.number}</span>
                      <Badge tone={o.channel === "ATACADO" ? "pink" : "info"}>{CHANNEL_LABEL[o.channel] ?? o.channel}</Badge>
                      <span className="ml-auto"><Badge tone={STATUS[o.status]?.tone}>{STATUS[o.status]?.label}</Badge></span>
                    </div>
                    <p className="font-bold">{o.customer_snapshot.name ?? "Cliente"}</p>
                    <p className="flex items-center gap-1 text-sm text-tinta-soft"><MapPin className="size-4" aria-hidden />{o.shipping_address ? `${o.shipping_address.city}/${o.shipping_address.state}` : "Retirada na fábrica"}</p>
                    <ul className="text-sm">
                      {o.order_items.map((i) => (
                        <li key={i.id}>{i.quantity}x {i.product_name}{i.variant_name ? ` (${i.variant_name})` : ""}
                          {i.customization?.nome && <strong className="ml-1 rounded bg-algodao-100 px-1.5 text-rosa">{i.customization.nome}</strong>}</li>
                      ))}
                    </ul>
                    <p className="mt-auto pt-1 text-sm"><strong>Postar até:</strong> {fmtDate(o.ship_by)}{o.estimated_delivery_at && <> · <strong>Entrega:</strong> {fmtDate(o.estimated_delivery_at)}</>}</p>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!loading && filtered.length === 0 && <p className="mt-10 rounded-2xl bg-white p-8 text-center text-tinta-soft">Nenhum pedido aqui.</p>}
      </main>

      {open && <OrderDrawer order={open} onClose={() => setOpen(null)} onChanged={async () => { await load(); const { data } = await getSupabase().from("orders").select(SELECT).eq("id", open.id).single(); setOpen(data as unknown as Order); }} canCancel={profile?.role !== "PRODUCAO"} />}
      {newOrder && <ManualOrder onClose={() => setNewOrder(false)} onCreated={() => { setNewOrder(false); setTab("enviar"); load(); }} />}
    </div>
  );
}

// ------------------------------------------------------------------ Detalhe
type Quote = { quote_id: string; options: { code: string; name: string; price_cents: number; carrier_cost_cents: number; days: number | null }[] };

function OrderDrawer({ order: o, onClose, onChanged, canCancel }: { order: Order; onClose: () => void; onChanged: () => void; canCancel: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [tracking, setTracking] = useState(o.tracking_code ?? "");
  const [quote, setQuote] = useState<Quote | null>(null);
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
        </div>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-nuvem p-4">
            <p className="text-sm text-tinta-soft">Cliente</p>
            <p className="font-bold">{o.customer_snapshot.name}</p>
            {o.customer_snapshot.email && <p className="text-sm">{o.customer_snapshot.email}</p>}
            {phone && <a href={`https://wa.me/${phone.length <= 11 ? "55" + phone : phone}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-ok hover:underline"><MessageCircle className="size-4" aria-hidden /> {maskPhone(phone.slice(-11))}</a>}
          </div>
          <div className="rounded-2xl bg-nuvem p-4">
            <div className="flex items-center justify-between"><p className="text-sm text-tinta-soft">Entrega</p>
              <button onClick={() => navigator.clipboard.writeText(`${o.customer_snapshot.name}\n${addressText}`)} className="flex items-center gap-1 text-sm font-bold text-elefante-600"><Copy className="size-4" aria-hidden /> Copiar</button></div>
            <p className="whitespace-pre-line">{addressText}</p>
            <p className="mt-1 text-sm text-tinta-soft">{o.shipping_method ?? ""}</p>
          </div>
        </section>

        <section className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-2xl bg-white p-3 ring-1 ring-tinta/10"><p className="text-xs text-tinta-soft">Pago em</p><p className="font-bold">{fmtDate(o.paid_at)}</p></div>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-tinta/10"><p className="text-xs text-tinta-soft">Postar até</p><p className="font-bold">{fmtDate(o.ship_by)}</p></div>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-tinta/10"><p className="text-xs text-tinta-soft">Previsão de entrega</p><p className="font-bold">{fmtDate(o.estimated_delivery_at)}</p></div>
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
          {o.internal_notes && <p className="mt-2 rounded-xl bg-nuvem p-3 text-sm"><strong>Nota interna:</strong> {o.internal_notes}</p>}
        </section>

        {o.production_tasks.length > 0 && (
          <section>
            <h3 className="text-xl">Produção</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {o.production_tasks.map((t) => {
                const idx = TASK_FLOW.indexOf(t.status);
                const next = idx >= 0 && idx < TASK_FLOW.length - 1 ? TASK_FLOW[idx + 1] : null;
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-nuvem p-3">
                    <span className="flex-1 text-sm"><strong>{t.title}</strong><span className="block text-tinta-soft">{TASK_LABEL[t.status]}</span></span>
                    {next && <Button variant="secondary" loading={busy === t.id} onClick={() => run(t.id, () => getSupabase().from("production_tasks").update({ status: next }).eq("id", t.id))}>Mover para: {TASK_LABEL[next]}</Button>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"].includes(o.status) && (
          <section className="rounded-3xl bg-elefante-100 p-5">
            <h3 className="flex items-center gap-2 text-xl"><Truck className="size-5" aria-hidden /> Envio</h3>
            {a?.cep && (
              <div className="mt-3">
                {!quote ? (
                  <Button variant="secondary" onClick={quoteShipping} loading={busy === "quote"}><Tag className="size-4" aria-hidden /> Ver fretes e gerar etiqueta</Button>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {quote.options.map((op) => (
                      <li key={op.code} className="flex items-center gap-3 rounded-2xl bg-white p-3">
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
                <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-nuvem p-3 text-sm">
                  <span className="flex-1">{s.carrier} {s.service} · {s.status}{s.tracking_code && ` · ${s.tracking_code}`}</span>
                  {s.label_url && <a href={s.label_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-bold text-elefante-600"><ExternalLink className="size-4" aria-hidden /> Imprimir</a>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap gap-3 border-t border-tinta/8 pt-4">
          {o.status === "ENVIADO" && <Button variant="secondary" loading={busy === "deliv"} onClick={() => run("deliv", () => getSupabase().rpc("set_order_status", { p_order_id: o.id, p_status: "ENTREGUE" }))}>Marcar como entregue</Button>}
          {canCancel && !["CANCELADO", "ENVIADO", "ENTREGUE"].includes(o.status) && (
            <Button variant="ghost" className="text-erro" onClick={() => confirm("Cancelar o pedido e devolver o estoque?") && run("cancel", () => getSupabase().rpc("set_order_status", { p_order_id: o.id, p_status: "CANCELADO" }))}>Cancelar pedido</Button>
          )}
        </div>
      </div>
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
      p_shipping_cents: inputToCents(shipping) ?? 0, p_paid: paid, p_notes: notes || null,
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
              <li key={i} className="grid gap-2 rounded-2xl bg-nuvem p-3 sm:grid-cols-[1fr_80px_auto] sm:items-end">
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
          <CheckField label="Pagamento já recebido (vai direto para a fila)" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="sm:col-span-2" />
        </section>
      </div>
    </Drawer>
  );
}

export default function PedidosPage() {
  return <RequireAuth roles={["ADMIN", "ATENDIMENTO", "PRODUCAO"]}><Central /></RequireAuth>;
}


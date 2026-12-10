"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BadgePercent, Bell, BookOpen, Boxes, Brain, ExternalLink, Factory, History, Home, Image as ImageIcon, LayoutDashboard, LogOut,
  Menu, Package, PlugZap, Receipt, ScanLine, Search, Settings, ShoppingBag, Star, Store, Truck, UserRound, Users, Wallet, X,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabase } from "@/lib/supabase/client";
import { brl, cn } from "@/lib/utils";
import { ScannerDialog, type CodeHit } from "./scanner";

type Role = "ADMIN" | "ATENDIMENTO" | "PRODUCAO";
export type NavItem = { id: string; label: string; icon: typeof Home; href: string; roles: Role[] };
const A: Role[] = ["ADMIN"]; const ALL: Role[] = ["ADMIN", "ATENDIMENTO", "PRODUCAO"];

export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "", items: [{ id: "visao", label: "Visão geral", icon: LayoutDashboard, href: "/painel/#visao", roles: A }] },
  { title: "Vendas", items: [
    { id: "pedidos", label: "Pedidos", icon: ShoppingBag, href: "/pedidos/", roles: ALL },
    { id: "clientes", label: "Clientes", icon: UserRound, href: "/painel/#clientes", roles: ["ADMIN", "ATENDIMENTO"] },
    { id: "revendedores", label: "Revendedores", icon: Store, href: "/painel/#revendedores", roles: A },
    { id: "cupons", label: "Cupons e promoções", icon: BadgePercent, href: "/painel/#cupons", roles: A },
    { id: "avaliacoes", label: "Avaliações", icon: Star, href: "/painel/#avaliacoes", roles: A },
  ] },
  { title: "Catálogo", items: [
    { id: "produtos", label: "Produtos", icon: Package, href: "/painel/#produtos", roles: A },
    { id: "banners", label: "Banners da loja", icon: ImageIcon, href: "/painel/#banners", roles: A },
    { id: "catalogo", label: "Catálogo de revenda", icon: BookOpen, href: "/painel/#catalogo", roles: A },
  ] },
  { title: "Estoque e produção", items: [
    { id: "estoque", label: "Estoque", icon: Boxes, href: "/painel/#estoque", roles: ["ADMIN", "PRODUCAO"] },
    { id: "compras", label: "Entradas e NF", icon: Truck, href: "/painel/#compras", roles: ["ADMIN", "PRODUCAO"] },
    { id: "producao", label: "Produção", icon: Factory, href: "/painel/#producao", roles: ["ADMIN", "PRODUCAO"] },
  ] },
  { title: "Financeiro", items: [
    { id: "financeiro", label: "Financeiro", icon: Wallet, href: "/painel/#financeiro", roles: A },
    { id: "contas", label: "Contas a pagar e receber", icon: Receipt, href: "/painel/#contas", roles: A },
  ] },
  { title: "Inteligência", items: [{ id: "inteligencia", label: "Análise com IA", icon: Brain, href: "/painel/#inteligencia", roles: A }] },
  { title: "Sistema", items: [
    { id: "avisos", label: "Avisos automáticos", icon: Bell, href: "/painel/#avisos", roles: A },
    { id: "equipe", label: "Equipe e acessos", icon: Users, href: "/painel/#equipe", roles: A },
    { id: "integracoes", label: "Integrações", icon: PlugZap, href: "/painel/#integracoes", roles: A },
    { id: "config", label: "Configurações", icon: Settings, href: "/painel/#config", roles: A },
    { id: "historico", label: "Histórico", icon: History, href: "/painel/#historico", roles: A },
  ] },
];
export const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);
export const canSee = (id: string, role?: string) => !!ALL_NAV.find((n) => n.id === id)?.roles.includes(role as Role);
export const homeFor = (role?: string) => (role === "ADMIN" ? "visao" : role === "PRODUCAO" ? "producao" : "pedidos");

const ROLE_LABEL: Record<string, string> = { ADMIN: "Dono", ATENDIMENTO: "Atendimento", PRODUCAO: "Produção" };

export function ErpShell({ active, children }: { active: string; children: ReactNode }) {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const role = profile?.role;
  const [menu, setMenu] = useState(false);
  const [scan, setScan] = useState(false);
  const [hit, setHit] = useState<CodeHit | null>(null);
  const groups = useMemo(() => NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role as Role)) })).filter((g) => g.items.length), [role]);
  useEffect(() => { setMenu(false); }, [active]);
  useEffect(() => {
    document.querySelector('[data-erp-nav] [aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const nav = (
    <nav data-erp-nav aria-label="Módulos do sistema" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-6">
      {groups.map((g) => (
        <div key={g.title || "inicio"}>
          {g.title && <p className="px-3 pb-1 text-[0.75rem] font-bold text-white/45">{g.title}</p>}
          <ul className="flex flex-col gap-0.5">
            {g.items.map((n) => {
              const on = n.id === active;
              return (
                <li key={n.id}>
                  <Link href={n.href} aria-current={on ? "page" : undefined} onClick={() => { setMenu(false); window.scrollTo({ top: 0 }); }}
                    className={cn("relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-semibold transition",
                      on ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white")}>
                    {on && <span className="absolute inset-y-1.5 left-0 border-l-2 border-dashed border-elefante" aria-hidden />}
                    <n.icon className={cn("size-[1.15rem] shrink-0", on ? "text-elefante" : "")} aria-hidden /> {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="border-t border-white/10 pt-3">
        <Link href="/" target="_blank" className="flex min-h-10 items-center gap-3 rounded-lg px-3 font-semibold text-white/70 hover:text-white">
          <ExternalLink className="size-[1.15rem]" aria-hidden /> Ver a loja
        </Link>
      </div>
    </nav>
  );

  const brand = (
    <div className="flex items-center gap-2.5 px-5 py-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/logo-artbebe.png`} alt="" width={40} height={40} className="size-10 rounded-full bg-white" />
      <span className="leading-tight"><span className="block font-display text-lg text-white">Art Bebê</span><span className="text-xs font-bold text-elefante">Gestão</span></span>
    </div>
  );

  return (
    <div className="erp min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)] print:block">
      {/* Menu lateral (computador) */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-marinho lg:flex print:hidden">
        {brand}{nav}
        <div className="mt-auto border-t border-white/10 p-4 text-sm text-white/80">
          <p className="truncate font-bold text-white">{profile?.full_name}</p>
          <p className="text-white/55">{ROLE_LABEL[role ?? ""] ?? role}</p>
          <button onClick={signOut} className="mt-2 inline-flex min-h-9 items-center gap-1.5 font-semibold text-elefante hover:underline"><LogOut className="size-4" aria-hidden /> Sair</button>
        </div>
      </aside>

      {/* Menu do celular */}
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-marinho/50" onClick={() => setMenu(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[86%] max-w-xs flex-col bg-marinho">
            <div className="flex items-center justify-between pr-2">{brand}
              <button onClick={() => setMenu(false)} aria-label="Fechar menu" className="grid size-11 place-items-center rounded-lg text-white"><X className="size-6" /></button>
            </div>
            {nav}
            <div className="mt-auto border-t border-white/10 p-4 text-sm text-white">
              <p className="font-bold">{profile?.full_name} · <span className="text-white/60">{ROLE_LABEL[role ?? ""]}</span></p>
              <button onClick={signOut} className="mt-2 inline-flex min-h-10 items-center gap-1.5 font-semibold text-elefante"><LogOut className="size-4" aria-hidden /> Sair</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-linha bg-white/95 px-3 backdrop-blur sm:px-6 print:hidden">
          <button onClick={() => setMenu(true)} aria-label="Abrir menu" className="grid size-11 place-items-center rounded-lg hover:bg-nevoa lg:hidden"><Menu className="size-6" /></button>
          <GlobalSearch role={role} />
          <button onClick={() => setScan(true)} className="hidden min-h-10 items-center gap-2 rounded-lg border border-linha px-3 text-sm font-bold hover:border-tinta/40 sm:inline-flex">
            <ScanLine className="size-4" aria-hidden /> Ler código
          </button>
          <Alerts role={role} />
        </header>
        <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-10 print:p-0">{children}</main>
      </div>

      {/* Barra inferior do celular */}
      <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-linha bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        {[
          { id: homeFor(role), label: "Início", icon: Home, href: role === "ADMIN" ? "/painel/#visao" : role === "PRODUCAO" ? "/painel/#producao" : "/pedidos/" },
          { id: "pedidos", label: "Pedidos", icon: ShoppingBag, href: "/pedidos/" },
          null,
          role === "ATENDIMENTO" ? { id: "clientes", label: "Clientes", icon: UserRound, href: "/painel/#clientes" } : { id: "estoque", label: "Estoque", icon: Boxes, href: "/painel/#estoque" },
        ].map((t, i) => t ? (
          <Link key={t.id + i} href={t.href} aria-current={active === t.id ? "page" : undefined}
            className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-bold", active === t.id ? "text-tinta" : "text-tinta-soft")}>
            <t.icon className="size-5" aria-hidden />{t.label}
          </Link>
        ) : (
          <button key="scan" onClick={() => setScan(true)} className="flex flex-col items-center justify-center" aria-label="Ler código">
            <span className="-mt-6 grid size-14 place-items-center rounded-full bg-tinta text-white shadow-lg ring-4 ring-white"><ScanLine className="size-6" aria-hidden /></span>
            <span className="text-[0.7rem] font-bold">Ler código</span>
          </button>
        ))}
        <button onClick={() => setMenu(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-bold text-tinta-soft"><Menu className="size-5" aria-hidden />Mais</button>
      </nav>

      <ScannerDialog open={scan} onClose={() => setScan(false)} onHit={(h) => { setScan(false); setHit(h); }} />
      {hit && <HitCard hit={hit} role={role} onClose={() => setHit(null)} onGo={(href) => { setHit(null); router.push(href); }} />}
    </div>
  );
}

/** Resultado da leitura avulsa: o que é, quanto tem e o que dá para fazer. */
function HitCard({ hit, role, onClose, onGo }: { hit: CodeHit; role?: string; onClose: () => void; onGo: (href: string) => void }) {
  const stock = role === "ADMIN" || role === "PRODUCAO";
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-marinho/60 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={hit.name} onClick={onClose}>
      <div className="w-full rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-xs font-bold text-tinta-soft">{hit.type === "variant" ? "Produto" : "Item de estoque"} · {hit.sku}{hit.reference ? ` · Ref. ${hit.reference}` : ""}</p>
        <h2 className="mt-1 text-xl">{hit.name}</h2>
        <p className="num mt-3 text-3xl font-extrabold">{hit.on_hand != null ? Number(hit.on_hand).toLocaleString("pt-BR") : "—"} <span className="text-base font-bold text-tinta-soft">{hit.unit} em estoque</span></p>
        {!hit.track_stock && <p className="text-sm text-tinta-soft">Feito sob encomenda: a loja não trava a venda pelo estoque.</p>}
        {stock && hit.unit_cost_cents != null && <p className="text-sm text-tinta-soft">Custo médio: {brl(hit.unit_cost_cents)}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          {stock && hit.inventory_item_id && <>
            <button onClick={() => onGo(`/painel/#compras?novo=ENTRADA&item=${hit.inventory_item_id}`)} className="min-h-12 rounded-lg bg-tinta font-bold text-white">Dar entrada</button>
            <button onClick={() => onGo(`/painel/#compras?novo=SAIDA&item=${hit.inventory_item_id}`)} className="min-h-12 rounded-lg border border-linha font-bold">Dar saída</button>
            <button onClick={() => onGo(`/painel/#estoque?item=${hit.inventory_item_id}`)} className="min-h-12 rounded-lg border border-linha font-bold">Ver movimentos</button>
            <button onClick={() => onGo(`/painel/#estoque?etiqueta=${hit.inventory_item_id}`)} className="min-h-12 rounded-lg border border-linha font-bold">Imprimir etiqueta</button>
          </>}
          <button onClick={onClose} className="col-span-2 min-h-12 rounded-lg font-bold text-elefante-600">Fechar</button>
        </div>
      </div>
    </div>
  );
}

type Found = { kind: string; label: string; sub?: string; href: string };
function GlobalSearch({ role }: { role?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Found[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setItems([]); return; }
    const t = setTimeout(async () => {
      const db = getSupabase(); const like = `%${term.replace(/[%_,()]/g, " ")}%`;
      const out: Found[] = [];
      const [o, p, i] = await Promise.all([
        db.from("orders").select("number, status, customer_snapshot, total_cents").or(`number.ilike.${like},customer_snapshot->>name.ilike.${like},external_order_id.ilike.${like}`).order("created_at", { ascending: false }).limit(6),
        role === "ADMIN" ? db.from("products").select("name, slug, reference").or(`name.ilike.${like},reference.ilike.${like}`).limit(5) : Promise.resolve({ data: [] }),
        role !== "ATENDIMENTO" ? db.from("inventory_items").select("id, name, sku").or(`name.ilike.${like},sku.ilike.${like},barcode.eq.${term.replace(/[^0-9A-Za-z-]/g, "")}`).limit(5) : Promise.resolve({ data: [] }),
      ]);
      (o.data as { number: string; customer_snapshot: { name?: string } | null; total_cents: number }[] | null)?.forEach((r) =>
        out.push({ kind: "Pedido", label: `#${r.number} · ${r.customer_snapshot?.name ?? ""}`, sub: brl(r.total_cents), href: `/pedidos/?n=${r.number}` }));
      (p.data as { name: string; reference: string | null }[] | null)?.forEach((r) =>
        out.push({ kind: "Produto", label: r.name, sub: r.reference ? `Ref. ${r.reference}` : undefined, href: `/painel/#produtos` }));
      (i.data as { id: string; name: string; sku: string | null }[] | null)?.forEach((r) =>
        out.push({ kind: "Estoque", label: r.name, sub: r.sku ?? undefined, href: `/painel/#estoque?item=${r.id}` }));
      setItems(out); setOpen(true);
    }, 250);
    return () => clearTimeout(t);
  }, [q, role]);
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-soft" aria-hidden />
      <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Buscar pedido, cliente, produto, SKU" aria-label="Busca geral" role="combobox" aria-expanded={open} aria-controls="erp-search-results"
        className="h-11 w-full rounded-lg border border-linha bg-nevoa pl-9 pr-3 focus:border-elefante-600 focus:bg-white focus:outline-none" />
      {open && q.trim().length >= 2 && (
        <ul id="erp-search-results" role="listbox" className="absolute inset-x-0 top-12 z-40 max-h-[70vh] overflow-y-auto rounded-xl border border-linha bg-white p-1 shadow-xl">
          {items.map((r, n) => (
            <li key={n} role="option" aria-selected={false}>
              <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); setQ(""); router.push(r.href); }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-nevoa">
                <span className="w-16 shrink-0 text-xs font-bold text-tinta-soft">{r.kind}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
                {r.sub && <span className="num shrink-0 text-sm text-tinta-soft">{r.sub}</span>}
              </button>
            </li>
          ))}
          {!items.length && <li className="px-3 py-4 text-center text-sm text-tinta-soft">Nada encontrado para &ldquo;{q}&rdquo;.</li>}
        </ul>
      )}
    </div>
  );
}

type Alert = { label: string; count: number; href: string; tone: "danger" | "warn" | "info" };
function Alerts({ role }: { role?: string }) {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  useEffect(() => {
    if (!role) return;
    const db = getSupabase(); const today = new Date().toISOString().slice(0, 10);
    const head = { count: "exact" as const, head: true };
    const jobs: Promise<Alert | null>[] = [
      Promise.resolve(db.from("orders").select("id", head).lt("ship_by", today).in("status", ["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"]))
        .then((r) => ({ label: "Pedidos atrasados para postar", count: r.count ?? 0, href: "/pedidos/", tone: "danger" as const })),
      Promise.resolve(db.from("orders").select("id", head).eq("ship_by", today).in("status", ["PAGO", "EM_PRODUCAO", "PRONTO_ENVIO"]))
        .then((r) => ({ label: "Pedidos para postar hoje", count: r.count ?? 0, href: "/pedidos/", tone: "warn" as const })),
    ];
    if (role !== "ATENDIMENTO") jobs.push(Promise.resolve(db.from("v_stock_position").select("id", head).eq("below_min", true).eq("active", true))
      .then((r) => ({ label: "Itens abaixo do estoque mínimo", count: r.count ?? 0, href: "/painel/#estoque?filtro=baixo", tone: "warn" as const })));
    if (role === "ADMIN") {
      jobs.push(Promise.resolve(db.from("finance_entries").select("id", head).eq("kind", "PAGAR").is("paid_at", null).lt("due_date", today))
        .then((r) => ({ label: "Contas vencidas", count: r.count ?? 0, href: "/painel/#contas", tone: "danger" as const })));
      jobs.push(Promise.resolve(db.from("product_reviews").select("id", head).eq("status", "PENDENTE"))
        .then((r) => ({ label: "Avaliações para aprovar", count: r.count ?? 0, href: "/painel/#avaliacoes", tone: "info" as const })));
      jobs.push(Promise.resolve(db.from("profiles").select("id", head).eq("customer_type", "ATACADO").eq("status", "EM_ANALISE"))
        .then((r) => ({ label: "Revendedores esperando aprovação", count: r.count ?? 0, href: "/painel/#revendedores", tone: "info" as const })));
      jobs.push(Promise.resolve(db.from("notification_queue").select("id", head).eq("status", "ERRO"))
        .then((r) => ({ label: "Avisos com erro de envio", count: r.count ?? 0, href: "/painel/#avisos", tone: "warn" as const })));
    }
    Promise.all(jobs.map((j) => j.catch(() => null))).then((r) => setAlerts(r.filter((a): a is Alert => !!a && a.count > 0)));
  }, [role]);
  const total = alerts.reduce((s, a) => s + a.count, 0);
  return (
    <div className="relative ml-auto">
      <button onClick={() => setOpen(!open)} aria-label={`Alertas: ${total}`} aria-expanded={open} className="relative grid size-11 place-items-center rounded-lg hover:bg-nevoa">
        <Bell className="size-5" aria-hidden />
        {total > 0 && <span className="num absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-rosa px-1 text-[0.7rem] font-black text-white">{total > 99 ? "99+" : total}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-linha bg-white p-2 shadow-xl">
          <p className="px-2 pb-1 pt-1 text-sm font-extrabold">O que precisa de atenção</p>
          {alerts.length ? alerts.map((a) => (
            <Link key={a.label} href={a.href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-nevoa">
              <span className={cn("num grid min-w-8 place-items-center rounded-md px-1.5 py-0.5 text-sm font-black", a.tone === "danger" ? "bg-[#fbe7eb] text-erro" : a.tone === "warn" ? "bg-[#fdf1dc] text-[#8a5a00]" : "bg-elefante-100 text-elefante-600")}>{a.count}</span>
              <span className="text-sm font-semibold">{a.label}</span>
            </Link>
          )) : <p className="px-2 py-4 text-sm text-tinta-soft">Tudo em dia.</p>}
        </div>
      )}
    </div>
  );
}

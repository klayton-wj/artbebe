"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check, CheckCircle2, Clock, Copy, CreditCard, ExternalLink, Gift, Heart, MapPin, MessageCircle, PackageCheck, Scissors, Store, Truck, XCircle,
} from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { ProductImage } from "@/components/store/product-image";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/field";
import { getSupabase } from "@/lib/supabase/client";
import { callFunction } from "@/lib/functions";
import { friendlyError } from "@/lib/supabase/errors";
import { maskCep } from "@/lib/validators/documents";
import { brl, cn, whatsappLink } from "@/lib/utils";

type Status = "AGUARDANDO_PAGAMENTO" | "PAGO" | "EM_PRODUCAO" | "PRONTO_ENVIO" | "ENVIADO" | "ENTREGUE" | "CANCELADO";
type Item = {
  id: string; product_name: string; variant_name: string | null; quantity: number; unit_price_cents: number; customization: Record<string, string> | null;
  product_variants: { products: { slug: string; images: string[] | null } | null } | null;
};
type Order = {
  id: string; number: string; status: Status; subtotal_cents: number; total_cents: number; shipping_cents: number; discount_cents: number; coupon_code: string | null;
  shipping_method: string | null; shipping_address: Record<string, string> | null; tracking_code: string | null;
  ship_by: string | null; estimated_delivery_at: string | null; created_at: string; paid_at: string | null; packed_at: string | null; shipped_at: string | null;
  delivered_at: string | null; cancelled_at: string | null;
  order_items: Item[];
  invoices: { status: string; pdf_url: string | null }[] | { status: string; pdf_url: string | null } | null;
};
type Settings = { payments_online_enabled: boolean; pickup_address: string | null };

const SELECT = "id, number, status, subtotal_cents, total_cents, shipping_cents, discount_cents, coupon_code, shipping_method, shipping_address, tracking_code, ship_by, estimated_delivery_at, created_at, paid_at, packed_at, shipped_at, delivered_at, cancelled_at, "
  + "order_items(id, product_name, variant_name, quantity, unit_price_cents, customization, product_variants(products(slug, images))), invoices(status, pdf_url)";

// Quantos passos do andamento já estão feitos e qual está acontecendo agora, por situação
const DONE: Partial<Record<Status, number>> = { AGUARDANDO_PAGAMENTO: 1, PAGO: 2, EM_PRODUCAO: 2, PRONTO_ENVIO: 4, ENVIADO: 5, ENTREGUE: 6 };
const NOW: Partial<Record<Status, number>> = { AGUARDANDO_PAGAMENTO: 1, PAGO: 2, EM_PRODUCAO: 2, PRONTO_ENVIO: 4, ENVIADO: 5 };

const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long" }) : null);
const diaHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(",", " às");

function shipLabel(method: string | null) {
  if (!method || method === "RETIRADA") return "Retirada na fábrica";
  if (method === "A_COMBINAR") return "Frete a combinar";
  return method;
}

function Detalhe() {
  const params = useSearchParams();
  const number = params.get("n") ?? "";
  const ret = params.get("r");
  const [o, setO] = useState<Order | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().from("orders").select(SELECT).eq("number", number).maybeSingle();
    if (error) return setError(friendlyError(error));
    if (!data) return setError("Não encontramos esse pedido na sua conta. Confira se entrou com o mesmo e-mail da compra.");
    setO(data as unknown as Order);
  }, [number]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getSupabase().from("settings").select("payments_online_enabled, pickup_address").maybeSingle().then(({ data }) => setSettings(data as Settings | null));
  }, []);
  // Depois de voltar do Mercado Pago, o aviso de pagamento pode levar alguns segundos
  useEffect(() => {
    if (!o || o.status !== "AGUARDANDO_PAGAMENTO" || ret !== "ok") return;
    const t = setInterval(load, 4000); return () => clearInterval(t);
  }, [o, ret, load]);

  async function pay() {
    if (!o) return;
    setPaying(true); setPayMsg(null);
    try {
      const r = await callFunction<{ configured: boolean; url?: string; message?: string }>("pagamento", { order_id: o.id });
      if (r.configured && r.url) { window.location.href = r.url; return; }
      setPayMsg(r.message ?? "O pagamento online ainda não está ligado. Combine pelo WhatsApp.");
    } catch (e) { setPayMsg(friendlyError(e)); }
    setPaying(false);
  }

  async function copyNumber() {
    if (!o) return;
    try { await navigator.clipboard.writeText(o.number); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* sem permissão */ }
  }

  if (error) return <main className="mx-auto max-w-3xl px-5 py-12"><Alert tone="error">{error}</Alert>
    <Link href="/minha-conta/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Ver meus pedidos</Link></main>;
  if (!o) return <Skeleton />;

  const pickup = !o.shipping_method || o.shipping_method === "RETIRADA";
  const cancelled = o.status === "CANCELADO";
  const waiting = o.status === "AGUARDANDO_PAGAMENTO";
  const confirming = waiting && ret === "ok";
  const inv = Array.isArray(o.invoices) ? o.invoices[0] : o.invoices;
  const onlinePay = !!settings?.payments_online_enabled;
  const waPay = `Oi! Fiz o pedido ${o.number} no site (${brl(o.total_cents)}) e quero combinar o pagamento.`;
  const waHelp = `Oi! Tenho uma dúvida sobre o pedido ${o.number}.`;
  const firstSlug = o.order_items.find((i) => i.product_variants?.products?.slug)?.product_variants?.products?.slug;

  const hero = heroFor(o.status, { pickup, confirming, shipBy: dia(o.ship_by) });

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-5 sm:pt-10">
      <nav aria-label="Você está em" className="text-sm text-tinta-soft">
        <Link href="/minha-conta/" className="hover:underline">Minha conta</Link> / Pedido {o.number}
      </nav>

      {/* Situação do pedido */}
      <section className={cn("relative mt-4 overflow-hidden rounded-[2rem] p-6 sm:p-8", hero.bg)} aria-labelledby="titulo-pedido">
        <div className={cn("pointer-events-none absolute inset-0 rounded-[2rem] stitch-in opacity-40", hero.stitch)} aria-hidden />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-extrabold", hero.pill)}>
                <hero.icon className="size-4" aria-hidden /> {hero.tag}
              </span>
              <button type="button" onClick={copyNumber} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/70 px-3 text-sm font-bold hover:bg-white">
                {copied ? <><Check className="size-4 text-ok" aria-hidden /> Copiado</> : <><Copy className="size-4" aria-hidden /> {o.number}</>}
              </button>
            </div>
            <h1 id="titulo-pedido" className="mt-3 text-[2.1rem] leading-tight sm:text-5xl">{hero.title}</h1>
            <p className="mt-2 max-w-xl text-lg text-tinta/85">{hero.text}</p>
            <p className="mt-3 text-sm text-tinta-soft">Pedido feito em {diaHora(o.created_at)}</p>
          </div>
          <p className="shrink-0 sm:text-right">
            <span className="block text-sm font-bold text-tinta-soft">Total</span>
            <span className="font-display text-4xl font-bold">{brl(o.total_cents)}</span>
          </p>
        </div>

        {waiting && !confirming && (
          <div className="relative mt-6 flex flex-col gap-3 sm:flex-row">
            {onlinePay ? (
              <>
                <Button onClick={pay} loading={paying} className="min-h-14 bg-rosa text-lg hover:bg-rosa-escuro"><CreditCard className="size-5" aria-hidden /> Pagar agora</Button>
                <a href={whatsappLink(waPay)} target="_blank" rel="noreferrer" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full border-2 border-tinta/15 bg-white px-6 font-extrabold">Combinar pelo WhatsApp</a>
              </>
            ) : (
              <a href={whatsappLink(waPay)} target="_blank" rel="noreferrer"
                className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-[#1f8a4c] px-7 text-lg font-extrabold text-white hover:bg-[#18723e]">
                <MessageCircle className="size-5" aria-hidden /> Combinar pelo WhatsApp
              </a>
            )}
          </div>
        )}
        {waiting && !confirming && !onlinePay && (
          <p className="relative mt-3 text-sm text-tinta-soft">A mensagem já vai com o número do pedido e o valor. É só enviar.</p>
        )}
        {payMsg && <p className="relative mt-3 text-sm font-semibold" role="status">{payMsg}</p>}
      </section>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* Andamento */}
          {!cancelled && (
            <Card title="Andamento">
              <Timeline o={o} pickup={pickup} />
            </Card>
          )}

          {/* Itens */}
          <Card title={`Itens (${o.order_items.reduce((s, i) => s + i.quantity, 0)})`}>
            <ul className="flex flex-col divide-y divide-tinta/8">
              {o.order_items.map((i, n) => {
                const p = i.product_variants?.products;
                const extras = Object.entries(i.customization ?? {}).filter(([k, v]) => v && k !== "nome");
                const img = (
                  <span className="block size-20 shrink-0 overflow-hidden rounded-2xl bg-nuvem">
                    <ProductImage src={p?.images?.[0]} alt={i.product_name} seed={n} />
                  </span>
                );
                return (
                  <li key={i.id} className="flex gap-4 py-4 first:pt-1 last:pb-1">
                    {p?.slug ? <Link href={`/produto/${p.slug}/`} aria-label={`Ver ${i.product_name}`}>{img}</Link> : img}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold leading-snug">{i.product_name}</p>
                      {i.variant_name && <p className="text-sm text-tinta-soft">{i.variant_name}</p>}
                      {i.customization?.nome && (
                        <p className="mt-1 text-sm">Bordado: <span className="text-2xl leading-none text-rosa" style={{ fontFamily: "var(--font-script)" }}>{i.customization.nome}</span></p>
                      )}
                      {extras.length > 0 && <p className="mt-0.5 text-xs text-tinta-soft">{extras.map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ")}</p>}
                      <p className="mt-1 text-sm text-tinta-soft">{i.quantity} × {brl(i.unit_price_cents)}</p>
                    </div>
                    <p className="shrink-0 font-extrabold">{brl(i.unit_price_cents * i.quantity)}</p>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          {/* Resumo */}
          <Card title="Resumo">
            <dl className="flex flex-col gap-2 text-[0.95rem]">
              <div className="flex justify-between gap-3"><dt>Produtos</dt><dd className="font-bold">{brl(o.subtotal_cents)}</dd></div>
              {o.discount_cents > 0 && <div className="flex justify-between gap-3 text-ok"><dt>Desconto{o.coupon_code ? ` (${o.coupon_code})` : ""}</dt><dd className="font-bold">−{brl(o.discount_cents)}</dd></div>}
              <div className="flex justify-between gap-3"><dt>{shipLabel(o.shipping_method)}</dt><dd className="font-bold">{o.shipping_cents ? brl(o.shipping_cents) : o.shipping_method === "A_COMBINAR" ? "a combinar" : "Grátis"}</dd></div>
              <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-dashed border-tinta/15 pt-3">
                <dt className="font-display text-xl">Total</dt><dd className="font-display text-2xl font-bold">{brl(o.total_cents)}</dd>
              </div>
            </dl>
            {inv?.pdf_url && <a href={inv.pdf_url} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-1.5 font-bold text-elefante-600 hover:underline"><ExternalLink className="size-4" aria-hidden /> Nota fiscal (PDF)</a>}
          </Card>

          {/* Entrega */}
          <Card title={pickup ? "Retirada" : "Entrega"}>
            {pickup ? (
              <p className="flex gap-3 text-[0.95rem]"><Store className="mt-0.5 size-5 shrink-0 text-elefante-600" aria-hidden />
                <span><strong className="block">Retirar na fábrica</strong>{settings?.pickup_address ?? "São Paulo, SP"}. A gente avisa quando estiver pronto.</span></p>
            ) : o.shipping_address ? (
              <p className="flex gap-3 text-[0.95rem]"><MapPin className="mt-0.5 size-5 shrink-0 text-elefante-600" aria-hidden />
                <span>{o.shipping_address.recipient_name && <strong className="block">{o.shipping_address.recipient_name}</strong>}
                  {o.shipping_address.street}, {o.shipping_address.number}{o.shipping_address.complement ? ` - ${o.shipping_address.complement}` : ""}<br />
                  {o.shipping_address.district}, {o.shipping_address.city}/{o.shipping_address.state}
                  {o.shipping_address.cep && <> · CEP {maskCep(o.shipping_address.cep)}</>}</span></p>
            ) : <p className="text-[0.95rem] text-tinta-soft">Endereço combinado pelo WhatsApp.</p>}
            {o.ship_by && !cancelled && !o.shipped_at && (
              <p className="mt-4 rounded-2xl bg-nuvem px-4 py-3 text-sm">{pickup ? "Pronto para retirar até" : "Postagem prevista até"} <strong>{dia(o.ship_by)}</strong>{waiting ? ", contando a partir do pagamento" : ""}.</p>
            )}
            {o.tracking_code && (
              <div className="mt-4 rounded-2xl bg-elefante-100 px-4 py-3 text-sm">
                <p>Código de rastreio</p>
                <p className="font-display text-xl font-bold tracking-wide">{o.tracking_code}</p>
                <a href={`https://rastreamento.correios.com.br/app/index.php?objeto=${o.tracking_code}`} target="_blank" rel="noreferrer"
                  className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-bold text-elefante-600 hover:underline"><Truck className="size-4" aria-hidden /> Acompanhar a entrega</a>
              </div>
            )}
          </Card>

          {/* Ajuda */}
          <div className="rounded-[1.75rem] bg-algodao-100 p-5">
            <p className="font-display text-xl">Ficou alguma dúvida?</p>
            <p className="mt-1 text-sm text-tinta-soft">Fale com a gente pelo WhatsApp. A mensagem já vai com o número do pedido.</p>
            <a href={whatsappLink(waHelp)} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white font-extrabold text-tinta hover:bg-white/80">
              <MessageCircle className="size-5 text-[#1f8a4c]" aria-hidden /> Falar com a Art Bebê
            </a>
          </div>
        </aside>
      </div>

      {o.status === "ENTREGUE" && firstSlug && (
        <section className="mt-6 flex flex-col items-start gap-3 rounded-[2rem] bg-sol-100 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-3 text-lg font-bold"><Heart className="size-6 shrink-0 text-rosa" aria-hidden /> Gostou do enxoval? Sua avaliação ajuda outras famílias.</p>
          <Link href={`/produto/${firstSlug}/#avaliacoes`} className="inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Avaliar</Link>
        </section>
      )}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/minha-conta/" className="inline-flex min-h-12 items-center justify-center rounded-full bg-tinta px-6 font-bold text-white">Ver todos os meus pedidos</Link>
        <Link href="/produtos/" className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-tinta/15 bg-white px-6 font-bold">Continuar comprando</Link>
      </div>
    </main>
  );
}

function heroFor(status: Status, x: { pickup: boolean; confirming: boolean; shipBy: string | null }) {
  switch (status) {
    case "AGUARDANDO_PAGAMENTO":
      return x.confirming
        ? { tag: "Confirmando", icon: Clock, title: "Confirmando o pagamento", text: "O Mercado Pago está avisando a gente. Esta página atualiza sozinha.", bg: "bg-sol-100", stitch: "text-sol", pill: "bg-sol text-tinta" }
        : { tag: "Aguardando pagamento", icon: Clock, title: "Falta só o pagamento", text: "Seu pedido está reservado. Assim que o pagamento for confirmado, ele entra na fila da nossa fábrica.", bg: "bg-sol-100", stitch: "text-sol", pill: "bg-sol text-tinta" };
    case "PAGO":
      return { tag: "Pagamento aprovado", icon: CheckCircle2, title: "Pagamento aprovado!", text: "Obrigado pela compra! Seu pedido já está na fila da produção e você recebe os avisos por e-mail.", bg: "bg-menta-100", stitch: "text-menta", pill: "bg-menta text-tinta" };
    case "EM_PRODUCAO":
      return { tag: "Em produção", icon: Scissors, title: "Estamos fazendo o seu enxoval", text: x.shipBy ? `As peças estão sendo costuradas na nossa fábrica. Previsão: até ${x.shipBy}.` : "As peças estão sendo costuradas na nossa fábrica.", bg: "bg-elefante-100", stitch: "text-elefante", pill: "bg-elefante text-tinta" };
    case "PRONTO_ENVIO":
      return x.pickup
        ? { tag: "Pronto", icon: PackageCheck, title: "Pronto para retirar", text: "Seu pedido está embalado. Combine o melhor horário pelo WhatsApp.", bg: "bg-menta-100", stitch: "text-menta", pill: "bg-menta text-tinta" }
        : { tag: "Pronto", icon: PackageCheck, title: "Embalado e pronto para envio", text: "Seu pedido sai nos próximos dias. Você recebe o código de rastreio por e-mail.", bg: "bg-menta-100", stitch: "text-menta", pill: "bg-menta text-tinta" };
    case "ENVIADO":
      return { tag: x.pickup ? "Retirado" : "A caminho", icon: Truck, title: x.pickup ? "Pedido retirado" : "Seu pedido está a caminho", text: x.pickup ? "Esperamos que goste de cada detalhe." : "Acompanhe a entrega pelo código de rastreio aqui embaixo.", bg: "bg-elefante-100", stitch: "text-elefante", pill: "bg-elefante text-tinta" };
    case "ENTREGUE":
      return { tag: "Entregue", icon: Gift, title: "Pedido entregue", text: "Que o enxoval acompanhe muitos sonhos tranquilos.", bg: "bg-algodao-100", stitch: "text-algodao", pill: "bg-algodao text-tinta" };
    default:
      return { tag: "Cancelado", icon: XCircle, title: "Pedido cancelado", text: "Se foi engano, fale com a gente pelo WhatsApp que ajudamos a refazer.", bg: "bg-[#fbe7eb]", stitch: "text-erro", pill: "bg-erro text-white" };
  }
}

function Timeline({ o, pickup }: { o: Order; pickup: boolean }) {
  const doneCount = DONE[o.status] ?? 1;
  const nowIdx = NOW[o.status] ?? -1;
  const steps: { label: string; date: string | null; hint: string }[] = [
    { label: "Pedido recebido", date: o.created_at, hint: "Recebemos o seu pedido." },
    { label: o.paid_at || doneCount > 1 ? "Pagamento aprovado" : "Pagamento", date: o.paid_at, hint: "Assim que for confirmado, começamos." },
    { label: "Em produção", date: null, hint: "Corte, costura e bordado na fábrica." },
    { label: pickup ? "Pronto para retirar" : "Embalado", date: o.packed_at, hint: "Conferido e embalado com carinho." },
    { label: pickup ? "Retirado" : "Enviado", date: o.shipped_at, hint: pickup ? "Retirado na fábrica." : "Entregue à transportadora." },
    { label: "Entregue", date: o.delivered_at, hint: "Na sua casa." },
  ];
  return (
    <ol className="relative flex flex-col">
      {steps.map((s, i) => {
        const done = i < doneCount;
        const now = i === nowIdx;
        const last = i === steps.length - 1;
        return (
          <li key={s.label} className="relative flex gap-4 pb-5 last:pb-0" aria-current={now ? "step" : undefined}>
            {!last && <span className={cn("absolute left-[15px] top-8 h-[calc(100%-1.75rem)] border-l-2 border-dashed", done ? "border-tinta/60" : "border-tinta/15")} aria-hidden />}
            <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full",
              done ? "bg-tinta text-white" : now ? "bg-white text-tinta ring-2 ring-rosa ring-offset-2" : "bg-nuvem text-tinta-soft")}>
              {done ? <Check className="size-4" aria-hidden /> : <span className={cn("size-2.5 rounded-full", now ? "bg-rosa" : "bg-tinta/20")} />}
            </span>
            <div className="min-w-0 pt-1">
              <p className={cn("font-bold leading-tight", !done && !now && "text-tinta-soft")}>{s.label}
                {now && <span className="ml-2 rounded-full bg-algodao-100 px-2 py-0.5 text-xs font-extrabold text-rosa-escuro">agora</span>}</p>
              <p className="text-sm text-tinta-soft">{s.date && done ? diaHora(s.date) : s.hint}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[1.75rem] bg-white p-5 shadow-[0_1px_0_rgba(31,51,84,0.06)] ring-1 ring-tinta/5 sm:p-6">
      <h2 className="mb-4 text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-5xl px-4 pt-10 sm:px-5" aria-busy="true" aria-label="Carregando pedido">
      <div className="h-56 animate-pulse rounded-[2rem] bg-nuvem" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]"><div className="h-72 animate-pulse rounded-[1.75rem] bg-nuvem" /><div className="h-72 animate-pulse rounded-[1.75rem] bg-nuvem" /></div>
    </main>
  );
}

export default function PedidoPage() {
  return (
    <>
      <StoreHeader />
      <RequireAuth><Suspense><Detalhe /></Suspense></RequireAuth>
      <StoreFooter />
    </>
  );
}

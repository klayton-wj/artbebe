"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, CreditCard, ExternalLink, Package, XCircle } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/field";
import { getSupabase } from "@/lib/supabase/client";
import { callFunction } from "@/lib/functions";
import { friendlyError } from "@/lib/supabase/errors";
import { brl, whatsappLink } from "@/lib/utils";

type Order = {
  id: string; number: string; status: string; total_cents: number; shipping_cents: number; discount_cents: number; shipping_method: string | null;
  tracking_code: string | null; ship_by: string | null; created_at: string;
  order_items: { id: string; product_name: string; variant_name: string | null; quantity: number; unit_price_cents: number; customization: Record<string, string> | null }[];
  invoices: { status: string; pdf_url: string | null }[] | { status: string; pdf_url: string | null } | null;
};
const STEPS = [
  { s: "AGUARDANDO_PAGAMENTO", label: "Aguardando pagamento" }, { s: "PAGO", label: "Pagamento aprovado" },
  { s: "EM_PRODUCAO", label: "Em produção" }, { s: "PRONTO_ENVIO", label: "Pronto" }, { s: "ENVIADO", label: "Enviado" }, { s: "ENTREGUE", label: "Entregue" },
];

function Detalhe() {
  const params = useSearchParams();
  const number = params.get("n") ?? "";
  const ret = params.get("r");
  const [o, setO] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [payMsg, setPayMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().from("orders")
      .select("id, number, status, total_cents, shipping_cents, discount_cents, shipping_method, tracking_code, ship_by, created_at, order_items(id, product_name, variant_name, quantity, unit_price_cents, customization), invoices(status, pdf_url)")
      .eq("number", number).maybeSingle();
    if (error) return setError(friendlyError(error));
    if (!data) return setError("Pedido não encontrado na sua conta.");
    setO(data as unknown as Order);
  }, [number]);
  useEffect(() => { load(); }, [load]);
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
      setPayMsg(r.message ?? "Pagamento online indisponível. Finalize pelo WhatsApp.");
    } catch (e) { setPayMsg(friendlyError(e)); }
    setPaying(false);
  }

  if (error) return <main className="mx-auto max-w-3xl px-5 py-12"><Alert tone="error">{error}</Alert></main>;
  if (!o) return <main className="mx-auto max-w-3xl px-5 py-12 text-tinta-soft">Carregando pedido...</main>;
  const stepIdx = STEPS.findIndex((x) => x.s === o.status);
  const cancelled = o.status === "CANCELADO";
  const inv = Array.isArray(o.invoices) ? o.invoices[0] : o.invoices;
  const waMsg = `Oi! Fiz o pedido ${o.number} no site (${brl(o.total_cents)}) e quero combinar o pagamento.`;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-5 sm:py-12">
      {o.status === "AGUARDANDO_PAGAMENTO" && ret !== "ok" ? (
        <div className="rounded-3xl bg-sol-100 p-6">
          <Clock className="size-10 text-[#9a6a00]" aria-hidden />
          <h1 className="mt-2 text-4xl">Pedido {o.number} recebido</h1>
          <p className="mt-2 text-lg">Falta só o pagamento para entrar na produção. O pedido fica reservado por pouco tempo.</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <Button onClick={pay} loading={paying} className="min-h-14 text-lg"><CreditCard className="size-5" aria-hidden /> Pagar agora</Button>
            <a href={whatsappLink(waMsg)} target="_blank" rel="noreferrer" className="inline-flex min-h-14 items-center justify-center rounded-full border-2 border-tinta/20 bg-white px-6 font-extrabold">Combinar pelo WhatsApp</a>
          </div>
          {payMsg && <p className="mt-3 text-sm font-semibold">{payMsg}</p>}
        </div>
      ) : cancelled ? (
        <div className="rounded-3xl bg-[#fbe7eb] p-6"><XCircle className="size-10 text-erro" aria-hidden /><h1 className="mt-2 text-4xl">Pedido {o.number} cancelado</h1>
          <p className="mt-2">Se foi engano, fale com a gente pelo WhatsApp que ajudamos a refazer.</p></div>
      ) : (
        <div className="rounded-3xl bg-menta-100 p-6"><CheckCircle2 className="size-10 text-ok" aria-hidden />
          <h1 className="mt-2 text-4xl">{o.status === "AGUARDANDO_PAGAMENTO" ? "Confirmando o pagamento..." : `Pedido ${o.number} confirmado`}</h1>
          <p className="mt-2 text-lg">{o.status === "AGUARDANDO_PAGAMENTO" ? "O Mercado Pago está avisando a gente. Esta página atualiza sozinha." : "Obrigado! Você recebe os avisos por e-mail e WhatsApp."}</p></div>
      )}

      {!cancelled && (
        <ol className="mt-8 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Andamento do pedido">
          {STEPS.map((st, i) => (
            <li key={st.s} className={`rounded-2xl p-3 text-center text-xs font-extrabold ${i <= stepIdx ? "bg-tinta text-white" : "bg-white text-tinta-soft"}`}>{st.label}</li>
          ))}
        </ol>
      )}

      {o.tracking_code && <p className="mt-6 rounded-2xl bg-white p-4"><Package className="mr-2 inline size-5" aria-hidden />Rastreio: <strong>{o.tracking_code}</strong>
        <a href={`https://rastreamento.correios.com.br/app/index.php?objeto=${o.tracking_code}`} target="_blank" rel="noreferrer" className="ml-2 font-bold text-elefante-600 underline">acompanhar</a></p>}

      <section className="mt-8 rounded-3xl bg-white p-5">
        <h2 className="text-2xl">Itens</h2>
        <ul className="mt-3 divide-y divide-tinta/8">
          {o.order_items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 py-3">
              <span>{i.quantity}x {i.product_name}{i.variant_name ? ` (${i.variant_name})` : ""}{i.customization?.nome && <strong className="ml-1 text-rosa">{i.customization.nome}</strong>}</span>
              <span className="font-bold">{brl(i.unit_price_cents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 flex flex-col gap-1 border-t border-tinta/8 pt-3 text-sm">
          {o.discount_cents > 0 && <div className="flex justify-between text-ok"><dt>Desconto</dt><dd>−{brl(o.discount_cents)}</dd></div>}
          <div className="flex justify-between"><dt>Frete ({o.shipping_method ?? "—"})</dt><dd>{brl(o.shipping_cents)}</dd></div>
          <div className="flex justify-between text-xl font-bold"><dt>Total</dt><dd>{brl(o.total_cents)}</dd></div>
        </dl>
        {inv?.pdf_url && <a href={inv.pdf_url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 font-bold text-elefante-600"><ExternalLink className="size-4" aria-hidden /> Nota fiscal (PDF)</a>}
      </section>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/minha-conta/" className="inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Meus pedidos</Link>
        <Link href="/produtos/" className="inline-flex min-h-12 items-center rounded-full border-2 border-tinta/20 px-6 font-bold">Continuar comprando</Link>
      </div>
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

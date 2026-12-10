"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/field";
import { brl, cn } from "@/lib/utils";

type Order = { id: string; number: string; status: string; total_cents: number; created_at: string; tracking_code: string | null;
  order_items: { product_name: string; product_variants: { product_id: string } | null }[] };
const STATUS: Record<string, { label: string; cls: string }> = {
  AGUARDANDO_PAGAMENTO: { label: "Aguardando pagamento", cls: "bg-sol-100" }, PAGO: { label: "Pago", cls: "bg-elefante-100" },
  EM_PRODUCAO: { label: "Em produção", cls: "bg-lilas-100" }, NA_FILA_BORDADO: { label: "No bordado", cls: "bg-lilas-100" },
  PRONTO_ENVIO: { label: "Pronto", cls: "bg-menta-100" }, ENVIADO: { label: "Enviado", cls: "bg-menta-100" },
  ENTREGUE: { label: "Entregue", cls: "bg-menta-100" }, CANCELADO: { label: "Cancelado", cls: "bg-[#fbe7eb]" },
};

export function MyOrders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [reviewing, setReviewing] = useState<{ product_id: string; name: string } | null>(null);
  useEffect(() => {
    getSupabase().from("orders").select("id, number, status, total_cents, created_at, tracking_code, order_items(product_name, product_variants(product_id))")
      .order("created_at", { ascending: false }).limit(50).then(({ data }) => setOrders((data as unknown as Order[]) ?? []));
  }, []);
  if (!orders) return <p className="mt-3 text-tinta-soft">Carregando pedidos...</p>;
  if (!orders.length) return <p className="mt-3 text-tinta-soft">Você ainda não fez pedidos pelo site. <Link href="/produtos/" className="font-bold underline">Ver produtos</Link></p>;
  return (
    <>
      <ul className="mt-3 flex flex-col gap-3">
        {orders.map((o) => {
          const st = STATUS[o.status] ?? { label: o.status, cls: "bg-nuvem" };
          const products = [...new Map(o.order_items.filter((i) => i.product_variants).map((i) => [i.product_variants!.product_id, i.product_name])).entries()];
          return (
            <li key={o.id} className="rounded-3xl bg-white p-4">
              <Link href={`/pedido/?n=${o.number}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className="text-lg">#{o.number}</strong>
                <span className={cn("rounded-full px-3 py-1 text-xs font-extrabold", st.cls)}>{st.label}</span>
                <span className="ml-auto font-bold">{brl(o.total_cents)}</span>
                <span className="w-full text-sm text-tinta-soft">{new Date(o.created_at).toLocaleDateString("pt-BR")} · {o.order_items.map((i) => i.product_name).join(", ")}</span>
              </Link>
              {o.status === "ENTREGUE" && products.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-tinta/8 pt-3">
                  {products.map(([id, name]) => (
                    <button key={id} onClick={() => setReviewing({ product_id: id, name })} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-sol-100 px-4 text-sm font-bold">
                      <Star className="size-4" aria-hidden /> Avaliar {name}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {reviewing && <ReviewForm product={reviewing} onClose={() => setReviewing(null)} />}
    </>
  );
}

function ReviewForm({ product, onClose }: { product: { product_id: string; name: string }; onClose: () => void }) {
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  async function send() {
    setBusy(true);
    const { error } = await getSupabase().rpc("submit_review", { p_product_id: product.product_id, p_rating: rating, p_body: body || null, p_photo_url: null });
    setBusy(false);
    setMsg(error ? { tone: "error", text: friendlyError(error) } : { tone: "ok", text: "Obrigado! Sua avaliação aparece no site depois que a loja conferir." });
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-tinta/40 sm:place-items-center" role="dialog" aria-modal="true" aria-label={`Avaliar ${product.name}`} onClick={onClose}>
      <div className="w-full rounded-t-[2rem] bg-white p-6 sm:max-w-md sm:rounded-[2rem]" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-2xl">Avaliar {product.name}</h2>
        <div className="mt-4 flex gap-1" role="radiogroup" aria-label="Nota">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} estrelas`} onClick={() => setRating(n)} className="grid size-12 place-items-center">
              <Star className={cn("size-8", n <= rating ? "fill-sol text-sol" : "text-tinta/20")} />
            </button>
          ))}
        </div>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={1000} placeholder="Conte como foi: tecido, acabamento, bordado, entrega..." aria-label="Comentário"
          className="mt-3 w-full rounded-2xl border-2 border-tinta/12 p-3 focus:border-elefante-600 focus:outline-none" />
        {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {msg?.tone !== "ok" && <Button onClick={send} loading={busy} className="flex-1">Enviar avaliação</Button>}
          <Button variant="secondary" onClick={onClose} className="flex-1">Fechar</Button>
        </div>
      </div>
    </div>
  );
}

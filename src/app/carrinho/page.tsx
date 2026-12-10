"use client";
import Link from "next/link";
import { useState } from "react";
import { Minus, Plus, Trash2, Truck } from "lucide-react";
import { callFunction } from "@/lib/functions";
import { maskCep, onlyDigits } from "@/lib/validators/documents";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { ProductImage } from "@/components/store/product-image";
import { cart, useCart } from "@/lib/cart";
import { brl, whatsappLink } from "@/lib/utils";

export default function CarrinhoPage() {
  const { items, total } = useCart();
  const [cep, setCep] = useState("");
  const [busy, setBusy] = useState(false);
  const [freteErr, setFreteErr] = useState<string | null>(null);
  const [options, setOptions] = useState<{ code: string; name: string; price_cents: number; days: number | null }[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const frete = options.find((o) => o.code === chosen);

  async function calc() {
    if (onlyDigits(cep).length !== 8) return setFreteErr("Digite um CEP com 8 números.");
    setBusy(true); setFreteErr(null); setOptions([]); setChosen(null);
    try {
      const r = await callFunction<{ options: typeof options }>("frete", { cep, items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })) });
      setOptions(r.options); setChosen(r.options[0]?.code ?? null);
      if (!r.options.length) setFreteErr("Nenhuma transportadora atende esse CEP. Fale com a gente no WhatsApp.");
    } catch {
      setFreteErr("Não conseguimos calcular agora. O frete é combinado no WhatsApp ao finalizar.");
    }
    setBusy(false);
  }

  const message = "Oi! Quero fazer este pedido pelo site:\n" + items.map((i) =>
    `• ${i.quantity}x ${i.product_name} (${i.variant_name})` +
    (i.customization ? ` — ${Object.entries(i.customization).filter(([, v]) => v).map(([k, v]) => `${k.replace("_", " ")}: ${v}`).join(", ")}` : "")
  ).join("\n") + `\nSubtotal: ${brl(total)}` + (frete ? `\nFrete: ${frete.name} — ${brl(frete.price_cents)} (CEP ${cep})\nTotal: ${brl(total + frete.price_cents)}` : cep ? `\nCEP para entrega: ${cep}` : "");

  return (
    <>
      <StoreHeader />
      <main className="mx-auto max-w-5xl px-5 py-10">
        <h1 className="text-4xl sm:text-5xl">Seu carrinho</h1>
        {items.length === 0 ? (
          <div className="mt-8 rounded-3xl bg-nuvem p-10 text-center">
            <p className="text-lg">Seu carrinho está vazio.</p>
            <Link href="/produtos/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-rosa px-6 font-extrabold text-white">Ver produtos</Link>
          </div>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
            <ul className="flex flex-col divide-y divide-tinta/8">
              {items.map((i, n) => (
                <li key={i.key} className="flex gap-4 py-5">
                  <Link href={`/produto/${i.product_slug}/`} className="size-24 shrink-0 overflow-hidden rounded-2xl"><ProductImage src={i.image} alt={i.product_name} seed={n} /></Link>
                  <div className="flex flex-1 flex-col gap-1">
                    <p className="font-bold">{i.product_name}</p>
                    <p className="text-sm text-tinta-soft">{i.variant_name}</p>
                    {i.customization?.nome && <p className="text-sm">Bordado: <strong>{i.customization.nome}</strong>{i.customization.cor_linha && ` em ${i.customization.cor_linha}`}</p>}
                    <div className="mt-2 flex items-center gap-4">
                      <div className="flex h-10 items-center rounded-full border-2 border-tinta/15">
                        <button aria-label="Diminuir" onClick={() => cart.setQty(i.key, i.quantity - 1)} className="grid size-9 place-items-center"><Minus className="size-4" /></button>
                        <span className="w-6 text-center font-bold">{i.quantity}</span>
                        <button aria-label="Aumentar" onClick={() => cart.setQty(i.key, i.quantity + 1)} className="grid size-9 place-items-center"><Plus className="size-4" /></button>
                      </div>
                      <button onClick={() => cart.remove(i.key)} className="flex items-center gap-1 text-sm font-semibold text-tinta-soft hover:text-erro"><Trash2 className="size-4" aria-hidden /> Remover</button>
                    </div>
                  </div>
                  <p className="font-extrabold">{brl(i.quantity * i.unit_price_cents)}</p>
                </li>
              ))}
            </ul>
            <aside className="h-fit rounded-3xl bg-nuvem p-6">
              <p className="flex justify-between text-lg"><span>Subtotal</span><strong>{brl(total)}</strong></p>
              <div className="mt-5 border-t border-tinta/10 pt-5">
                <p className="flex items-center gap-2 font-bold"><Truck className="size-5" aria-hidden /> Calcular frete</p>
                <div className="mt-2 flex gap-2">
                  <input value={cep} onChange={(e) => setCep(maskCep(e.target.value))} inputMode="numeric" placeholder="00000-000" aria-label="CEP"
                    className="h-11 min-w-0 flex-1 rounded-full border-2 border-tinta/12 bg-white px-4 focus:border-elefante-600 focus:outline-none" />
                  <button onClick={calc} disabled={busy} className="rounded-full bg-tinta px-4 font-bold text-white disabled:opacity-60">{busy ? "..." : "OK"}</button>
                </div>
                {freteErr && <p className="mt-2 text-sm text-tinta-soft">{freteErr}</p>}
                {options.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label="Opções de frete">
                    {options.map((o) => (
                      <li key={o.code}>
                        <label className={`flex cursor-pointer items-center gap-3 rounded-2xl bg-white p-3 ring-2 ${chosen === o.code ? "ring-rosa" : "ring-transparent"}`}>
                          <input type="radio" name="frete" checked={chosen === o.code} onChange={() => setChosen(o.code)} className="accent-rosa" />
                          <span className="flex-1 text-sm"><strong className="block">{o.name}</strong>{o.days ? `Chega em até ${o.days} dias úteis` : ""}</span>
                          <strong className={o.price_cents === 0 ? "text-ok" : ""}>{o.price_cents === 0 ? "Grátis" : brl(o.price_cents)}</strong>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {frete && <p className="mt-4 flex justify-between text-xl"><span>Total</span><strong>{brl(total + frete.price_cents)}</strong></p>}
              <p className="mt-1 text-sm text-tinta-soft">Preço de atacado é aplicado no fechamento para revendedores aprovados.</p>
              <a href={whatsappLink(message)} target="_blank" rel="noreferrer" className="mt-6 flex min-h-14 items-center justify-center rounded-full bg-rosa px-6 text-lg font-extrabold text-white hover:bg-rosa-escuro">Finalizar pelo WhatsApp</a>
              <p className="mt-3 text-center text-sm text-tinta-soft">Pagamento online com Pix e cartão em breve.</p>
            </aside>
          </div>
        )}
      </main>
      <StoreFooter />
    </>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Gift, MapPin, Minus, Plus, Store, Tag, Trash2, Truck } from "lucide-react";
import { callFunction } from "@/lib/functions";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { ProductImage } from "@/components/store/product-image";
import { AddressForm, ADDRESS_SELECT, DeleteAddressButton, type Address } from "@/components/store/address-form";
import { maskCep } from "@/lib/validators/documents";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Alert, CheckField } from "@/components/ui/field";
import { cart, giftContext, useCart } from "@/lib/cart";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { brl, cn, whatsappLink } from "@/lib/utils";

type Quote = { mode: "VAREJO" | "ATACADO"; can_wholesale: boolean; wholesale_min_cents: number | null; wholesale_missing_cents: number | null; subtotal_cents: number;
  lines: { variant_id: string; unit_price_cents: number; available: boolean; product_name?: string }[] };
type ShipOption = { code: string; name: string; price_cents: number; days: number | null };
type Coupon = { valid: boolean; code?: string; discount_cents?: number; message: string };
type Settings = { pickup_enabled: boolean; pickup_address: string | null; payments_online_enabled: boolean; max_installments: number };

export default function CarrinhoPage() {
  const router = useRouter();
  const { items, total } = useCart();
  const { profile, session } = useAuth();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string>("");       // "" = ainda não escolheu, "RETIRADA" = retirar
  const [newAddress, setNewAddress] = useState(false);
  const [ship, setShip] = useState<{ quote_id: string; options: ShipOption[] } | null>(null);
  const [shipCode, setShipCode] = useState<string | null>(null);
  const [shipBusy, setShipBusy] = useState(false);
  const [shipErr, setShipErr] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [notes, setNotes] = useState("");
  const [confirmEmb, setConfirmEmb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gift, setGift] = useState<{ slug: string; title: string } | null>(null);
  useEffect(() => setGift(giftContext.get()), []);

  const payloadItems = useMemo(() => items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity, customization: i.customization ?? null, customization_confirmed: confirmEmb })), [items, confirmEmb]);
  const hasEmb = items.some((i) => i.customization && Object.values(i.customization).some(Boolean));

  // Preço oficial do banco (atacado aplicado sozinho para revendedor aprovado)
  useEffect(() => {
    if (!isSupabaseConfigured || !items.length) { setQuote(null); return; }
    const t = setTimeout(() => {
      getSupabase().rpc("quote_cart", { p_items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })) })
        .then(({ data }) => setQuote((data as Quote) ?? null));
      if (session) getSupabase().rpc("save_cart", { p_items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity, name: i.product_name })), p_subtotal_hint_cents: total }).then(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [items, session, total]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getSupabase().from("settings").select("pickup_enabled, pickup_address, payments_online_enabled, max_installments").maybeSingle().then(({ data }) => setSettings(data as Settings));
  }, []);
  useEffect(() => {
    if (!session) return;
    getSupabase().from("addresses").select(ADDRESS_SELECT).order("is_default", { ascending: false }).then(({ data }) => {
      const list = (data as Address[]) ?? [];
      setAddresses(list);
      setAddressId((cur) => cur || list[0]?.id || "");
    });
  }, [session]);

  const address = addresses.find((a) => a.id === addressId);
  // Frete recalculado quando muda o endereço ou o carrinho
  useEffect(() => {
    setShip(null); setShipCode(null); setShipErr(null);
    if (!address || !items.length) return;
    setShipBusy(true);
    callFunction<{ quote_id: string; options: ShipOption[] }>("frete", { cep: address.cep, items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })) })
      .then((r) => { setShip(r); setShipCode(r.options[0]?.code ?? null); if (!r.options.length) setShipErr("Nenhuma transportadora atende esse CEP. Escolha retirar na fábrica ou fale com a gente."); })
      .catch((e: unknown) => setShipErr(/Configuração pendente|MELHOR_ENVIO/i.test(String((e as Error)?.message))
        ? "O cálculo automático do frete ainda não está ligado. Escolha retirar na fábrica ou combine a entrega pelo WhatsApp."
        : "Não conseguimos calcular o frete agora. Tente de novo em instantes ou finalize pelo WhatsApp."))
      .finally(() => setShipBusy(false));
  }, [address?.id, address?.cep, items]); // eslint-disable-line react-hooks/exhaustive-deps

  const subtotal = quote?.subtotal_cents ?? total;
  const shipOpt = ship?.options.find((o) => o.code === shipCode);
  const shipping = addressId === "RETIRADA" ? 0 : shipOpt?.price_cents ?? 0;
  const discount = coupon?.valid ? coupon.discount_cents ?? 0 : 0;
  const grand = Math.max(subtotal - discount + shipping, 0);
  const wholesaleMissing = quote?.can_wholesale ? quote.wholesale_missing_cents ?? 0 : 0;
  const wholesaleMin = quote?.wholesale_min_cents ?? 50000;

  async function applyCoupon() {
    if (!couponInput.trim()) return;
    const { data, error } = await getSupabase().rpc("validate_coupon", { p_code: couponInput, p_mode: quote?.mode ?? "VAREJO", p_subtotal_cents: subtotal, p_shipping_cents: shipping });
    if (error) return setCoupon({ valid: false, message: friendlyError(error) });
    setCoupon(data as Coupon);
  }

  async function placeOrder() {
    setError(null);
    if (!session) return router.push("/entrar/?voltar=/carrinho/");
    if (!addressId) return setError("Escolha onde quer receber o pedido.");
    if (addressId !== "RETIRADA" && !shipOpt) return setError("Escolha uma opção de frete.");
    if (hasEmb && !confirmEmb) return setError("Confira a grafia dos nomes bordados e marque a confirmação.");
    setBusy(true);
    const db = getSupabase();
    const { data, error } = await db.rpc("place_order", {
      p_items: payloadItems,
      p_address_id: addressId === "RETIRADA" ? null : addressId,
      p_shipping_quote_id: addressId === "RETIRADA" ? null : ship?.quote_id ?? null,
      p_shipping_option: addressId === "RETIRADA" ? null : shipCode,
      p_coupon_code: coupon?.valid ? coupon.code : null,
      p_notes: [gift ? `Presente da lista "${gift.title}"` : "", notes].filter(Boolean).join(" | ") || null,
    });
    if (error) { setBusy(false); return setError(friendlyError(error)); }
    const order = data as { order_id: string; number: string };
    if (gift) await db.rpc("attach_gift_list", { p_order_id: order.order_id, p_slug: gift.slug });
    cart.clear(); giftContext.clear();
    try {
      const pay = await callFunction<{ configured: boolean; url?: string }>("pagamento", { order_id: order.order_id });
      if (pay.configured && pay.url) { window.location.href = pay.url; return; }
    } catch { /* sem pagamento online: segue para a página do pedido */ }
    router.push(`/pedido/?n=${order.number}`);
  }

  const waMessage = "Oi! Quero fazer este pedido pelo site:\n" + items.map((i) =>
    `• ${i.quantity}x ${i.product_name} (${i.variant_name})` +
    (i.customization ? ` — ${Object.entries(i.customization).filter(([, v]) => v).map(([k, v]) => `${k.replace("_", " ")}: ${v}`).join(", ")}` : "")
  ).join("\n") + `\nSubtotal: ${brl(subtotal)}`;

  return (
    <>
      <StoreHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-5 sm:py-10">
        <h1 className="text-4xl sm:text-5xl">Seu carrinho</h1>
        {gift && (
          <p className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-sol-100 p-4 font-semibold"><Gift className="size-5 shrink-0" aria-hidden />
            Comprando para a lista &ldquo;{gift.title}&rdquo;. <button onClick={() => { giftContext.clear(); setGift(null); }} className="ml-auto min-h-11 text-sm underline">Não é presente</button></p>
        )}
        {items.length === 0 ? (
          <div className="mt-8 rounded-3xl bg-nuvem p-10 text-center">
            <p className="text-lg">Seu carrinho está vazio.</p>
            <Link href="/produtos/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-rosa px-6 font-extrabold text-white">Ver produtos</Link>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="min-w-0">
              {quote?.can_wholesale && (
                <div className="mb-4 rounded-3xl bg-algodao-100 p-5">
                  {wholesaleMissing > 0 ? (
                    <p className="font-bold">Faltam <span className="text-rosa">{brl(wholesaleMissing)}</span> para o preço de atacado (pedido mínimo de {brl(wholesaleMin)}).</p>
                  ) : <p className="font-bold text-ok">Preço de atacado aplicado.</p>}
                  <div className="mt-3 h-3 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuemin={0} aria-valuemax={wholesaleMin} aria-valuenow={wholesaleMin - wholesaleMissing}>
                    <div className="h-full rounded-full bg-rosa transition-all" style={{ width: `${Math.min(100, ((wholesaleMin - wholesaleMissing) / wholesaleMin) * 100)}%` }} />
                  </div>
                </div>
              )}
              <ul className="flex flex-col divide-y divide-tinta/8 rounded-3xl bg-white px-4">
                {items.map((i, n) => {
                  const line = quote?.lines.find((l) => l.variant_id === i.variant_id);
                  const unit = line?.unit_price_cents ?? i.unit_price_cents;
                  return (
                    <li key={i.key} className="flex gap-3 py-4 sm:gap-4">
                      <Link href={`/produto/${i.product_slug}/`} className="size-20 shrink-0 overflow-hidden rounded-2xl sm:size-24"><ProductImage src={i.image} alt={i.product_name} seed={n} /></Link>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <p className="font-bold leading-snug">{i.product_name}</p>
                        <p className="text-sm text-tinta-soft">{i.variant_name}</p>
                        {i.customization?.nome && <p className="text-sm">Bordado: <strong className="text-rosa">{i.customization.nome}</strong>{i.customization.cor_linha && ` em ${i.customization.cor_linha}`}</p>}
                        {line && !line.available && <p className="text-sm font-bold text-erro">Indisponível nessa quantidade</p>}
                        <div className="mt-1 flex flex-wrap items-center gap-3">
                          <div className="flex h-11 items-center rounded-full border-2 border-tinta/15">
                            <button aria-label="Diminuir" onClick={() => cart.setQty(i.key, i.quantity - 1)} className="grid size-11 place-items-center"><Minus className="size-4" /></button>
                            <span className="w-6 text-center font-bold">{i.quantity}</span>
                            <button aria-label="Aumentar" onClick={() => cart.setQty(i.key, i.quantity + 1)} className="grid size-11 place-items-center"><Plus className="size-4" /></button>
                          </div>
                          <button onClick={() => cart.remove(i.key)} className="flex min-h-11 items-center gap-1 text-sm font-semibold text-tinta-soft hover:text-erro"><Trash2 className="size-4" aria-hidden /> Remover</button>
                        </div>
                      </div>
                      <p className="shrink-0 font-extrabold">{brl(i.quantity * unit)}</p>
                    </li>
                  );
                })}
              </ul>
              {hasEmb && (
                <div className="mt-4 rounded-3xl bg-white p-4">
                  <CheckField label="Conferi a grafia dos nomes bordados. Depois de bordado, o nome não pode ser trocado." checked={confirmEmb} onChange={(e) => setConfirmEmb(e.target.checked)} />
                </div>
              )}
            </div>

            <aside className="flex h-fit flex-col gap-5 rounded-3xl bg-nuvem p-5 sm:p-6">
              {/* Entrega */}
              <section>
                <h2 className="flex items-center gap-2 font-sans text-lg font-extrabold"><MapPin className="size-5" aria-hidden /> Entrega</h2>
                {!session ? (
                  <p className="mt-2 text-sm text-tinta-soft">Entre na sua conta para escolher o endereço e calcular o frete.</p>
                ) : (
                  <div className="mt-2 flex flex-col gap-2" role="radiogroup" aria-label="Onde receber">
                    {addresses.map((a) => (
                      <div key={a.id} className={cn("flex flex-wrap items-center gap-1 rounded-2xl bg-white py-1 pl-3 pr-1 ring-2", addressId === a.id ? "ring-rosa" : "ring-transparent")}>
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-2">
                          <input type="radio" name="end" checked={addressId === a.id} onChange={() => setAddressId(a.id)} className="mt-1 size-5 shrink-0 accent-rosa" />
                          <span className="min-w-0 text-sm"><strong className="block">{a.street}, {a.number}{a.complement ? ` - ${a.complement}` : ""}</strong>{a.district}, {a.city}/{a.state} · CEP {maskCep(a.cep)}</span>
                        </label>
                        <DeleteAddressButton id={a.id} onDeleted={() => {
                          setAddresses((l) => l.filter((x) => x.id !== a.id));
                          setAddressId((cur) => (cur === a.id ? addresses.find((x) => x.id !== a.id)?.id ?? "" : cur));
                        }} />
                      </div>
                    ))}
                    {settings?.pickup_enabled && (
                      <label className={cn("flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-3 ring-2", addressId === "RETIRADA" ? "ring-rosa" : "ring-transparent")}>
                        <input type="radio" name="end" checked={addressId === "RETIRADA"} onChange={() => setAddressId("RETIRADA")} className="mt-1 size-5 accent-rosa" />
                        <span className="text-sm"><strong className="flex items-center gap-1"><Store className="size-4" aria-hidden /> Retirar na fábrica (grátis)</strong>{settings.pickup_address ?? "São Paulo, SP"}</span>
                      </label>
                    )}
                    {newAddress ? (
                      <AddressForm makeDefault={!addresses.length} onCancel={() => setNewAddress(false)} onSaved={(a) => { setAddresses((l) => (l.some((x) => x.id === a.id) ? l : [a, ...l])); setAddressId(a.id); setNewAddress(false); }} />
                    ) : <Button variant="ghost" onClick={() => setNewAddress(true)}><Plus className="size-4" aria-hidden /> Novo endereço</Button>}
                  </div>
                )}
              </section>

              {/* Frete */}
              {address && (
                <section>
                  <h2 className="flex items-center gap-2 font-sans text-lg font-extrabold"><Truck className="size-5" aria-hidden /> Frete</h2>
                  {shipBusy && <p className="mt-2 text-sm text-tinta-soft">Calculando...</p>}
                  {shipErr && <p className="mt-2 text-sm text-erro">{shipErr}</p>}
                  {ship && ship.options.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-2" role="radiogroup" aria-label="Opções de frete">
                      {ship.options.map((o) => (
                        <li key={o.code}>
                          <label className={cn("flex cursor-pointer items-center gap-3 rounded-2xl bg-white p-3 ring-2", shipCode === o.code ? "ring-rosa" : "ring-transparent")}>
                            <input type="radio" name="frete" checked={shipCode === o.code} onChange={() => setShipCode(o.code)} className="size-5 accent-rosa" />
                            <span className="flex-1 text-sm"><strong className="block">{o.name}</strong>{o.days ? `Chega em até ${o.days} dias úteis depois da postagem` : ""}</span>
                            <strong className={o.price_cents === 0 ? "text-ok" : ""}>{o.price_cents === 0 ? "Grátis" : brl(o.price_cents)}</strong>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* Cupom */}
              <section>
                <h2 className="flex items-center gap-2 font-sans text-lg font-extrabold"><Tag className="size-5" aria-hidden /> Cupom</h2>
                <div className="mt-2 flex gap-2">
                  <input value={couponInput} onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCoupon(null); }} placeholder="Código do cupom" aria-label="Código do cupom"
                    className="h-12 min-w-0 flex-1 rounded-full border-2 border-tinta/12 bg-white px-4 font-bold uppercase focus:border-elefante-600 focus:outline-none" />
                  <Button variant="secondary" onClick={applyCoupon}>Aplicar</Button>
                </div>
                {coupon && <p className={cn("mt-2 text-sm font-semibold", coupon.valid ? "text-ok" : "text-erro")}>{coupon.message}</p>}
              </section>

              <label className="flex flex-col gap-1 text-sm font-bold">Observação (opcional)
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={400} placeholder="Ex.: é presente, entregar depois das 14h"
                  className="rounded-2xl border-2 border-tinta/12 bg-white p-3 font-normal focus:border-elefante-600 focus:outline-none" />
              </label>

              {/* Resumo */}
              <dl className="flex flex-col gap-1.5 border-t border-tinta/10 pt-4">
                <div className="flex justify-between"><dt>Subtotal{quote?.mode === "ATACADO" && " (atacado)"}</dt><dd className="font-bold">{brl(subtotal)}</dd></div>
                {discount > 0 && <div className="flex justify-between text-ok"><dt>Desconto ({coupon?.code})</dt><dd className="font-bold">−{brl(discount)}</dd></div>}
                <div className="flex justify-between"><dt>Frete</dt><dd className="font-bold">{addressId === "RETIRADA" ? "Retirada" : shipOpt ? (shipOpt.price_cents ? brl(shipOpt.price_cents) : "Grátis") : "—"}</dd></div>
                <div className="mt-1 flex justify-between text-2xl"><dt className="font-display">Total</dt><dd className="font-display">{brl(grand)}</dd></div>
                {settings?.payments_online_enabled && settings.max_installments > 1 && <p className="text-sm text-tinta-soft">ou em até {settings.max_installments}x no cartão</p>}
              </dl>

              {error && <Alert tone="error">{error}</Alert>}
              <Button onClick={placeOrder} loading={busy} className="min-h-14 text-lg">
                {!session ? "Entrar para finalizar" : settings?.payments_online_enabled ? "Fechar pedido e pagar" : "Fechar pedido"}
              </Button>
              <p className="text-center text-sm text-tinta-soft">
                {settings?.payments_online_enabled ? "Pix, cartão ou boleto pelo Mercado Pago, em ambiente seguro." : "Depois de fechar, você recebe o número do pedido e combina o pagamento pelo WhatsApp."}
              </p>
              <a href={whatsappLink(waMessage)} target="_blank" rel="noreferrer" className="text-center text-sm font-bold text-elefante-600 underline">Prefere fazer tudo pelo WhatsApp?</a>
            </aside>
          </div>
        )}
      </main>
      <StoreFooter />
    </>
  );
}

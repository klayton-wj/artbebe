"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus, ShoppingBag } from "lucide-react";
import { ProductImage } from "@/components/store/product-image";
import { ProductGrid } from "@/components/store/featured-products";
import { CheckField, SelectField, TextField } from "@/components/ui/field";
import { fetchProduct, fetchWholesalePrices, type Product } from "@/lib/catalog";
import { cart } from "@/lib/cart";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { ProductReviews, RatingSummary } from "@/components/store/reviews";
import { Gift } from "lucide-react";
import { brl, cn, whatsappLink } from "@/lib/utils";

const THREAD_HEX: Record<string, string> = { Rosa: "#d97f9b", Azul: "#4f93c2", Bege: "#a8865e", "Verde água": "#4fa69a", Cinza: "#7c8696" };

export function ProductDetail({ slug, initial }: { slug: string; initial?: Product | null }) {
  const [product, setProduct] = useState<Product | null | undefined>(initial ?? undefined);
  const [variantId, setVariantId] = useState(initial?.product_variants[0]?.id ?? "");
  const [photo, setPhoto] = useState(0);
  const [qty, setQty] = useState(1);
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [added, setAdded] = useState(false);
  const [wholesale, setWholesale] = useState<Record<string, number>>({});

  // Conta a visita (uma por produto por sessão) para medir quanto cada produto é visto x vendido
  useEffect(() => {
    if (!product?.id || !isSupabaseConfigured) return;
    const k = `artbebe:viu:${product.id}`;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* sem storage */ }
    getSupabase().rpc("track_product_view", { p_product_id: product.id }).then(() => {}, () => {});
  }, [product?.id]);

  useEffect(() => {
    fetchProduct(slug).then(async (p) => {
      if (!p && initial) return; // banco fora do ar: mantém a versão gerada no build
      setProduct(p);
      if (p?.product_variants[0]) setVariantId((cur) => (p.product_variants.some((x) => x.id === cur) ? cur : p.product_variants[0].id));
      if (p) setWholesale(await fetchWholesalePrices(p.product_variants.map((v) => v.id)));
    });
  }, [slug, initial]);

  const variant = useMemo(() => product?.product_variants.find((v) => v.id === variantId), [product, variantId]);

  if (product === undefined) return <div className="mx-auto max-w-7xl px-5 py-10"><div className="aspect-square max-w-xl animate-pulse rounded-3xl bg-nuvem" /></div>;
  if (!product || !variant) {
    return (
      <main className="mx-auto max-w-xl px-5 py-20 text-center">
        <h1 className="text-4xl">Produto não encontrado</h1>
        <Link href="/produtos/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-rosa px-6 font-extrabold text-white">Ver todos os produtos</Link>
      </main>
    );
  }

  const schema = product.customization_schema ?? [];
  const nameValue = custom["nome"]?.trim();
  const thread = custom["cor_linha"];
  const summary = schema.filter((f) => custom[f.key]?.trim()).map((f) => `${f.label}: ${custom[f.key].trim()}`).join(" | ");

  function validate() {
    const e: Record<string, string> = {};
    for (const f of schema) {
      const val = custom[f.key]?.trim() ?? "";
      if (f.required && !val) e[f.key] = `Preencha ${f.label.toLowerCase()}`;
      else if (f.max_length && val.length > f.max_length) e[f.key] = `Até ${f.max_length} caracteres`;
    }
    if (product!.is_customizable && !confirmed) e._confirm = "Confira a grafia e marque a caixa para continuar";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function addToCart() {
    if (!validate()) return;
    cart.add({
      variant_id: variant!.id, sku: variant!.sku, product_slug: product!.slug, product_name: product!.name,
      variant_name: variant!.name, image: product!.images[0] ?? null, unit_price_cents: variant!.retail_price_cents,
      quantity: qty, customization: product!.is_customizable ? Object.fromEntries(Object.entries(custom).map(([k, v]) => [k, v.trim()])) : undefined,
      customization_confirmed: product!.is_customizable ? confirmed : undefined,
    });
    setAdded(true);
  }

  const waText = `Oi! Quero comprar: ${qty}x ${product.name} (${variant.name})${summary ? ` — ${summary}` : ""}.`;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8">
      <nav aria-label="Você está em" className="text-sm text-tinta-soft">
        <Link href="/" className="hover:underline">Início</Link> /{" "}
        {product.categories && <><Link href={`/produtos/?categoria=${product.categories.slug}`} className="hover:underline">{product.categories.name}</Link> / </>}
        {product.name}
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <div>
          <div className="relative aspect-square overflow-hidden rounded-[2rem]">
            <ProductImage src={product.images[photo]} alt={product.name} />
            {product.is_customizable && nameValue && !product.images.length && (
              <p className="absolute inset-x-0 bottom-10 text-center text-6xl" style={{ fontFamily: "var(--font-script)", color: THREAD_HEX[thread ?? ""] ?? "#d97f9b" }}>{nameValue}</p>
            )}
          </div>
          {product.images.length > 1 && (
            <ul className="mt-3 flex gap-3">
              {product.images.map((img, i) => (
                <li key={img}><button onClick={() => setPhoto(i)} aria-label={`Foto ${i + 1}`} className={cn("size-20 overflow-hidden rounded-2xl ring-2", i === photo ? "ring-rosa" : "ring-transparent")}><ProductImage src={img} alt="" /></button></li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h1 className="text-4xl sm:text-5xl">{product.name}</h1>
          <RatingSummary productId={product.id} />
          <p className="mt-4">
            {variant.compare_at_price_cents && variant.compare_at_price_cents > variant.retail_price_cents && <span className="mr-3 text-lg text-tinta-soft line-through">{brl(variant.compare_at_price_cents)}</span>}
            <span className="font-display text-5xl font-bold">{brl(variant.retail_price_cents)}</span>
          </p>
          {wholesale[variant.id] !== undefined && (
            <p className="mt-1 text-lg font-extrabold text-rosa">Seu preço de atacado: {brl(wholesale[variant.id])} (pedido mínimo de R$&nbsp;500)</p>
          )}

          {product.product_variants.length > 1 && (
            <fieldset className="mt-8">
              <legend className="mb-3 font-bold">Opção</legend>
              <div className="flex flex-wrap gap-2">
                {product.product_variants.map((v) => (
                  <button key={v.id} type="button" onClick={() => setVariantId(v.id)} aria-pressed={v.id === variantId}
                    className={cn("rounded-full border-2 px-5 py-2.5 font-bold", v.id === variantId ? "border-tinta bg-tinta text-white" : "border-tinta/15 hover:border-tinta/40")}>
                    {v.name}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {product.is_customizable && (
            <fieldset className="mt-8 rounded-3xl bg-algodao-100 p-6">
              <legend className="sr-only">Personalização</legend>
              <p className="font-display text-2xl">Personalize o bordado</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {schema.map((f) => f.type === "select" ? (
                  <SelectField key={f.key} label={f.label} optional={!f.required} value={custom[f.key] ?? ""} error={errors[f.key]}
                    onChange={(e) => { setCustom({ ...custom, [f.key]: e.target.value }); setConfirmed(false); }}>
                    <option value="">Escolha</option>
                    {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                  </SelectField>
                ) : (
                  <TextField key={f.key} label={f.label} optional={!f.required} type={f.type === "date" ? "date" : "text"} maxLength={f.max_length}
                    value={custom[f.key] ?? ""} error={errors[f.key]} className={f.key === "observacao" ? "sm:col-span-2" : undefined}
                    hint={f.max_length ? `${(custom[f.key] ?? "").length}/${f.max_length}` : undefined}
                    onChange={(e) => { setCustom({ ...custom, [f.key]: e.target.value }); setConfirmed(false); }} />
                ))}
              </div>
              {nameValue && (
                <div className="mt-5 rounded-2xl bg-white p-4 text-center">
                  <p className="text-sm text-tinta-soft">Vai ficar assim:</p>
                  <p className="text-5xl" style={{ fontFamily: "var(--font-script)", color: THREAD_HEX[thread ?? ""] ?? "#d97f9b" }}>{nameValue}</p>
                </div>
              )}
              <CheckField className="mt-5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} error={errors._confirm}
                label={<>Conferi: o bordado será <strong>{nameValue || "(nome)"}</strong>{thread ? <> em linha <strong>{thread}</strong></> : null}, exatamente como escrevi.</>} />
            </fieldset>
          )}

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex h-14 items-center self-start rounded-full border-2 border-tinta/15">
              <button aria-label="Diminuir" onClick={() => setQty(Math.max(1, qty - 1))} className="grid size-12 place-items-center"><Minus className="size-5" /></button>
              <span className="w-8 text-center text-lg font-extrabold" aria-live="polite">{qty}</span>
              <button aria-label="Aumentar" onClick={() => setQty(qty + 1)} className="grid size-12 place-items-center"><Plus className="size-5" /></button>
            </div>
            <button onClick={addToCart} className="inline-flex min-h-14 w-full flex-1 items-center justify-center gap-2 rounded-full bg-rosa px-6 text-lg font-extrabold text-white hover:bg-rosa-escuro sm:w-auto">
              <ShoppingBag className="size-5" aria-hidden /> Adicionar ao carrinho
            </button>
          </div>
          {added && (
            <p className="mt-3 flex items-center gap-2 font-bold text-ok" role="status">
              <Check className="size-5" aria-hidden /> Adicionado. <Link href="/carrinho/" className="underline">Ver carrinho</Link>
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-5">
            <a href={whatsappLink(waText)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-bold text-elefante-600 hover:underline">Prefere comprar pelo WhatsApp?</a>
            <Link href={`/listas/?add=${variant.id}`} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-rosa hover:underline"><Gift className="size-4" aria-hidden /> Pôr na lista de chá de bebê</Link>
          </div>

          {product.production_days > 0 && (
            <p className="mt-6 rounded-2xl bg-nuvem p-4 text-[0.95rem]">Peça feita sob encomenda: produção em até <strong>{product.production_days} dias úteis</strong> depois da confirmação do pagamento, mais o prazo de entrega.</p>
          )}
          {product.description && (
            <div className="mt-8">
              <h2 className="text-2xl">Descrição</h2>
              <p className="mt-2 whitespace-pre-line text-tinta-soft">{product.description}</p>
            </div>
          )}
        </div>
      </div>

      <ProductReviews productId={product.id} />

      <section className="mt-20">
        <h2 className="mb-8 text-3xl">Você também pode gostar</h2>
        <ProductGrid featured limit={4} />
      </section>
    </main>
  );
}


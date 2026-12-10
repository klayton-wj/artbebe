"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag } from "lucide-react";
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

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2 lg:gap-10">
        <div className="min-w-0">
          <Gallery images={product.images} name={product.name} photo={photo} setPhoto={setPhoto}
            overlay={product.is_customizable && nameValue && !product.images.length ? (
              <p className="absolute inset-x-0 bottom-10 text-center text-6xl" style={{ fontFamily: "var(--font-script)", color: THREAD_HEX[thread ?? ""] ?? "#d97f9b" }}>{nameValue}</p>
            ) : null} />
        </div>

        <div className="min-w-0">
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


/** Foto grande que desliza com o dedo (celular) ou pelas setas, e miniaturas que rolam dentro da tela. */
function Gallery({ images, name, photo, setPhoto, overlay }: { images: string[]; name: string; photo: number; setPhoto: (i: number) => void; overlay: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLUListElement>(null);
  const list = images.length ? images : [null];

  function show(i: number) {
    const el = track.current;
    const n = Math.max(0, Math.min(list.length - 1, i));
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
    setPhoto(n);
  }
  function onScroll() {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== photo) setPhoto(i);
  }
  // Mantém a miniatura escolhida visível na fileira
  useEffect(() => {
    const t = thumbs.current?.children[photo] as HTMLElement | undefined;
    const box = thumbs.current;
    if (t && box) box.scrollTo({ left: t.offsetLeft - box.clientWidth / 2 + t.clientWidth / 2, behavior: "smooth" });
  }, [photo]);

  return (
    <div>
      <div className="relative">
        <div ref={track} onScroll={onScroll} className="no-scrollbar flex aspect-square snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-[2rem] bg-nuvem"
          aria-label={`Fotos de ${name}`} aria-roledescription="galeria" tabIndex={0}
          onKeyDown={(e) => { if (e.key === "ArrowRight") show(photo + 1); if (e.key === "ArrowLeft") show(photo - 1); }}>
          {list.map((src, i) => (
            <div key={`${src}-${i}`} className="relative size-full shrink-0 snap-center" aria-hidden={i !== photo}>
              <ProductImage src={src} alt={list.length > 1 ? `${name}, foto ${i + 1} de ${list.length}` : name} />
            </div>
          ))}
        </div>
        {overlay}
        {list.length > 1 && (
          <>
            <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-tinta/75 px-3 py-1 text-sm font-bold text-white">{photo + 1} / {list.length}</span>
            <button type="button" onClick={() => show(photo - 1)} disabled={photo === 0} aria-label="Foto anterior"
              className="absolute left-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow-md disabled:opacity-0 sm:grid"><ChevronLeft className="size-6" /></button>
            <button type="button" onClick={() => show(photo + 1)} disabled={photo === list.length - 1} aria-label="Próxima foto"
              className="absolute right-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow-md disabled:opacity-0 sm:grid"><ChevronRight className="size-6" /></button>
          </>
        )}
      </div>
      {list.length > 1 && (
        <ul ref={thumbs} className="no-scrollbar relative mt-3 flex gap-2.5 overflow-x-auto pb-1">
          {images.map((img, i) => (
            <li key={`${img}-${i}`} className="shrink-0">
              <button type="button" onClick={() => show(i)} aria-label={`Ver foto ${i + 1}`} aria-current={i === photo}
                className={cn("block size-16 overflow-hidden rounded-xl ring-2 ring-offset-2 ring-offset-leite transition sm:size-20", i === photo ? "ring-rosa" : "ring-transparent opacity-70 hover:opacity-100")}>
                <ProductImage src={img} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

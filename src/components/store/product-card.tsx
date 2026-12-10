import Link from "next/link";
import { ProductImage } from "./product-image";
import { minPrice, productHref, type Product } from "@/lib/catalog";
import { brl, cn } from "@/lib/utils";

const TINTS = ["bg-algodao-100", "bg-elefante-100", "bg-sol-100", "bg-menta-100"];

/** Cartão de prateleira: foto, selos (desconto, bordado), preço riscado, preço e botão. */
export function ProductCard({ product, seed = 0, wholesaleFrom }: { product: Product; seed?: number; wholesaleFrom?: number }) {
  const price = minPrice(product);
  const many = product.product_variants.filter((v) => v.active).length > 1;
  const compare = product.product_variants.find((v) => v.active && v.retail_price_cents === price)?.compare_at_price_cents
    ?? product.product_variants[0]?.compare_at_price_cents;
  const off = compare && compare > price ? Math.round((1 - price / compare) * 100) : 0;
  return (
    <Link href={productHref(product.slug)} className="group flex h-full flex-col rounded-[1.5rem] bg-white p-2 sm:rounded-[1.75rem] sm:p-3 shadow-[0_1px_0_rgba(31,51,84,.06),0_12px_30px_-18px_rgba(31,51,84,.35)] transition-transform hover:-translate-y-1">
      <div className={cn("relative aspect-square overflow-hidden rounded-[1.4rem]", TINTS[seed % TINTS.length])}>
        <ProductImage src={product.images[0]} alt={product.name} seed={seed} className="transition-transform duration-500 group-hover:scale-105" />
        <div className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
          {off >= 5 && <span className="rounded-full bg-rosa px-2.5 py-1 text-xs font-black text-white">{off}% OFF</span>}
          {product.is_customizable && <span className="rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-rosa">Com nome bordado</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col px-1.5 pb-1 pt-3">
        <h3 className="line-clamp-2 min-h-[2.6em] font-sans text-[0.95rem] font-bold leading-snug group-hover:text-rosa">{product.name}</h3>
        <p className="mt-2 min-h-5 text-sm text-tinta-soft">{off >= 5 && compare ? <span className="line-through">{brl(compare)}</span> : many ? "a partir de" : " "}</p>
        <p className="font-display text-xl leading-tight text-tinta sm:text-2xl">{brl(price)}</p>
        {wholesaleFrom !== undefined && <p className="text-sm font-extrabold text-rosa">Atacado: {brl(wholesaleFrom)}</p>}
        <span className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-tinta px-2 text-sm font-extrabold sm:min-h-12 sm:text-[0.95rem] text-white transition-colors group-hover:bg-rosa">
          {many ? "Ver opções" : "Comprar"}
        </span>
      </div>
    </Link>
  );
}

import Link from "next/link";
import { ProductImage } from "./product-image";
import { minPrice, productHref, type Product } from "@/lib/catalog";
import { brl } from "@/lib/utils";

export function ProductCard({ product, seed = 0, wholesaleFrom }: { product: Product; seed?: number; wholesaleFrom?: number }) {
  const price = minPrice(product);
  const many = product.product_variants.filter((v) => v.active).length > 1;
  const compare = product.product_variants[0]?.compare_at_price_cents;
  return (
    <Link href={productHref(product.slug)} className="group flex flex-col">
      <div className="relative aspect-square overflow-hidden rounded-3xl">
        <ProductImage src={product.images[0]} alt={product.name} seed={seed} className="transition-transform duration-500 group-hover:scale-105" />
        {product.is_customizable && (
          <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-extrabold text-rosa">Bordado com nome</span>
        )}
      </div>
      <h3 className="mt-3 font-sans text-base font-bold leading-snug group-hover:text-rosa">{product.name}</h3>
      <p className="mt-1">
        {compare && compare > price && <span className="mr-2 text-sm text-tinta-soft line-through">{brl(compare)}</span>}
        <span className="text-sm text-tinta-soft">{many ? "a partir de " : ""}</span>
        <span className="text-xl font-extrabold">{brl(price)}</span>
      </p>
      {wholesaleFrom !== undefined && (
        <p className="text-sm font-bold text-rosa">Atacado: {brl(wholesaleFrom)}</p>
      )}
    </Link>
  );
}

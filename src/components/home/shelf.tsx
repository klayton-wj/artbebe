"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ProductCard } from "@/components/store/product-card";
import { fetchProducts, fetchWholesalePrices, type Product } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { SectionTitle } from "./wave";

function useProducts(opts: { featured?: boolean; categorySlug?: string }) {
  const [list, setList] = useState<Product[] | null>(null);
  const [ws, setWs] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    setList(null);
    fetchProducts(opts).then(async (l) => {
      if (!alive) return;
      setList(l);
      setWs(await fetchWholesalePrices(l.flatMap((p) => p.product_variants.map((v) => v.id))));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.featured, opts.categorySlug]);
  return { list, ws };
}

/** Prateleira que rola de lado, com setas no computador. */
export function ProductRow({ list, ws }: { list: Product[] | null; ws: Record<string, number> }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="relative">
      <div ref={ref} className="no-scrollbar -mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-6 pt-1" aria-busy={!list}>
        {(list ?? Array.from({ length: 4 }, () => null)).map((p, i) => (
          <div key={p?.id ?? i} className="w-[68vw] max-w-72 shrink-0 snap-start sm:w-64">
            {p ? (
              <ProductCard product={p} seed={i} wholesaleFrom={(() => { const v = p.product_variants.map((x) => ws[x.id]).filter((x): x is number => x !== undefined); return v.length ? Math.min(...v) : undefined; })()} />
            ) : <div className="aspect-[3/5] animate-pulse rounded-[1.75rem] bg-white" />}
          </div>
        ))}
        {list && !list.length && <p className="rounded-3xl bg-white p-8 text-tinta-soft">Nenhum produto aqui ainda.</p>}
      </div>
      <button onClick={() => move(-1)} aria-label="Ver produtos anteriores" className="absolute -left-5 top-1/3 hidden size-12 place-items-center rounded-full bg-white shadow-md hover:bg-elefante-100 lg:grid"><ChevronLeft className="size-6" /></button>
      <button onClick={() => move(1)} aria-label="Ver mais produtos" className="absolute -right-5 top-1/3 hidden size-12 place-items-center rounded-full bg-white shadow-md hover:bg-elefante-100 lg:grid"><ChevronRight className="size-6" /></button>
    </div>
  );
}

export function FeaturedShelf() {
  const { list, ws } = useProducts({ featured: true });
  return (
    <section className="mx-auto max-w-7xl px-5 pt-16" aria-labelledby="queridinhos-h">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <SectionTitle kicker="as mamães amam">
          <span id="queridinhos-h">Os queridinhos</span>
        </SectionTitle>
        <Link href="/produtos/" className="shrink-0 rounded-full border-2 border-tinta/15 px-5 py-2 font-extrabold hover:border-tinta">Ver tudo</Link>
      </div>
      <ProductRow list={list} ws={ws} />
    </section>
  );
}

const TABS = [
  { slug: "kits-de-berco", label: "Kits de berço", on: "bg-algodao" },
  { slug: "lencois", label: "Lençóis", on: "bg-elefante" },
  { slug: "ninhos-almofadas", label: "Ninhos e almofadas", on: "bg-sol" },
  { slug: "fraldas", label: "Fraldas e paninhos", on: "bg-menta" },
];

/** Prateleira com abas por categoria. */
export function CategoryShelf() {
  const [tab, setTab] = useState(TABS[0].slug);
  const { list, ws } = useProducts({ categorySlug: tab });
  return (
    <section className="mx-auto max-w-7xl px-5 pt-16" aria-labelledby="quartinho-h">
      <SectionTitle kicker="tudo combinando"><span id="quartinho-h">Monte o quartinho</span></SectionTitle>
      <div role="tablist" aria-label="Categorias" className="no-scrollbar -mx-5 mt-6 flex gap-2 overflow-x-auto px-5 pb-4">
        {TABS.map((t) => (
          <button key={t.slug} role="tab" aria-selected={tab === t.slug} onClick={() => setTab(t.slug)}
            className={cn("min-h-12 shrink-0 rounded-full px-5 font-extrabold transition-colors", tab === t.slug ? cn(t.on, "text-tinta") : "bg-white text-tinta-soft hover:text-tinta")}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel"><ProductRow list={list} ws={ws} /></div>
      <Link href={`/produtos/?categoria=${tab}`} className="font-extrabold text-rosa hover:underline">Ver todos de {TABS.find((t) => t.slug === tab)?.label.toLowerCase()}</Link>
    </section>
  );
}

"use client";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { FloatingProduct } from "./floating-product";
import { useFeatured } from "./use-catalog";
import { minPrice, productHref } from "@/lib/catalog";
import { brl, cn } from "@/lib/utils";

const TINTS = ["bg-linho", "bg-elefante-100", "bg-algodao-100", "bg-nuvem"];

/** Coleção em trilho horizontal: a página rola para baixo e os produtos deslizam para o lado. */
export function ProductRail() {
  const products = useFeatured();
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [distance, setDistance] = useState(0);

  useLayoutEffect(() => {
    const measure = () => setDistance(Math.max(0, (track.current?.scrollWidth ?? 0) - window.innerWidth));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [products.length]);

  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end end"] });
  const x = useTransform(scrollYProgress, [0, 1], [0, -distance]);

  return (
    <section ref={section} style={{ height: `calc(100svh + ${distance}px)` }} className="relative" aria-label="Coleção">
      <div className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden">
        <div className="mx-auto mb-8 flex w-full max-w-7xl items-end justify-between px-5">
          <h2 className="text-6xl sm:text-8xl">A coleção</h2>
          <Link href="/produtos/" className="mb-3 font-bold underline-offset-4 hover:underline">Ver todos os produtos</Link>
        </div>
        <motion.div ref={track} style={{ x }} className="flex gap-6 pl-5 pr-[10vw] lg:pl-[max(1.25rem,calc((100vw-80rem)/2+1.25rem))]">
          {products.map((p, i) => (
            <Link key={p.id} href={productHref(p.slug)}
              className={cn("group relative flex h-[62svh] w-[78vw] shrink-0 flex-col justify-between overflow-hidden rounded-[2.5rem] p-7 sm:w-[46vw] lg:w-[30vw]", TINTS[i % TINTS.length])}>
              <span className="text-sm font-semibold text-tinta-soft">{p.categories?.name}</span>
              <div className="flex flex-1 items-center justify-center py-4 transition-transform duration-700 group-hover:-translate-y-2 group-hover:rotate-[-2deg]">
                <FloatingProduct cutout={p.cutout_url} photo={p.images[0]} alt={p.name} className="max-h-[34svh] w-auto max-w-[85%]" />
              </div>
              <div>
                <h3 className="text-3xl leading-tight sm:text-4xl">{p.name}</h3>
                <p className="mt-2 flex items-baseline gap-2">
                  {p.product_variants[0]?.compare_at_price_cents && <span className="text-sm text-tinta-soft line-through">{brl(p.product_variants[0].compare_at_price_cents)}</span>}
                  <span className="text-xl font-bold">{brl(minPrice(p))}</span>
                </p>
              </div>
            </Link>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

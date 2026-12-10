"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { ProductGrid } from "@/components/store/featured-products";
import { fetchCategories, DEMO_CATEGORIES, type Category } from "@/lib/catalog";
import { cn } from "@/lib/utils";

function Lista() {
  const params = useSearchParams();
  const categoria = params.get("categoria") ?? undefined;
  const q = params.get("q") ?? undefined;
  const [cats, setCats] = useState<Category[]>(DEMO_CATEGORIES);
  useEffect(() => { fetchCategories().then(setCats); }, []);
  const current = cats.find((c) => c.slug === categoria);

  return (
    <main className="mx-auto max-w-7xl px-5 py-10">
      <nav aria-label="Você está em" className="text-sm text-tinta-soft"><Link href="/" className="hover:underline">Início</Link> / {current?.name ?? "Produtos"}</nav>
      <h1 className="mt-2 text-4xl sm:text-5xl">{q ? `Resultados para "${q}"` : current?.name ?? "Todos os produtos"}</h1>
      <ul className="no-scrollbar -mx-5 mt-6 flex gap-2 overflow-x-auto px-5 pb-1">
        <li><Link href="/produtos/" className={cn("block whitespace-nowrap rounded-full px-4 py-2 font-bold", !categoria ? "bg-tinta text-white" : "bg-nuvem hover:bg-elefante-100")}>Todos</Link></li>
        {cats.map((c) => (
          <li key={c.id}><Link href={`/produtos/?categoria=${c.slug}`} className={cn("block whitespace-nowrap rounded-full px-4 py-2 font-bold", categoria === c.slug ? "bg-tinta text-white" : "bg-nuvem hover:bg-elefante-100")}>{c.name}</Link></li>
        ))}
      </ul>
      <div className="mt-10"><ProductGrid categorySlug={categoria} q={q} /></div>
    </main>
  );
}

export default function ProdutosPage() {
  return (
    <>
      <StoreHeader />
      <Suspense><Lista /></Suspense>
      <StoreFooter />
      <WhatsAppFloat />
    </>
  );
}

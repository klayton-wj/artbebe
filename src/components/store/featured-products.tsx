"use client";
import { useEffect, useState } from "react";
import { ProductCard } from "./product-card";
import { fetchProducts, fetchWholesalePrices, type Product } from "@/lib/catalog";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

export function ProductGrid({ categorySlug, q, featured, limit }: { categorySlug?: string; q?: string; featured?: boolean; limit?: number }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [wholesale, setWholesale] = useState<Record<string, number>>({});

  useEffect(() => {
    let alive = true;
    setProducts(null);
    fetchProducts({ categorySlug, q, featured }).then(async (list) => {
      if (!alive) return;
      const shown = limit ? list.slice(0, limit) : list;
      // Registra o termo buscado (sem dado pessoal) para o painel ver o que os clientes procuram
      if (q && q.trim().length >= 2 && isSupabaseConfigured) getSupabase().rpc("log_search", { p_term: q, p_results: list.length }).then(() => {}, () => {});
      setProducts(shown);
      setWholesale(await fetchWholesalePrices(shown.flatMap((p) => p.product_variants.map((v) => v.id))));
    });
    return () => { alive = false; };
  }, [categorySlug, q, featured, limit]);

  if (!products) {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4" aria-busy>
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="aspect-square animate-pulse rounded-3xl bg-nuvem" />)}
      </div>
    );
  }
  if (!products.length) {
    return <p className="rounded-3xl bg-nuvem p-8 text-center text-tinta-soft">Nenhum produto encontrado. Tente outra busca ou fale com a gente no WhatsApp.</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p, i) => {
        const ws = p.product_variants.map((v) => wholesale[v.id]).filter((x): x is number => x !== undefined);
        return <ProductCard key={p.id} product={p} seed={i} wholesaleFrom={ws.length ? Math.min(...ws) : undefined} />;
      })}
    </div>
  );
}

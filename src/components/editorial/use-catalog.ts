"use client";
import { useEffect, useState } from "react";
import { DEMO_PRODUCTS, fetchProducts, type Product } from "@/lib/catalog";

/** Catálogo da vitrine: começa com o de reserva (sem tela vazia) e troca pelo do banco. */
export function useFeatured() {
  const [list, setList] = useState<Product[]>(DEMO_PRODUCTS);
  useEffect(() => { fetchProducts({ featured: true }).then((l) => l.length && setList(l)); }, []);
  return list;
}
export const pick = (list: Product[], slug: string) => list.find((p) => p.slug === slug) ?? list[0];

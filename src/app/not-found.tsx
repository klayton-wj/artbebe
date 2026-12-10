"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { ProductDetail } from "@/components/store/product-detail";

// Produto cadastrado no painel depois do último build ainda não tem página estática:
// o servidor devolve esta 404 e ela mostra o produto direto do banco.
export default function NotFound() {
  const [slug, setSlug] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
    const path = window.location.pathname.slice(base.length);
    const m = path.match(/^\/produto\/([a-z0-9-]+)\/?$/);
    setSlug(m ? m[1] : null);
  }, []);

  if (slug) {
    return (<><StoreHeader /><ProductDetail slug={slug} /><StoreFooter /><WhatsAppFloat /></>);
  }
  return (
    <>
      <StoreHeader />
      <main className="grid min-h-[60vh] place-items-center px-5 text-center">
        {slug === null && (
          <div>
            <h1 className="text-4xl">Página não encontrada</h1>
            <p className="mt-3 text-tinta-soft">O endereço pode ter mudado. Veja nossos produtos.</p>
            <Link href="/produtos/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-rosa px-6 font-extrabold text-white">Ver produtos</Link>
          </div>
        )}
      </main>
      <StoreFooter />
    </>
  );
}

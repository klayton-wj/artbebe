"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { ProductDetail } from "@/components/store/product-detail";

// Compatibilidade com links antigos (/produto/?p=slug). O endereço oficial é /produto/slug/.
function BySlug() {
  const slug = useSearchParams().get("p") ?? "";
  return <ProductDetail slug={slug} />;
}

export default function ProdutoPage() {
  return (
    <>
      <StoreHeader />
      <Suspense><BySlug /></Suspense>
      <StoreFooter />
      <WhatsAppFloat />
    </>
  );
}

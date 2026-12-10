import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { ProductDetail } from "@/components/store/product-detail";
import { buildProducts, SITE_URL } from "@/lib/catalog-build";
import { imageUrl, minPrice } from "@/lib/catalog";

// Página gerada no build para cada produto ativo (o Google lê o HTML pronto).
// Produto novo cadastrado depois do build abre pela página 404 inteligente até o próximo build.
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await buildProducts()).map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = (await buildProducts()).find((x) => x.slug === slug);
  if (!p) return {};
  const title = p.seo_title || `${p.name} | Art Bebê`;
  const description = p.seo_description || (p.description ?? "").replace(/\s+/g, " ").slice(0, 155);
  const image = imageUrl(p.images[0]);
  return {
    title: { absolute: title },
    description,
    keywords: p.tags,
    alternates: { canonical: `${SITE_URL}/produto/${p.slug}/` },
    openGraph: { type: "website", title, description, url: `${SITE_URL}/produto/${p.slug}/`, images: image ? [{ url: image, width: 1024, height: 1024 }] : [] },
    twitter: { card: "summary_large_image", title, description, images: image ? [image] : [] },
  };
}

export default async function ProdutoSlugPage({ params }: Props) {
  const { slug } = await params;
  const p = (await buildProducts()).find((x) => x.slug === slug);
  if (!p) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description,
    image: p.images.map((i) => imageUrl(i)).filter(Boolean),
    sku: p.product_variants[0]?.sku,
    brand: { "@type": "Brand", name: "Art Bebê" },
    category: p.categories?.name,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "BRL",
      lowPrice: (minPrice(p) / 100).toFixed(2),
      highPrice: (Math.max(...p.product_variants.map((v) => v.retail_price_cents)) / 100).toFixed(2),
      offerCount: p.product_variants.length,
      availability: "https://schema.org/InStock",
      url: `${SITE_URL}/produto/${p.slug}/`,
      seller: { "@type": "Organization", name: "Art Bebê" },
    },
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Início", item: `${SITE_URL}/` },
      ...(p.categories ? [{ "@type": "ListItem", position: 2, name: p.categories.name, item: `${SITE_URL}/produtos/?categoria=${p.categories.slug}` }] : []),
      { "@type": "ListItem", position: p.categories ? 3 : 2, name: p.name, item: `${SITE_URL}/produto/${p.slug}/` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <StoreHeader />
      <ProductDetail slug={p.slug} initial={p} />
      <StoreFooter />
      <WhatsAppFloat />
    </>
  );
}

import type { MetadataRoute } from "next";
import { buildProducts, SITE_URL } from "@/lib/catalog-build";
import { DEMO_CATEGORIES } from "@/lib/catalog";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const products = await buildProducts();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/produtos/`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/revenda/`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/trocas/`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/privacidade/`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    ...DEMO_CATEGORIES.map((c) => ({ url: `${SITE_URL}/produtos/?categoria=${c.slug}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...products.map((p) => ({ url: `${SITE_URL}/produto/${p.slug}/`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 })),
  ];
}

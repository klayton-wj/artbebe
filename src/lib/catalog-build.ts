// Leitura do catálogo NA HORA DO BUILD (GitHub Actions), para gerar as páginas
// de produto estáticas que o Google indexa. Usa a REST API pública (anon + RLS).
import { DEMO_PRODUCTS, type Product } from "./catalog";

const SELECT =
  "id,name,slug,description,images,is_customizable,customization_schema,production_days,sold_retail,featured,category_id,cutout_url,seo_title,seo_description,tags,reference,dimensions,categories(name,slug),product_variants(id,sku,name,attributes,retail_price_cents,compare_at_price_cents,active,sort_order)";

let cache: Promise<Product[]> | null = null;

export function buildProducts(): Promise<Product[]> {
  if (cache) return cache;
  cache = (async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return DEMO_PRODUCTS;
    try {
      const res = await fetch(`${url}/rest/v1/products?select=${SELECT}&active=eq.true&order=name`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      if (!res.ok) throw new Error(String(res.status));
      const list = (await res.json()) as Product[];
      return list.length ? list.map((p) => ({ ...p, product_variants: p.product_variants.filter((v) => v.active) })) : DEMO_PRODUCTS;
    } catch (err) {
      console.warn("[build] catálogo indisponível, usando o de reserva:", err);
      return DEMO_PRODUCTS;
    }
  })();
  return cache;
}

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://artbebe.com.br").replace(/\/$/, "");

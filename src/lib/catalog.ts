// Leitura do catálogo público (RLS deixa anon ver só o que está ativo).
import { getSupabase, isSupabaseConfigured } from "./supabase/client";

export type Category = { id: string; name: string; slug: string; image_url: string | null; sort_order: number };
export type Variant = {
  id: string; sku: string; name: string; attributes: Record<string, string>;
  retail_price_cents: number; compare_at_price_cents: number | null; active: boolean; sort_order: number;
};
export type CustomField = { key: string; label: string; type: "text" | "select" | "date"; required?: boolean; max_length?: number; options?: string[] };
export type Product = {
  id: string; name: string; slug: string; description: string | null; images: string[];
  is_customizable: boolean; customization_schema: CustomField[]; production_days: number;
  sold_retail: boolean; featured: boolean; category_id: string | null;
  cutout_url?: string | null; // foto recortada (fundo transparente) para o efeito flutuante
  seo_title?: string | null; seo_description?: string | null; tags?: string[]; reference?: string | null; dimensions?: string | null;
  categories?: { name: string; slug: string } | null;
  product_variants: Variant[];
};
export type Banner = {
  id: string; title: string; subtitle: string | null; cta_label: string | null; cta_href: string | null;
  image_url: string | null; image_mobile_url: string | null; text_side: "left" | "right" | "center"; dark_text: boolean;
  side_image_url?: string | null; theme?: "azul" | "rosa" | "linho" | "branco";
};

const PRODUCT_SELECT =
  "id, name, slug, description, images, is_customizable, customization_schema, production_days, sold_retail, featured, category_id, cutout_url, seo_title, seo_description, tags, reference, dimensions, categories(name, slug), product_variants(id, sku, name, attributes, retail_price_cents, compare_at_price_cents, active, sort_order)";

/** Caminho no bucket "produtos" ou link completo -> URL pública. */
export function imageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (path.startsWith("/")) return `${process.env.NEXT_PUBLIC_BASE_PATH || ""}${path}`; // arquivo do próprio site (public/)
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base}/storage/v1/object/public/produtos/${path.replace(/^\/+/, "")}`;
}

export const productHref = (slug: string) => `/produto/${slug}/`;

export const minPrice = (p: Product) => {
  const prices = p.product_variants.filter((v) => v.active).map((v) => v.retail_price_cents);
  return prices.length ? Math.min(...prices) : 0;
};

// ---- Catálogo de reserva (mesmo de supabase/catalogo_artbebe.sql) ----
// Usado quando o Supabase não responde, para o site nunca abrir vazio.
const IMG = "https://dcdn-us.mitiendanube.com/stores/002/736/389/products/";
export const DEMO_CATEGORIES: Category[] = [
  { id: "c1", name: "Kits de Berço", slug: "kits-de-berco", image_url: IMG + "whatsapp-image-2024-06-05-at-13-29-28-7dcf5c5fc669f5facf17218193678105-1024-1024.webp", sort_order: 1 },
  { id: "c2", name: "Lençóis", slug: "lencois", image_url: IMG + "lencol-fe413f26f3357f5ad717116694080538-1024-1024.webp", sort_order: 2 },
  { id: "c3", name: "Ninhos e Almofadas", slug: "ninhos-almofadas", image_url: IMG + "whatsapp-image-2024-06-06-at-09-12-57-c94cb85caecc9d90f917199188127925-1024-1024.webp", sort_order: 3 },
  { id: "c4", name: "Fraldas e Panos de Boca", slug: "fraldas", image_url: IMG + "pano-de-boca-malha-rosa-30e0e45e8f88ca43f417116683647232-1024-1024.webp", sort_order: 4 },
];
const v = (id: string, name: string, price: number, compare: number | null = null): Variant => ({ id, sku: id, name, attributes: {}, retail_price_cents: price, compare_at_price_cents: compare, active: true, sort_order: 0 });
const cat = (slug: string) => { const c = DEMO_CATEGORIES.find((x) => x.slug === slug)!; return { name: c.name, slug: c.slug }; };
const base = { is_customizable: false, customization_schema: [] as CustomField[], production_days: 0, sold_retail: true, featured: true };
export const DEMO_PRODUCTS: Product[] = [
  { ...base, id: "p1", name: "Kit de Berço em Linho", slug: "kit-de-berco-em-linho", description: "Kit berço Art Bebê com 6 peças, feito em linho macio e de alta qualidade. Tamanho padrão americano.", images: [IMG + "whatsapp-image-2024-06-05-at-13-29-28-7dcf5c5fc669f5facf17218193678105-1024-1024.webp", IMG + "whatsapp-image-2024-06-05-at-13-29-28-1-06ca13058883c8b22717218193932793-1024-1024.webp"], category_id: "c1", categories: cat("kits-de-berco"), product_variants: [v("AB-441", "Padrão americano — 6 peças", 55000, 75000)] },
  { ...base, id: "p2", name: "Almofada de Amamentação Realeza", slug: "almofada-de-amamentacao-realeza", description: "Almofada ergonômica que facilita a amamentação. 55 x 62 cm.", images: [IMG + "almofada-realeza-terracota-09b674192c9a26997117116679066924-1024-1024.webp"], category_id: "c3", categories: cat("ninhos-almofadas"), product_variants: ["Terracota", "Marinho", "Azul claro", "Branco", "Rosa", "Verde Militar"].map((c) => v("AB-492-" + c, c, 13500, 15000)) },
  { ...base, id: "p3", name: "Ninho Redutor Realeza 2 Peças", slug: "ninho-redutor-realeza", description: "Ninho redutor com 2 peças e pompom, para os primeiros meses.", images: [IMG + "whatsapp-image-2024-06-06-at-09-12-57-c94cb85caecc9d90f917199188127925-1024-1024.webp"], category_id: "c3", categories: cat("ninhos-almofadas"), product_variants: [v("AB-301", "Tamanho único", 19000, 24000)] },
  { ...base, id: "p4", name: "Jogo de Lençol Berço Americano Bolinha 3 Peças", slug: "jogo-lencol-berco-americano-bolinha", description: "Jogo de 3 peças com estampa de bolinhas: lençol de cima, lençol com elástico e fronha.", images: [IMG + "lencol-fe413f26f3357f5ad717116694080538-1024-1024.webp", IMG + "img-20230424-wa0087-600af266a1637f780617116694588365-1024-1024.webp"], category_id: "c2", categories: cat("lencois"), product_variants: ["Azul claro", "Rosa", "Bege", "Cinza", "Verde", "Marinho", "Lavanda", "Rosê"].map((c) => v("AB-5500-" + c, c, 13500, 15000)) },
  { ...base, id: "p5", name: "Kit Pano de Boca em Malha Bolinha 2 Peças", slug: "kit-pano-de-boca-malha-bolinha", description: "Kit com 2 paninhos de boca em malha macia de bolinhas. 35 x 35 cm.", images: [IMG + "pano-de-boca-malha-rosa-30e0e45e8f88ca43f417116683647232-1024-1024.webp"], category_id: "c4", categories: cat("fraldas"), product_variants: [v("AB-5205-ROSA", "Rosa", 3000, 3800)] },
  { ...base, id: "p6", name: "Lençol com Elástico", slug: "lencol-com-elastico", description: "Lençol com elástico padrão americano em malha 100% algodão. 70 x 130 x 10 cm.", images: [IMG + "image-3ac426e8250c7c93ec17218480828679-1024-1024.webp"], category_id: "c2", categories: cat("lencois"), product_variants: ["Branco", "Verde", "Amarelo"].map((c) => v("AB-LEN-" + c, c, 990, 1500)) },
];
const B = (id: string, title: string, subtitle: string, cta_label: string, cta_href: string, side: string, theme: Banner["theme"]): Banner =>
  ({ id, title, subtitle, cta_label, cta_href, image_url: null, image_mobile_url: null, text_side: "left", dark_text: true, side_image_url: side, theme });
export const DEMO_BANNERS: Banner[] = [
  B("b1", "Kit de berço em linho", "Seis peças para deixar o quartinho pronto. De R$ 750 por R$ 550, com frete grátis.", "Ver o kit", "/produto/kit-de-berco-em-linho/", DEMO_PRODUCTS[0].images[0], "linho"),
  B("b2", "Abraço de mãe tem apoio", "Almofada de amamentação Realeza em 6 cores. Conforto para a mamãe e para o bebê.", "Escolher a cor", "/produto/almofada-de-amamentacao-realeza/", DEMO_PRODUCTS[1].images[0], "rosa"),
  B("b3", "Lençóis em 8 cores", "Jogo de 3 peças com estampa de bolinhas para berço americano. Feito na nossa fábrica em São Paulo.", "Ver as cores", "/produto/jogo-lencol-berco-americano-bolinha/", DEMO_PRODUCTS[3].images[0], "azul"),
  B("b4", "Monte sua revenda com R$ 500", "Preço de fábrica para lojas e revendedoras. Cadastro com CNPJ e aprovação em até 1 dia útil.", "Quero revender", "/revenda/", DEMO_PRODUCTS[5].images[0], "branco"),
];

export async function fetchCategories(): Promise<Category[]> {
  if (!isSupabaseConfigured) return DEMO_CATEGORIES;
  const { data, error } = await getSupabase().from("categories").select("id, name, slug, image_url, sort_order").eq("active", true).order("sort_order");
  if (error || !data?.length) return DEMO_CATEGORIES;
  return data as Category[];
}

export async function fetchBanners(): Promise<Banner[]> {
  if (!isSupabaseConfigured) return DEMO_BANNERS;
  const { data, error } = await getSupabase().from("banners").select("*").order("sort_order");
  if (error || !data?.length) return DEMO_BANNERS; // sem a migration 0005 ainda: usa os padrões
  return data as Banner[];
}

export async function fetchProducts(opts: { featured?: boolean; categorySlug?: string; q?: string } = {}): Promise<Product[]> {
  const filterDemo = (list: Product[]) =>
    list.filter((p) =>
      (!opts.categorySlug || p.categories?.slug === opts.categorySlug) &&
      (!opts.q || p.name.toLowerCase().includes(opts.q.toLowerCase())));
  if (!isSupabaseConfigured) return filterDemo(DEMO_PRODUCTS);
  let query = getSupabase().from("products").select(PRODUCT_SELECT).eq("active", true).order("featured", { ascending: false }).order("name");
  if (opts.featured) query = query.eq("featured", true);
  if (opts.q) query = query.ilike("name", `%${opts.q}%`);
  const { data, error } = await query;
  if (error) return filterDemo(DEMO_PRODUCTS);
  let list = (data as unknown as Product[]) ?? [];
  if (opts.categorySlug) list = list.filter((p) => p.categories?.slug === opts.categorySlug);
  return list.map((p) => ({ ...p, product_variants: [...p.product_variants].sort((a, b) => a.sort_order - b.sort_order) }));
}

export async function fetchProduct(slug: string): Promise<Product | null> {
  if (!isSupabaseConfigured) return DEMO_PRODUCTS.find((p) => p.slug === slug) ?? null;
  const { data } = await getSupabase().from("products").select(PRODUCT_SELECT).eq("slug", slug).eq("active", true).maybeSingle();
  if (!data) return null;
  const p = data as unknown as Product;
  return { ...p, product_variants: p.product_variants.filter((x) => x.active).sort((a, b) => a.sort_order - b.sort_order) };
}

/** Preços de atacado: o RLS só devolve linhas para revendedor aprovado. */
export async function fetchWholesalePrices(variantIds: string[]): Promise<Record<string, number>> {
  if (!isSupabaseConfigured || !variantIds.length) return {};
  const { data } = await getSupabase().from("wholesale_prices").select("variant_id, unit_price_cents").eq("min_qty", 1).in("variant_id", variantIds);
  return Object.fromEntries((data ?? []).map((r: { variant_id: string; unit_price_cents: number }) => [r.variant_id, r.unit_price_cents]));
}

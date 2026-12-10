// Feed de produtos para Google Merchant Center e catálogo da Meta (Instagram/Facebook Shop).
// Gerado no build (arquivo estático em /feeds/google.xml), atualiza junto com o site a cada 6 h.
// Formato RSS 2.0 com namespace g: — o mesmo arquivo serve para Google e Meta.
import { buildProducts, SITE_URL } from "@/lib/catalog-build";
import { DEMO_PRODUCTS, imageUrl } from "@/lib/catalog";

export const dynamic = "force-static";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (c: number) => `${(c / 100).toFixed(2)} BRL`;

export async function GET() {
  const products = await buildProducts();
  const real = products === DEMO_PRODUCTS ? [] : products.filter((p) => p.sold_retail);
  const items = real.flatMap((p) => p.product_variants.map((v) => {
    const img = imageUrl(p.images[0]);
    const extra = p.images.slice(1, 10).map((i) => imageUrl(i)).filter(Boolean) as string[];
    const sale = v.compare_at_price_cents && v.compare_at_price_cents > v.retail_price_cents;
    const desc = (p.seo_description || p.description || p.name).slice(0, 4900);
    return `<item>
<g:id>${esc(v.sku)}</g:id>
<g:item_group_id>${esc(p.id)}</g:item_group_id>
<g:title>${esc(`${p.name}${p.product_variants.length > 1 ? ` - ${v.name}` : ""}`.slice(0, 150))}</g:title>
<g:description>${esc(desc)}</g:description>
<g:link>${SITE_URL}/produto/${p.slug}/</g:link>
${img ? `<g:image_link>${esc(img)}</g:image_link>` : ""}
${extra.map((e) => `<g:additional_image_link>${esc(e)}</g:additional_image_link>`).join("\n")}
<g:availability>in_stock</g:availability>
<g:price>${money(sale ? v.compare_at_price_cents! : v.retail_price_cents)}</g:price>
${sale ? `<g:sale_price>${money(v.retail_price_cents)}</g:sale_price>` : ""}
<g:condition>new</g:condition>
<g:brand>Art Bebê</g:brand>
<g:identifier_exists>no</g:identifier_exists>
<g:google_product_category>Baby &amp; Toddler &gt; Nursery Bedding</g:google_product_category>
${p.categories ? `<g:product_type>${esc(p.categories.name)}</g:product_type>` : ""}
<g:age_group>infant</g:age_group>
</item>`.replace(/\n{2,}/g, "\n");
  }));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>Art Bebê</title>
<link>${SITE_URL}/</link>
<description>Enxoval de bebê direto da fábrica</description>
${items.join("\n")}
</channel>
</rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/catalog-build";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/painel/", "/pedidos/", "/minha-conta/", "/carrinho/", "/redefinir-senha/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

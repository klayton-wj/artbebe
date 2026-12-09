import type { NextConfig } from "next";

// Export 100% estático: roda no GitHub Pages (homologação) e no Cloudflare Pages
// (produção) sem servidor. Toda regra sensível fica no Supabase (RLS + RPC + Edge Functions).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
};

export default nextConfig;

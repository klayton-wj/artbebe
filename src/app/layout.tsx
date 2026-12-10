import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/auth/auth-provider";
import { ConfigWarning } from "@/components/layout/config-warning";
import { Consent } from "@/components/layout/consent";
import { SITE_URL } from "@/lib/catalog-build";

const description = "Enxoval de bebê direto da fábrica em São Paulo: kits de berço, lençóis, ninhos, almofadas de amamentação e panos de boca. Frete para todo o Brasil e revenda a partir de R$ 500.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL + "/"),
  title: { default: "Art Bebê | Enxoval de Bebê Direto da Fábrica", template: "%s | Art Bebê" },
  description,
  keywords: ["enxoval de bebê", "kit berço", "lençol de berço", "ninho redutor", "almofada de amamentação", "enxoval atacado", "revenda enxoval"],
  alternates: { canonical: "./" },
  openGraph: { type: "website", locale: "pt_BR", siteName: "Art Bebê", title: "Art Bebê | Enxoval de Bebê Direto da Fábrica", description, images: [{ url: "logo-artbebe.png", width: 192, height: 192 }] },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

const organization = {
  "@context": "https://schema.org",
  "@type": "Store",
  name: "Art Bebê",
  url: SITE_URL,
  logo: `${SITE_URL}/logo-artbebe.png`,
  description,
  address: { "@type": "PostalAddress", addressLocality: "São Paulo", addressRegion: "SP", addressCountry: "BR" },
  telephone: "+55-11-96324-8173",
  sameAs: ["https://instagram.com/artbebeenxoval"],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization) }} />
        <AuthProvider>
          <ConfigWarning />
          {children}
          <Consent />
        </AuthProvider>
      </body>
    </html>
  );
}

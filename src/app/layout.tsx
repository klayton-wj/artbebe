import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/auth/auth-provider";
import { ConfigWarning } from "@/components/layout/config-warning";

export const metadata: Metadata = {
  title: { default: "Art Bebê — Enxoval de bebê direto da fábrica", template: "%s | Art Bebê" },
  description: "Fabricante e atacadista de enxoval de bebê em São Paulo. Bordado personalizado no varejo e revenda a partir de R$ 500.",
};

export const viewport: Viewport = { themeColor: "#f6f9fc" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <AuthProvider>
          <ConfigWarning />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}

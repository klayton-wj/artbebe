import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** URL absoluta respeitando o basePath (GitHub Pages de projeto). */
export const appUrl = (path: string) => {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const origin = typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_SITE_URL || "";
  return `${origin}${base}${path}`;
};

export const whatsappLink = (message: string) =>
  `https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP || "5511963248173"}?text=${encodeURIComponent(message)}`;

"use client";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SectionHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="text-[1.75rem] sm:text-[2rem]">{title}</h1>{text && <p className="mt-1 max-w-3xl text-tinta-soft">{text}</p>}</div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-marinho/50" onClick={onClose} />
      <div className="erp absolute inset-y-0 right-0 flex w-full max-w-3xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-linha py-2 pl-4 pr-2 sm:px-6 sm:py-3">
          <h2 className="text-lg sm:text-xl">{title}</h2>
          <button onClick={onClose} aria-label="Fechar" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-nevoa"><X className="size-6" /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-linha px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 [&>*]:flex-1 sm:[&>*]:flex-none">{footer}</div>}
      </div>
    </div>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "ok" | "warn" | "danger" | "info" | "pink"; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-extrabold",
      tone === "neutral" && "bg-nevoa text-tinta-soft", tone === "ok" && "bg-[#e3f3ea] text-ok",
      tone === "warn" && "bg-[#fdf1dc] text-[#8a5a00]", tone === "danger" && "bg-[#fbe7eb] text-erro",
      tone === "info" && "bg-elefante-100 text-elefante-600", tone === "pink" && "bg-algodao-100 text-rosa")}>
      {children}
    </span>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "danger" }) {
  return (
    <div className="min-w-0 rounded-xl border border-linha bg-white p-4">
      <p className="text-[0.8125rem] font-bold text-tinta-soft">{label}</p>
      <p className={cn("num mt-1 truncate text-[1.6rem] font-extrabold leading-tight", tone === "danger" && "text-erro")}>{value}</p>
    </div>
  );
}

export const CHANNEL_LABEL: Record<string, string> = { SITE: "Site", ATACADO: "Atacado", SHOPEE: "Shopee", MERCADO_LIVRE: "Mercado Livre", WHATSAPP: "WhatsApp", MAGALU: "Magalu" };

export const centsToInput = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
export const inputToCents = (v: string) => {
  const n = Number(String(v).replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
  return v.trim() === "" || Number.isNaN(n) ? null : Math.round(n * 100);
};

"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutDashboard, LayoutGrid, ShoppingBag, UserRound } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { useCart } from "@/lib/cart";
import { cn, whatsappLink } from "@/lib/utils";

/** Barra de abas fixa no rodapé do celular, como num aplicativo de loja. */
export function MobileTabBar() {
  const path = usePathname();
  const { count } = useCart();
  const { profile, isStaff } = useAuth();
  const account = isStaff
    ? { href: profile?.role === "ADMIN" ? "/painel/" : "/pedidos/", label: profile?.role === "ADMIN" ? "Painel" : "Pedidos", icon: LayoutDashboard }
    : { href: profile ? "/minha-conta/" : "/entrar/", label: profile ? "Conta" : "Entrar", icon: UserRound };
  const tabs = [
    { href: "/", label: "Início", icon: Home },
    { href: "/produtos/", label: "Produtos", icon: LayoutGrid },
    { href: "/carrinho/", label: "Carrinho", icon: ShoppingBag, badge: count },
    account,
  ];
  return (
    <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-40 border-t border-tinta/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {tabs.map((t) => {
          const on = t.href === "/" ? path === "/" : path?.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={cn("relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-extrabold", on ? "text-rosa" : "text-tinta-soft")}>
                <t.icon className="size-6" aria-hidden />
                {t.label}
                {"badge" in t && t.badge ? <span className="absolute right-[22%] top-2 grid min-w-5 place-items-center rounded-full bg-rosa px-1 text-[0.7rem] text-white">{t.badge}</span> : null}
              </Link>
            </li>
          );
        })}
        <li>
          <a href={whatsappLink("Oi! Vim pelo site da Art Bebê.")} target="_blank" rel="noreferrer"
            className="flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-extrabold text-[#128c4b]">
            <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.8 14.03c-.24.68-1.42 1.3-1.95 1.34-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.93-4.66-4.11-.13-.18-1.11-1.48-1.11-2.82s.7-2 .95-2.27c.25-.27.54-.34.72-.34l.52.01c.17.01.39-.06.61.47.24.55.79 1.9.86 2.04.07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.23.61-.14.25.09 1.59.75 1.86.89.27.14.45.2.52.32.07.11.07.66-.17 1.33z"/></svg>
            WhatsApp
          </a>
        </li>
      </ul>
    </nav>
  );
}

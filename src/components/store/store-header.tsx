"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Menu, Search, ShoppingBag, Store, Truck, UserRound, X, Scissors } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { useAuth } from "@/components/auth/auth-provider";
import { fetchCategories, type Category } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { useCart } from "@/lib/cart";

function TopBar() {
  return (
    <div className="bg-tinta text-white">
      <ul className="no-scrollbar mx-auto flex max-w-7xl items-center justify-between gap-8 overflow-x-auto px-5 py-2 text-[0.82rem] font-semibold">
        <li className="flex shrink-0 items-center gap-2"><Truck className="size-4 text-algodao" aria-hidden /> Enviamos para todo o Brasil</li>
        <li className="flex shrink-0 items-center gap-2"><Scissors className="size-4 text-algodao" aria-hidden /> Bordado com o nome do bebê</li>
        <li className="flex shrink-0 items-center gap-2"><Store className="size-4 text-algodao" aria-hidden /> <Link href="/revenda/" className="underline-offset-2 hover:underline">Revenda a partir de R$&nbsp;500</Link></li>
      </ul>
    </div>
  );
}

export function StoreHeader() {
  const { profile, isStaff } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<Category[]>([]);
  const [open, setOpen] = useState(false);
  const { count } = useCart();

  useEffect(() => { fetchCategories().then(setCats); }, []);

  function search(e: FormEvent) {
    e.preventDefault();
    router.push(`/produtos/?q=${encodeURIComponent(q.trim())}`);
    setOpen(false);
  }

  const searchBox = (
    <form onSubmit={search} role="search" className="relative w-full">
      <label htmlFor="busca" className="sr-only">Buscar produtos</label>
      <input id="busca" value={q} onChange={(e) => setQ(e.target.value)} placeholder="O que você procura? Ex.: kit berço, fralda bordada"
        className="h-12 w-full rounded-full border-2 border-elefante bg-white pl-5 pr-14 text-[0.95rem] placeholder:text-tinta-soft/70 focus:border-elefante-600 focus:outline-none" />
      <button type="submit" aria-label="Buscar" className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-elefante text-tinta hover:bg-elefante-600 hover:text-white">
        <Search className="size-5" />
      </button>
    </form>
  );

  return (
    <header className="sticky top-0 z-40 bg-white shadow-[0_1px_0_rgba(29,53,87,0.08)]">
      <TopBar />
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-5 py-3 lg:gap-8">
        <button className="lg:hidden" aria-label="Abrir menu" onClick={() => setOpen(true)}><Menu className="size-7" /></button>
        <Logo size={56} />
        <div className="hidden flex-1 lg:block">{searchBox}</div>
        <nav className="ml-auto flex items-center gap-5 text-sm font-bold lg:ml-0">
          {isStaff && <Link href={profile?.role === "ADMIN" ? "/painel/" : "/pedidos/"} className="hidden hover:text-rosa sm:inline">{profile?.role === "ADMIN" ? "Painel" : "Pedidos"}</Link>}
          <Link href={profile ? "/minha-conta/" : "/entrar/"} className="flex items-center gap-2 hover:text-rosa">
            <UserRound className="size-7" aria-hidden />
            <span className="hidden flex-col leading-tight sm:flex">
              <span className="text-xs font-semibold text-tinta-soft">{profile ? "Olá," : "Entre ou"}</span>
              {profile ? profile.full_name.split(" ")[0] : "cadastre-se"}
            </span>
          </Link>
          <Link href="/carrinho/" className="relative hover:text-rosa" aria-label="Carrinho">
            <ShoppingBag className="size-7" />
            {count > 0 && <span className="absolute -right-2 -top-1.5 grid min-w-5 place-items-center rounded-full bg-rosa px-1 text-xs font-extrabold text-white">{count}</span>}
          </Link>
        </nav>
      </div>
      <div className="px-5 pb-3 lg:hidden">{searchBox}</div>

      <nav aria-label="Categorias" className="hidden border-t border-tinta/8 lg:block">
        <ul className="mx-auto flex max-w-7xl items-center gap-1 px-5 text-[0.95rem] font-bold">
          <li><Link href="/produtos/" className="block px-3 py-3 hover:text-rosa">Todos os produtos</Link></li>
          {cats.map((c) => (
            <li key={c.id}><Link href={`/produtos/?categoria=${c.slug}`} className="block px-3 py-3 hover:text-rosa">{c.name}</Link></li>
          ))}
          <li className="ml-auto"><Link href="/revenda/" className="block rounded-full bg-algodao-100 px-4 py-1.5 text-rosa hover:bg-algodao">Seja revendedor</Link></li>
        </ul>
      </nav>

      {/* Menu do celular */}
      <div className={cn("fixed inset-0 z-50 lg:hidden", open ? "visible" : "invisible")} aria-hidden={!open}>
        <div className={cn("absolute inset-0 bg-tinta/40 transition-opacity", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <div className={cn("absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col bg-white p-5 transition-transform", open ? "translate-x-0" : "-translate-x-full")}>
          <div className="flex items-center justify-between"><Logo size={44} /><button aria-label="Fechar menu" onClick={() => setOpen(false)}><X className="size-7" /></button></div>
          <ul className="mt-6 flex flex-col text-lg font-bold">
            <li><Link onClick={() => setOpen(false)} href="/produtos/" className="block border-b border-tinta/8 py-3">Todos os produtos</Link></li>
            {cats.map((c) => (
              <li key={c.id}><Link onClick={() => setOpen(false)} href={`/produtos/?categoria=${c.slug}`} className="block border-b border-tinta/8 py-3">{c.name}</Link></li>
            ))}
            <li><Link onClick={() => setOpen(false)} href="/revenda/" className="block py-3 text-rosa">Seja revendedor</Link></li>
          </ul>
        </div>
      </div>
    </header>
  );
}

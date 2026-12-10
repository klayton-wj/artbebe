"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Factory, LayoutDashboard, MapPin, Menu, Search, ShoppingBag, Store, Truck, UserRound, X, Scissors } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { useAuth } from "@/components/auth/auth-provider";
import { fetchCategories, type Category } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { useCart } from "@/lib/cart";

const NOTES = [
  { icon: Scissors, text: "Bordamos o nome do bebê" },
  { icon: Factory, text: "Feito na nossa fábrica em São Paulo" },
  { icon: Truck, text: "Enviamos para todo o Brasil" },
  { icon: MapPin, text: "Retire na fábrica, combinando pelo WhatsApp" },
  { icon: Store, text: "Revenda a partir de R$ 500" },
];

function TopBar() {
  const row = (hidden = false) => (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {NOTES.map((n) => (
        <li key={n.text} className="flex shrink-0 items-center gap-2"><n.icon className="size-4 text-sol" aria-hidden /> {n.text}</li>
      ))}
    </ul>
  );
  return (
    <div className="overflow-hidden bg-tinta py-2 text-[0.85rem] font-bold text-white">
      <div className="flex w-max animate-marquee motion-reduce:animate-none">{row()}{row(true)}</div>
    </div>
  );
}

const CHIP = ["hover:bg-algodao-100", "hover:bg-elefante-100", "hover:bg-sol-100", "hover:bg-menta-100"];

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
        className="h-13 w-full rounded-full border-2 border-elefante bg-elefante-100/60 pl-6 pr-16 text-base font-semibold placeholder:font-normal placeholder:text-tinta-soft/80 focus:border-elefante-600 focus:bg-white focus:outline-none" />
      <button type="submit" aria-label="Buscar" className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full bg-tinta text-white hover:bg-rosa">
        <Search className="size-5" />
      </button>
    </form>
  );

  return (
    <>
    <TopBar />
    <header className="sticky top-0 z-40 bg-white shadow-[0_1px_0_rgba(29,53,87,0.08)]">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 sm:px-5 lg:gap-8 lg:py-3">
        <button className="-ml-1 grid size-11 place-items-center lg:hidden" aria-label="Abrir menu" onClick={() => setOpen(true)}><Menu className="size-7" /></button>
        <span className="lg:hidden"><Logo size={44} /></span><span className="hidden lg:block"><Logo size={60} /></span>
        <div className="hidden flex-1 lg:block">{searchBox}</div>
        <nav className="ml-auto flex items-center gap-1 text-sm font-bold sm:gap-4 lg:ml-0">
          {isStaff && (
            <Link href={profile?.role === "ADMIN" ? "/painel/" : "/pedidos/"} className="hidden items-center gap-1.5 rounded-full bg-sol px-3 py-2 text-tinta hover:bg-sol/80 sm:flex">
              <LayoutDashboard className="size-5" aria-hidden />{profile?.role === "ADMIN" ? "Painel" : "Pedidos"}
            </Link>
          )}
          <Link href={profile ? "/minha-conta/" : "/entrar/"} aria-label={profile ? "Minha conta" : "Entrar ou cadastrar"} className="flex min-h-11 min-w-11 items-center justify-center gap-2 hover:text-rosa">
            <UserRound className="size-7" aria-hidden />
            <span className="hidden flex-col leading-tight sm:flex">
              <span className="text-xs font-semibold text-tinta-soft">{profile ? "Olá," : "Entre ou"}</span>
              {profile ? profile.full_name.split(" ")[0] : "cadastre-se"}
            </span>
          </Link>
          <Link href="/carrinho/" className="relative grid size-11 place-items-center hover:text-rosa" aria-label="Carrinho">
            <ShoppingBag className="size-7" />
            {count > 0 && <span className="absolute -right-0.5 top-0 grid min-w-5 place-items-center rounded-full bg-rosa px-1 text-xs font-extrabold text-white">{count}</span>}
          </Link>
        </nav>
      </div>

      <nav aria-label="Categorias" className="hidden border-t border-tinta/8 lg:block">
        <ul className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-2.5 text-[0.95rem] font-extrabold">
          <li><Link href="/produtos/" className="block rounded-full px-4 py-2 hover:bg-nuvem">Todos os produtos</Link></li>
          {cats.map((c, i) => (
            <li key={c.id}><Link href={`/produtos/?categoria=${c.slug}`} className={cn("block rounded-full px-4 py-2 transition-colors", CHIP[i % CHIP.length])}>{c.name}</Link></li>
          ))}
          <li className="ml-auto"><Link href="/#bordado" className="flex items-center gap-1.5 rounded-full px-4 py-2 text-rosa hover:bg-algodao-100"><Scissors className="size-4" aria-hidden /> Bordado com nome</Link></li>
          <li><Link href="/revenda/" className="block rounded-full bg-rosa px-5 py-2 text-white hover:bg-rosa-escuro">Seja revendedor</Link></li>
        </ul>
      </nav>

      {/* Menu do celular */}
      <div className={cn("fixed inset-0 z-50 lg:hidden", open ? "visible" : "invisible")} aria-hidden={!open}>
        <div className={cn("absolute inset-0 bg-tinta/40 transition-opacity", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <div className={cn("absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col bg-white p-5 transition-transform", open ? "translate-x-0" : "-translate-x-full")}>
          <div className="flex items-center justify-between"><Logo size={44} /><button aria-label="Fechar menu" onClick={() => setOpen(false)} className="grid size-11 place-items-center"><X className="size-7" /></button></div>
          <ul className="mt-6 flex flex-col text-lg font-bold">
            <li><Link onClick={() => setOpen(false)} href="/produtos/" className="block border-b border-tinta/8 py-3">Todos os produtos</Link></li>
            {cats.map((c) => (
              <li key={c.id}><Link onClick={() => setOpen(false)} href={`/produtos/?categoria=${c.slug}`} className="block border-b border-tinta/8 py-3">{c.name}</Link></li>
            ))}
            <li><Link onClick={() => setOpen(false)} href="/revenda/" className="block py-3 text-rosa">Seja revendedor</Link></li>
            {isStaff && <li><Link onClick={() => setOpen(false)} href={profile?.role === "ADMIN" ? "/painel/" : "/pedidos/"} className="mt-2 block rounded-2xl bg-sol px-4 py-3">{profile?.role === "ADMIN" ? "Painel da fábrica" : "Central de Pedidos"}</Link></li>}
          </ul>
        </div>
      </div>
    </header>
    <div className="bg-white px-4 pb-3 pt-1 lg:hidden">{searchBox}</div>
    </>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgePercent, ExternalLink, Image as ImageIcon, LayoutDashboard, Package, PlugZap, Settings, ShoppingBag, Store, Users } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/layout/logo";
import { Produtos } from "@/components/painel/produtos";
import { Banners, Configuracoes, Cupons, Equipe, Integracoes, Revendedores, VisaoGeral } from "@/components/painel/secoes";
import { cn } from "@/lib/utils";

const NAV = [
  { id: "visao", label: "Visão geral", icon: LayoutDashboard },
  { id: "produtos", label: "Produtos", icon: Package },
  { id: "banners", label: "Banners", icon: ImageIcon },
  { id: "cupons", label: "Cupons e promoções", icon: BadgePercent },
  { id: "revendedores", label: "Revendedores", icon: Store },
  { id: "equipe", label: "Equipe e acessos", icon: Users },
  { id: "integracoes", label: "Integrações", icon: PlugZap },
  { id: "config", label: "Configurações", icon: Settings },
] as const;
type Section = (typeof NAV)[number]["id"];

function Painel() {
  const { profile, signOut } = useAuth();
  const [section, setSection] = useState<Section>("visao");

  useEffect(() => {
    const h = window.location.hash.slice(1) as Section;
    if (NAV.some((n) => n.id === h)) setSection(h);
  }, []);
  const go = (s: string) => { setSection(s as Section); history.replaceState(null, "", `#${s}`); window.scrollTo({ top: 0 }); };

  return (
    <div className="grid min-h-dvh bg-nuvem lg:grid-cols-[264px_1fr]">
      <aside className="flex flex-col gap-6 border-r border-tinta/8 bg-white p-5 lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex items-center justify-between"><Logo size={40} /><span className="rounded-full bg-algodao-100 px-2.5 py-0.5 text-xs font-extrabold text-rosa">Painel</span></div>
        <nav className="no-scrollbar -mx-5 flex gap-1 overflow-x-auto px-5 lg:mx-0 lg:flex-col lg:px-0" aria-label="Seções do painel">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => go(n.id)} aria-current={section === n.id ? "page" : undefined}
              className={cn("flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left font-semibold",
                section === n.id ? "bg-elefante-100 text-tinta" : "text-tinta-soft hover:bg-nuvem")}>
              <n.icon className="size-5" aria-hidden /> {n.label}
            </button>
          ))}
          <Link href="/pedidos/" className="flex shrink-0 items-center gap-3 rounded-xl bg-tinta px-3 py-2.5 font-semibold text-white lg:mt-3">
            <ShoppingBag className="size-5" aria-hidden /> Central de Pedidos
          </Link>
          <Link href="/" target="_blank" className="flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 font-semibold text-tinta-soft hover:bg-nuvem">
            <ExternalLink className="size-5" aria-hidden /> Ver a loja
          </Link>
        </nav>
        <div className="mt-auto hidden text-sm lg:block">
          <p className="font-bold">{profile?.full_name}</p>
          <p className="text-tinta-soft">Dono</p>
          <button onClick={signOut} className="mt-2 font-semibold text-elefante-600 hover:underline">Sair</button>
        </div>
      </aside>
      <main className="min-w-0 p-5 sm:p-10">
        {section === "visao" && <VisaoGeral go={go} />}
        {section === "produtos" && <Produtos />}
        {section === "banners" && <Banners />}
        {section === "cupons" && <Cupons />}
        {section === "revendedores" && <Revendedores />}
        {section === "equipe" && <Equipe />}
        {section === "integracoes" && <Integracoes />}
        {section === "config" && <Configuracoes />}
      </main>
    </div>
  );
}

// Só o dono (ADMIN). Atendimento e Produção são levados para a Central de Pedidos.
export default function PainelPage() {
  return <RequireAuth roles={["ADMIN"]}><Painel /></RequireAuth>;
}

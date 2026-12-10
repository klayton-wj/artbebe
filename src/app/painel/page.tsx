"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgePercent, Bell, BookOpen, Boxes, ExternalLink, Factory, History, Image as ImageIcon, LayoutDashboard, Package, PlugZap, Settings, ShoppingBag, Star, Store, UserRound, Users, Wallet } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/layout/logo";
import { Produtos } from "@/components/painel/produtos";
import { Avaliacoes, Avisos, Catalogo, Clientes, Estoque, Financeiro, Historico, Producao } from "@/components/painel/gestao";
import { Banners, Configuracoes, Cupons, Equipe, Integracoes, Revendedores, VisaoGeral } from "@/components/painel/secoes";
import { cn } from "@/lib/utils";

const NAV = [
  { id: "visao", label: "Visão geral", icon: LayoutDashboard },
  { id: "produtos", label: "Produtos", icon: Package },
  { id: "estoque", label: "Estoque e ficha técnica", icon: Boxes },
  { id: "producao", label: "Produção", icon: Factory },
  { id: "financeiro", label: "Financeiro", icon: Wallet },
  { id: "clientes", label: "Clientes", icon: UserRound },
  { id: "banners", label: "Banners", icon: ImageIcon },
  { id: "cupons", label: "Cupons e promoções", icon: BadgePercent },
  { id: "revendedores", label: "Revendedores", icon: Store },
  { id: "catalogo", label: "Catálogo em PDF", icon: BookOpen },
  { id: "avaliacoes", label: "Avaliações", icon: Star },
  { id: "avisos", label: "Avisos automáticos", icon: Bell },
  { id: "equipe", label: "Equipe e acessos", icon: Users },
  { id: "integracoes", label: "Integrações", icon: PlugZap },
  { id: "config", label: "Configurações", icon: Settings },
  { id: "historico", label: "Histórico", icon: History },
] as const;
type Section = (typeof NAV)[number]["id"];

function Painel() {
  const { profile, signOut } = useAuth();
  const [section, setSection] = useState<Section>("visao");

  useEffect(() => {
    const h = window.location.hash.slice(1) as Section;
    if (NAV.some((n) => n.id === h)) setSection(h);
  }, []);
  useEffect(() => {
    document.querySelector('[aria-label="Seções do painel"] [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [section]);
  const go = (s: string) => { setSection(s as Section); history.replaceState(null, "", `#${s}`); window.scrollTo({ top: 0 }); };

  return (
    <div className="grid min-h-dvh print:block print:bg-white grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] bg-nuvem lg:grid-cols-[264px_minmax(0,1fr)] lg:grid-rows-1">
      <aside className="print:hidden sticky top-0 z-30 flex min-w-0 flex-col gap-3 border-b border-tinta/8 bg-white px-4 pb-2 pt-3 shadow-[0_6px_20px_-16px_rgba(31,51,84,.5)] lg:h-dvh lg:gap-6 lg:border-b-0 lg:border-r lg:p-5 lg:shadow-none">
        <div className="flex items-center justify-between gap-3">
          <Logo size={40} />
          <span className="flex items-center gap-2">
            <span className="rounded-full bg-algodao-100 px-2.5 py-1 text-xs font-extrabold text-rosa">Painel</span>
            <button onClick={signOut} className="min-h-11 rounded-full px-3 text-sm font-bold text-elefante-600 lg:hidden">Sair</button>
          </span>
        </div>
        <nav className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:gap-1 lg:px-0" aria-label="Seções do painel">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => go(n.id)} aria-current={section === n.id ? "page" : undefined}
              className={cn("flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-left text-[0.95rem] font-bold lg:gap-3 lg:rounded-xl lg:px-3",
                section === n.id ? "bg-tinta text-white lg:bg-elefante-100 lg:text-tinta" : "bg-nuvem text-tinta-soft hover:text-tinta lg:bg-transparent lg:hover:bg-nuvem")}>
              <n.icon className="size-5" aria-hidden /> {n.label}
            </button>
          ))}
          <Link href="/pedidos/" className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-sol px-4 font-bold text-tinta lg:mt-3 lg:gap-3 lg:rounded-xl lg:px-3">
            <ShoppingBag className="size-5" aria-hidden /> Central de Pedidos
          </Link>
          <Link href="/" target="_blank" className="flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 font-bold text-tinta-soft hover:bg-nuvem lg:gap-3 lg:rounded-xl lg:px-3">
            <ExternalLink className="size-5" aria-hidden /> Ver a loja
          </Link>
        </nav>
        <div className="mt-auto hidden text-sm lg:block">
          <p className="font-bold">{profile?.full_name}</p>
          <p className="text-tinta-soft">Dono</p>
          <button onClick={signOut} className="mt-2 font-semibold text-elefante-600 hover:underline">Sair</button>
        </div>
      </aside>
      <main className="min-w-0 px-4 pb-16 pt-5 sm:p-10 print:p-0">
        {section === "visao" && <VisaoGeral go={go} />}
        {section === "produtos" && <Produtos />}
        {section === "banners" && <Banners />}
        {section === "cupons" && <Cupons />}
        {section === "revendedores" && <Revendedores />}
        {section === "equipe" && <Equipe />}
        {section === "integracoes" && <Integracoes />}
        {section === "config" && <Configuracoes />}
        {section === "estoque" && <Estoque />}
        {section === "producao" && <Producao />}
        {section === "financeiro" && <Financeiro />}
        {section === "clientes" && <Clientes />}
        {section === "catalogo" && <Catalogo />}
        {section === "avaliacoes" && <Avaliacoes />}
        {section === "avisos" && <Avisos />}
        {section === "historico" && <Historico />}
      </main>
    </div>
  );
}

// Só o dono (ADMIN). Atendimento e Produção são levados para a Central de Pedidos.
export default function PainelPage() {
  return <RequireAuth roles={["ADMIN"]}><Painel /></RequireAuth>;
}

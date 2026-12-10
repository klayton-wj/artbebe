"use client";
import { useEffect } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { ErpShell, canSee, homeFor } from "@/components/erp/shell";
import { useHashRoute } from "@/components/erp/route";
import { Empty } from "@/components/erp/kit";
import { Produtos } from "@/components/painel/produtos";
import { Avaliacoes, Avisos, Clientes, Historico, Producao } from "@/components/painel/gestao";
import { Banners, Configuracoes, Cupons, Equipe, Integracoes, Revendedores } from "@/components/painel/secoes";
import { Estoque } from "@/components/painel/estoque";
import { Compras } from "@/components/painel/compras";
import { Financeiro, Contas } from "@/components/painel/financeiro";
import { Inteligencia } from "@/components/painel/inteligencia";
import { Catalogo } from "@/components/painel/catalogo";
import { VisaoGeral } from "@/components/painel/visao";

function Painel() {
  const { profile } = useAuth();
  const role = profile?.role;
  const { section, params, go, setParams } = useHashRoute(homeFor(role));
  // Atendimento e Produção só veem os módulos deles
  useEffect(() => {
    if (!role || canSee(section, role)) return;
    if (section === "pedidos" || homeFor(role) === "pedidos") window.location.href = "/pedidos/";
    else go(homeFor(role));
  }, [role, section, go]);
  const nav = { params, setParams, go };
  const view = !canSee(section, role) ? null : (() => {
    switch (section) {
      case "visao": return <VisaoGeral go={go} />;
      case "produtos": return <Produtos />;
      case "banners": return <Banners />;
      case "catalogo": return <Catalogo />;
      case "cupons": return <Cupons />;
      case "revendedores": return <Revendedores />;
      case "clientes": return <Clientes />;
      case "avaliacoes": return <Avaliacoes />;
      case "estoque": return <Estoque {...nav} />;
      case "compras": return <Compras params={params} setParams={setParams} />;
      case "producao": return <Producao />;
      case "financeiro": return <Financeiro {...nav} />;
      case "contas": return <Contas params={params} setParams={setParams} />;
      case "inteligencia": return <Inteligencia />;
      case "avisos": return <Avisos />;
      case "equipe": return <Equipe />;
      case "integracoes": return <Integracoes />;
      case "config": return <Configuracoes />;
      case "historico": return <Historico />;
      default: return <Empty>Essa tela não existe. Escolha um módulo no menu.</Empty>;
    }
  })();
  return <ErpShell active={section}>{view}</ErpShell>;
}

// Dono vê tudo; Atendimento e Produção veem só os módulos liberados para eles (o banco também confere).
export default function PainelPage() {
  return <RequireAuth roles={["ADMIN", "ATENDIMENTO", "PRODUCAO"]}><Painel /></RequireAuth>;
}

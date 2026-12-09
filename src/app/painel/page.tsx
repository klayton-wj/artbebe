"use client";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Boxes, ClipboardList, LineChart, Scissors, Settings, ShoppingBag, Store, X } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/field";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { maskCnpj, maskPhone } from "@/lib/validators/documents";
import { cn, whatsappLink } from "@/lib/utils";

type Section = "revendedores" | "pedidos" | "producao" | "estoque" | "produtos" | "lucro" | "config";

const NAV: { id: Section; label: string; icon: typeof Store; sprint?: string }[] = [
  { id: "revendedores", label: "Revendedores", icon: Store },
  { id: "pedidos", label: "Pedidos", icon: ShoppingBag, sprint: "Sprint 3" },
  { id: "producao", label: "Fila de produção", icon: Scissors, sprint: "Sprint 3" },
  { id: "estoque", label: "Estoque e fichas", icon: Boxes, sprint: "Sprint 2" },
  { id: "produtos", label: "Produtos", icon: ClipboardList, sprint: "Sprint 2" },
  { id: "lucro", label: "Lucro real", icon: LineChart, sprint: "Fase 3" },
  { id: "config", label: "Configurações", icon: Settings, sprint: "Sprint 2" },
];

type Pending = {
  id: string; full_name: string; email: string; phone: string | null; status: string; created_at: string;
  companies: { cnpj: string; legal_name: string; trade_name: string | null; business_type: string | null; instagram: string | null } | null;
};

const BUSINESS: Record<string, string> = {
  LOJA_FISICA: "Loja física", LOJA_ONLINE: "Loja online", REVENDEDORA: "Revendedora", MARKETPLACE: "Marketplaces", OUTRO: "Outro",
};

function Revendedores() {
  const [rows, setRows] = useState<Pending[]>([]);
  const [filter, setFilter] = useState<"EM_ANALISE" | "ATIVO">("EM_ANALISE");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase()
      .from("profiles")
      .select("id, full_name, email, phone, status, created_at, companies(cnpj, legal_name, trade_name, business_type, instagram)")
      .eq("customer_type", "ATACADO").eq("status", filter).order("created_at", { ascending: true });
    if (error) setError(friendlyError(error));
    setRows((data as unknown as Pending[]) ?? []);
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  async function review(id: string, approve: boolean) {
    setBusyId(id); setError(null);
    const { error } = await getSupabase().rpc("review_wholesale_account", { p_profile_id: id, p_approve: approve });
    setBusyId(null);
    if (error) return setError(friendlyError(error));
    load();
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Revendedores</h1>
          <p className="mt-1 text-tinta-soft">Confira o CNPJ e libere o preço de atacado.</p>
        </div>
        <div className="flex rounded-full bg-white p-1 text-sm font-bold" role="tablist">
          {(["EM_ANALISE", "ATIVO"] as const).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={cn("rounded-full px-4 py-2", filter === f ? "bg-tinta text-white" : "text-tinta-soft")}>
              {f === "EM_ANALISE" ? "Aguardando" : "Aprovados"}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}
      <ul className="mt-8 flex flex-col gap-3">
        {rows.length === 0 && <li className="rounded-2xl bg-white p-6 text-tinta-soft">{filter === "EM_ANALISE" ? "Nenhum cadastro aguardando. Os novos aparecem aqui." : "Nenhum revendedor aprovado ainda."}</li>}
        {rows.map((r) => (
          <li key={r.id} className="grid gap-4 rounded-2xl bg-white p-5 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="font-display text-lg">{r.companies?.trade_name || r.companies?.legal_name}</p>
              <p className="text-sm text-tinta-soft">
                {r.companies && maskCnpj(r.companies.cnpj)} · {r.companies?.legal_name}
                {r.companies?.business_type && ` · ${BUSINESS[r.companies.business_type]}`}
              </p>
              <p className="mt-1 text-sm">
                {r.full_name} · {r.email}
                {r.phone && <> · <a className="font-semibold text-elefante-600 hover:underline" target="_blank" rel="noreferrer" href={whatsappLink("Oi! Aqui é da Art Bebê, sobre seu cadastro de revenda.").replace(/wa\.me\/\d+/, `wa.me/55${r.phone}`)}>{maskPhone(r.phone)}</a></>}
              </p>
              <a className="mt-1 inline-block text-sm text-elefante-600 hover:underline" target="_blank" rel="noreferrer"
                href={`https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp?cnpj=${r.companies?.cnpj ?? ""}`}>Consultar na Receita</a>
            </div>
            {filter === "EM_ANALISE" && (
              <div className="flex gap-2">
                <Button variant="secondary" loading={busyId === r.id} onClick={() => review(r.id, false)}><X className="size-4" aria-hidden /> Recusar</Button>
                <Button loading={busyId === r.id} onClick={() => review(r.id, true)}><BadgeCheck className="size-4" aria-hidden /> Aprovar</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Painel() {
  const { profile, signOut } = useAuth();
  const [section, setSection] = useState<Section>("revendedores");
  const current = NAV.find((n) => n.id === section)!;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[260px_1fr]">
      <aside className="flex flex-col gap-6 border-r border-tinta/8 bg-white p-5">
        <Logo size={40} />
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Seções do painel">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setSection(n.id)} aria-current={section === n.id ? "page" : undefined}
              className={cn("flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left font-semibold",
                section === n.id ? "bg-elefante-100 text-tinta" : "text-tinta-soft hover:bg-leite")}>
              <n.icon className="size-5" aria-hidden /> {n.label}
              {n.sprint && <span className="ml-auto hidden text-xs font-normal text-tinta-soft lg:inline">{n.sprint}</span>}
            </button>
          ))}
        </nav>
        <div className="mt-auto hidden text-sm lg:block">
          <p className="font-bold">{profile?.full_name}</p>
          <p className="text-tinta-soft">{profile?.role === "ADMIN" ? "Administração" : profile?.role === "PRODUCAO" ? "Produção" : "Atendimento"}</p>
          <button onClick={signOut} className="mt-2 font-semibold text-elefante-600 hover:underline">Sair</button>
        </div>
      </aside>
      <main className="p-5 sm:p-10">
        {section === "revendedores" ? <Revendedores /> : (
          <div>
            <h1 className="text-3xl">{current.label}</h1>
            <p className="mt-3 max-w-xl text-tinta-soft">Esta tela entra no {current.sprint}. As tabelas, regras e views no banco já estão prontas.</p>
          </div>
        )}
      </main>
    </div>
  );
}

export default function PainelPage() {
  return <RequireAuth staff><Painel /></RequireAuth>;
}

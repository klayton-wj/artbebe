"use client";
import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "./auth-provider";

/** Guarda de rota no navegador. A segurança real é o RLS no banco. */
export function RequireAuth({ children, staff, roles }: { children: ReactNode; staff?: boolean; roles?: string[] }) {
  const { session, profile, profileError, loading, isStaff, signOut } = useAuth();
  const router = useRouter();
  const allowed = !profile ? false : roles ? roles.includes(profile.role) && profile.status !== "BLOQUEADO" : staff ? isStaff : true;

  useEffect(() => {
    if (loading) return;
    if (!session) router.replace(`/entrar/?voltar=${encodeURIComponent(window.location.pathname)}`);
    else if (profile && !allowed) router.replace(isStaff ? "/pedidos/" : "/minha-conta/");
  }, [loading, session, profile, isStaff, allowed, router]);

  // Falhou ao carregar o perfil: mostra o motivo em vez de girar para sempre.
  if (!loading && session && profileError) {
    return (
      <div className="mx-auto max-w-xl px-5 py-16">
        <h1 className="text-2xl">Não conseguimos abrir sua conta</h1>
        <p className="mt-3 text-tinta-soft">Você entrou, mas o site não conseguiu ler seu cadastro no banco. Mande esta mensagem para o suporte:</p>
        <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-white p-4 text-sm text-erro">{profileError}</pre>
        <div className="mt-6 flex gap-3">
          <button onClick={() => window.location.reload()} className="min-h-12 rounded-full bg-tinta px-6 font-bold text-white">Tentar de novo</button>
          <button onClick={signOut} className="min-h-12 rounded-full border-2 border-tinta/15 px-6 font-bold">Sair</button>
        </div>
      </div>
    );
  }

  if (loading || !session || !profile || !allowed) {
    return (
      <div className="grid min-h-[50vh] place-items-center text-tinta-soft">
        <Loader2 className="size-6 animate-spin" aria-label="Carregando" />
      </div>
    );
  }
  return <>{children}</>;
}

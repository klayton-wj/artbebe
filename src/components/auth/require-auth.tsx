"use client";
import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "./auth-provider";

/** Guarda de rota no navegador. A segurança real é o RLS no banco. */
export function RequireAuth({ children, staff }: { children: ReactNode; staff?: boolean }) {
  const { session, profile, loading, isStaff } = useAuth();
  const router = useRouter();
  const denied = !loading && (!session || (staff && profile && !isStaff));

  useEffect(() => {
    if (loading) return;
    if (!session) router.replace(`/entrar/?voltar=${encodeURIComponent(window.location.pathname)}`);
    else if (staff && profile && !isStaff) router.replace("/minha-conta/");
  }, [loading, session, profile, isStaff, staff, router]);

  if (loading || denied || (session && !profile)) {
    return (
      <div className="grid min-h-[50vh] place-items-center text-tinta-soft">
        <Loader2 className="size-6 animate-spin" aria-label="Carregando" />
      </div>
    );
  }
  return <>{children}</>;
}

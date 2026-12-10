"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

export type Profile = {
  id: string;
  full_name: string;
  email: string;
  customer_type: "VAREJO" | "ATACADO";
  role: "CLIENTE" | "ADMIN" | "PRODUCAO" | "ATENDIMENTO";
  status: "ATIVO" | "EM_ANALISE" | "BLOQUEADO";
  cpf: string | null;
  phone: string | null;
};

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileError: string | null;
  isStaff: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); setProfileError(null); return; }
    try {
      const { data, error } = await getSupabase()
        .from("profiles")
        .select("id, full_name, email, customer_type, role, status, cpf, phone")
        .eq("id", s.user.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Perfil não encontrado para este usuário (tabela profiles).");
      setProfile(data as Profile);
      setProfileError(null);
    } catch (err) {
      setProfile(null);
      setProfileError(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err));
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabase();
    supabase.auth.getSession()
      .then(async ({ data }) => {
        setSession(data.session);
        await loadProfile(data.session);
      })
      .catch((err) => setProfileError(String(err?.message ?? err)))
      .finally(() => setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // fora do callback para não travar o cliente de auth
      setTimeout(() => loadProfile(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const value: Ctx = {
    session,
    profile,
    loading,
    profileError,
    isStaff: !!profile && profile.role !== "CLIENTE" && profile.status !== "BLOQUEADO",
    refresh: () => loadProfile(session),
    signOut: async () => { await getSupabase().auth.signOut(); setProfile(null); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return ctx;
}

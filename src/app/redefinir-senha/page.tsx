"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/field";
import { PasswordField, passwordScore } from "@/components/ui/password-field";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";

// O link do e-mail traz a sessão de recuperação na URL (detectSessionInUrl).
export default function RedefinirSenhaPage() {
  const { session, loading: authLoading } = useAuth();
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 8 || passwordScore(pw) < 2) return setError("Use pelo menos 8 caracteres misturando letras, números ou símbolos.");
    if (pw !== pw2) return setError("As senhas não conferem.");
    setLoading(true);
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    setLoading(false);
    if (error) return setError(friendlyError(error));
    router.replace("/minha-conta/");
  }

  return (
    <AuthShell aside={<h2 className="text-4xl">Senha nova, conta segura.</h2>}>
      <h1 className="text-3xl sm:text-4xl">Criar nova senha</h1>
      {!authLoading && !session ? (
        <div className="mt-8"><Alert tone="error">Link inválido ou expirado. Peça um novo em &quot;Esqueci minha senha&quot;.</Alert></div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-8 flex flex-col gap-5">
          {error && <Alert tone="error">{error}</Alert>}
          <PasswordField label="Nova senha" autoComplete="new-password" showStrength value={pw} onChange={(e) => setPw(e.target.value)} />
          <PasswordField label="Repita a nova senha" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          <Button type="submit" loading={loading}>Salvar nova senha</Button>
        </form>
      )}
    </AuthShell>
  );
}

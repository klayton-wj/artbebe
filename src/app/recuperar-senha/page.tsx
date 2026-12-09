"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Alert, TextField } from "@/components/ui/field";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { appUrl } from "@/lib/utils";

export default function RecuperarSenhaPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Digite um e-mail válido.");
    if (!isSupabaseConfigured) return setError("Indisponível no modo demonstração.");
    setLoading(true);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl("/redefinir-senha/") });
    setLoading(false);
    if (error) return setError(friendlyError(error));
    setSent(true);
  }

  return (
    <AuthShell aside={<h2 className="text-4xl">Acontece com todo mundo.</h2>}>
      <h1 className="text-3xl sm:text-4xl">Recuperar senha</h1>
      <p className="mb-8 mt-2 text-tinta-soft">Enviamos um link para você criar uma senha nova.</p>
      {sent ? (
        <Alert tone="ok">Se existir uma conta com <strong>{email}</strong>, o link chega em alguns minutos. Confira também o spam.</Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          {error && <Alert tone="error">{error}</Alert>}
          <TextField label="E-mail do cadastro" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" loading={loading}>Enviar link</Button>
        </form>
      )}
      <p className="mt-6 text-center text-[0.95rem]"><Link href="/entrar/" className="font-bold hover:underline">Voltar para o login</Link></p>
    </AuthShell>
  );
}

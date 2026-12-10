"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert, TextField } from "@/components/ui/field";
import { PasswordField } from "@/components/ui/password-field";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { appUrl, whatsappLink } from "@/lib/utils";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [info, setInfo] = useState<string | null>(params.get("confirmado") ? "E-mail confirmado. Agora é só entrar." : null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null); setInfo(null); setNeedsConfirm(false);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Digite um e-mail válido.");
    if (!password) return setError("Digite sua senha.");
    if (!isSupabaseConfigured) return setError("Login indisponível no modo demonstração.");
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        if (/not confirmed/i.test(error.message)) setNeedsConfirm(true);
        throw error;
      }
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
      const back = params.get("voltar");
      router.replace(back && back.startsWith("/") ? back : profile?.role === "ADMIN" ? "/painel/" : profile && profile.role !== "CLIENTE" ? "/pedidos/" : "/minha-conta/");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    try {
      const { error } = await getSupabase().auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: appUrl("/entrar/?confirmado=1") } });
      if (error) throw error;
      setInfo("Enviamos um novo link de confirmação.");
      setError(null);
    } catch (err) { setError(friendlyError(err)); }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {info && <Alert tone="ok">{info}</Alert>}
      {error && (
        <Alert tone="error">
          {error}{" "}
          {needsConfirm && <button type="button" onClick={resend} className="font-bold underline">Reenviar link</button>}
        </Alert>
      )}
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <div className="flex flex-col gap-2">
        <PasswordField label="Senha" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Link href="/recuperar-senha/" className="self-end text-sm font-semibold text-elefante-600 hover:underline">Esqueci minha senha</Link>
      </div>
      <Button type="submit" loading={loading} className="mt-1 w-full">Entrar</Button>
      <p className="text-center text-[0.95rem] text-tinta-soft">
        Ainda não tem conta? <Link href="/cadastro/" className="font-bold text-tinta hover:underline">Criar cadastro</Link>
      </p>
      <p className="text-center text-sm text-tinta-soft">
        Problema para entrar? <a href={whatsappLink("Oi! Estou com problema para entrar no site da Art Bebê.")} target="_blank" rel="noreferrer" className="font-semibold text-elefante-600 hover:underline">Fale com a gente no WhatsApp</a>
      </p>
    </form>
  );
}

"use client";
import { EmailCodeVerify } from "@/components/auth/email-code";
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
  const [coding, setCoding] = useState(false);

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
      await goAfterLogin(data.user.id);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  async function goAfterLogin(userId: string) {
    const { data: profile } = await getSupabase().from("profiles").select("role").eq("id", userId).maybeSingle();
    const back = params.get("voltar");
    router.replace(back && back.startsWith("/") ? back : profile?.role === "ADMIN" ? "/painel/" : profile && profile.role !== "CLIENTE" ? "/pedidos/" : "/minha-conta/");
  }
  async function startCode() {
    setError(null);
    const { error } = await getSupabase().auth.resend({ type: "signup", email: email.trim() });
    if (error && !/rate|seconds|security/i.test(error.message)) return setError(friendlyError(error));
    setCoding(true);
  }

  if (coding) {
    return (
      <div className="flex flex-col gap-4">
        <EmailCodeVerify compact email={email.trim()} onVerified={async () => {
          const { data } = await getSupabase().auth.getUser();
          if (data.user) await goAfterLogin(data.user.id); else { setCoding(false); setInfo("E-mail confirmado. Agora é só entrar."); }
        }} />
        <button type="button" onClick={() => setCoding(false)} className="min-h-11 self-start font-semibold text-tinta-soft underline">Voltar para o login</button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {info && <Alert tone="ok">{info}</Alert>}
      {error && (
        <Alert tone="error">
          {error}{" "}
          {/invalid login|credenciais|senha/i.test(error) && !needsConfirm && <><br /><Link href="/recuperar-senha/" className="mt-1 inline-flex min-h-11 items-center font-bold underline">Esqueceu a senha? Crie uma nova</Link></>}
          {needsConfirm && <><br /><button type="button" onClick={startCode} className="mt-1 min-h-11 font-bold underline">Receber o código e confirmar agora</button></>}
        </Alert>
      )}
      <TextField label="E-mail" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <div className="flex flex-col gap-2">
        <PasswordField label="Senha" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Link href="/recuperar-senha/" className="inline-flex min-h-11 items-center self-end font-bold text-elefante-600 underline-offset-4 hover:underline">Esqueci minha senha</Link>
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

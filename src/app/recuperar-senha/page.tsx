"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { EmailCodeVerify } from "@/components/auth/email-code";
import { Button } from "@/components/ui/button";
import { Alert, TextField } from "@/components/ui/field";
import { PasswordField, passwordScore } from "@/components/ui/password-field";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { cn } from "@/lib/utils";

// Esqueci a senha em 3 passos, sem sair do site: e-mail → código de 6 números → senha nova.
// Usa o modelo "Reset password" do Supabase com {{ .Token }} (supabase/templates/recuperar-senha.html).
type Step = "email" | "codigo" | "senha";

export default function RecuperarSenhaPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Digite um e-mail válido.");
    if (!isSupabaseConfigured) return setError("Indisponível no modo demonstração.");
    setLoading(true);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim());
    setLoading(false);
    if (error && !/rate|seconds|security/i.test(error.message)) return setError(friendlyError(error));
    setStep("codigo");
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (pw.length < 8 || passwordScore(pw) < 2) return setError("Use pelo menos 8 caracteres misturando letras, números ou símbolos.");
    if (pw !== pw2) return setError("As senhas não conferem.");
    setLoading(true);
    const sb = getSupabase();
    const { data, error } = await sb.auth.updateUser({ password: pw });
    if (error) { setLoading(false); return setError(/different|same/i.test(error.message) ? "A senha nova precisa ser diferente da antiga." : friendlyError(error)); }
    const { data: profile } = await sb.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
    setLoading(false);
    router.replace(profile?.role === "ADMIN" ? "/painel/" : profile && profile.role !== "CLIENTE" ? "/pedidos/" : "/minha-conta/");
  }

  const steps: [Step, string][] = [["email", "Seu e-mail"], ["codigo", "Código"], ["senha", "Senha nova"]];
  const idx = steps.findIndex(([s]) => s === step);

  return (
    <AuthShell aside={<h2 className="text-4xl">Acontece com todo mundo.</h2>}>
      <h1 className="text-3xl sm:text-4xl">Esqueci minha senha</h1>
      <ol className="mb-8 mt-5 flex gap-2" aria-label="Etapas">
        {steps.map(([s, label], i) => (
          <li key={s} aria-current={s === step ? "step" : undefined}
            className={cn("flex-1 rounded-full px-3 py-1.5 text-center text-sm font-bold", i < idx ? "bg-elefante-100 text-elefante-600" : i === idx ? "bg-tinta text-white" : "bg-nuvem text-tinta-soft")}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {step === "email" && (
        <form onSubmit={sendCode} noValidate className="flex flex-col gap-5">
          <p className="text-tinta-soft">Digite o e-mail do seu cadastro. Vamos mandar um código de 6 números para você criar uma senha nova.</p>
          {error && <Alert tone="error">{error}</Alert>}
          <TextField label="E-mail do cadastro" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" loading={loading}>Receber o código</Button>
        </form>
      )}

      {step === "codigo" && (
        <div className="flex flex-col gap-4">
          <EmailCodeVerify compact kind="recovery" email={email.trim()} title="Digite o código" onVerified={() => { setError(null); setStep("senha"); }} />
          <p className="text-sm text-tinta-soft">Se não existir conta com esse e-mail, o código não chega. <button type="button" onClick={() => setStep("email")} className="min-h-11 font-bold text-elefante-600 underline">Trocar o e-mail</button></p>
        </div>
      )}

      {step === "senha" && (
        <form onSubmit={savePassword} noValidate className="flex flex-col gap-5">
          <Alert tone="ok">Código confirmado. Agora crie sua senha nova.</Alert>
          {error && <Alert tone="error">{error}</Alert>}
          <PasswordField label="Senha nova" autoComplete="new-password" showStrength value={pw} onChange={(e) => setPw(e.target.value)} />
          <PasswordField label="Repita a senha nova" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          <Button type="submit" loading={loading}>Salvar e entrar</Button>
        </form>
      )}

      <p className="mt-6 text-center text-[0.95rem]"><Link href="/entrar/" className="font-bold hover:underline">Voltar para o login</Link></p>
    </AuthShell>
  );
}

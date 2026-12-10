"use client";
// Confirmação do cadastro com o código de 6 números enviado por e-mail (modelo "Confirm sign up" do Supabase com {{ .Token }}).
import { useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { Alert } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { cn } from "@/lib/utils";

const LEN = 6;
const WAIT = 60;

/** kind "signup" = confirmar cadastro; "recovery" = código para criar senha nova (modelo "Reset password" com {{ .Token }}). */
export function EmailCodeVerify({ email, onVerified, compact, kind = "signup", title }: { email: string; onVerified: () => void; compact?: boolean; kind?: "signup" | "recovery"; title?: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [wait, setWait] = useState(WAIT);
  const input = useRef<HTMLInputElement>(null);
  const tried = useRef("");

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function verify(token: string) {
    if (token.length < LEN || busy || tried.current === token) return;
    tried.current = token;
    setBusy(true); setError(null); setInfo(null);
    const sb = getSupabase();
    let err;
    if (kind === "recovery") ({ error: err } = await sb.auth.verifyOtp({ email, token, type: "recovery" }));
    else {
      ({ error: err } = await sb.auth.verifyOtp({ email, token, type: "email" }));
      if (err) ({ error: err } = await sb.auth.verifyOtp({ email, token, type: "signup" }));
    }
    setBusy(false);
    if (err) {
      setError(/expired|invalid|not found/i.test(err.message) ? "Código errado ou vencido. Confira os números ou peça um código novo." : friendlyError(err));
      setCode(""); tried.current = ""; input.current?.focus();
      return;
    }
    onVerified();
  }
  async function resend() {
    setError(null); setInfo(null);
    const { error: err } = kind === "recovery" ? await getSupabase().auth.resetPasswordForEmail(email) : await getSupabase().auth.resend({ type: "signup", email });
    if (err) return setError(/rate|seconds|security/i.test(err.message) ? "Aguarde um pouquinho antes de pedir outro código." : friendlyError(err));
    setInfo("Mandamos um código novo. Ele chega em instantes.");
    setWait(WAIT);
  }

  return (
    <div className={cn("flex flex-col gap-5", !compact && "items-start")}>
      {!compact && <span className="grid size-14 place-items-center rounded-full bg-elefante"><MailCheck className="size-7" aria-hidden /></span>}
      <div>
        <h2 className={compact ? "text-2xl" : "text-3xl"}>{title ?? "Digite o código"}</h2>
        <p className="mt-2 text-lg">Mandamos um código de {LEN} números para <strong className="break-all">{email}</strong>. Ele vale por 1 hora.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); verify(code); }} className="flex w-full flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="font-bold">{kind === "recovery" ? "Código para criar a senha nova" : "Código de confirmação"}</span>
          <span className="relative block w-full max-w-sm">
            <input ref={input} value={code} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={10} enterKeyHint="done"
              aria-describedby="code-help" disabled={busy}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 10); setCode(v); if (v.length === LEN) verify(v); }}
              className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0" />
            <span className="grid grid-cols-6 gap-2" aria-hidden>
              {Array.from({ length: LEN }, (_, i) => (
                <span key={i} className={cn("grid aspect-[4/5] place-items-center rounded-2xl border-2 border-dashed bg-white font-display text-3xl text-tinta",
                  i === code.length ? "border-rosa" : code[i] ? "border-elefante-600" : "border-tinta/20")}>{code[i] ?? ""}</span>
              ))}
            </span>
          </span>
          <span id="code-help" className="text-sm text-tinta-soft">Dá para colar o código direto. Não achou o e-mail? Olhe o spam ou as promoções.</span>
        </label>
        {error && <Alert tone="error">{error}</Alert>}
        {info && <Alert tone="ok">{info}</Alert>}
        <Button type="submit" loading={busy} disabled={code.length < LEN} className="w-full max-w-sm">Confirmar</Button>
      </form>
      <p className="text-[0.95rem] text-tinta-soft">
        {wait > 0 ? <>Pedir outro código em <strong className="num">{wait}s</strong></> : <button type="button" onClick={resend} className="min-h-11 font-bold text-elefante-600 underline">Mandar outro código</button>}
      </p>
    </div>
  );
}

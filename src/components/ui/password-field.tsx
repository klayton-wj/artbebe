"use client";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function passwordScore(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4); // 0..4
}
const LABELS = ["Muito fraca", "Fraca", "Razoável", "Boa", "Forte"];

export function PasswordField({ label, error, showStrength, ...input }: { label: string; error?: string; showStrength?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const value = String(input.value ?? "");
  const score = passwordScore(value);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">{label}</label>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} aria-invalid={!!error}
          aria-describedby={`${id}-msg`}
          className="w-full min-h-12 rounded-xl border-2 border-tinta/12 bg-white px-4 pr-12 text-base transition-colors hover:border-tinta/25 focus:border-elefante-600 focus:outline-none aria-[invalid=true]:border-erro"
          {...input} />
        <button type="button" onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center text-tinta-soft hover:text-tinta"
          aria-label={visible ? "Esconder senha" : "Mostrar senha"}>
          {visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
      {showStrength && value && (
        <div className="flex items-center gap-3" aria-live="polite">
          <div className="flex flex-1 gap-1">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={cn("h-1.5 flex-1 rounded-full bg-tinta/10", i < score && (score <= 1 ? "bg-erro" : score === 2 ? "bg-[#d99a2b]" : "bg-ok"))} />
            ))}
          </div>
          <span className="text-xs text-tinta-soft">{LABELS[score]}</span>
        </div>
      )}
      <p id={`${id}-msg`} role={error ? "alert" : undefined} className={cn("text-sm", error ? "text-erro" : "sr-only")}>{error ?? ""}</p>
    </div>
  );
}

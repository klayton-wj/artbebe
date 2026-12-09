"use client";
import { cn } from "@/lib/utils";
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

type Base = { label: string; error?: string; hint?: ReactNode; optional?: boolean; className?: string };

const control =
  "w-full min-h-12 rounded-xl border-2 border-tinta/12 bg-white px-4 text-base text-tinta placeholder:text-tinta-soft/60 transition-colors hover:border-tinta/25 focus:border-elefante-600 focus:outline-none aria-[invalid=true]:border-erro";

function Wrapper({ id, label, error, hint, optional, className, children }: Base & { id: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-bold text-tinta">
        {label}
        {optional && <span className="font-normal text-tinta-soft"> (opcional)</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} role="alert" className="text-sm text-erro">{error}</p>
      ) : hint ? (
        <p id={`${id}-msg`} className="text-sm text-tinta-soft">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({ label, error, hint, optional, className, ...input }: Base & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} optional={optional} className={className}>
      <input id={id} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-msg` : undefined} className={control} {...input} />
    </Wrapper>
  );
}

export function SelectField({ label, error, hint, optional, className, children, ...select }: Base & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} optional={optional} className={className}>
      <select id={id} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-msg` : undefined} className={cn(control, "appearance-none bg-[length:16px] bg-[right_1rem_center] bg-no-repeat pr-10")}
        style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%231f3354' stroke-width='2.5'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
        {...select}>
        {children}
      </select>
    </Wrapper>
  );
}

export function CheckField({ label, error, className, ...input }: { label: ReactNode; error?: string; className?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-[0.95rem] leading-snug">
        <input id={id} type="checkbox" aria-invalid={!!error} className="mt-0.5 size-5 shrink-0 accent-tinta" {...input} />
        <span>{label}</span>
      </label>
      {error && <p role="alert" className="pl-8 text-sm text-erro">{error}</p>}
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "ok"; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-xl px-4 py-3 text-[0.95rem]",
        tone === "info" && "bg-elefante-100 text-tinta",
        tone === "error" && "bg-[#fbe7eb] text-erro",
        tone === "ok" && "bg-[#e3f3ea] text-ok")}>
      {children}
    </div>
  );
}

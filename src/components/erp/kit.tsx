"use client";
// Kit visual do sistema de gestão: cabeçalho de página, painéis, indicadores, abas, tabela, vazios e ajuda.
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, CircleHelp, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-4 print:hidden">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] sm:text-[2rem]">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-tinta-soft">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, description, actions, children, className, padded = true }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn("min-w-0 rounded-xl border border-linha bg-white", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-linha px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[1rem]">{title}</h2>}
            {description && <p className="text-sm text-tinta-soft">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <div className={padded ? "p-4" : ""}>{children}</div>
    </section>
  );
}

/** Indicador com explicação curta para quem não é da área. */
export function Kpi({ label, value, hint, delta, tone, help }: { label: string; value: ReactNode; hint?: ReactNode; delta?: number | null; tone?: "danger" | "ok" | "warn"; help?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-linha bg-white p-4">
      <p className="flex items-center gap-1 text-[0.8125rem] font-bold text-tinta-soft">{label}{help && <HelpTip text={help} />}</p>
      <p className={cn("num mt-1 truncate text-[1.6rem] font-extrabold leading-tight", tone === "danger" && "text-erro", tone === "ok" && "text-ok", tone === "warn" && "text-[#8a5a00]")}>{value}</p>
      {(hint || delta != null) && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[0.8125rem] text-tinta-soft">
          {delta != null && Number.isFinite(delta) && <Delta value={delta} />}{hint}
        </p>
      )}
    </div>
  );
}

export function Delta({ value, suffix = "%" }: { value: number; suffix?: string }) {
  const up = value >= 0;
  return (
    <span className={cn("num inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-extrabold", up ? "bg-[#e3f3ea] text-ok" : "bg-[#fbe7eb] text-erro")}>
      {up ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}{Math.abs(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}{suffix}
    </span>
  );
}

/** "O que é isso?" — explicação em linguagem simples, aberta ao tocar. */
export function HelpTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" onClick={() => setOpen(!open)} aria-label="O que é isso?" aria-expanded={open} className="grid size-6 place-items-center rounded-full text-tinta-soft hover:text-tinta">
        <CircleHelp className="size-4" aria-hidden />
      </button>
      {open && (
        <span role="note" className="absolute left-0 top-7 z-30 w-64 rounded-lg border border-linha bg-white p-3 text-[0.8125rem] font-semibold leading-snug text-tinta shadow-lg">{text}</span>
      )}
    </span>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cn("no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
      <div role="tablist" className="flex min-w-max gap-1 border-b border-linha">
        {items.map((t) => (
          <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
            className={cn("-mb-px flex min-h-11 items-center gap-2 border-b-2 px-3 text-[0.9375rem] font-bold",
              value === t.id ? "border-tinta text-tinta" : "border-transparent text-tinta-soft hover:text-tinta")}>
            {t.label}
            {t.count != null && <span className={cn("num rounded-full px-1.5 text-xs", value === t.id ? "bg-tinta text-white" : "bg-nevoa")}>{t.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Pílulas de filtro (escolha única). */
export function Segmented<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      {items.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cn("min-h-10 shrink-0 rounded-lg border px-3 text-sm font-bold", value === v ? "border-tinta bg-tinta text-white" : "border-linha bg-white text-tinta-soft hover:text-tinta")}>{l}</button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string; autoFocus?: boolean }) {
  return (
    <label className={cn("relative block min-w-0", className)}>
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-soft" aria-hidden />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus}
        className="h-11 w-full rounded-lg border border-linha bg-white pl-9 pr-3 focus:border-elefante-600 focus:outline-none" />
    </label>
  );
}

export type Column<T> = {
  key: string; label: ReactNode; render: (row: T) => ReactNode; sort?: (row: T) => number | string | null;
  align?: "right" | "center"; className?: string; hideOnMobile?: boolean;
};

/** Tabela densa no computador; no celular vira lista com o `mobile` de cada linha. */
export function DataTable<T>({ rows, columns, rowKey, mobile, onRowClick, empty, selectable, selected, onSelect, initialSort, footer }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; mobile?: (r: T) => ReactNode; onRowClick?: (r: T) => void;
  empty?: ReactNode; selectable?: boolean; selected?: Set<string>; onSelect?: (s: Set<string>) => void;
  initialSort?: { key: string; dir: "asc" | "desc" }; footer?: ReactNode;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    return [...rows].sort((a, b) => {
      const x = col.sort!(a), y = col.sort!(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR");
      return sort.dir === "asc" ? r : -r;
    });
  }, [rows, sort, columns]);
  const all = selectable && rows.length > 0 && rows.every((r) => selected?.has(rowKey(r)));
  const toggle = (k: string) => { const s = new Set(selected); if (s.has(k)) s.delete(k); else s.add(k); onSelect?.(s); };
  if (!rows.length) return <Empty>{empty ?? "Nada por aqui."}</Empty>;
  return (
    <>
      <div className={cn("hidden overflow-x-auto rounded-xl border border-linha bg-white", mobile ? "md:block" : "block")}>
        <table className="num w-full border-collapse text-left text-[0.875rem]">
          <thead className="sticky top-0 z-10 bg-[#f8fafc] text-[0.75rem] font-extrabold text-tinta-soft">
            <tr>
              {selectable && (
                <th className="w-10 border-b border-linha px-3 py-2">
                  <input type="checkbox" aria-label="Selecionar todos" className="size-4 accent-tinta" checked={!!all}
                    onChange={() => onSelect?.(all ? new Set() : new Set(rows.map(rowKey)))} />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("whitespace-nowrap border-b border-linha px-3 py-2", c.align === "right" && "text-right", c.align === "center" && "text-center", c.className)}
                  aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sort ? (
                    <button onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === "desc" ? "asc" : "desc" }))} className="inline-flex items-center gap-1 hover:text-tinta">
                      {c.label}<ChevronDown className={cn("size-3.5 transition", sort?.key === c.key ? "opacity-100" : "opacity-30", sort?.key === c.key && sort.dir === "asc" && "rotate-180")} aria-hidden />
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const k = rowKey(r);
              return (
                <tr key={k} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn("border-b border-linha last:border-b-0", onRowClick && "cursor-pointer hover:bg-[#f7fafd]", selected?.has(k) && "bg-elefante-100/60")}>
                  {selectable && (
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label="Selecionar" className="size-4 accent-tinta" checked={!!selected?.has(k)} onChange={() => toggle(k)} />
                    </td>
                  )}
                  {columns.map((c) => <td key={c.key} className={cn("px-3 py-2 align-middle", c.align === "right" && "text-right", c.align === "center" && "text-center", c.className)}>{c.render(r)}</td>)}
                </tr>
              );
            })}
          </tbody>
          {footer && <tfoot className="bg-[#f8fafc] font-extrabold">{footer}</tfoot>}
        </table>
      </div>
      {mobile && (
        <ul className="flex flex-col gap-2 md:hidden">
          {sorted.map((r) => {
            const k = rowKey(r);
            return (
              <li key={k} className={cn("flex items-start gap-3 rounded-xl border border-linha bg-white p-3", selected?.has(k) && "border-tinta")}>
                {selectable && <input type="checkbox" aria-label="Selecionar" className="mt-1 size-5 shrink-0 accent-tinta" checked={!!selected?.has(k)} onChange={() => toggle(k)} />}
                <div className={cn("min-w-0 flex-1", onRowClick && "cursor-pointer")} onClick={onRowClick ? () => onRowClick(r) : undefined}>{mobile(r)}</div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-linha bg-white px-6 py-10 text-center text-tinta-soft">
      <div className="mx-auto max-w-md">{children}</div>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Barra de ações quando há itens selecionados na tabela. */
export function BulkBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (!count) return null;
  return (
    <div className="sticky bottom-[4.75rem] z-20 mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-marinho p-2 pl-4 text-white shadow-lg lg:bottom-4">
      <span className="font-bold">{count} selecionado(s)</span>
      <button onClick={onClear} className="min-h-10 rounded-lg px-2 text-sm underline">limpar</button>
      <div className="ml-auto flex flex-wrap gap-2 [&_button]:min-h-10">{children}</div>
    </div>
  );
}

/** Botão compacto do sistema (mais denso que o da loja). */
export function Btn({ variant = "primary", className, children, loading, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" | "light"; loading?: boolean }) {
  return (
    <button {...rest} disabled={rest.disabled || loading}
      className={cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[0.9375rem] font-bold transition disabled:opacity-50",
        variant === "primary" && "bg-tinta text-white hover:bg-[#2b4670]",
        variant === "secondary" && "border border-linha bg-white text-tinta hover:border-tinta/40",
        variant === "ghost" && "text-elefante-600 hover:bg-elefante-100",
        variant === "danger" && "border border-erro/30 bg-white text-erro hover:bg-[#fbe7eb]",
        variant === "light" && "bg-white/15 text-white hover:bg-white/25", className)}>
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export const fmtDate = (d: string | null | undefined, withTime = false) => !d ? "—" :
  new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleString("pt-BR", withTime ? { dateStyle: "short", timeStyle: "short" } : { dateStyle: "short" });
export const fmtQty = (n: number | string | null | undefined) => n == null ? "—" : Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null);

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click();
}

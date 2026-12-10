"use client";
// Gráficos simples do sistema (SVG): colunas com sinal e linha com cruz de leitura. Sempre com tabela para quem preferir.
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const POS = "#2f7fb8"; // azul elefante escuro (validado com o rosa para daltonismo)
const NEG = "#c63d6b"; // rosa da marca = valor negativo (sempre com o sinal "−" no texto)
const GRID = "#e2e8f0";

type Point = { label: string; value: number; hint?: string };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function TableView({ data, format, valueLabel }: { data: Point[]; format: (n: number) => string; valueLabel: string }) {
  return (
    <table className="num mt-2 w-full text-sm">
      <thead><tr className="text-left text-xs text-tinta-soft"><th className="py-1">Período</th><th className="py-1 text-right">{valueLabel}</th></tr></thead>
      <tbody>{data.map((d) => <tr key={d.label} className="border-t border-linha"><td className="py-1">{d.label}</td><td className="py-1 text-right font-bold">{format(d.value)}</td></tr>)}</tbody>
    </table>
  );
}

/** Colunas (aceita valores negativos: crescem para baixo a partir do zero). */
export function ColumnChart({ data, format, height = 180, valueLabel = "Valor", title }: { data: Point[]; format: (n: number) => string; height?: number; valueLabel?: string; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 640, padL = 8, padR = 8, padT = 14, padB = 22;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const min = Math.min(0, ...data.map((d) => d.value)); const nmin = min < 0 ? -niceMax(-min) : 0;
  const plotH = height - padT - padB;
  const y = (v: number) => padT + ((max - v) / (max - nmin)) * plotH;
  const band = (W - padL - padR) / Math.max(data.length, 1);
  const bw = Math.min(24, band - 2);
  const zero = y(0);
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold">{title}</span>
        <button onClick={() => setTable(!table)} className="min-h-9 text-xs font-bold text-elefante-600 underline-offset-2 hover:underline">{table ? "Ver gráfico" : "Ver tabela"}</button>
      </figcaption>
      {table ? <TableView data={data} format={format} valueLabel={valueLabel} /> : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full" role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(", ")}`}>
            {[max, max / 2, nmin].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
              <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
                <text x={W - padR} y={y(v) - 3} textAnchor="end" fontSize="10" fill="#51627d">{format(v)}</text></g>
            ))}
            <line x1={padL} x2={W - padR} y1={zero} y2={zero} stroke="#c6d0dc" strokeWidth={1} />
            {data.map((d, i) => {
              const x = padL + i * band + (band - bw) / 2;
              const top = Math.min(y(d.value), zero); const h = Math.max(Math.abs(y(d.value) - zero), d.value ? 1.5 : 0);
              const r = Math.min(4, h);
              const path = d.value >= 0
                ? `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${top + h} Z`
                : `M${x},${top} V${top + h - r} Q${x},${top + h} ${x + r},${top + h} H${x + bw - r} Q${x + bw},${top + h} ${x + bw},${top + h - r} V${top} Z`;
              return (
                <g key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)}>
                  <rect x={padL + i * band} y={padT} width={band} height={plotH} fill="transparent" />
                  <path d={path} fill={d.value < 0 ? NEG : POS} opacity={hover == null || hover === i ? 1 : 0.45} />
                  <text x={padL + i * band + band / 2} y={height - 6} textAnchor="middle" fontSize="10" fill="#51627d">{d.label}</text>
                </g>
              );
            })}
          </svg>
          {hover != null && data[hover] && (
            <div className="num pointer-events-none absolute top-0 rounded-lg border border-linha bg-white px-2.5 py-1.5 text-xs shadow-md"
              style={{ left: `clamp(0px, calc(${((hover + 0.5) / data.length) * 100}% - 60px), calc(100% - 140px))` }}>
              <strong className="block">{data[hover].label}</strong>{valueLabel}: <strong>{format(data[hover].value)}</strong>{data[hover].hint && <span className="block text-tinta-soft">{data[hover].hint}</span>}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** Linha (ex.: saldo previsto dia a dia) com cruz de leitura. */
export function LineChart({ data, format, height = 180, title, valueLabel = "Saldo" }: { data: Point[]; format: (n: number) => string; height?: number; title: string; valueLabel?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const W = 640, padL = 8, padR = 8, padT = 14, padB = 22;
  const vals = data.map((d) => d.value);
  const hi = niceMax(Math.max(0, ...vals)); const lo = Math.min(0, ...vals); const nlo = lo < 0 ? -niceMax(-lo) : 0;
  const x = (i: number) => padL + (i / Math.max(data.length - 1, 1)) * (W - padL - padR);
  const y = (v: number) => padT + ((hi - v) / (hi - nlo)) * (height - padT - padB);
  const path = useMemo(() => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" "), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = Math.max(1, Math.ceil(data.length / 6));
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const rel = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((rel - padL) / (W - padL - padR)) * (data.length - 1)))));
  };
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold">{title}</span>
        <button onClick={() => setTable(!table)} className="min-h-9 text-xs font-bold text-elefante-600 underline-offset-2 hover:underline">{table ? "Ver gráfico" : "Ver tabela"}</button>
      </figcaption>
      {table ? <TableView data={data} format={format} valueLabel={valueLabel} /> : (
        <div className="relative">
          <svg ref={ref} viewBox={`0 0 ${W} ${height}`} className="h-auto w-full touch-none" role="img" aria-label={title} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            {[hi, nlo, 0].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
              <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#c6d0dc" : GRID} strokeWidth={1} />
                <text x={W - padR} y={y(v) - 3} textAnchor="end" fontSize="10" fill="#51627d">{format(v)}</text></g>
            ))}
            <path d={`${path} L${x(data.length - 1)},${y(Math.max(nlo, 0))} L${x(0)},${y(Math.max(nlo, 0))} Z`} fill={POS} opacity={0.1} />
            <path d={path} fill="none" stroke={POS} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {data.map((d, i) => i % step === 0 && <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize="10" fill="#51627d">{d.label}</text>)}
            {hover != null && <>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={height - padB} stroke="#51627d" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(data[hover].value)} r={5} fill={data[hover].value < 0 ? NEG : POS} stroke="#fff" strokeWidth={2} />
            </>}
          </svg>
          {hover != null && (
            <div className={cn("num pointer-events-none absolute top-0 rounded-lg border border-linha bg-white px-2.5 py-1.5 text-xs shadow-md")}
              style={{ left: `clamp(0px, calc(${(hover / Math.max(data.length - 1, 1)) * 100}% - 60px), calc(100% - 150px))` }}>
              <strong className="block">{data[hover].label}</strong>{valueLabel}: <strong className={data[hover].value < 0 ? "text-erro" : ""}>{format(data[hover].value)}</strong>
              {data[hover].hint && <span className="block text-tinta-soft">{data[hover].hint}</span>}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

export const brlShort = (c: number) => {
  const v = c / 100; const a = Math.abs(v);
  return (v < 0 ? "−" : "") + (a >= 1e6 ? `R$ ${(a / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : a >= 1e3 ? `R$ ${(a / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`);
};

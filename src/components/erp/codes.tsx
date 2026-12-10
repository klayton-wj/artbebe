"use client";
import { useEffect, useState } from "react";
import { barcodeModules } from "@/lib/barcode";

/** Código de barras em SVG (EAN-13 quando for válido, senão Code 128). */
export function Barcode({ value, height = 48, showText = true, className }: { value: string; height?: number; showText?: boolean; className?: string }) {
  const { modules } = barcodeModules(value);
  const quiet = 10;
  const w = modules.length + quiet * 2;
  const rects: { x: number; w: number }[] = [];
  for (let i = 0; i < modules.length; i++) {
    if (modules[i] !== "1") continue;
    let j = i; while (modules[j + 1] === "1") j++;
    rects.push({ x: i + quiet, w: j - i + 1 }); i = j;
  }
  return (
    <svg viewBox={`0 0 ${w} ${height + (showText ? 12 : 0)}`} className={className} role="img" aria-label={`Código de barras ${value}`} preserveAspectRatio="xMidYMid meet" shapeRendering="crispEdges">
      <rect width={w} height={height + (showText ? 12 : 0)} fill="#fff" />
      {rects.map((r) => <rect key={r.x} x={r.x} y={0} width={r.w} height={height} fill="#000" />)}
      {showText && <text x={w / 2} y={height + 10} textAnchor="middle" fontSize="10" fontFamily="ui-monospace, monospace" fill="#000">{value}</text>}
    </svg>
  );
}

/** QR Code em SVG (gerado no navegador). */
export function QrCode({ value, size = 96, className }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState<string>("");
  useEffect(() => {
    let alive = true;
    import("qrcode").then((q) => q.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M" })).then((s) => { if (alive) setSvg(s); }).catch(() => setSvg(""));
    return () => { alive = false; };
  }, [value]);
  return <span className={className} style={{ width: size, height: size, display: "inline-block" }} role="img" aria-label="QR Code" dangerouslySetInnerHTML={{ __html: svg }} />;
}

"use client";
// Leitura de código de barras e QR: câmera do celular (zxing), leitor USB/Bluetooth (digita + Enter) ou digitado.
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ScanLine, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { cn } from "@/lib/utils";

export type CodeHit = {
  type: "variant" | "item"; variant_id: string | null; inventory_item_id: string | null; sku: string | null; barcode: string | null;
  name: string; reference?: string | null; image?: string | null; on_hand: number | null; unit: string; track_stock: boolean; unit_cost_cents: number | null;
};

export async function lookupCode(code: string): Promise<CodeHit | null> {
  const { data, error } = await getSupabase().rpc("lookup_code", { p_code: code });
  if (error) throw new Error(friendlyError(error));
  return (data as CodeHit) ?? null;
}

function feedback(ok: boolean) {
  try { navigator.vibrate?.(ok ? 60 : [40, 60, 40]); } catch { /* sem vibração */ }
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = ok ? 1150 : 300; g.gain.value = 0.06; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.09);
  } catch { /* sem som */ }
}

/** Câmera que chama onCode a cada leitura (ignora o mesmo código por 1,5 s). */
export function CameraReader({ onCode, active }: { onCode: (code: string) => void; active: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !video.current) return;
    let stop: (() => void) | null = null; let cancelled = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: "environment" } } }, video.current!, (res) => {
          if (!res) return;
          const code = res.getText(); const now = Date.now();
          if (code === last.current.code && now - last.current.at < 1500) return;
          last.current = { code, at: now };
          onCode(code);
        });
        if (cancelled) controls.stop(); else stop = () => controls.stop();
      } catch (e) {
        const name = (e as Error).name;
        setErr(name === "NotAllowedError" ? "A câmera foi bloqueada. Libere o acesso à câmera para este site nas configurações do navegador."
          : name === "NotFoundError" ? "Nenhuma câmera encontrada neste aparelho. Use o leitor ou digite o código." : "Não foi possível abrir a câmera.");
      }
    })();
    return () => { cancelled = true; stop?.(); };
  }, [active, onCode]);
  if (err) return <p className="flex items-center gap-2 rounded-lg bg-[#fbe7eb] p-3 text-sm font-semibold text-erro"><CameraOff className="size-5 shrink-0" aria-hidden />{err}</p>;
  return (
    <div className="relative overflow-hidden rounded-xl bg-black">
      <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
      <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-rosa/80 shadow-[0_0_12px_2px_rgba(198,61,107,.6)]" aria-hidden />
      <div className="pointer-events-none absolute inset-6 rounded-lg border-2 border-dashed border-white/60" aria-hidden />
    </div>
  );
}

/** Campo para leitor USB/Bluetooth ou digitação + botão de câmera. Chama onCode e limpa. */
export function ScanField({ onCode, placeholder = "Leia o código ou digite SKU / referência", autoFocus = true, busy }: { onCode: (code: string) => void | Promise<void>; placeholder?: string; autoFocus?: boolean; busy?: boolean }) {
  const [value, setValue] = useState("");
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const submit = async (code: string) => {
    const c = code.trim(); if (!c) return;
    setValue(""); await onCode(c); input.current?.focus();
  };
  const fromCamera = useCallback((c: string) => { void onCode(c); }, [onCode]);
  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={(e) => { e.preventDefault(); submit(value); }} className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{placeholder}</span>
          <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-tinta-soft" aria-hidden />
          <input ref={input} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" enterKeyHint="go"
            className="h-12 w-full rounded-lg border-2 border-linha bg-white pl-10 pr-3 font-semibold focus:border-tinta focus:outline-none" />
        </label>
        <button type="button" onClick={() => setCamera(!camera)} aria-pressed={camera} aria-label={camera ? "Fechar câmera" : "Ler com a câmera"}
          className={cn("grid size-12 shrink-0 place-items-center rounded-lg border-2", camera ? "border-tinta bg-tinta text-white" : "border-linha bg-white")}>
          {camera ? <CameraOff className="size-5" /> : <Camera className="size-5" />}
        </button>
        <button type="submit" disabled={busy} className="hidden min-h-12 rounded-lg bg-tinta px-4 font-bold text-white sm:block">OK</button>
      </form>
      {camera && <CameraReader active={camera} onCode={fromCamera} />}
    </div>
  );
}

/** Janela de leitura avulsa (botão "Ler código" do menu). */
export function ScannerDialog({ open, onClose, onHit }: { open: boolean; onClose: () => void; onHit: (hit: CodeHit) => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handle = useCallback(async (code: string) => {
    setBusy(true); setErr(null);
    try {
      const hit = await lookupCode(code);
      feedback(!!hit);
      if (hit) onHit(hit); else setErr(`Nenhum produto ou item com o código ${code}.`);
    } catch (e) { feedback(false); setErr((e as Error).message); }
    setBusy(false);
  }, [onHit]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-marinho/60 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="Ler código" onClick={onClose}>
      <div className="w-full rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg">Ler código</h2>
          <button onClick={onClose} aria-label="Fechar" className="grid size-11 place-items-center rounded-lg hover:bg-nevoa"><X className="size-5" /></button>
        </div>
        <CameraReader active={open} onCode={handle} />
        <div className="mt-3"><ScanField onCode={handle} busy={busy} autoFocus={false} placeholder="Ou leitor USB / digite o código" /></div>
        {err && <p className="mt-2 text-sm font-semibold text-erro" role="alert">{err}</p>}
      </div>
    </div>
  );
}

export { feedback as scanFeedback };

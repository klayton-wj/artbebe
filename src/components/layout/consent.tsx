"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const KEY = "artbebe:consent";
type W = Window & { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void; fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: unknown } };

function loadScript(src: string) { const s = document.createElement("script"); s.async = true; s.src = src; document.head.appendChild(s); }

/** Liga GA4 e Pixel da Meta só depois do "Aceitar" (LGPD). IDs vêm do painel (settings). */
function startTracking(ga4: string | null, pixel: string | null) {
  const w = window as W;
  if (ga4 && /^G-[A-Z0-9]+$/.test(ga4) && !w.gtag) {
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${ga4}`);
    w.dataLayer = w.dataLayer || [];
    w.gtag = function () { w.dataLayer!.push(arguments); }; // eslint-disable-line prefer-rest-params
    w.gtag("js", new Date()); w.gtag("config", ga4);
  }
  if (pixel && /^\d{6,20}$/.test(pixel) && !w.fbq) {
    const f = function (...a: unknown[]) { (f.queue = f.queue || []).push(a); } as W["fbq"] & { queue?: unknown[] };
    w.fbq = f; loadScript("https://connect.facebook.net/en_US/fbevents.js");
    w.fbq!("init", pixel); w.fbq!("track", "PageView");
  }
}

export function Consent() {
  const [show, setShow] = useState(false);
  const [ids, setIds] = useState<{ ga4_id: string | null; meta_pixel_id: string | null } | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getSupabase().from("settings").select("ga4_id, meta_pixel_id").maybeSingle().then(({ data }) => {
      const d = data as typeof ids;
      if (!d?.ga4_id && !d?.meta_pixel_id) return; // sem rastreamento configurado, sem aviso
      setIds(d);
      let v: string | null = null; try { v = localStorage.getItem(KEY); } catch { /* sem storage */ }
      if (v === "sim") startTracking(d.ga4_id, d.meta_pixel_id); else if (!v) setShow(true);
    });
  }, []);
  const answer = (yes: boolean) => {
    try { localStorage.setItem(KEY, yes ? "sim" : "nao"); } catch { /* sem storage */ }
    if (yes && ids) startTracking(ids.ga4_id, ids.meta_pixel_id);
    setShow(false);
  };
  if (!show) return null;
  return (
    <div role="dialog" aria-label="Cookies" className="print:hidden fixed inset-x-3 bottom-[5.5rem] z-50 mx-auto max-w-xl rounded-3xl bg-white p-4 shadow-[0_8px_30px_rgba(31,51,84,.18)] lg:bottom-4">
      <p className="text-sm">Usamos cookies para medir visitas e mostrar anúncios da Art Bebê. Você escolhe. <Link href="/privacidade/" className="font-bold underline">Saiba mais</Link></p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => answer(true)} className="min-h-11 flex-1 rounded-full bg-tinta px-4 font-bold text-white">Aceitar</button>
        <button onClick={() => answer(false)} className="min-h-11 flex-1 rounded-full border-2 border-tinta/15 px-4 font-bold">Só os necessários</button>
      </div>
    </div>
  );
}

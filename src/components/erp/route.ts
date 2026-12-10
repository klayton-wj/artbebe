"use client";
import { useCallback, useEffect, useState } from "react";

/** Rota do painel no "#": #modulo?chave=valor. Funciona no site estático e no botão voltar do celular. */
export function parseHash(h: string) {
  const raw = h.replace(/^#/, "");
  const [section, qs = ""] = raw.split("?");
  return { section, params: new URLSearchParams(qs) };
}

export function useHashRoute(fallback: string) {
  const [route, setRoute] = useState(() => ({ section: fallback, params: new URLSearchParams() }));
  useEffect(() => {
    const read = () => { const r = parseHash(window.location.hash); setRoute({ section: r.section || fallback, params: r.params }); };
    read(); window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [fallback]);
  const go = useCallback((section: string, params?: Record<string, string>) => {
    const qs = params ? new URLSearchParams(params).toString() : "";
    window.location.hash = section + (qs ? `?${qs}` : "");
    window.scrollTo({ top: 0 });
  }, []);
  /** Troca só os parâmetros, sem criar nova entrada de histórico. */
  const setParams = useCallback((params: Record<string, string | null>) => {
    const r = parseHash(window.location.hash);
    Object.entries(params).forEach(([k, v]) => (v == null ? r.params.delete(k) : r.params.set(k, v)));
    const qs = r.params.toString();
    history.replaceState(null, "", `#${r.section}${qs ? `?${qs}` : ""}`);
    setRoute({ section: r.section, params: r.params });
  }, []);
  return { ...route, go, setParams };
}

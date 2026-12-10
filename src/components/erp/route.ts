"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** Rota do painel no "#": #modulo?chave=valor. Funciona no site estático e no botão voltar do celular. */
export function parseHash(h: string) {
  const raw = h.replace(/^#/, "");
  const [section, qs = ""] = raw.split("?");
  return { section, params: new URLSearchParams(qs) };
}

const URL_EVENT = "artbebe:url";

/**
 * O <Link> e o router.push do Next trocam o endereço com history.pushState, que NÃO dispara
 * "hashchange". Sem isto, tocar em outro item do menu estando no painel não mudava a tela.
 * Aqui avisamos a tela sempre que o endereço muda, venha de onde vier.
 */
function watchHistory() {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __artbebeHistory?: boolean };
  if (w.__artbebeHistory) return;
  w.__artbebeHistory = true;
  for (const m of ["pushState", "replaceState"] as const) {
    const orig = history[m].bind(history);
    history[m] = (...args: Parameters<History["pushState"]>) => {
      const r = orig(...args);
      window.dispatchEvent(new Event(URL_EVENT));
      return r;
    };
  }
}

export function useHashRoute(fallback: string) {
  const [route, setRoute] = useState(() => ({ section: fallback, params: new URLSearchParams() }));
  const last = useRef<string | null>(null);
  useEffect(() => {
    watchHistory();
    const read = () => {
      const h = window.location.hash;
      if (h === last.current) return; // nada mudou (ex.: o Next só atualizou o estado interno)
      last.current = h;
      const r = parseHash(h);
      setRoute({ section: r.section || fallback, params: r.params });
    };
    last.current = null;
    read();
    window.addEventListener("hashchange", read);
    window.addEventListener("popstate", read);
    window.addEventListener(URL_EVENT, read);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("popstate", read);
      window.removeEventListener(URL_EVENT, read);
    };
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
    history.replaceState(history.state, "", `#${r.section}${qs ? `?${qs}` : ""}`);
  }, []);
  return { ...route, go, setParams };
}

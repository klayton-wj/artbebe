"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fetchBanners, imageUrl, DEMO_BANNERS, type Banner } from "@/lib/catalog";
import { cn } from "@/lib/utils";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const FALLBACK_BG = ["bg-elefante-100", "bg-algodao-100", "bg-linho"];
const THEME_BG: Record<string, string> = { azul: "bg-elefante-100", rosa: "bg-algodao-100", linho: "bg-linho", branco: "bg-nuvem" };

/** Banner em tela cheia. Com foto cadastrada, a foto ocupa tudo; sem foto, arte com a marca. */
export function HeroCarousel() {
  const [banners, setBanners] = useState<Banner[]>(DEMO_BANNERS);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => { fetchBanners().then(setBanners); }, []);
  const go = useCallback((n: number) => setI((n + banners.length) % banners.length), [banners.length]);

  useEffect(() => {
    if (paused || banners.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % banners.length), 6000);
    return () => clearInterval(t);
  }, [paused, banners.length]);

  return (
    <section aria-roledescription="carrossel" aria-label="Destaques" className="relative overflow-hidden"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="flex transition-transform duration-700 ease-out" style={{ transform: `translateX(-${i * 100}%)` }}>
        {banners.map((b, idx) => {
          const img = imageUrl(b.image_url);
          const imgMobile = imageUrl(b.image_mobile_url) ?? img;
          const dark = img ? b.dark_text : true;
          const side = imageUrl(b.side_image_url);
          return (
            <div key={b.id} aria-roledescription="slide" aria-label={`${idx + 1} de ${banners.length}`} aria-hidden={idx !== i}
              className={cn("relative flex min-h-[72svh] w-full shrink-0 items-center lg:min-h-[calc(100svh-9.5rem)]", !img && (THEME_BG[b.theme ?? ""] ?? FALLBACK_BG[idx % 3]))}>
              {img ? (
                <picture className="absolute inset-0">
                  {imgMobile && <source media="(max-width: 767px)" srcSet={imgMobile} />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt="" className="size-full object-cover" fetchPriority={idx === 0 ? "high" : "auto"} />
                </picture>
              ) : side ? (
                <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[44%] items-center justify-center py-14 pl-6 pr-20 md:flex">
                  <div className="relative aspect-square h-full max-h-[540px] max-w-full">
                    <div className="absolute -inset-4 rotate-3 rounded-[3rem] bg-white/60" />
                    <div className="stitch absolute -inset-4 rotate-3 rounded-[3rem] text-tinta/15" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={side} alt="" className="relative size-full rounded-[2.5rem] object-cover shadow-[0_30px_60px_-20px_rgba(29,53,87,.35)]" fetchPriority={idx === 0 ? "high" : "auto"} />
                  </div>
                </div>
              ) : (
                <div aria-hidden className="pointer-events-none absolute -right-24 top-1/2 hidden size-[min(40vw,560px)] -translate-y-1/2 place-items-center rounded-full bg-white/70 md:grid">
                  <div className="stitch grid size-full place-items-center rounded-full text-elefante">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${base}/logo-artbebe.png`} alt="" className="w-1/2 max-w-48 rounded-full" />
                  </div>
                </div>
              )}
              <div className={cn("relative mx-auto w-full max-w-7xl px-6 py-16",
                b.text_side === "right" && "flex justify-end", b.text_side === "center" && "text-center")}>
                {side && !img && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={side} alt="" className="mb-6 aspect-[4/3] w-full rounded-3xl object-cover md:hidden" />
                )}
                <div className={cn("max-w-xl", side && !img && "md:max-w-[46%] lg:max-w-xl", b.text_side === "center" && "mx-auto", img && !dark && "text-white", img && "drop-shadow-[0_1px_12px_rgba(0,0,0,.25)]")}>
                  <h2 className="text-[2.75rem] sm:text-6xl lg:text-7xl">{b.title}</h2>
                  {b.subtitle && <p className={cn("mt-5 text-lg sm:text-xl", dark ? "text-tinta-soft" : "text-white/90")}>{b.subtitle}</p>}
                  {b.cta_label && b.cta_href && (
                    <Link href={b.cta_href} tabIndex={idx === i ? 0 : -1}
                      className="mt-8 inline-flex min-h-14 items-center rounded-full bg-rosa px-8 text-lg font-extrabold text-white hover:bg-rosa-escuro">
                      {b.cta_label}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {banners.length > 1 && (
        <>
          <button onClick={() => go(i - 1)} aria-label="Banner anterior" className="absolute left-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-tinta shadow hover:bg-white md:grid"><ChevronLeft className="size-6" /></button>
          <button onClick={() => go(i + 1)} aria-label="Próximo banner" className="absolute right-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-tinta shadow hover:bg-white md:grid"><ChevronRight className="size-6" /></button>
          <div className="absolute inset-x-0 bottom-6 flex justify-center gap-2">
            {banners.map((b, idx) => (
              <button key={b.id} onClick={() => go(idx)} aria-label={`Ir para o banner ${idx + 1}`} aria-current={idx === i}
                className={cn("h-2.5 rounded-full transition-all", idx === i ? "w-8 bg-rosa" : "w-2.5 bg-tinta/25 hover:bg-tinta/40")} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

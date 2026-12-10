"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { fetchBanners, imageUrl, DEMO_BANNERS, type Banner } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { BANNER_BG } from "@/lib/editorial";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const THEME_BG: Record<string, string> = { azul: "bg-elefante-100", rosa: "bg-algodao-100", linho: "bg-sol-100", branco: "bg-menta-100" };
const FALLBACK_BG = ["bg-elefante-100", "bg-algodao-100", "bg-sol-100", "bg-menta-100"];
const BLOB = ["bg-elefante", "bg-algodao", "bg-sol", "bg-menta"];

/** Banners da loja (cadastrados no painel). Arte com a foto do produto num "patch" costurado. */
export function HeroCarousel({ className }: { className?: string }) {
  const [banners, setBanners] = useState<Banner[]>(DEMO_BANNERS);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);

  useEffect(() => { fetchBanners().then(setBanners); }, []);
  const go = useCallback((n: number) => setI((n + banners.length) % banners.length), [banners.length]);

  useEffect(() => {
    if (paused || hover || banners.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % banners.length), 6000);
    return () => clearInterval(t);
  }, [paused, hover, banners.length]);

  return (
    <section aria-roledescription="carrossel" aria-label="Promoções e destaques" className={cn("relative overflow-hidden rounded-[2rem]", className)}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="flex h-full transition-transform duration-700 ease-out" style={{ transform: `translateX(-${i * 100}%)` }}>
        {banners.map((b, idx) => {
          const img = imageUrl(b.image_url);
          const imgMobile = imageUrl(b.image_mobile_url) ?? img;
          const side = imageUrl(b.side_image_url) ?? `${base}/logo-artbebe.png`;
          const tint = THEME_BG[b.theme ?? ""] ?? FALLBACK_BG[idx % 4];
          return (
            <div key={b.id} aria-roledescription="slide" aria-label={`${idx + 1} de ${banners.length}: ${b.title}`} aria-hidden={idx !== i}
              className={cn("relative flex w-full shrink-0 flex-col overflow-hidden md:min-h-[460px] md:flex-row md:items-center", img && "justify-end md:justify-start", !img && tint)}>
              {img ? (
                <picture className="absolute inset-0">
                  {imgMobile && <source media="(max-width: 767px)" srcSet={imgMobile} />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt="" className="size-full object-cover" fetchPriority={idx === 0 ? "high" : "auto"} />
                </picture>
              ) : (
                <>
                <div aria-hidden className="absolute inset-0 bg-cover bg-center opacity-90" style={{ backgroundImage: `url(${BANNER_BG})` }} />
                <div aria-hidden className="pointer-events-none relative mt-8 flex justify-center md:absolute md:inset-y-0 md:right-8 md:mt-0 md:w-[46%] md:items-center">
                  <div className={cn("absolute size-52 rounded-full opacity-70 sm:size-64 md:size-[22rem]", BLOB[idx % 4])} />
                  <div className="relative rotate-3 rounded-[2rem] bg-white p-2.5 shadow-[0_24px_50px_-20px_rgba(31,51,84,.45)]">
                    <div className="stitch-in rounded-[1.6rem] text-elefante">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={side} alt="" className="size-44 rounded-[1.6rem] object-cover sm:size-52 md:size-72 lg:size-80" fetchPriority={idx === 0 ? "high" : "auto"} />
                    </div>
                  </div>
                </div>
                </>
              )}
              <div className={cn("relative w-full px-6 pb-20 pt-6 md:max-w-[54%] md:px-12 md:py-12", img && !b.dark_text && "text-white drop-shadow-[0_1px_10px_rgba(0,0,0,.3)]")}>
                <h2 className="text-[2.2rem] leading-[1] sm:text-5xl lg:text-6xl">{b.title}</h2>
                {b.subtitle && <p className={cn("mt-4 text-lg font-semibold", img && !b.dark_text ? "text-white/90" : "text-tinta-soft")}>{b.subtitle}</p>}
                {b.cta_label && b.cta_href && (
                  <Link href={b.cta_href} tabIndex={idx === i ? 0 : -1}
                    className="mt-6 inline-flex min-h-13 items-center rounded-full bg-rosa px-7 text-lg font-extrabold text-white shadow-[0_8px_0_-2px_var(--color-rosa-escuro)] transition-transform hover:-translate-y-0.5 hover:bg-rosa-escuro">
                    {b.cta_label}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {banners.length > 1 && (
        <div className="absolute bottom-4 left-7 flex items-center gap-2 md:left-12">
          <button onClick={() => go(i - 1)} aria-label="Banner anterior" className="grid size-11 place-items-center rounded-full bg-white/90 hover:bg-white"><ChevronLeft className="size-5" /></button>
          <button onClick={() => setPaused((p) => !p)} aria-label={paused ? "Continuar a troca de banners" : "Pausar a troca de banners"} className="grid size-11 place-items-center rounded-full bg-white/90 hover:bg-white">{paused ? <Play className="size-4" /> : <Pause className="size-4" />}</button>
          <button onClick={() => go(i + 1)} aria-label="Próximo banner" className="grid size-11 place-items-center rounded-full bg-white/90 hover:bg-white"><ChevronRight className="size-5" /></button>
          <div className="ml-2 flex gap-1.5">
            {banners.map((b, idx) => (
              <button key={b.id} onClick={() => go(idx)} aria-label={`Ir para o banner ${idx + 1}`} aria-current={idx === i}
                className="grid h-11 place-items-center px-0.5"><span className={cn("block h-2.5 rounded-full transition-all", idx === i ? "w-7 bg-rosa" : "w-2.5 bg-tinta/25")} /></button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

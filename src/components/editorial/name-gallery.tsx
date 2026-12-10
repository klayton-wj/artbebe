"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { imageUrl } from "@/lib/catalog";
import { whatsappLink } from "@/lib/utils";

const PHOTOS = [
  { f: "lencol-heloisa.webp", alt: "Lençol de berço branco com renda e o nome Heloísa bordado", speed: -60, cls: "row-span-2" },
  { f: "fraldinhas-heloisa.webp", alt: "Duas fraldinhas com renda, uma bordada com Heloísa e outra com flores", speed: 40, cls: "" },
  { f: "toalhas-padrinhos.webp", alt: "Toalhinhas bordadas Padrinho e Madrinha para o batizado do Pedro", speed: -20, cls: "" },
  { f: "berco-rosa-floral.webp", alt: "Kit de berço rosa com almofada bordada com o nome Helena", speed: 50, cls: "row-span-2" },
  { f: "babador-bella.webp", alt: "Bebê usando babador rosa bordado com o nome Bella", speed: -40, cls: "" },
];

/** Seção do bordado com nome: fotos reais em mosaico, cada coluna rolando num ritmo diferente. */
export function NameGallery() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <section ref={ref} className="bg-tinta py-[14vh] text-leite">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 lg:grid-cols-[1fr_1.4fr] lg:items-center">
        <div className="lg:sticky lg:top-[20vh] lg:self-start">
          <h2 className="text-6xl text-white sm:text-8xl">Com o nome dele.</h2>
          <p className="mt-6 max-w-md text-lg text-leite/75">Lençol, fraldinha, roupão, toalha de batizado. Você escolhe o nome e a cor da linha, a gente confere com você antes de bordar e costura tudo aqui na fábrica.</p>
          <a href={whatsappLink("Oi! Quero uma peça com o nome do bebê bordado.")} target="_blank" rel="noreferrer"
            className="mt-8 inline-flex min-h-13 items-center rounded-full bg-white px-8 font-bold text-tinta hover:bg-algodao-100">Encomendar bordado</a>
        </div>
        <div className="grid auto-rows-[38vw] grid-cols-2 gap-4 sm:auto-rows-[26vw] lg:auto-rows-[15vw]">
          {PHOTOS.map((ph) => <Photo key={ph.f} {...ph} progress={scrollYProgress} />)}
        </div>
      </div>
    </section>
  );
}

function Photo({ f, alt, speed, cls, progress }: (typeof PHOTOS)[number] & { progress: ReturnType<typeof useScroll>["scrollYProgress"] }) {
  const y = useTransform(progress, [0, 1], [speed, -speed]);
  return (
    <motion.figure style={{ y }} className={`overflow-hidden rounded-[1.75rem] ${cls}`}>
      <img src={imageUrl(`/editorial/${f}`) ?? ""} alt={alt} loading="lazy" className="size-full object-cover" />
    </motion.figure>
  );
}

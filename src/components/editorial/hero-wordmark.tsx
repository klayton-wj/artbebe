"use client";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { imageUrl } from "@/lib/catalog";

const src = (f: string) => imageUrl(`/editorial/${f}`) ?? "";

/**
 * Abertura: o nome gigante "Art Bebê" fica parado; o bebê de roupão bordado desce,
 * endireita e pousa sobre o nome, a almofada entra pela direita e no fim surgem texto e botões.
 */
export function HeroWordmark() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [top, setTop] = useState(0); // altura do cabeçalho fixo: a cena fica logo abaixo dele
  useLayoutEffect(() => {
    const h = document.querySelector("header");
    const measure = () => setTop(h && getComputedStyle(h).position === "sticky" ? h.getBoundingClientRect().height : 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 24, mass: 0.4 });

  const y = useTransform(p, [0, 0.75], ["-2vh", "10vh"]);
  const scale = useTransform(p, [0, 0.75], [1.12, 0.72]);
  const rotate = useTransform(p, [0, 0.75], [-7, 0]);
  const x2 = useTransform(p, [0.1, 0.8], ["40vw", "24vw"]);
  const y2 = useTransform(p, [0.1, 0.8], ["70vh", "30vh"]);
  const rotate2 = useTransform(p, [0.1, 0.8], [24, 8]);
  const x3 = useTransform(p, [0.1, 0.8], ["-60vw", "-40vw"]);
  const y3 = useTransform(p, [0.1, 0.8], ["66vh", "36vh"]);
  const rotate3 = useTransform(p, [0.1, 0.8], [-20, -8]);
  const sideOp = useTransform(p, [0.12, 0.4], [0, 1]);
  const wordY = useTransform(p, [0, 1], ["0vh", "-4vh"]);
  const introOp = useTransform(p, [0, 0.15], [1, 0]);
  const glow = useTransform(p, [0, 1], [0, 140]);

  if (reduce) {
    return (
      <section className="relative overflow-hidden bg-leite px-5 pb-16 pt-10 text-center">
        <img src={src("bebe-roupao.webp")} alt="Bebê com roupão de banho bordado com o nome Heloísa" className="mx-auto h-[46vh] w-auto" />
        <h1 className="mt-4 text-[22vw] leading-[0.85] lg:text-[19vw]">Art Bebê</h1>
      </section>
    );
  }

  return (
    <section ref={ref} className="relative h-[240vh] bg-leite" aria-label="Art Bebê, enxoval de bebê direto da fábrica">
      <div style={{ top, height: `calc(100svh - ${top}px)` }} className="sticky overflow-hidden">
        <motion.div aria-hidden style={{ rotate: glow }}
          className="absolute -left-1/4 -top-1/3 h-[110vh] w-[110vh] rounded-full bg-[radial-gradient(circle,rgba(169,211,238,.5),transparent_62%)] blur-2xl" />
        <motion.div aria-hidden style={{ rotate: glow }}
          className="absolute -bottom-1/3 -right-1/4 h-[100vh] w-[100vh] rounded-full bg-[radial-gradient(circle,rgba(247,184,203,.45),transparent_62%)] blur-2xl" />

        <motion.p style={{ opacity: introOp }} className="absolute inset-x-0 bottom-[3vh] z-20 text-center text-sm font-semibold text-tinta-soft">
          Role para conhecer
        </motion.p>

        <motion.h1 style={{ y: wordY }}
          className="absolute inset-x-0 bottom-[10vh] z-0 select-none text-center text-[25vw] leading-[0.8] text-tinta lg:bottom-[7vh] lg:text-[19vw]">
          Art Bebê
        </motion.h1>

        <motion.div style={{ y, scale, rotate }} className="absolute inset-x-0 top-[4vh] z-10 flex justify-center">
          <img src={src("bebe-roupao.webp")} alt="Bebê com roupão de banho bordado com o nome Heloísa" draggable={false}
            className="pointer-events-none h-[40vh] w-auto select-none drop-shadow-[0_40px_40px_rgba(27,39,64,.25)] sm:h-[56vh] lg:h-[66vh]" />
        </motion.div>

        <motion.div style={{ x: x2, y: y2, rotate: rotate2, opacity: sideOp }} className="absolute left-1/2 top-0 z-10 hidden md:block">
          <img src={src("almofada-bosque.webp")} alt="" draggable={false} className="pointer-events-none h-[30vh] w-auto drop-shadow-[0_30px_30px_rgba(27,39,64,.22)]" />
        </motion.div>
        <motion.div style={{ x: x3, y: y3, rotate: rotate3, opacity: sideOp }} className="absolute left-1/2 top-0 z-10 hidden md:block">
          <img src={src("kit-rosa-flat.webp")} alt="" draggable={false} className="pointer-events-none h-[24vh] w-auto rounded-2xl mix-blend-multiply" />
        </motion.div>

      </div>
    </section>
  );
}

export function HeroText() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-5 py-[10vh] text-center">
      <p className="font-display text-3xl leading-tight sm:text-5xl">Enxoval de bebê feito na nossa fábrica em São Paulo, com o nome do seu bebê bordado peça por peça.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/produtos/" className="inline-flex min-h-13 items-center rounded-full bg-tinta px-8 font-bold text-white hover:bg-black">Ver a coleção</Link>
        <Link href="/revenda/" className="inline-flex min-h-13 items-center rounded-full border border-tinta/25 bg-white/70 px-8 font-bold backdrop-blur hover:border-tinta">Revender Art Bebê</Link>
      </div>
    </div>
  );
}

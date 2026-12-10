"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const NAME = "Art Bebê".split("");

/** Abertura: o elefante aparece, o nome sobe letra por letra e a cortina abre. Uma vez por visita. */
export function Preloader() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem("ab:intro") === "1"; sessionStorage.setItem("ab:intro", "1"); } catch { /* sem storage */ }
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShow(true);
    document.documentElement.style.overflow = "hidden";
    const t = setTimeout(() => { setShow(false); document.documentElement.style.overflow = ""; }, 2100);
    return () => { clearTimeout(t); document.documentElement.style.overflow = ""; };
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div key="intro" className="fixed inset-0 z-[100] grid place-items-center bg-leite"
          exit={{ y: "-100%" }} transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1] }} aria-hidden>
          <div className="flex flex-col items-center gap-6">
            <motion.img src={`${base}/logo-artbebe.png`} alt="" className="size-24 rounded-full"
              initial={{ scale: 0.6, opacity: 0, rotate: -12 }} animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
            <p className="flex overflow-hidden font-display text-6xl text-tinta sm:text-8xl">
              {NAME.map((ch, i) => (
                <motion.span key={i} className="inline-block whitespace-pre" initial={{ y: "110%" }} animate={{ y: 0 }}
                  transition={{ delay: 0.45 + i * 0.05, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>{ch}</motion.span>
              ))}
            </p>
            <motion.span className="h-px w-40 origin-left bg-tinta/30" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
              transition={{ delay: 0.9, duration: 1, ease: "easeInOut" }} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

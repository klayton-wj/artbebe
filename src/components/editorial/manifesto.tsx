"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";

const TEXT = "Cada peça sai da nossa fábrica pensada para o primeiro sono, o primeiro colo e o primeiro abraço do seu bebê.";

/** Texto grande que vai acendendo palavra por palavra conforme a rolagem. */
export function Manifesto() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 45%"] });
  const words = TEXT.split(" ");
  return (
    <section className="mx-auto max-w-6xl px-5 py-[18vh]">
      <p ref={ref} className="font-display text-[11vw] leading-[1.02] sm:text-[7.4vw] lg:text-[5.6vw]">
        {words.map((w, i) => (
          <Word key={i} progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]}>{w}</Word>
        ))}
      </p>
    </section>
  );
}

function Word({ children, progress, range }: { children: string; progress: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  return <motion.span style={{ opacity }} className="mr-[0.22em] inline-block">{children}</motion.span>;
}

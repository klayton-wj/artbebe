import { cn } from "@/lib/utils";

/** Onda de transição entre faixas (a cor é a da faixa de baixo). */
export function Wave({ className, flip }: { className?: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 1440 56" preserveAspectRatio="none" aria-hidden className={cn("block h-8 w-full sm:h-12", flip && "rotate-180", className)}>
      <path fill="currentColor" d="M0 34c120-22 240-30 360-18s240 34 360 30 240-30 360-34 240 12 360 22v22H0z" />
    </svg>
  );
}

/** Título de seção com o pesponto embaixo. */
export function SectionTitle({ children, kicker, className }: { children: React.ReactNode; kicker?: string; className?: string }) {
  return (
    <div className={className}>
      {kicker && <p className="font-script text-2xl text-rosa">{kicker}</p>}
      <h2 className="text-4xl sm:text-5xl">{children}</h2>
      <span aria-hidden className="mt-2 block h-0 w-24 border-t-[3px] border-dashed border-elefante" />
    </div>
  );
}

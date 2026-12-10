"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";

// Mesmas opções do customization_schema do seed (cor_linha).
const THREADS = [
  { name: "Rosa", hex: "#d97f9b" },
  { name: "Azul", hex: "#4f93c2" },
  { name: "Bege", hex: "#a8865e" },
  { name: "Verde água", hex: "#4fa69a" },
  { name: "Cinza", hex: "#7c8696" },
];

/** Prévia do bordado: o cliente digita o nome e vê como fica na fralda. */
export function EmbroideryPreview() {
  const [name, setName] = useState("Maria Luísa");
  const [thread, setThread] = useState(THREADS[0]);
  return (
    <div className="rounded-[2rem] bg-white p-3">
      <div className="stitch grid aspect-[4/3] place-items-center rounded-[1.5rem] bg-linho px-6 text-tinta/25">
        <p className="max-w-full break-words text-center text-6xl font-semibold sm:text-7xl"
          style={{ color: thread.hex, fontFamily: "var(--font-script)", textShadow: "0 1px 0 rgba(255,255,255,.7), 0 2px 0 rgba(0,0,0,.06)" }}
          aria-live="polite">
          {name.trim() || "Nome do bebê"}
        </p>
      </div>
      <div className="flex flex-col gap-4 p-4 pt-5">
        <label className="flex flex-col gap-1.5 text-sm font-bold">
          Experimente com o nome do bebê
          <input value={name} maxLength={14} onChange={(e) => setName(e.target.value)}
            className="min-h-12 rounded-xl border-2 border-tinta/12 px-4 text-base font-normal focus:border-elefante-600 focus:outline-none" />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm font-bold">Cor da linha: <span className="font-normal">{thread.name}</span></legend>
          <div className="flex gap-2.5">
            {THREADS.map((t) => (
              <button key={t.name} type="button" onClick={() => setThread(t)} aria-label={t.name} aria-pressed={thread.name === t.name}
                className={cn("size-11 rounded-full ring-offset-2 transition-shadow", thread.name === t.name && "ring-2 ring-tinta")}
                style={{ background: t.hex }} />
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

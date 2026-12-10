import Link from "next/link";
import { imageUrl } from "@/lib/catalog";
import { Reveal } from "./reveal";

const THEMES = [
  { f: "kit-rosa-flat.webp", name: "Floral", text: "Florzinhas bordadas com faixa rosa.", tint: "bg-algodao-100" },
  { f: "kit-azul-flat.webp", name: "Transportes", text: "Barquinho, avião e caminhão em azul bebê.", tint: "bg-elefante-100" },
  { f: "kit-lilas-flat.webp", name: "Borboletas", text: "Borboletas e flores em lilás.", tint: "bg-[#efeaf7]" },
];

/** Kits por tema: fotos de estúdio com fundo branco que se fundem à cor do cartão. */
export function Themes() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-[14vh]">
      <Reveal>
        <h2 className="max-w-3xl text-6xl sm:text-8xl">Escolha o tema do quartinho</h2>
        <p className="mt-5 max-w-xl text-lg text-tinta-soft">Cada tema vem como kit completo: manta, lençóis, toalha com capuz e fraldinhas, todos com o mesmo bordado.</p>
      </Reveal>
      <ul className="mt-14 grid gap-5 md:grid-cols-3">
        {THEMES.map((t, i) => (
          <Reveal key={t.name} delay={i * 0.12}>
            <li className={`group flex h-full flex-col overflow-hidden rounded-[2rem] ${t.tint} p-6`}>
              <img src={imageUrl(`/editorial/${t.f}`) ?? ""} alt={`Kit tema ${t.name}`} loading="lazy"
                className="aspect-[4/3] w-full object-contain mix-blend-multiply transition-transform duration-700 group-hover:scale-[1.04]" />
              <h3 className="mt-4 text-4xl">{t.name}</h3>
              <p className="mt-1 text-tinta-soft">{t.text}</p>
            </li>
          </Reveal>
        ))}
      </ul>
      <Reveal className="mt-10 flex justify-center">
        <Link href="/produtos/" className="inline-flex min-h-13 items-center rounded-full bg-tinta px-8 font-bold text-white hover:bg-black">Ver todos os kits</Link>
      </Reveal>
    </section>
  );
}

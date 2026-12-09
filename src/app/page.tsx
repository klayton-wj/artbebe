import Link from "next/link";
import { SiteHeader } from "@/components/layout/site-header";
import { EmbroideryPreview } from "@/components/home/embroidery-preview";

const CATEGORIES = [
  { name: "Kits de berço", text: "Protetor, edredom, lençóis e fronha combinando." },
  { name: "Lençóis com elástico", text: "Avulsos ou na caixa com 3." },
  { name: "Fraldas e panos de boca", text: "Com o nome bordado na cor que você escolher." },
  { name: "Toalhas com capuz", text: "Presente certeiro para chá de bebê e batizado." },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 lg:grid-cols-2 lg:py-20">
          <div>
            <h1 className="text-[2.6rem] leading-[1.05] sm:text-6xl">Enxoval de bebê direto da fábrica, com o nome bordado.</h1>
            <p className="mt-5 max-w-xl text-lg text-tinta-soft">
              Há 20 anos costurando em São Paulo. Você escolhe a peça, o nome e a cor da linha, confere a grafia e a gente borda.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/cadastro/" className="inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white hover:bg-[#2b4670]">Criar cadastro</Link>
              <Link href="/revenda/" className="inline-flex min-h-12 items-center rounded-full bg-algodao px-6 font-bold text-tinta hover:bg-[#efb6c5]">Quero revender</Link>
            </div>
          </div>
          <EmbroideryPreview />
        </section>

        <section className="bg-white py-14">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-3xl">O que fazemos</h2>
            <ul className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {CATEGORIES.map((c) => (
                <li key={c.name} className="border-t-2 border-elefante pt-4">
                  <h3 className="text-xl">{c.name}</h3>
                  <p className="mt-1 text-tinta-soft">{c.text}</p>
                </li>
              ))}
            </ul>
            <p className="mt-10 text-tinta-soft">O catálogo completo com preços entra no ar na próxima etapa.</p>
          </div>
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-5 py-10 text-sm text-tinta-soft">
        Art Bebê · Fabricante de enxoval baby · São Paulo, SP · <a href="https://instagram.com/artbebeenxoval" className="underline" target="_blank" rel="noreferrer">@artbebeenxoval</a>
      </footer>
    </>
  );
}

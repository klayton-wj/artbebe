import Link from "next/link";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/layout/site-header";
import { whatsappLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Revenda Art Bebê", description: "Monte sua revenda de enxoval de bebê com R$ 500 e preço de fábrica." };

const STEPS = [
  { t: "Cadastre sua empresa", d: "Com CNPJ (MEI também vale). A gente confere em até 1 dia útil." },
  { t: "Monte o primeiro pedido", d: "A partir de R$ 500 em preço de atacado. A barra do carrinho mostra quanto falta." },
  { t: "Reponha quando quiser", d: "Seus pedidos ficam salvos para repetir a compra em poucos toques." },
];

export default function RevendaPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-14">
        <h1 className="text-4xl sm:text-5xl">Monte sua revenda com R$ 500.</h1>
        <p className="mt-4 max-w-2xl text-lg text-tinta-soft">Enxoval com margem de fabricante: lençóis, kits de berço, fraldas e toalhas bordadas, saindo direto da nossa fábrica em São Paulo.</p>
        <ol className="mt-10 grid gap-6 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.t} className="rounded-3xl bg-algodao-100 p-6">
              <span className="grid size-9 place-items-center rounded-full bg-algodao font-extrabold">{i + 1}</span>
              <h2 className="mt-4 text-xl">{s.t}</h2>
              <p className="mt-1 text-tinta-soft">{s.d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/cadastro/" className="inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Cadastrar minha loja</Link>
          <a href={whatsappLink("Oi! Quero saber mais sobre a revenda Art Bebê.")} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center rounded-full border-2 border-tinta/15 px-6 font-bold">Tirar dúvidas no WhatsApp</a>
        </div>
      </main>
    </>
  );
}

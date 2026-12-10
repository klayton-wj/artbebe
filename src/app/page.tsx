import Link from "next/link";
import { BadgeCheck, Factory, Scissors, Truck } from "lucide-react";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { HeroCarousel } from "@/components/store/hero-carousel";
import { CategoryCircles } from "@/components/store/category-circles";
import { ProductGrid } from "@/components/store/featured-products";
import { EmbroideryPreview } from "@/components/home/embroidery-preview";
import { ProductImage } from "@/components/store/product-image";
import { DEMO_CATEGORIES } from "@/lib/catalog";
import { whatsappLink } from "@/lib/utils";

const BENEFITS = [
  { icon: Factory, title: "Direto da fábrica", text: "Feito por nós em São Paulo" },
  { icon: Scissors, title: "Bordado personalizado", text: "Nome conferido antes de bordar" },
  { icon: Truck, title: "Enviamos para todo o Brasil", text: "Ou retire na fábrica" },
  { icon: BadgeCheck, title: "Compra segura", text: "Pix e cartão" },
];

export default function Home() {
  return (
    <>
      <StoreHeader />
      <main>
        <HeroCarousel />

        <section aria-label="Vantagens" className="border-b border-tinta/8">
          <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-5 py-8 lg:grid-cols-4">
            {BENEFITS.map((b) => (
              <li key={b.title} className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-algodao-100 text-rosa"><b.icon className="size-6" aria-hidden /></span>
                <span className="leading-tight"><strong className="block">{b.title}</strong><span className="text-sm text-tinta-soft">{b.text}</span></span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-16">
          <h2 className="mb-8 text-center text-4xl">Compre por categoria</h2>
          <CategoryCircles />
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-20">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 className="text-4xl">Mais vendidos</h2>
            <Link href="/produtos/" className="shrink-0 font-bold text-rosa hover:underline">Ver todos</Link>
          </div>
          <ProductGrid featured limit={8} />
        </section>

        <section className="mx-auto mt-20 max-w-7xl px-5">
          <div className="grid overflow-hidden rounded-[2rem] bg-algodao-100 lg:grid-cols-2">
            <div className="flex flex-col justify-center gap-5 p-8 sm:p-14">
              <h2 className="text-4xl sm:text-5xl">Monte sua revenda com R$&nbsp;500</h2>
              <p className="text-lg text-tinta-soft">Enxoval com margem de fabricante para lojas, revendedoras e quem vende no Instagram. Cadastro com CNPJ, aprovação em até 1 dia útil.</p>
              <div className="flex flex-wrap gap-3">
                <Link href="/cadastro/" className="inline-flex min-h-13 items-center rounded-full bg-rosa px-7 font-extrabold text-white hover:bg-rosa-escuro">Cadastrar minha loja</Link>
                <Link href="/revenda/" className="inline-flex min-h-13 items-center rounded-full border-2 border-rosa/30 px-7 font-extrabold text-rosa hover:border-rosa">Como funciona</Link>
              </div>
            </div>
            <ul className="grid grid-cols-2 gap-3 p-4 sm:p-6">
              {DEMO_CATEGORIES.slice(0, 4).map((c, i) => (
                <li key={c.slug} className="relative aspect-square overflow-hidden rounded-3xl">
                  <ProductImage src={c.image_url} alt={c.name} seed={i} />
                  <span className="absolute inset-x-3 bottom-3 rounded-full bg-white/90 px-3 py-1.5 text-center font-display text-lg">{c.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 pt-20 lg:grid-cols-2">
          <div>
            <h2 className="text-4xl sm:text-5xl">Quer com o nome do bebê?</h2>
            <p className="mt-4 max-w-lg text-lg text-tinta-soft">Fazemos peças com nome bordado sob encomenda. Experimente aqui como fica e chame a gente no WhatsApp para combinar.</p>
            <a href={whatsappLink("Oi! Quero uma peça com o nome do bebê bordado.")} target="_blank" rel="noreferrer" className="mt-8 inline-flex min-h-13 items-center rounded-full bg-rosa px-7 font-extrabold text-white hover:bg-rosa-escuro">Encomendar bordado</a>
          </div>
          <EmbroideryPreview />
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-20 text-center">
          <h2 className="text-4xl">Acompanhe no Instagram</h2>
          <p className="mt-2 text-tinta-soft">Lançamentos, kits novos e bastidores da fábrica.</p>
          <a href="https://instagram.com/artbebeenxoval" target="_blank" rel="noreferrer" className="mt-6 inline-flex min-h-13 items-center rounded-full border-2 border-tinta/15 px-7 font-extrabold hover:border-tinta/40">@artbebeenxoval</a>
        </section>
      </main>
      <StoreFooter />
      <WhatsAppFloat />
    </>
  );
}

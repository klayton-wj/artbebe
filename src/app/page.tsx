import Link from "next/link";
import { BadgeCheck, Factory, Scissors, Truck } from "lucide-react";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { HeroCarousel } from "@/components/store/hero-carousel";
import { EmbroideryPreview } from "@/components/home/embroidery-preview";
import { Preloader } from "@/components/editorial/preloader";
import { SmoothScroll } from "@/components/editorial/smooth-scroll";
import { HeroWordmark, HeroText } from "@/components/editorial/hero-wordmark";
import { Manifesto } from "@/components/editorial/manifesto";
import { ProductRail } from "@/components/editorial/product-rail";
import { Themes } from "@/components/editorial/themes";
import { NameGallery } from "@/components/editorial/name-gallery";
import { Reveal } from "@/components/editorial/reveal";
import { imageUrl } from "@/lib/catalog";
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
      <Preloader />
      <SmoothScroll />
      <StoreHeader />
      <main>
        <HeroWordmark />
        <HeroText />

        <section aria-label="Vantagens" className="border-y border-tinta/8 bg-white">
          <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-5 py-8 lg:grid-cols-4">
            {BENEFITS.map((b) => (
              <li key={b.title} className="flex items-center gap-3">
                <b.icon className="size-7 shrink-0 text-rosa" aria-hidden />
                <span className="leading-tight"><strong className="block">{b.title}</strong><span className="text-sm text-tinta-soft">{b.text}</span></span>
              </li>
            ))}
          </ul>
        </section>

        <Manifesto />
        <ProductRail />
        <Themes />
        <NameGallery />

        <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-[14vh] lg:grid-cols-2">
          <Reveal>
            <h2 className="text-5xl sm:text-7xl">Veja como fica o nome</h2>
            <p className="mt-5 max-w-lg text-lg text-tinta-soft">Digite o nome do bebê e escolha a cor da linha. Quando gostar, chame a gente no WhatsApp para encomendar.</p>
            <a href={whatsappLink("Oi! Quero uma peça com o nome do bebê bordado.")} target="_blank" rel="noreferrer" className="mt-8 inline-flex min-h-13 items-center rounded-full bg-rosa px-8 font-bold text-white hover:bg-rosa-escuro">Encomendar bordado</a>
          </Reveal>
          <Reveal delay={0.1}><EmbroideryPreview /></Reveal>
        </section>

        <section aria-label="Promoções" className="mx-auto max-w-7xl px-5">
          <Reveal><h2 className="mb-8 text-5xl sm:text-7xl">Promoções</h2></Reveal>
          <HeroCarousel />
        </section>

        <section className="mx-auto max-w-7xl px-5 py-[14vh]">
          <Reveal className="grid overflow-hidden rounded-[2.5rem] bg-linho lg:grid-cols-[1.1fr_1fr]">
            <div className="flex flex-col justify-center gap-5 p-8 sm:p-14">
              <h2 className="text-5xl sm:text-7xl">Revenda com R$&nbsp;500</h2>
              <p className="text-lg text-tinta-soft">Preço de fábrica para lojas, revendedoras e quem vende pelo Instagram. Cadastro com CNPJ e aprovação em até 1 dia útil.</p>
              <div className="flex flex-wrap gap-3">
                <Link href="/cadastro/" className="inline-flex min-h-13 items-center rounded-full bg-tinta px-8 font-bold text-white hover:bg-black">Cadastrar minha loja</Link>
                <Link href="/revenda/" className="inline-flex min-h-13 items-center rounded-full border border-tinta/25 px-8 font-bold hover:border-tinta">Como funciona</Link>
              </div>
            </div>
            <img src={imageUrl("/editorial/berco-amarelo.webp") ?? ""} alt="Kit de berço branco com laços xadrez amarelos e bordado de flores" loading="lazy" className="h-full min-h-80 w-full object-cover" />
          </Reveal>
        </section>

        <section className="px-5 pb-[12vh] text-center">
          <a href="https://instagram.com/artbebeenxoval" target="_blank" rel="noreferrer" className="group inline-block">
            <span className="block text-sm font-semibold text-tinta-soft">Lançamentos e bastidores da fábrica</span>
            <span className="font-display text-[11vw] leading-none transition-colors group-hover:text-rosa sm:text-[8vw]">@artbebeenxoval</span>
          </a>
        </section>
      </main>
      <StoreFooter />
      <WhatsAppFloat />
    </>
  );
}

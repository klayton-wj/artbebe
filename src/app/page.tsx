import Link from "next/link";
import { Factory, MapPin, Scissors, Store, Truck } from "lucide-react";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter, WhatsAppFloat } from "@/components/store/store-footer";
import { HeroCarousel } from "@/components/store/hero-carousel";
import { EmbroideryPreview } from "@/components/home/embroidery-preview";
import { CategoryShelf, FeaturedShelf } from "@/components/home/shelf";
import { SectionTitle, Wave } from "@/components/home/wave";
import { DEMO_CATEGORIES } from "@/lib/catalog";
import { ed, lookFor } from "@/lib/editorial";
import { cn, whatsappLink } from "@/lib/utils";

const TRUST = [
  { icon: Factory, title: "Fábrica própria", text: "Costurado por nós em São Paulo", tint: "bg-elefante-100 text-elefante-600" },
  { icon: Scissors, title: "Nome bordado", text: "Na cor de linha que você escolher", tint: "bg-algodao-100 text-rosa" },
  { icon: Truck, title: "Todo o Brasil", text: "Frete calculado pelo CEP no carrinho", tint: "bg-sol-100 text-[#9a6a00]" },
  { icon: MapPin, title: "Retire na fábrica", text: "Combinando pelo WhatsApp", tint: "bg-menta-100 text-ok" },
];

const THEMES = [
  { name: "Floral", text: "Florzinhas com barrado rosa", photo: "tema-floral", tint: "bg-algodao-100", stitch: "text-algodao" },
  { name: "Transportes", text: "Barquinho, avião e caminhão em azul", photo: "tema-transportes", tint: "bg-elefante-100", stitch: "text-elefante" },
  { name: "Borboletas", text: "Borboletas e flores em lilás", photo: "tema-borboletas", tint: "bg-lilas-100", stitch: "text-[#c9b8ef]" },
];

const INSTA = ["presente-babador", "cat-kits", "bordado-roupao", "cat-almofadas", "presente-toalhas", "revenda-berco"];

export default function Home() {
  return (
    <>
      <StoreHeader />
      <main>
        {/* Destaques: carrossel + dois atalhos fixos */}
        <section className="mx-auto grid max-w-7xl gap-4 px-5 pt-5 lg:grid-cols-3" aria-label="Destaques">
          <HeroCarousel className="lg:col-span-2" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <Link href="#bordado" className="group relative flex min-h-56 overflow-hidden rounded-[2rem] bg-algodao">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ed("bordado-roupao")} alt="" className="absolute inset-y-0 right-0 h-full w-2/5 object-cover sm:w-1/2 transition-transform duration-500 group-hover:scale-105" />
              <div className="relative flex w-3/5 flex-col justify-center gap-2 p-6">
                <h2 className="text-3xl leading-none">Com o nome do bebê</h2>
                <p className="font-semibold">Roupão, lençol, fraldinha e babador bordados.</p>
                <span className="mt-1 font-extrabold text-rosa-escuro underline underline-offset-4">Ver como fica</span>
              </div>
            </Link>
            <Link href="/revenda/" className="group relative flex min-h-56 overflow-hidden rounded-[2rem] bg-tinta text-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ed("revenda-berco")} alt="" className="absolute inset-y-0 right-0 h-full w-2/5 object-cover sm:w-1/2 opacity-90 transition-transform duration-500 group-hover:scale-105" />
              <div className="relative flex w-3/5 flex-col justify-center gap-2 p-6">
                <p className="w-fit rounded-full bg-sol px-3 py-1 text-sm font-black text-tinta">Para lojistas</p>
                <h2 className="text-3xl leading-none">Revenda a partir de R$&nbsp;500</h2>
                <span className="mt-1 font-extrabold text-sol underline underline-offset-4">Cadastrar minha loja</span>
              </div>
            </Link>
          </div>
        </section>

        {/* Selos de confiança */}
        <section aria-label="Por que comprar na Art Bebê" className="mx-auto max-w-7xl px-5 pt-6">
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TRUST.map((t) => (
              <li key={t.title} className="flex min-w-0 flex-col items-start gap-2 rounded-3xl bg-white p-4 sm:flex-row sm:items-center sm:gap-3">
                <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", t.tint)}><t.icon className="size-6" aria-hidden /></span>
                <span className="leading-tight"><strong className="block font-display text-lg">{t.title}</strong><span className="text-sm text-tinta-soft">{t.text}</span></span>
              </li>
            ))}
          </ul>
        </section>

        {/* Categorias */}
        <section className="mx-auto max-w-7xl px-5 pt-16" aria-labelledby="cat-h">
          <SectionTitle kicker="encontre rapidinho" className="text-center [&>span]:mx-auto"><span id="cat-h">Compre por categoria</span></SectionTitle>
          <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-4">
            {DEMO_CATEGORIES.map((c, i) => {
              const look = lookFor(c.slug, i);
              return (
                <li key={c.slug}>
                  <Link href={`/produtos/?categoria=${c.slug}`} className="group flex flex-col items-center gap-3 text-center">
                    <span className={cn("relative block aspect-square w-full max-w-40 rounded-full sm:max-w-56", look.tint)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={look.photo} alt="" className="absolute inset-3 size-[calc(100%-1.5rem)] rounded-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      <span className="stitch-in pointer-events-none absolute inset-0 rounded-full text-tinta/20" aria-hidden />
                    </span>
                    <span className="font-display text-xl leading-tight group-hover:text-rosa">{c.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <FeaturedShelf />

        {/* Bordado */}
        <section id="bordado" className="mt-16 scroll-mt-40" aria-labelledby="bordado-h">
          <Wave className="text-algodao-100" />
          <div className="bg-algodao-100">
            <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 lg:grid-cols-2 [&>*]:min-w-0">
              <div>
                <SectionTitle kicker="bordado aqui na fábrica"><span id="bordado-h">Bordamos o nome do bebê</span></SectionTitle>
                <p className="mt-5 max-w-lg text-lg">Escolha o nome e a cor da linha. Bordamos em lençóis, fraldinhas, toalhas, roupões e babadores, aqui na fábrica.</p>
                <ul className="mt-6 grid max-w-lg grid-cols-2 gap-3">
                  {[["presente-toalhas", "Toalhinhas de batizado"], ["presente-babador", "Babador com nome"]].map(([f, label]) => (
                    <li key={f} className="overflow-hidden rounded-3xl bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={ed(f)} alt={label} loading="lazy" className="aspect-[4/3] w-full rounded-[1.2rem] object-cover" />
                      <p className="px-2 py-2 text-sm font-extrabold">{label}</p>
                    </li>
                  ))}
                </ul>
                <a href={whatsappLink("Oi! Quero uma peça com o nome do bebê bordado.")} target="_blank" rel="noreferrer"
                  className="mt-8 inline-flex min-h-13 items-center rounded-full bg-rosa px-7 text-lg font-extrabold text-white shadow-[0_8px_0_-2px_var(--color-rosa-escuro)] hover:bg-rosa-escuro">
                  Encomendar pelo WhatsApp
                </a>
              </div>
              <EmbroideryPreview />
            </div>
          </div>
          <Wave flip className="text-algodao-100" />
        </section>

        {/* Temas */}
        <section className="mx-auto max-w-7xl px-5 pt-10" aria-labelledby="temas-h">
          <SectionTitle kicker="o mesmo bordado em todas as peças"><span id="temas-h">Kits por tema</span></SectionTitle>
          <ul className="mt-8 grid gap-5 md:grid-cols-3">
            {THEMES.map((t) => (
              <li key={t.name} className={cn("relative rounded-[2rem] p-4", t.tint)}>
                <span className={cn("stitch-in pointer-events-none absolute inset-0 rounded-[2rem]", t.stitch)} aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ed(t.photo)} alt={`Kit tema ${t.name}`} loading="lazy" className="relative aspect-[4/3] w-full rounded-[1.4rem] bg-white object-contain" />
                <div className="relative flex flex-wrap items-end justify-between gap-3 px-2 pb-1 pt-4">
                  <div><h3 className="text-3xl">{t.name}</h3><p className="text-tinta-soft">{t.text}</p></div>
                  <a href={whatsappLink(`Oi! Quero saber do kit tema ${t.name}.`)} target="_blank" rel="noreferrer"
                    className="shrink-0 rounded-full bg-white px-4 py-2.5 text-sm font-extrabold hover:bg-tinta hover:text-white">Quero este</a>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <CategoryShelf />

        {/* Revenda */}
        <section className="mt-16" aria-labelledby="revenda-h">
          <Wave className="text-tinta" />
          <div className="overflow-hidden bg-tinta text-white">
            <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 lg:grid-cols-[1.1fr_1fr] [&>*]:min-w-0">
              <div>
                <p className="font-script text-2xl text-sol">para lojas e revendedoras</p>
                <h2 id="revenda-h" className="text-4xl text-white sm:text-5xl">Revenda Art Bebê com preço de fábrica</h2>
                <ul className="mt-8 grid gap-3 sm:grid-cols-2">
                  {[["R$ 500", "pedido mínimo"], ["CNPJ", "no cadastro da loja"], ["Atacado", "preços liberados após a aprovação"], ["CEP", "frete calculado no carrinho"]].map(([big, small]) => (
                    <li key={big} className="rounded-3xl bg-white/8 p-5"><strong className="block font-display text-3xl text-sol">{big}</strong><span className="text-white/80">{small}</span></li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Link href="/cadastro/" className="inline-flex min-h-13 items-center rounded-full bg-sol px-7 text-lg font-extrabold text-tinta hover:bg-white">Cadastrar minha loja</Link>
                  <Link href="/revenda/" className="inline-flex min-h-13 items-center rounded-full border-2 border-white/30 px-7 text-lg font-extrabold hover:border-white">Como funciona</Link>
                </div>
              </div>
              <div className="relative mx-auto w-full max-w-md">
                <div className="absolute -inset-3 -rotate-3 rounded-[2.5rem] bg-algodao" aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ed("cat-kits")} alt="Kit de berço rosa e branco com almofada bordada com o nome Helena" loading="lazy" className="relative aspect-[4/5] w-full rounded-[2rem] object-cover" />
              </div>
            </div>
          </div>
          <Wave flip className="text-tinta" />
        </section>

        {/* Instagram */}
        <section className="mx-auto max-w-7xl px-5 pt-10" aria-labelledby="insta-h">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionTitle kicker="bastidores e lançamentos"><span id="insta-h">Siga @artbebeenxoval</span></SectionTitle>
            <a href="https://instagram.com/artbebeenxoval" target="_blank" rel="noreferrer" className="rounded-full bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] px-6 py-3 font-extrabold text-white">Seguir no Instagram</a>
          </div>
          <ul className="mt-8 grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-6">
            {INSTA.map((f) => (
              <li key={f}>
                <a href="https://instagram.com/artbebeenxoval" target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl sm:rounded-3xl" aria-label="Ver no Instagram">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ed(f)} alt="" loading="lazy" className="aspect-square w-full object-cover transition-transform duration-500 hover:scale-105" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <StoreFooter />
      <WhatsAppFloat />
    </>
  );
}

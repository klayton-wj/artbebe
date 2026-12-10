// Gera public/index.html: a página inicial no sistema da Taste Skill (design-taste-frontend).
// Roda antes do `next build` (package.json). Lê o menor preço de cada categoria no Supabase;
// sem as variáveis de ambiente, usa os preços do catálogo inicial (supabase/catalogo_artbebe.sql).
// Todos os links são relativos ("produtos/", "assets/..."), então a página funciona com ou sem basePath.
import { writeFileSync } from "node:fs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
const WHATS = "https://wa.me/5511963248173";

const FALLBACK = { "kits-de-berco": 55000, lencois: 990, "ninhos-almofadas": 13500, fraldas: 3000 };

async function minPrices() {
  if (!SUPABASE_URL || !ANON) return FALLBACK;
  try {
    const sel = encodeURIComponent("categories(slug),product_variants(retail_price_cents,active)");
    const res = await fetch(`${SUPABASE_URL}/rest/v1/products?select=${sel}&active=eq.true`, {
      headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
    });
    if (!res.ok) throw new Error(String(res.status));
    const out = { ...FALLBACK };
    const seen = {};
    for (const p of await res.json()) {
      const slug = p.categories?.slug;
      if (!slug) continue;
      for (const v of p.product_variants ?? []) {
        if (v.active === false) continue;
        if (!(slug in seen) || v.retail_price_cents < seen[slug]) seen[slug] = v.retail_price_cents;
      }
    }
    return { ...out, ...seen };
  } catch (e) {
    console.warn("build-home: preços do catálogo inicial (", e.message, ")");
    return FALLBACK;
  }
}

const brl = (c) => "R$ " + (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2).replace(".", ","));
const arrow = `<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/><path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg>`;
const img = (f) => `editorial/${f}.webp`;

const price = await minPrices();
const CATS = [
  { slug: "kits-de-berco", name: "Kits de berço", photo: "cat-kits", alt: "Kit de berço rosa e branco com almofada bordada com o nome Helena" },
  { slug: "lencois", name: "Lençóis", photo: "cat-lencois", alt: "Lençol de berço branco com renda e o nome Heloísa bordado" },
  { slug: "ninhos-almofadas", name: "Ninhos e almofadas", photo: "cat-almofadas", alt: "Almofada de amamentação branca com babado xadrez bege e bichinhos bordados" },
  { slug: "fraldas", name: "Fraldas e paninhos", photo: "cat-fraldas", alt: "Duas fraldinhas com renda, uma com o nome Heloísa e outra com flores bordadas" },
];

const description = "Fábrica de enxoval de bebê na Vila Prudente, em São Paulo: kits de berço, lençóis, almofadas e fraldinhas com o nome bordado, e revenda para lojas.";
const store = {
  "@context": "https://schema.org", "@type": "Store", name: "Art Bebê", description,
  ...(SITE_URL ? { url: SITE_URL, logo: `${SITE_URL}/logo-artbebe.png` } : {}),
  address: { "@type": "PostalAddress", addressLocality: "São Paulo", addressRegion: "SP", addressCountry: "BR" },
  telephone: "+55-11-96324-8173", sameAs: ["https://instagram.com/artbebeenxoval"],
};

const html = `<!doctype html>
<html lang="pt-BR" data-type="product" data-radius="soft" data-buttons="arrow" data-motion>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Art Bebê: enxoval de bebê bordado, feito em São Paulo</title>
<meta name="description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="Art Bebê: enxoval de bebê bordado, feito em São Paulo">
<meta property="og:description" content="Kits de berço, lençóis e fraldinhas com o nome do bebê bordado, direto da fábrica.">
<meta property="og:image" content="${SITE_URL ? SITE_URL + "/" : ""}share.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="logo-artbebe.png" type="image/png">
<meta name="theme-color" content="#f6f9fc">
${SITE_URL ? `<link rel="canonical" href="${SITE_URL}/">` : `<!-- <link rel="canonical" href="https://[domínio da loja]/"> -->`}
<meta name="site-kind" content="other">
<meta name="page-type" content="product">
<link rel="preload" href="fonts/fraunces-latin-full-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>
  /* as fontes do deal (Fraunces e Figtree), servidas pelo próprio site em vez do Google Fonts */
  @font-face { font-family: "Fraunces"; font-style: normal; font-display: swap; font-weight: 100 900; src: url(fonts/fraunces-latin-full-normal.woff2) format("woff2-variations"); }
  @font-face { font-family: "Figtree"; font-style: normal; font-display: swap; font-weight: 300 900; src: url(fonts/figtree-latin-wght-normal.woff2) format("woff2-variations"); }
</style>
<link rel="stylesheet" href="assets/system.css">
<link rel="stylesheet" href="assets/ui/cards.css">
<link rel="stylesheet" href="assets/motion/motion.css">
<link rel="stylesheet" href="assets/backgrounds/backgrounds.css">
<link rel="stylesheet" href="assets/layout/layout.css">
<link rel="stylesheet" href="assets/icons/icon.css">
<style>
:root {
  --p-bg: #f6f9fc; --p-surface: #ede3d6; --p-ink: #1f3354; --p-muted: #53657f;
  --p-accent: #9ccbeb; --p-accent-ink: #111111; --p-action: #1f3354; --p-action-ink: #f6f9fc;
  --p-inv-bg: #1f3354; --p-inv-surface: #2c3f5f; --p-inv-ink: #f6f9fc; --p-inv-muted: #a4afbf;
  --p-inv-accent: #9ccbeb; --p-inv-accent-ink: #111111; --p-inv-action: #9ccbeb; --p-inv-action-ink: #111111;
  --font-display: "Fraunces", Georgia, serif;
  --font-text: "Figtree", system-ui, sans-serif;
  --display-weight: 400;
  --display-tracking: -0.02em;
  --display-tracking-xl: -0.028em;
  --display-axes: 'SOFT' 30, 'WONK' 0;
}
</style>
<script>document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
<script src="assets/backgrounds/backgrounds.js"></script>
<script>document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
<link rel="modulepreload" href="assets/moments/moments.js"><link rel="modulepreload" href="assets/moments/lib.js">
<link rel="modulepreload" href="assets/moments/word-highlight/moment.js"><link rel="modulepreload" href="assets/moments/picture-develops/moment.js">
<style>
  .nav__logo img { width: 32px; height: 32px; border-radius: 50%; }
  .footer__brand img { width: 48px; height: 48px; border-radius: 50%; }
  /* o circunflexo de "Bebê" pede mais entrelinha que o .86 do kit */
  .close__word { line-height: 1.08; }
  /* no celular, "Entrar" fica no rodapé e no menu; a barra leva só o logo e o menu */
  @media (max-width: 639px) { .nav__actions > .nav__link { display: none; } .footer__legal { flex-direction: column; align-items: flex-start; } }
</style>
<script type="application/ld+json">${JSON.stringify(store)}</script>
</head>
<body>
<!-- type: product (site-kind other): fábrica de enxoval de bebê que vende no varejo e no atacado
     deal: hero photo, nav-split, close-word, footer-dark, rhythm dark-band, buttons arrow, mark: logo da cliente;
     palette: as cores da própria marca (start.mjs brand; a primeira do deal, vermelho, brigava com o azul do logo);
     type: fraunces (a primeira, archivo, larga e técnica, brigava com o bordado delicado das fotos)
     moments: word-highlight em #fabrica (a frase da fábrica), picture-develops em #bordado (a foto do roupão bordado)
     gerado por scripts/build-home.mjs: edite lá, não aqui -->
<header class="nav nav--split">
  <div class="wrap nav__bar">
    <a class="skip-link" href="#top">Pular para o conteúdo</a>
    <nav class="nav__links" aria-label="Principal">
      <div class="nav__item">
        <a class="nav__link" href="#produtos">Produtos <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
        <div class="nav__menu">
          <div class="wrap grid">
${CATS.map((c) => `            <a class="menu-card span-3" href="produtos/?categoria=${c.slug}">
              <div class="panel"><img class="frame__img" src="${img(c.photo)}" alt="${c.alt}" loading="lazy"></div>
              <span class="t-card">${c.name}</span>
              <span class="t-small muted">a partir de ${brl(price[c.slug])}</span>
            </a>`).join("\n")}
          </div>
        </div>
      </div>
      <div class="nav__item"><a class="nav__link" href="#bordado">Bordado</a></div>
      <div class="nav__item"><a class="nav__link" href="#revenda">Revenda</a></div>
      <div class="nav__item"><a class="nav__link" href="#duvidas">Dúvidas</a></div>
    </nav>
    <a class="nav__logo" href="#top"><img src="logo-artbebe.png" alt="" width="32" height="32">Art Bebê</a>
    <div class="nav__actions">
      <a class="nav__link" href="entrar/">Entrar</a>
      <a class="btn btn--primary" href="produtos/">Comprar enxoval</a>
    </div>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    </button>
  </div>
</header>

<main id="top">
  <section class="hero hero--photo" data-enter data-calm="left" aria-labelledby="hero-h">
    <img class="hero__bg" src="${img("hero-berco-realeza")}" alt="Berço branco com kit de protetores creme e rosa com renda e almofadas" style="--ly-pos: 60% 55%; --ly-pos-phone: 62% 60%" fetchpriority="high" data-source="client" data-subject="kit de berço Realeza rosa">
    <div class="wrap"><div class="hero-text">
      <div class="hero__text">
        <h1 id="hero-h">Enxoval de bebê com nome bordado</h1>
        <p class="hero__lead">Feito na nossa fábrica na Vila Prudente, em São Paulo. Kit de berço com 6 peças a partir de ${brl(price["kits-de-berco"])}.</p>
        <div class="btn-row"><a class="btn btn--primary" href="produtos/">Comprar enxoval${arrow}</a><a class="btn btn--secondary" href="#revenda">Ver a revenda</a></div>
      </div>
    </div></div>
  </section>

  <section class="section" id="produtos" aria-labelledby="produtos-h">
    <div class="wrap">
      <div class="section-head section-head--row">
        <div><h2 id="produtos-h">Enxoval por categoria</h2><p>Preços de varejo. Revendedores aprovados veem o preço de atacado ao entrar.</p></div>
        <a class="link" href="produtos/">Ver todos os produtos</a>
      </div>
      <div class="grid">
${CATS.map((c) => `        <a class="tile tile--portrait span-3" href="produtos/?categoria=${c.slug}">
          <div class="tile__media"><img src="${img(c.photo)}" alt="${c.alt}" loading="lazy" data-source="client" data-subject="${c.name.toLowerCase()}"></div>
          <div class="tile__head"><h3>${c.name}</h3><span class="tile__price">a partir de ${brl(price[c.slug])}</span></div>
        </a>`).join("\n")}
      </div>
    </div>
  </section>

  <section class="section statement" id="fabrica" data-moment="word-highlight" aria-label="A fábrica">
    <div class="wrap">
      <p class="t-label">A fábrica</p>
      <p class="mo-wh__text">Costuramos e bordamos cada peça na nossa fábrica da Vila Prudente e vendemos direto para as famílias e para lojas de todo o Brasil, com <strong>o nome do bebê</strong> bordado quando você pede.</p>
    </div>
  </section>

  <section class="section" id="bordado" aria-labelledby="bordado-h">
    <div class="wrap grid grid--top">
      <div class="span-6">
        <div class="section-head">
          <h2 id="bordado-h">Bordado com o nome do bebê</h2>
          <p>Você escolhe o nome e a cor da linha. Bordamos em lençóis, fraldinhas, toalhas, roupões e babadores.</p>
        </div>
        <ul class="rows">
          <li><span class="rows__name">Lençol de berço</span><span class="rows__value">Nome no barrado</span></li>
          <li><span class="rows__name">Roupão e toalha</span><span class="rows__value">Nome no peito ou no capuz</span></li>
          <li><span class="rows__name">Fraldinhas e babadores</span><span class="rows__value">Nome ou desenho</span></li>
        </ul>
        <p><a class="link" href="${WHATS}?text=${encodeURIComponent("Oi! Quero uma peça com o nome do bebê bordado.")}">Pedir pelo WhatsApp</a></p>
      </div>
      <figure class="develop span-6 start-7" data-moment="picture-develops"><img src="${img("bordado-roupao")}" alt="Bebê sorrindo com roupão branco bordado com o nome Heloísa" width="1080" height="1080" loading="lazy" data-source="client" data-subject="roupão bordado"></figure>
    </div>
  </section>

  <section class="section ground-inverse" id="temas" aria-labelledby="temas-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="temas-h">Kits por tema</h2>
        <p>Manta, lençóis, toalha com capuz e fraldinhas com o mesmo bordado e a mesma cor de barrado.</p>
      </div>
      <div class="grid">
        <div class="tile span-4"><div class="tile__media"><img src="${img("tema-floral")}" alt="Kit floral com manta, lençóis, toalha e fraldinhas com flores bordadas e barrado rosa" loading="lazy" data-source="client" data-subject="kit tema floral"></div><div class="tile__head"><h3>Floral</h3><span class="tile__price">Barrado rosa</span></div></div>
        <div class="tile span-4"><div class="tile__media"><img src="${img("tema-transportes")}" alt="Kit com barquinho, avião e caminhão bordados e barrado azul" loading="lazy" data-source="client" data-subject="kit tema transportes"></div><div class="tile__head"><h3>Transportes</h3><span class="tile__price">Barrado azul</span></div></div>
        <div class="tile span-4"><div class="tile__media"><img src="${img("tema-borboletas")}" alt="Kit com borboletas e flores bordadas e barrado lilás" loading="lazy" data-source="client" data-subject="kit tema borboletas"></div><div class="tile__head"><h3>Borboletas</h3><span class="tile__price">Barrado lilás</span></div></div>
      </div>
    </div>
  </section>

  <section class="section" id="presentes" aria-labelledby="presentes-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="presentes-h">Presentes de batizado e chá de bebê</h2>
        <p>Toalhinhas de padrinho e madrinha com o nome e a data do batizado, e babadores com o nome do bebê.</p>
      </div>
      <div class="grid">
        <figure class="frame frame--photo span-6" style="--ratio: 75%"><img class="frame__img" src="${img("presente-toalhas")}" alt="Toalhinhas bordadas Padrinho e Madrinha com o nome Pedro e a data do batizado" loading="lazy" data-source="client" data-subject="toalhas de batizado"></figure>
        <figure class="frame frame--photo span-6" style="--ratio: 75%"><img class="frame__img" src="${img("presente-babador")}" alt="Bebê deitado usando babador rosa bordado com o nome Bella" loading="lazy" data-source="client" data-subject="babador bordado"></figure>
      </div>
    </div>
  </section>

  <section class="section" id="revenda" aria-labelledby="revenda-h">
    <div class="wrap grid grid--top">
      <div class="span-6">
        <div class="section-head">
          <h2 id="revenda-h">Revenda para lojas</h2>
          <p>Preço de fábrica para lojas de enxoval e para quem revende pelo Instagram.</p>
        </div>
        <ul class="rows">
          <li><span class="rows__name">Pedido mínimo</span><span class="rows__value">R$&nbsp;500</span></li>
          <li><span class="rows__name">Cadastro</span><span class="rows__value">Com CNPJ</span></li>
          <li><span class="rows__name">Preço de atacado</span><span class="rows__value">Depois da aprovação</span></li>
          <li><span class="rows__name">Frete</span><span class="rows__value">Pelo CEP, no carrinho</span></li>
        </ul>
        <p><a class="link" href="cadastro/">Cadastrar minha loja</a></p>
      </div>
      <figure class="frame frame--photo span-6 start-7" style="--ratio: 100%"><img class="frame__img" src="${img("revenda-berco")}" alt="Kit de berço branco com laços e faixas xadrez amarelas e flores bordadas" loading="lazy" data-source="client" data-subject="kit de berço xadrez amarelo"></figure>
    </div>
  </section>

  <section class="section" id="duvidas" aria-labelledby="duvidas-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="duvidas-h">Dúvidas</h2>
        <p>O que lojas e famílias mais perguntam antes de comprar.</p>
      </div>
      <div class="faq">
        <div class="faq__item"><h3>Qual é o pedido mínimo para revenda?</h3><p>R$&nbsp;500 por pedido, com o cadastro da loja aprovado.</p></div>
        <div class="faq__item"><h3>Como vejo os preços de atacado?</h3><p>Cadastre a loja com o CNPJ. Depois da aprovação, os preços de atacado aparecem quando você entra na sua conta.</p></div>
        <div class="faq__item"><h3>Vocês enviam para todo o Brasil?</h3><p>Sim. O frete é calculado pelo CEP no carrinho, antes de fechar o pedido.</p></div>
        <div class="faq__item"><h3>Posso pedir uma peça com o nome?</h3><p>Sim. Peça pelo WhatsApp na parte de <a class="link" href="#bordado">bordado</a>, com o nome, a peça e a cor da linha.</p></div>
        <div class="faq__item"><h3>Onde fica a fábrica?</h3><p>Na Vila Prudente, em São Paulo.</p></div>
      </div>
    </div>
  </section>
</main>

<footer class="footer closing footer--dark ground-inverse" id="contact" aria-labelledby="close-h">
  <div class="wrap">
    <div class="closing__cta close--word">
      <div class="section-head--split">
        <div><h2 id="close-h">Compre o enxoval direto da fábrica</h2><p class="t-lead">Enviamos para todo o Brasil.</p></div>
        <a class="btn btn--primary" href="produtos/">Comprar enxoval${arrow}</a>
      </div>
      <p class="close__word" aria-hidden="true">Art Bebê</p>
    </div>
    <div class="closing__links">
      <div class="grid">
        <div class="span-4 stack-4">
          <a class="nav__logo footer__brand" href="#top"><img src="logo-artbebe.png" alt="" width="48" height="48">Art Bebê</a>
          <p class="footer__lede">Fábrica de enxoval de bebê na Vila Prudente, São Paulo.</p>
        </div>
        <div class="span-2 footer__col"><h3>Produtos</h3><ul>${CATS.map((c) => `<li><a href="produtos/?categoria=${c.slug}">${c.name}</a></li>`).join("")}</ul></div>
        <div class="span-2 footer__col"><h3>Bordado</h3><ul><li><a href="#bordado">Nome bordado</a></li><li><a href="#temas">Kits por tema</a></li><li><a href="#presentes">Presentes</a></li></ul></div>
        <div class="span-2 footer__col"><h3>Revenda</h3><ul><li><a href="#revenda">Condições</a></li><li><a href="cadastro/">Cadastrar loja</a></li><li><a href="entrar/">Entrar</a></li></ul></div>
        <div class="span-2 footer__col"><h3>Dúvidas</h3><ul><li><a href="#duvidas">Perguntas</a></li><li><a href="https://instagram.com/artbebeenxoval">Instagram</a></li></ul></div>
      </div>
      <div class="footer__legal">
        <span>&copy; 2026 Art Bebê</span><span>CNPJ 35.248.741/0001-70</span><a href="privacidade/">Privacidade</a><a href="termos/">Termos</a>
        <div class="socials"></div>
      </div>
    </div>
  </div>
</footer>

<nav class="actionbar" aria-label="Ações rápidas">
  <a class="btn btn--primary" href="produtos/">Comprar enxoval</a>
</nav>

<script type="module" src="assets/system.js"></script>
<script type="module" src="assets/motion/motion.js"></script>
<script type="module" src="assets/layout/layout.js"></script>
</body>
</html>
`;

writeFileSync(new URL("../public/index.html", import.meta.url), html);
console.log("build-home: public/index.html", Object.entries(price).map(([k, v]) => `${k} ${brl(v)}`).join(", "));

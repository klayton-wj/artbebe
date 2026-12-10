/** Fotos da própria Art Bebê (Instagram) servidas pelo site, para vitrines que não podem ficar sem imagem. */
const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const ed = (f: string) => `${base}/editorial/${f}.webp`;

export const CATEGORY_LOOK: Record<string, { photo: string; tint: string; ring: string }> = {
  "kits-de-berco": { photo: ed("cat-kits"), tint: "bg-algodao-100", ring: "ring-algodao" },
  lencois: { photo: ed("cat-lencois"), tint: "bg-elefante-100", ring: "ring-elefante" },
  "ninhos-almofadas": { photo: ed("cat-almofadas"), tint: "bg-sol-100", ring: "ring-sol" },
  fraldas: { photo: ed("cat-fraldas"), tint: "bg-menta-100", ring: "ring-menta" },
};
export const lookFor = (slug: string, i = 0) =>
  CATEGORY_LOOK[slug] ?? Object.values(CATEGORY_LOOK)[i % 4];

/** Fundo em aquarela (nuvens, estrelas e pesponto) gerado no Morphix. Sem produto: só decoração.
 *  Servido do Morphix; se sair do ar, fica a cor do banner. */
export const BANNER_BG = "https://assets.morphix.pro/b64ae962-fc1f-4371-8151-9984965863fd.png";

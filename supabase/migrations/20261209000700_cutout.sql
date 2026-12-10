-- Foto recortada (fundo transparente) para a vitrine editorial: o produto "flutua" na página.
-- Caminho no Storage (bucket produtos) ou arquivo do próprio site começando com "/" (ex.: /editorial/x.webp).
alter table public.products add column if not exists cutout_url text;
comment on column public.products.cutout_url is 'Imagem PNG/WebP sem fundo usada na vitrine animada (opcional).';

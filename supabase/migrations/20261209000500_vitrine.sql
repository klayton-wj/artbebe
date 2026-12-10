-- =============================================================================
-- Art Bebê — Migration 0005: vitrine da loja (banners e imagem de categoria)
-- Fotos ficam no bucket público "produtos" do Storage. Nas colunas de imagem,
-- use o caminho dentro do bucket (ex.: banners/natal.jpg) ou um link completo.
-- =============================================================================

alter table public.categories add column if not exists image_url text;
alter table public.categories add column if not exists show_in_menu boolean not null default true;

create table if not exists public.banners (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  subtitle          text,
  cta_label         text,
  cta_href          text,
  image_url         text,          -- foto em tela cheia (desktop), ideal 1920x900
  image_mobile_url  text,          -- opcional, ideal 1080x1350
  text_side         text not null default 'left' check (text_side in ('left', 'right', 'center')),
  dark_text         boolean not null default true,  -- texto escuro (foto clara) ou branco (foto escura)
  sort_order        int not null default 0,
  starts_at         timestamptz,
  ends_at           timestamptz,
  active            boolean not null default true,
  created_at        timestamptz not null default now()
);

alter table public.banners enable row level security;
create policy banners_read on public.banners for select
  using ((active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())) or public.is_staff());
create policy banners_write on public.banners for all to authenticated
  using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));

grant select on public.banners to anon, authenticated;
grant insert, update, delete on public.banners to authenticated;

insert into public.banners (title, subtitle, cta_label, cta_href, sort_order) values
  ('Enxoval de bebê direto da fábrica', 'Kits de berço, lençóis, fraldas e toalhas feitos em São Paulo há 20 anos.', 'Ver produtos', '/produtos/', 1),
  ('Com o nome do bebê bordado', 'Você escolhe o nome e a cor da linha. A gente confere letra por letra antes de bordar.', 'Personalizar agora', '/produtos/?categoria=fraldas', 2),
  ('Monte sua revenda com R$ 500', 'Preço de fábrica para lojas e revendedoras, com reposição rápida.', 'Quero revender', '/revenda/', 3);

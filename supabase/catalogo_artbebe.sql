-- =============================================================================
-- Art Bebê — catálogo real (fonte: loja Nuvemshop artbebe.lojavirtualnuvem.com.br)
-- Rode DEPOIS das migrations 0001-0006. Desativa os produtos de exemplo e cadastra
-- os 6 produtos da loja com cores, preços ("de/por") e fotos.
-- As fotos apontam para o servidor da Nuvemshop. Antes de desligar a loja antiga,
-- envie as fotos pelo Painel > Produtos (elas passam a ficar no Supabase).
-- Preço de atacado só do lençol (R$ 7,00, post do Instagram): complete no painel.
-- =============================================================================

-- Produtos de exemplo saem da vitrine (não apagamos por causa de pedidos de teste)
update public.products set active = false, featured = false
where slug in ('lencol-com-elastico', 'fraldas-personalizadas', 'toalha-capuz-bordada', 'kit-berco-safari');
update public.products set slug = slug || '-exemplo' where slug in ('lencol-com-elastico') and active = false;

update public.settings set instagram_handle = 'artbebeenxoval', whatsapp_number = '5511963248173';

-- Categorias (fotos das categorias = fotos dos produtos)
insert into public.categories (name, slug, sort_order) values
  ('Kits de Berço', 'kits-de-berco', 1),
  ('Lençóis', 'lencois', 2),
  ('Ninhos e Almofadas', 'ninhos-almofadas', 3),
  ('Fraldas e Panos de Boca', 'fraldas', 4)
on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order, active = true;
update public.categories set active = false where slug = 'toalhas'; -- sem produto por enquanto

do $$
declare
  img text := 'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/';
  p   uuid;
  c   text;
  i   int;
begin
  -- 1) Kit de Berço em Linho -------------------------------------------------
  insert into public.products (category_id, name, slug, description, images, featured, reference, dimensions, seo_title, seo_description, tags)
  values ((select id from public.categories where slug = 'kits-de-berco'),
    'Kit de Berço em Linho', 'kit-de-berco-em-linho',
    E'Kit berço Art Bebê com 6 peças, feito em linho macio e de alta qualidade.\n\nDeixa o quartinho pronto e decorado, com mais conforto e segurança na hora do sono do bebê. Tamanho padrão americano.',
    array[
      img || 'whatsapp-image-2024-06-05-at-13-29-28-7dcf5c5fc669f5facf17218193678105-1024-1024.webp',
      img || 'whatsapp-image-2024-06-05-at-13-29-28-1-06ca13058883c8b22717218193932793-1024-1024.webp',
      img || 'whatsapp-image-2024-05-06-at-09-56-49-0308b533a61dfbb77417218194004053-1024-1024.webp',
      img || 'whatsapp-image-2024-06-06-at-10-50-14-11eb09612ffbddd39417218194059994-1024-1024.webp',
      img || 'whatsapp-image-2024-06-05-at-13-29-31-8c20cd39f2cdda5a5517218194367345-1024-1024.webp',
      img || 'whatsapp-image-2024-06-05-at-13-29-32-1-b8122ad2a17e86409517218194366997-1024-1024.webp',
      img || 'whatsapp-image-2024-06-05-at-13-29-32-e5d932212c35f4621617218194367845-1024-1024.webp'],
    true, '441', 'Padrão americano',
    'Kit de Berço em Linho 6 Peças | Art Bebê',
    'Kit berço em linho com 6 peças, padrão americano, direto da fábrica Art Bebê em São Paulo. Frete grátis.',
    array['kit berço', 'linho', 'enxoval', 'quarto de bebê'])
  on conflict (slug) do update set images = excluded.images, active = true, featured = true
  returning id into p;
  insert into public.product_variants (product_id, sku, name, attributes, retail_price_cents, compare_at_price_cents, weight_grams)
  values (p, 'AB-441', 'Padrão americano — 6 peças', '{"tamanho":"Padrão americano"}', 55000, 75000, 2500)
  on conflict (sku) do nothing;

  -- 2) Almofada de Amamentação Realeza --------------------------------------
  insert into public.products (category_id, name, slug, description, images, featured, reference, dimensions, seo_title, seo_description, tags)
  values ((select id from public.categories where slug = 'ninhos-almofadas'),
    'Almofada de Amamentação Realeza', 'almofada-de-amamentacao-realeza',
    E'Almofada ergonômica que facilita a amamentação e dá apoio para a mamãe e o bebê.\n\nTecido macio e de qualidade, gostoso no contato com a pele. Também serve de apoio para o bebê descansar e brincar. Medidas aproximadas: 55 x 62 cm.',
    array[img || 'almofada-realeza-terracota-09b674192c9a26997117116679066924-1024-1024.webp'],
    true, '492', '55 x 62 cm',
    'Almofada de Amamentação Realeza | Art Bebê',
    'Almofada de amamentação ergonômica em 6 cores, 55 x 62 cm. Fabricação própria Art Bebê, frete grátis.',
    array['almofada de amamentação', 'amamentação', 'enxoval'])
  on conflict (slug) do update set images = excluded.images, active = true
  returning id into p;
  i := 0;
  foreach c in array array['Terracota', 'Marinho', 'Azul claro', 'Branco', 'Rosa', 'Verde Militar'] loop
    i := i + 1;
    insert into public.product_variants (product_id, sku, name, attributes, retail_price_cents, compare_at_price_cents, weight_grams, sort_order)
    values (p, 'AB-492-' || upper(replace(c, ' ', '')), c, jsonb_build_object('cor', c), 13500, 15000, 900, i)
    on conflict (sku) do nothing;
  end loop;

  -- 3) Ninho Redutor Realeza -------------------------------------------------
  insert into public.products (category_id, name, slug, description, images, featured, reference, seo_title, seo_description, tags)
  values ((select id from public.categories where slug = 'ninhos-almofadas'),
    'Ninho Redutor Realeza 2 Peças', 'ninho-redutor-realeza',
    E'Ninho redutor com 2 peças e acabamento de pompom.\n\nIdeal para os primeiros meses: o bebê reconhece o próprio espacinho, se sente acolhido e dorme mais tranquilo desde os primeiros dias.',
    array[img || 'whatsapp-image-2024-06-06-at-09-12-57-c94cb85caecc9d90f917199188127925-1024-1024.webp'],
    true, '301',
    'Ninho Redutor Realeza 2 Peças | Art Bebê',
    'Ninho redutor para bebê com 2 peças e pompom, para os primeiros meses de vida. Direto da fábrica, frete grátis.',
    array['ninho redutor', 'ninho para bebê', 'enxoval'])
  on conflict (slug) do update set images = excluded.images, active = true
  returning id into p;
  insert into public.product_variants (product_id, sku, name, retail_price_cents, compare_at_price_cents, weight_grams)
  values (p, 'AB-301', 'Tamanho único', 19000, 24000, 1200)
  on conflict (sku) do nothing;

  -- 4) Jogo de Lençol Berço Americano Bolinha 3 peças ---------------------------
  insert into public.products (category_id, name, slug, description, images, featured, reference, dimensions, seo_title, seo_description, tags)
  values ((select id from public.categories where slug = 'lencois'),
    'Jogo de Lençol Berço Americano Bolinha 3 Peças', 'jogo-lencol-berco-americano-bolinha',
    E'Jogo de lençol para berço americano com estampa de bolinhas, tecido macio e de qualidade.\n\nVem com:\n• 1 lençol de cima (135 x 90 cm)\n• 1 lençol com elástico (160 x 90 cm)\n• 1 fronha (30 x 40 cm)\n\nDica: como o bebê passa boa parte do dia no berço, vale ter mais de um jogo para revezar.',
    array[img || 'lencol-fe413f26f3357f5ad717116694080538-1024-1024.webp',
          img || 'img-20230424-wa0087-600af266a1637f780617116694588365-1024-1024.webp'],
    true, '5500', 'Berço americano',
    'Jogo de Lençol Berço Americano Bolinha 3 Peças | Art Bebê',
    'Jogo de lençol para berço americano com 3 peças e estampa de bolinhas, em 8 cores. Fábrica Art Bebê, frete grátis.',
    array['lençol de berço', 'jogo de lençol', 'berço americano'])
  on conflict (slug) do update set images = excluded.images, active = true
  returning id into p;
  i := 0;
  foreach c in array array['Azul claro', 'Rosa', 'Bege', 'Cinza', 'Verde', 'Marinho', 'Lavanda', 'Rosê'] loop
    i := i + 1;
    insert into public.product_variants (product_id, sku, name, attributes, retail_price_cents, compare_at_price_cents, weight_grams, sort_order)
    values (p, 'AB-5500-' || upper(replace(c, ' ', '')), c, jsonb_build_object('cor', c), 13500, 15000, 700, i)
    on conflict (sku) do nothing;
  end loop;

  -- 5) Kit Pano de Boca em Malha Bolinha 2 peças ------------------------------
  insert into public.products (category_id, name, slug, description, images, featured, reference, dimensions, seo_title, seo_description, tags)
  values ((select id from public.categories where slug = 'fraldas'),
    'Kit Pano de Boca em Malha Bolinha 2 Peças', 'kit-pano-de-boca-malha-bolinha',
    E'Kit com 2 paninhos de boca em malha de bolinhas, bem macios.\n\nPerfeitos para secar a babinha e limpar a boquinha do bebê nas refeições. Medidas: 35 x 35 cm.',
    array[img || 'pano-de-boca-malha-rosa-30e0e45e8f88ca43f417116683647232-1024-1024.webp'],
    true, '5205', '35 x 35 cm',
    'Kit Pano de Boca em Malha 2 Peças | Art Bebê',
    'Kit com 2 panos de boca em malha macia de bolinhas, 35 x 35 cm. Enxoval de bebê direto da fábrica.',
    array['pano de boca', 'fralda de boca', 'enxoval'])
  on conflict (slug) do update set images = excluded.images, active = true
  returning id into p;
  insert into public.product_variants (product_id, sku, name, attributes, retail_price_cents, compare_at_price_cents, weight_grams)
  values (p, 'AB-5205-ROSA', 'Rosa', '{"cor":"Rosa"}', 3000, 3800, 150)
  on conflict (sku) do nothing;

  -- 6) Lençol com elástico -----------------------------------------------------
  insert into public.products (category_id, name, slug, description, images, featured, dimensions, seo_title, seo_description, tags)
  values ((select id from public.categories where slug = 'lencois'),
    'Lençol com Elástico', 'lencol-com-elastico',
    E'Lençol com elástico padrão americano em malha 100% algodão.\n\nMedidas: 70 x 130 x 10 cm.',
    array[img || 'image-3ac426e8250c7c93ec17218480828679-1024-1024.webp'],
    true, '70 x 130 x 10 cm',
    'Lençol com Elástico para Berço 100% Algodão | Art Bebê',
    'Lençol com elástico para berço padrão americano em malha 100% algodão. A partir de R$ 9,90, direto da fábrica.',
    array['lençol com elástico', 'lençol de berço', 'algodão'])
  on conflict (slug) do update set images = excluded.images, active = true, featured = true
  returning id into p;
  i := 0;
  foreach c in array array['Branco', 'Verde', 'Amarelo'] loop
    i := i + 1;
    insert into public.product_variants (product_id, sku, name, attributes, retail_price_cents, compare_at_price_cents, weight_grams, sort_order)
    values (p, 'AB-LEN-' || upper(c), c, jsonb_build_object('cor', c), 990, 1500, 250, i)
    on conflict (sku) do nothing;
  end loop;
end $$;

-- Estoque: cada variante real ganha o seu item (sem controle de saldo até contarem o estoque)
insert into public.inventory_items (sku, name, kind, track_stock)
select 'EST-' || v.sku, p.name || ' — ' || v.name, 'PECA_BASE', false
from public.product_variants v join public.products p on p.id = v.product_id
where v.sku like 'AB-%'
on conflict (sku) do nothing;

insert into public.bom_lines (variant_id, inventory_item_id, quantity)
select v.id, i.id, 1
from public.product_variants v join public.inventory_items i on i.sku = 'EST-' || v.sku
where v.sku like 'AB-%'
on conflict do nothing;

-- Atacado conhecido: lençol com elástico R$ 7,00
insert into public.wholesale_prices (variant_id, min_qty, unit_price_cents)
select id, 1, 700 from public.product_variants where sku like 'AB-LEN-%'
on conflict (variant_id, min_qty) do update set unit_price_cents = excluded.unit_price_cents;

-- Fotos das categorias
update public.categories c set image_url = x.img from (values
  ('kits-de-berco', 'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/whatsapp-image-2024-06-05-at-13-29-28-7dcf5c5fc669f5facf17218193678105-1024-1024.webp'),
  ('lencois', 'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/lencol-fe413f26f3357f5ad717116694080538-1024-1024.webp'),
  ('ninhos-almofadas', 'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/whatsapp-image-2024-06-06-at-09-12-57-c94cb85caecc9d90f917199188127925-1024-1024.webp'),
  ('fraldas', 'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/pano-de-boca-malha-rosa-30e0e45e8f88ca43f417116683647232-1024-1024.webp')
) as x(slug, img) where c.slug = x.slug;

-- Banners com as fotos reais
delete from public.banners;
insert into public.banners (title, subtitle, cta_label, cta_href, side_image_url, theme, sort_order) values
  ('Kit de berço em linho', 'Seis peças para deixar o quartinho pronto. De R$ 750 por R$ 550, com frete grátis.', 'Ver o kit', '/produto/kit-de-berco-em-linho/',
   'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/whatsapp-image-2024-06-05-at-13-29-28-7dcf5c5fc669f5facf17218193678105-1024-1024.webp', 'linho', 1),
  ('Abraço de mãe tem apoio', 'Almofada de amamentação Realeza em 6 cores. Conforto para a mamãe e para o bebê.', 'Escolher a cor', '/produto/almofada-de-amamentacao-realeza/',
   'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/almofada-realeza-terracota-09b674192c9a26997117116679066924-1024-1024.webp', 'rosa', 2),
  ('Lençóis em 8 cores', 'Jogo de 3 peças com estampa de bolinhas para berço americano. Feito na nossa fábrica em São Paulo.', 'Ver as cores', '/produto/jogo-lencol-berco-americano-bolinha/',
   'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/lencol-fe413f26f3357f5ad717116694080538-1024-1024.webp', 'azul', 3),
  ('Monte sua revenda com R$ 500', 'Preço de fábrica para lojas e revendedoras. Cadastro com CNPJ e aprovação em até 1 dia útil.', 'Quero revender', '/revenda/',
   'https://dcdn-us.mitiendanube.com/stores/002/736/389/products/image-3ac426e8250c7c93ec17218480828679-1024-1024.webp', 'branco', 4);

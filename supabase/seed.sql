-- =============================================================================
-- Art Bebê — dados de exemplo (PREÇOS E CUSTOS FICTÍCIOS: ajuste antes de vender)
-- Roda com `supabase db reset` (local) ou cole no SQL Editor do projeto.
-- =============================================================================

update public.settings set
  store_name = 'Art Bebê',
  whatsapp_number = '5511963248173',
  instagram_handle = 'artbebeenxoval',
  wholesale_min_first_order_cents = 50000,
  wholesale_min_reorder_cents = 50000,
  pickup_address = 'São Paulo - SP (combinar pelo WhatsApp)';

-- Feriados nacionais (complete com os municipais de São Paulo)
insert into public.holidays (day, name) values
  ('2026-12-25', 'Natal'),
  ('2027-01-01', 'Confraternização Universal'),
  ('2027-03-26', 'Sexta-feira Santa'),
  ('2027-04-21', 'Tiradentes'),
  ('2027-05-01', 'Dia do Trabalho'),
  ('2027-09-07', 'Independência'),
  ('2027-10-12', 'Nossa Senhora Aparecida'),
  ('2027-11-02', 'Finados'),
  ('2027-11-15', 'Proclamação da República'),
  ('2027-11-20', 'Dia Nacional de Zumbi e da Consciência Negra'),
  ('2027-12-25', 'Natal')
on conflict do nothing;

-- Categorias
insert into public.categories (name, slug, sort_order) values
  ('Kits de Berço', 'kits-de-berco', 1),
  ('Lençóis', 'lencois', 2),
  ('Fraldas e Panos de Boca', 'fraldas', 3),
  ('Toalhas', 'toalhas', 4),
  ('Ninhos e Almofadas', 'ninhos-almofadas', 5);

-- Itens de estoque (peças base, matéria-prima e embalagens)
insert into public.inventory_items (sku, name, kind, unit, on_hand, min_stock, unit_cost_cents, track_stock) values
  ('PB-LENCOL-BR',      'Lençol com elástico branco (peça pronta)', 'PECA_BASE',     'un',   120, 30, 450, true),
  ('PB-FRALDA-LISA',    'Fralda de pano lisa branca',               'PECA_BASE',     'un',   300, 60, 380, true),
  ('PB-TOALHA-CAPUZ',   'Toalha de banho com capuz lisa',           'PECA_BASE',     'un',    40, 10, 1900, true),
  ('PB-PROTETOR-SAFARI','Jogo protetor de berço Safari (4 peças)',  'PECA_BASE',     'jogo',  12,  3, 6500, true),
  ('PB-EDREDOM-SAFARI', 'Edredom Safari',                           'PECA_BASE',     'un',    12,  3, 3800, true),
  ('PB-FRONHA',         'Fronha bordada',                           'PECA_BASE',     'un',    50, 10, 700, true),
  ('EMB-SACO',          'Saco plástico individual',                 'EMBALAGEM',     'un',   500, 100, 30, true),
  ('EMB-CAIXA-P',       'Caixa Art Bebê pequena',                   'EMBALAGEM',     'un',   200, 40, 250, true),
  ('EMB-CAIXA-KIT',     'Caixa Art Bebê kit berço',                 'EMBALAGEM',     'un',    30, 10, 900, true),
  ('MP-LINHA-BORDADO',  'Linha de bordado (consumo médio)',         'MATERIA_PRIMA', 'un',     0,  0, 40, false);

-- Produtos -------------------------------------------------------------------
insert into public.products (category_id, name, slug, description, is_customizable, customization_schema, production_days, featured)
values
  ((select id from public.categories where slug = 'lencois'),
   'Lençol com Elástico', 'lencol-com-elastico',
   'Conforto e praticidade para o berço. 100% algodão, elástico em toda a volta.',
   false, '[]', 0, true),

  ((select id from public.categories where slug = 'fraldas'),
   'Fraldas de Pano Personalizadas', 'fraldas-personalizadas',
   'Fraldas macias com o nome do bebê bordado. Ótimas para lembrancinha e enxoval.',
   true,
   '[{"key":"nome","label":"Nome do bebê","type":"text","required":true,"max_length":14},
     {"key":"cor_linha","label":"Cor da linha","type":"select","required":true,"options":["Rosa","Azul","Bege","Verde água","Cinza"]},
     {"key":"observacao","label":"Observação","type":"text","required":false,"max_length":80}]',
   3, true),

  ((select id from public.categories where slug = 'toalhas'),
   'Toalha de Banho com Capuz Bordada', 'toalha-capuz-bordada',
   'Toalha com capuz e nome bordado. Presente perfeito para chá de bebê e batizado.',
   true,
   '[{"key":"nome","label":"Nome do bebê","type":"text","required":true,"max_length":12},
     {"key":"cor_linha","label":"Cor da linha","type":"select","required":true,"options":["Rosa","Azul","Bege","Verde água","Cinza"]}]',
   3, false),

  ((select id from public.categories where slug = 'kits-de-berco'),
   'Kit Berço Safari 9 Peças', 'kit-berco-safari',
   'Protetor 4 peças, edredom, 2 lençóis com elástico, fronha e caixa de presente.',
   false, '[]', 0, true);

-- Variantes ------------------------------------------------------------------
insert into public.product_variants (product_id, sku, name, attributes, retail_price_cents, weight_grams, sort_order) values
  ((select id from public.products where slug = 'lencol-com-elastico'), 'LEN-BR-1', 'Branco — 1 unidade',       '{"cor":"Branco","pacote":"1 unidade"}', 1490, 250, 1),
  ((select id from public.products where slug = 'lencol-com-elastico'), 'LEN-BR-3', 'Branco — caixa com 3',      '{"cor":"Branco","pacote":"Caixa com 3"}', 3990, 800, 2),
  ((select id from public.products where slug = 'fraldas-personalizadas'), 'FRA-PERS-3', 'Kit com 3 fraldas',    '{"pacote":"3 unidades"}', 5990, 400, 1),
  ((select id from public.products where slug = 'fraldas-personalizadas'), 'FRA-PERS-5', 'Kit com 5 fraldas',    '{"pacote":"5 unidades"}', 8990, 650, 2),
  ((select id from public.products where slug = 'toalha-capuz-bordada'), 'TOA-CAP-1', 'Toalha com capuz',        '{}', 7990, 500, 1),
  ((select id from public.products where slug = 'kit-berco-safari'), 'KIT-SAFARI-9', 'Safari — berço americano', '{"estampa":"Safari","tamanho":"Berço americano"}', 34990, 3200, 1);

-- Preço de atacado (o post do Instagram: lençol R$ 7,00 / caixa com 3 R$ 20,00)
insert into public.wholesale_prices (variant_id, min_qty, unit_price_cents)
select v.id, x.min_qty, x.price from (values
  ('LEN-BR-1', 1, 700), ('LEN-BR-1', 24, 650),
  ('LEN-BR-3', 1, 2000),
  ('FRA-PERS-3', 1, 3500),
  ('FRA-PERS-5', 1, 5200),
  ('TOA-CAP-1', 1, 4500),
  ('KIT-SAFARI-9', 1, 19900)
) as x(sku, min_qty, price)
join public.product_variants v on v.sku = x.sku;

-- Mão de obra por unidade
insert into public.variant_costs (variant_id, labor_cost_cents)
select v.id, x.labor from (values
  ('LEN-BR-1', 0), ('LEN-BR-3', 0), ('FRA-PERS-3', 900), ('FRA-PERS-5', 1400), ('TOA-CAP-1', 600), ('KIT-SAFARI-9', 1500)
) as x(sku, labor)
join public.product_variants v on v.sku = x.sku;

-- Ficha técnica (BOM). Note que o lençol branco entra em 3 produtos diferentes.
insert into public.bom_lines (variant_id, inventory_item_id, quantity)
select v.id, i.id, x.qty from (values
  ('LEN-BR-1',     'PB-LENCOL-BR',       1),
  ('LEN-BR-1',     'EMB-SACO',           1),
  ('LEN-BR-3',     'PB-LENCOL-BR',       3),
  ('LEN-BR-3',     'EMB-CAIXA-P',        1),
  ('FRA-PERS-3',   'PB-FRALDA-LISA',     3),
  ('FRA-PERS-3',   'MP-LINHA-BORDADO',   3),
  ('FRA-PERS-3',   'EMB-CAIXA-P',        1),
  ('FRA-PERS-5',   'PB-FRALDA-LISA',     5),
  ('FRA-PERS-5',   'MP-LINHA-BORDADO',   5),
  ('FRA-PERS-5',   'EMB-CAIXA-P',        1),
  ('TOA-CAP-1',    'PB-TOALHA-CAPUZ',    1),
  ('TOA-CAP-1',    'MP-LINHA-BORDADO',   1),
  ('TOA-CAP-1',    'EMB-SACO',           1),
  ('KIT-SAFARI-9', 'PB-PROTETOR-SAFARI', 1),
  ('KIT-SAFARI-9', 'PB-EDREDOM-SAFARI',  1),
  ('KIT-SAFARI-9', 'PB-LENCOL-BR',       2),
  ('KIT-SAFARI-9', 'PB-FRONHA',          1),
  ('KIT-SAFARI-9', 'EMB-CAIXA-KIT',      1)
) as x(sku, item_sku, qty)
join public.product_variants v on v.sku = x.sku
join public.inventory_items i on i.sku = x.item_sku;

-- Cupom e campanha de recompra (QR Code nas caixas da Shopee)
insert into public.coupons (code, description, discount_type, discount_value, min_subtotal_cents, audience, source_channel)
values ('VOLTEI10', '10% na primeira compra pelo site', 'PERCENTUAL', 10, 5000, 'VAREJO', 'SHOPEE');

insert into public.campaigns (slug, title, headline, source_channel, coupon_id, whatsapp_message)
values ('obrigado-shopee', 'Obrigado por comprar com a Art Bebê!',
        'Compre direto da fábrica com 10% de desconto e bordado personalizado.',
        'SHOPEE', (select id from public.coupons where code = 'VOLTEI10'),
        'Oi! Recebi meu pedido da Shopee e quero conhecer a loja da Art Bebê.');

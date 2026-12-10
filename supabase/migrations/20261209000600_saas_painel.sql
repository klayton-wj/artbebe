-- =============================================================================
-- Art Bebê — Migration 0006: painel do dono, central de pedidos e envio
-- =============================================================================

-- Banners com foto de produto em moldura (além da foto em tela cheia)
alter table public.banners add column if not exists side_image_url text;
alter table public.banners add column if not exists theme text not null default 'azul'
  check (theme in ('azul', 'rosa', 'linho', 'branco'));

-- SEO e dados extras do produto
alter table public.products add column if not exists seo_title text;
alter table public.products add column if not exists seo_description text;
alter table public.products add column if not exists tags text[] not null default '{}';
alter table public.products add column if not exists reference text;     -- código interno (Ref.)
alter table public.products add column if not exists dimensions text;    -- "55 x 62 cm"

-- Frete grátis a partir de (centavos). null = desligado. A loja antiga dava frete grátis em tudo.
alter table public.settings add column if not exists free_shipping_min_cents int;

-- Previsão de entrega no pedido
alter table public.orders add column if not exists estimated_delivery_at timestamptz;

-- Envios / etiquetas
create table if not exists public.shipments (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  provider              text not null default 'melhorenvio',
  carrier               text,          -- Correios, Jadlog, Loggi...
  service               text,          -- PAC, SEDEX, .Package...
  external_id           text,          -- id da etiqueta no Melhor Envio
  tracking_code         text,
  label_url             text,
  price_cents           int,
  status                text not null default 'RASCUNHO'
                        check (status in ('RASCUNHO', 'COMPRADA', 'GERADA', 'IMPRESSA', 'POSTADA', 'ENTREGUE', 'CANCELADA')),
  estimated_delivery_at timestamptz,
  raw                   jsonb,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists shipments_order_idx on public.shipments (order_id);
alter table public.shipments enable row level security;
drop policy if exists shipments_staff on public.shipments;
create policy shipments_staff on public.shipments for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists shipments_customer on public.shipments;
create policy shipments_customer on public.shipments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));
grant select, insert, update, delete on public.shipments to authenticated;

-- -----------------------------------------------------------------------------
-- Equipe: dar papel por e-mail (a pessoa precisa ter criado a conta no site)
-- -----------------------------------------------------------------------------
create or replace function public.set_role_by_email(p_email text, p_role public.user_role)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.has_role('ADMIN') then
    raise exception 'Só o dono pode mudar a equipe' using errcode = '42501';
  end if;
  select id into v_id from profiles where lower(email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'Nenhuma conta com o e-mail %. Peça para a pessoa se cadastrar no site primeiro.', p_email;
  end if;
  if v_id = auth.uid() and p_role <> 'ADMIN' then
    raise exception 'Você não pode tirar o seu próprio acesso de dono';
  end if;
  update profiles set role = p_role where id = v_id;
  return jsonb_build_object('id', v_id, 'role', p_role);
end $$;

-- -----------------------------------------------------------------------------
-- Salvar produto inteiro numa transação (produto + variantes + atacado + estoque)
-- p: { id?, name, slug, category_id, description, images[], featured, active,
--      is_customizable, customization_schema, production_days, sold_retail, sold_wholesale,
--      seo_title, seo_description, tags[], reference, dimensions,
--      variants: [{ id?, sku, name, attributes, retail_price_cents, compare_at_price_cents,
--                   wholesale_price_cents, weight_grams, active }] }
-- Variante nova ganha um item de estoque próprio (sem controle de saldo até a
-- equipe ligar o controle em Estoque).
-- -----------------------------------------------------------------------------
create or replace function public.admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id     uuid;
  v        jsonb;
  v_vid    uuid;
  v_item   uuid;
  v_keep   uuid[] := '{}';
begin
  if not public.has_role('ADMIN') then
    raise exception 'Só o dono pode cadastrar produtos' using errcode = '42501';
  end if;
  if coalesce(trim(p ->> 'name'), '') = '' then raise exception 'Informe o nome do produto'; end if;
  if coalesce(jsonb_array_length(p -> 'variants'), 0) = 0 then raise exception 'Cadastre pelo menos uma opção (variante) com preço'; end if;

  v_id := nullif(p ->> 'id', '')::uuid;
  if v_id is null then
    insert into products (name, slug) values (trim(p ->> 'name'), p ->> 'slug') returning id into v_id;
  end if;

  update products set
    name = trim(p ->> 'name'),
    slug = coalesce(nullif(p ->> 'slug', ''), slug),
    category_id = nullif(p ->> 'category_id', '')::uuid,
    description = p ->> 'description',
    images = coalesce(array(select jsonb_array_elements_text(p -> 'images')), '{}'),
    featured = coalesce((p ->> 'featured')::boolean, false),
    active = coalesce((p ->> 'active')::boolean, true),
    is_customizable = coalesce((p ->> 'is_customizable')::boolean, false),
    customization_schema = coalesce(p -> 'customization_schema', '[]'::jsonb),
    production_days = coalesce((p ->> 'production_days')::int, 0),
    sold_retail = coalesce((p ->> 'sold_retail')::boolean, true),
    sold_wholesale = coalesce((p ->> 'sold_wholesale')::boolean, true),
    seo_title = nullif(p ->> 'seo_title', ''),
    seo_description = nullif(p ->> 'seo_description', ''),
    tags = coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
    reference = nullif(p ->> 'reference', ''),
    dimensions = nullif(p ->> 'dimensions', '')
  where id = v_id;

  for v in select * from jsonb_array_elements(p -> 'variants') loop
    if coalesce(trim(v ->> 'sku'), '') = '' then raise exception 'Toda opção precisa de um código (SKU)'; end if;
    v_vid := nullif(v ->> 'id', '')::uuid;
    if v_vid is null then
      insert into product_variants (product_id, sku, name, attributes, retail_price_cents, compare_at_price_cents, weight_grams, active)
      values (v_id, upper(trim(v ->> 'sku')), coalesce(nullif(trim(v ->> 'name'), ''), 'Padrão'),
              coalesce(v -> 'attributes', '{}'::jsonb), (v ->> 'retail_price_cents')::int,
              nullif(v ->> 'compare_at_price_cents', '')::int, coalesce((v ->> 'weight_grams')::int, 0),
              coalesce((v ->> 'active')::boolean, true))
      returning id into v_vid;
      insert into inventory_items (sku, name, kind, track_stock)
      values ('EST-' || upper(trim(v ->> 'sku')), trim(p ->> 'name') || ' — ' || coalesce(nullif(trim(v ->> 'name'), ''), 'Padrão'), 'PECA_BASE', false)
      on conflict (sku) do update set name = excluded.name
      returning id into v_item;
      insert into bom_lines (variant_id, inventory_item_id, quantity) values (v_vid, v_item, 1) on conflict do nothing;
    else
      update product_variants set
        sku = upper(trim(v ->> 'sku')),
        name = coalesce(nullif(trim(v ->> 'name'), ''), 'Padrão'),
        attributes = coalesce(v -> 'attributes', '{}'::jsonb),
        retail_price_cents = (v ->> 'retail_price_cents')::int,
        compare_at_price_cents = nullif(v ->> 'compare_at_price_cents', '')::int,
        weight_grams = coalesce((v ->> 'weight_grams')::int, weight_grams),
        active = coalesce((v ->> 'active')::boolean, true)
      where id = v_vid and product_id = v_id;
    end if;
    v_keep := v_keep || v_vid;

    delete from wholesale_prices where variant_id = v_vid and min_qty = 1;
    if nullif(v ->> 'wholesale_price_cents', '') is not null then
      insert into wholesale_prices (variant_id, min_qty, unit_price_cents) values (v_vid, 1, (v ->> 'wholesale_price_cents')::int);
    end if;
  end loop;

  -- Opções removidas da tela: desativa (não apaga, por causa de pedidos antigos)
  update product_variants set active = false where product_id = v_id and not (id = any (v_keep));
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Pedido manual (vendas fechadas no WhatsApp/Instagram/balcão) pela central
-- p_items: [{ variant_id, quantity, unit_price_cents?, customization? }]
-- -----------------------------------------------------------------------------
create or replace function public.create_manual_order(
  p_customer        jsonb,                 -- {name, phone, email, document}
  p_address         jsonb,                 -- {cep, street, number, complement, district, city, state}
  p_items           jsonb,
  p_shipping_cents  int default 0,
  p_paid            boolean default true,
  p_notes           text default null,
  p_channel         public.sales_channel default 'WHATSAPP'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order  uuid;
  v_number text;
  it       jsonb;
  v_var    product_variants;
  v_prod   products;
  v_price  int;
  v_sub    int := 0;
  v_hand   int;
begin
  if not public.has_role('ADMIN', 'ATENDIMENTO') then
    raise exception 'Sem permissão para lançar pedidos' using errcode = '42501';
  end if;
  if coalesce(trim(p_customer ->> 'name'), '') = '' then raise exception 'Informe o nome do cliente'; end if;
  if coalesce(jsonb_array_length(p_items), 0) = 0 then raise exception 'Adicione pelo menos um produto'; end if;

  insert into orders (channel, pricing_mode, customer_snapshot, shipping_address, shipping_method, shipping_cents, notes)
  values (p_channel, 'VAREJO', p_customer, p_address,
          case when p_address is null then 'RETIRADA' else 'A COMBINAR' end,
          coalesce(p_shipping_cents, 0), p_notes)
  returning id, number into v_order, v_number;

  for it in select * from jsonb_array_elements(p_items) loop
    select * into v_var from product_variants where id = (it ->> 'variant_id')::uuid;
    if v_var.id is null then raise exception 'Produto não encontrado'; end if;
    select * into v_prod from products where id = v_var.product_id;
    v_price := coalesce(nullif(it ->> 'unit_price_cents', '')::int, v_var.retail_price_cents);
    insert into order_items (order_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents, total_cents,
                             unit_cost_cents, requires_production, customization_required, customization, customization_confirmed_at)
    values (v_order, v_var.id, v_prod.name, v_var.name, v_var.sku, (it ->> 'quantity')::int, v_price,
            v_price * (it ->> 'quantity')::int, public.variant_unit_cost(v_var.id),
            v_prod.is_customizable or v_prod.production_days > 0, v_prod.is_customizable,
            nullif(it -> 'customization', 'null'::jsonb),
            case when nullif(it -> 'customization', 'null'::jsonb) is not null then now() end);
    v_sub := v_sub + v_price * (it ->> 'quantity')::int;
  end loop;

  select (select site_handling_business_days from settings) + coalesce(max(p.production_days), 0) into v_hand
  from order_items oi join product_variants pv on pv.id = oi.variant_id join products p on p.id = pv.product_id
  where oi.order_id = v_order;

  update orders set subtotal_cents = v_sub, total_cents = v_sub + coalesce(p_shipping_cents, 0), handling_business_days = v_hand
  where id = v_order;

  perform public.deduct_order_stock(v_order, 'VENDA', true);

  if p_paid then
    update orders set status = 'PAGO', paid_at = now(), ship_by = public.add_business_days(now(), v_hand) where id = v_order;
    perform public.create_production_tasks(v_order);
  end if;

  return jsonb_build_object('order_id', v_order, 'number', v_number);
end $$;

-- Atualizar só o status de "pronto" / "entregue" e notas pela central
create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_status not in ('PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO', 'ENTREGUE', 'CANCELADO') then
    raise exception 'Use "Marcar como enviado" para registrar o envio';
  end if;
  if p_status = 'CANCELADO' and not public.has_role('ADMIN', 'ATENDIMENTO') then
    raise exception 'Só dono ou atendimento cancelam pedidos';
  end if;
  update orders set status = p_status where id = p_order_id;
end $$;

-- Resumo do painel
create or replace function public.dashboard_summary() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'orders_today',        (select count(*) from orders where created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' and status <> 'CANCELADO'),
    'revenue_month_cents', (select coalesce(sum(total_cents), 0) from orders where paid_at >= date_trunc('month', now()) and status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO')),
    'to_ship',             (select count(*) from orders where status in ('PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO')),
    'late',                (select count(*) from orders where status in ('PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO') and ship_by < now()),
    'awaiting_payment',    (select count(*) from orders where status = 'AGUARDANDO_PAGAMENTO'),
    'pending_resellers',   (select count(*) from profiles where customer_type = 'ATACADO' and status = 'EM_ANALISE'),
    'active_products',     (select count(*) from products where active),
    'low_stock',           (select count(*) from inventory_items where active and track_stock and on_hand <= min_stock)
  ) end
$$;

revoke execute on function public.create_manual_order(jsonb, jsonb, jsonb, int, boolean, text, public.sales_channel) from public, anon;
revoke execute on function public.admin_save_product(jsonb) from public, anon;
revoke execute on function public.set_role_by_email(text, public.user_role) from public, anon;
revoke execute on function public.set_order_status(uuid, public.order_status) from public, anon;
revoke execute on function public.dashboard_summary() from public, anon;
grant execute on function public.create_manual_order(jsonb, jsonb, jsonb, int, boolean, text, public.sales_channel),
                          public.admin_save_product(jsonb), public.set_role_by_email(text, public.user_role),
                          public.set_order_status(uuid, public.order_status), public.dashboard_summary() to authenticated;

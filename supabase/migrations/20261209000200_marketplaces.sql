-- =============================================================================
-- Art Bebê — Migration 0002 (Fase 2): Shopee e Mercado Livre
-- Mapeamento SKU <-> anúncio, importação idempotente de pedidos, fila de
-- sincronização de estoque (quando uma peça muda, todos os anúncios dos kits
-- que usam aquela peça entram na fila) e log de integração.
-- Tokens OAuth ficam no Supabase Vault (nunca em tabela comum).
-- =============================================================================

create table public.integration_accounts (
  channel           public.sales_channel primary key check (channel in ('SHOPEE', 'MERCADO_LIVRE')),
  seller_id         text,
  shop_name         text,
  vault_secret_name text,             -- nome do segredo no Vault com access/refresh token
  token_expires_at  timestamptz,
  connected_at      timestamptz,
  settings          jsonb not null default '{}'::jsonb,  -- ex.: {"stock_buffer": 1}
  active            boolean not null default true
);

create table public.marketplace_listings (
  id                     uuid primary key default gen_random_uuid(),
  channel                public.sales_channel not null check (channel in ('SHOPEE', 'MERCADO_LIVRE')),
  variant_id             uuid not null references public.product_variants (id) on delete cascade,
  external_item_id       text not null,
  external_variation_id  text not null default '',
  external_sku           text,
  price_cents            int,               -- preço praticado no canal (para o motor de lucro)
  stock_buffer           int not null default 0,  -- reserva de segurança: publica (disponível - buffer)
  last_stock_pushed      int,
  last_synced_at         timestamptz,
  active                 boolean not null default true,
  created_at             timestamptz not null default now(),
  unique (channel, external_item_id, external_variation_id)
);
create index on public.marketplace_listings (variant_id) where active;

-- Fila: variantes cujo estoque precisa ser republicado nos marketplaces.
create table public.stock_sync_queue (
  variant_id  uuid primary key references public.product_variants (id) on delete cascade,
  queued_at   timestamptz not null default now(),
  attempts    int not null default 0,
  last_error  text
);

create table public.integration_logs (
  id          bigint generated always as identity primary key,
  channel     public.sales_channel not null,
  kind        text not null check (kind in ('PEDIDO', 'ESTOQUE', 'TOKEN', 'WEBHOOK', 'ANUNCIO')),
  ok          boolean not null,
  reference   text,
  payload     jsonb,
  error       text,
  created_at  timestamptz not null default now()
);
create index on public.integration_logs (channel, created_at desc);

-- Saldo de qualquer peça mudou => enfileira todas as variantes anunciadas que usam a peça.
create or replace function public.enqueue_stock_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.on_hand is distinct from old.on_hand then
    insert into stock_sync_queue (variant_id)
    select distinct b.variant_id
    from bom_lines b
    join marketplace_listings l on l.variant_id = b.variant_id and l.active
    where b.inventory_item_id = new.id
    on conflict (variant_id) do update set queued_at = now();
  end if;
  return null;
end $$;
create trigger trg_inventory_enqueue_sync after update of on_hand on public.inventory_items
  for each row execute function public.enqueue_stock_sync();

-- O que publicar em cada anúncio (Edge Function lê, envia e marca last_stock_pushed).
create view public.v_listing_stock_to_push with (security_invoker = true) as
select l.id as listing_id, l.channel, l.external_item_id, l.external_variation_id, l.variant_id,
       greatest(coalesce(public.variant_available_qty(l.variant_id), 999) - l.stock_buffer, 0) as stock_to_publish,
       l.last_stock_pushed, q.queued_at
from public.stock_sync_queue q
join public.marketplace_listings l on l.variant_id = q.variant_id and l.active;

-- -----------------------------------------------------------------------------
-- Importa pedido de marketplace (chamado pela Edge Function de webhook/polling).
-- Idempotente por (channel, external_order_id). Baixa estoque mesmo negativo
-- (a venda já aconteceu lá) e cria tarefas: personalizados entram em
-- AGUARDANDO_DADOS até a equipe preencher o nome pelo chat do marketplace.
-- p_items: [{ "external_item_id":"...", "external_variation_id":"", "sku":"...",
--             "quantity":1, "unit_price_cents":5990, "customization":{...} }]
-- -----------------------------------------------------------------------------
create or replace function public.import_marketplace_order(
  p_channel                public.sales_channel,
  p_external_order_id      text,
  p_buyer                  jsonb,          -- {name, document, email, phone}
  p_shipping_address       jsonb,
  p_items                  jsonb,
  p_ship_by                timestamptz,
  p_total_cents            int,
  p_marketplace_fee_cents  int default 0,
  p_shipping_cost_cents    int default 0,
  p_paid_at                timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order_id  uuid;
  v_number    text;
  it          jsonb;
  v_variant   product_variants;
  v_product   products;
  v_unmapped  text[] := '{}';
begin
  select id, number into v_order_id, v_number from orders
   where channel = p_channel and external_order_id = p_external_order_id;
  if found then
    return jsonb_build_object('order_id', v_order_id, 'number', v_number, 'created', false);
  end if;

  insert into orders (
    channel, pricing_mode, status, external_order_id, customer_snapshot, shipping_address, shipping_method,
    subtotal_cents, total_cents, marketplace_fee_cents, shipping_cost_cents, ship_by, paid_at
  ) values (
    p_channel, 'VAREJO', 'PAGO', p_external_order_id, coalesce(p_buyer, '{}'::jsonb), p_shipping_address, p_channel::text,
    p_total_cents, p_total_cents, coalesce(p_marketplace_fee_cents, 0), coalesce(p_shipping_cost_cents, 0), p_ship_by, p_paid_at
  ) returning id, number into v_order_id, v_number;

  for it in select * from jsonb_array_elements(p_items) loop
    select v.* into v_variant
    from marketplace_listings l join product_variants v on v.id = l.variant_id
    where l.channel = p_channel
      and l.external_item_id = it ->> 'external_item_id'
      and l.external_variation_id = coalesce(it ->> 'external_variation_id', '');
    if v_variant.id is null then
      select * into v_variant from product_variants where sku = it ->> 'sku';
    end if;
    if v_variant.id is null then
      v_unmapped := v_unmapped || coalesce(it ->> 'sku', it ->> 'external_item_id');
      continue;
    end if;
    select * into v_product from products where id = v_variant.product_id;

    insert into order_items (
      order_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents, total_cents,
      unit_cost_cents, requires_production, customization_required, customization
    ) values (
      v_order_id, v_variant.id, v_product.name, v_variant.name, v_variant.sku,
      (it ->> 'quantity')::int, (it ->> 'unit_price_cents')::int,
      (it ->> 'unit_price_cents')::int * (it ->> 'quantity')::int,
      public.variant_unit_cost(v_variant.id),
      v_product.is_customizable or v_product.production_days > 0,
      v_product.is_customizable,
      nullif(it -> 'customization', 'null'::jsonb)
    );
    v_variant := null;
  end loop;

  if array_length(v_unmapped, 1) > 0 then
    update orders set internal_notes = 'Itens sem vínculo de SKU (cadastre em marketplace_listings): ' || array_to_string(v_unmapped, ', ')
     where id = v_order_id;
  end if;

  perform public.deduct_order_stock(v_order_id, 'MARKETPLACE', true);
  perform public.create_production_tasks(v_order_id);

  insert into integration_logs (channel, kind, ok, reference, error)
  values (p_channel, 'PEDIDO', array_length(v_unmapped, 1) is null, p_external_order_id,
          case when array_length(v_unmapped, 1) > 0 then 'SKU sem vínculo: ' || array_to_string(v_unmapped, ', ') end);

  return jsonb_build_object('order_id', v_order_id, 'number', v_number, 'created', true, 'unmapped', to_jsonb(v_unmapped));
end $$;

-- RLS
alter table public.integration_accounts  enable row level security;
alter table public.marketplace_listings  enable row level security;
alter table public.stock_sync_queue      enable row level security;
alter table public.integration_logs      enable row level security;

create policy integration_accounts_admin on public.integration_accounts for all to authenticated
  using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy listings_staff_read on public.marketplace_listings for select to authenticated using (public.is_staff());
create policy listings_admin_write on public.marketplace_listings for all to authenticated
  using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy sync_queue_staff on public.stock_sync_queue for select to authenticated using (public.is_staff());
create policy integration_logs_staff on public.integration_logs for select to authenticated using (public.is_staff());

revoke execute on function public.import_marketplace_order(public.sales_channel, text, jsonb, jsonb, jsonb, timestamptz, int, int, int, timestamptz)
  from public, anon, authenticated;
grant execute on function public.import_marketplace_order(public.sales_channel, text, jsonb, jsonb, jsonb, timestamptz, int, int, int, timestamptz)
  to service_role;
revoke execute on function public.enqueue_stock_sync() from public, anon, authenticated;

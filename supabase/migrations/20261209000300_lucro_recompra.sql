-- =============================================================================
-- Art Bebê — Migration 0003 (Fase 3): Lucro real por canal/SKU e recompra
-- =============================================================================

-- Taxas por canal (preencha com as do seu contrato/categoria; mudam com frequência).
create table public.channel_fee_rules (
  channel                   public.sales_channel primary key,
  commission_percent        numeric(5,2) not null default 0,  -- comissão do marketplace
  fixed_fee_cents           int not null default 0,           -- tarifa fixa por item/pedido
  payment_fee_percent       numeric(5,2) not null default 0,  -- gateway (site) — no marketplace já está na comissão
  avg_shipping_cost_cents   int not null default 0,           -- frete médio que a loja banca
  notes                     text,
  updated_at                timestamptz not null default now()
);
insert into public.channel_fee_rules (channel, notes) values
  ('SITE',          'Preencha a taxa do gateway (Pix/cartão). Sem comissão.'),
  ('ATACADO',       'Preencha a taxa do gateway. Frete normalmente pago pelo lojista.'),
  ('SHOPEE',        'Preencha comissão + tarifa fixa vigentes do seu programa na Shopee.'),
  ('MERCADO_LIVRE', 'Preencha comissão (Clássico/Premium) + tarifa fixa e custo de frete.'),
  ('WHATSAPP',      'Venda manual: normalmente só taxa do meio de pagamento.');

-- Lucro real por pedido (custos de verdade gravados no pedido).
create view public.v_order_profit with (security_invoker = true) as
select o.id as order_id, o.number, o.channel, o.pricing_mode, o.status, o.paid_at,
       o.total_cents                                         as revenue_cents,
       coalesce(sum(oi.unit_cost_cents * oi.quantity), 0)    as product_cost_cents,
       o.payment_fee_cents, o.marketplace_fee_cents, o.shipping_cost_cents,
       o.total_cents
         - coalesce(sum(oi.unit_cost_cents * oi.quantity), 0)
         - o.payment_fee_cents - o.marketplace_fee_cents - o.shipping_cost_cents as net_profit_cents,
       round(100.0 * (o.total_cents
         - coalesce(sum(oi.unit_cost_cents * oi.quantity), 0)
         - o.payment_fee_cents - o.marketplace_fee_cents - o.shipping_cost_cents)
         / nullif(o.total_cents, 0), 1)                      as margin_percent
from public.orders o
left join public.order_items oi on oi.order_id = o.id
where o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO')
group by o.id;

-- Lucro real por canal e SKU (taxas e frete do pedido rateados pela receita de cada item).
create view public.v_profit_by_channel_sku with (security_invoker = true) as
with lines as (
  select o.channel, date_trunc('month', o.paid_at) as month, oi.sku, oi.product_name, oi.variant_name, oi.quantity,
         oi.total_cents                         as item_revenue,
         oi.unit_cost_cents * oi.quantity       as item_cost,
         coalesce(oi.total_cents::numeric / nullif(o.subtotal_cents, 0), 0) as share,
         o.discount_cents, o.payment_fee_cents, o.marketplace_fee_cents,
         (o.shipping_cost_cents - o.shipping_cents) as shipping_subsidy
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO')
)
select channel, month, sku, product_name, variant_name,
       sum(quantity)                                                       as units,
       round(sum(item_revenue - share * discount_cents))::int              as revenue_cents,
       sum(item_cost)::int                                                 as cost_cents,
       round(sum(share * (payment_fee_cents + marketplace_fee_cents)))::int as fees_cents,
       round(sum(share * greatest(shipping_subsidy, 0)))::int              as shipping_subsidy_cents,
       round(sum(item_revenue - share * discount_cents - item_cost
                 - share * (payment_fee_cents + marketplace_fee_cents)
                 - share * greatest(shipping_subsidy, 0)))::int            as net_profit_cents,
       round(100.0 * sum(item_revenue - share * discount_cents - item_cost
                 - share * (payment_fee_cents + marketplace_fee_cents)
                 - share * greatest(shipping_subsidy, 0))
             / nullif(sum(item_revenue - share * discount_cents), 0), 1)    as margin_percent
from lines
group by channel, month, sku, product_name, variant_name;

-- Simulador ANTES de vender: quanto sobra de cada SKU em cada canal.
create view public.v_sku_channel_simulation with (security_invoker = true) as
select v.id as variant_id, v.sku, p.name as product_name, v.name as variant_name, r.channel,
       coalesce(l.price_cents, case when r.channel = 'ATACADO' then w.unit_price_cents end, v.retail_price_cents) as price_cents,
       public.variant_unit_cost(v.id) as unit_cost_cents,
       round(coalesce(l.price_cents, case when r.channel = 'ATACADO' then w.unit_price_cents end, v.retail_price_cents)
             * (r.commission_percent + r.payment_fee_percent) / 100.0)::int + r.fixed_fee_cents as fees_cents,
       r.avg_shipping_cost_cents as shipping_cost_cents,
       (coalesce(l.price_cents, case when r.channel = 'ATACADO' then w.unit_price_cents end, v.retail_price_cents)
         - public.variant_unit_cost(v.id)
         - round(coalesce(l.price_cents, case when r.channel = 'ATACADO' then w.unit_price_cents end, v.retail_price_cents)
                 * (r.commission_percent + r.payment_fee_percent) / 100.0)::int
         - r.fixed_fee_cents - r.avg_shipping_cost_cents) as net_profit_cents
from public.product_variants v
join public.products p on p.id = v.product_id
cross join public.channel_fee_rules r
left join lateral (
  select ml.price_cents from public.marketplace_listings ml
  where ml.variant_id = v.id and ml.channel = r.channel and ml.active and ml.price_cents is not null
  limit 1
) l on true
left join public.wholesale_prices w on w.variant_id = v.id and w.min_qty = 1
where v.active and p.active;

-- -----------------------------------------------------------------------------
-- RECOMPRA: QR Code na caixa do marketplace -> página /volte/{slug} -> cupom
-- -----------------------------------------------------------------------------
create table public.campaigns (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title                 text not null,
  headline              text,
  source_channel        public.sales_channel,
  coupon_id             uuid references public.coupons (id),
  show_wholesale_cta    boolean not null default true,   -- "Quer revender? Kit inicial a partir de R$ 500"
  whatsapp_message      text,
  active                boolean not null default true,
  created_at            timestamptz not null default now()
);

create table public.campaign_events (
  id           bigint generated always as identity primary key,
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  event        text not null check (event in ('VISITA', 'WHATSAPP', 'CADASTRO', 'PEDIDO')),
  profile_id   uuid references public.profiles (id) on delete set null,
  order_id     uuid references public.orders (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index on public.campaign_events (campaign_id, event, created_at);

alter table public.orders add column campaign_id uuid references public.campaigns (id);

-- Página pública lê a campanha (com o código do cupom) por slug.
create or replace function public.get_campaign(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'title', c.title, 'headline', c.headline,
    'source_channel', c.source_channel, 'show_wholesale_cta', c.show_wholesale_cta,
    'whatsapp_message', c.whatsapp_message,
    'coupon', case when cp.id is not null then jsonb_build_object(
      'code', cp.code, 'type', cp.discount_type, 'value', cp.discount_value,
      'min_subtotal_cents', cp.min_subtotal_cents, 'ends_at', cp.ends_at) end
  )
  from campaigns c left join coupons cp on cp.id = c.coupon_id and cp.active
  where c.slug = p_slug and c.active
$$;

create or replace function public.track_campaign_event(p_slug text, p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_event not in ('VISITA', 'WHATSAPP', 'CADASTRO') then return; end if;
  insert into campaign_events (campaign_id, event, profile_id)
  select id, p_event, auth.uid() from campaigns where slug = p_slug and active;
end $$;

-- Pedido com cupom de campanha => atribui a campanha automaticamente.
create or replace function public.attribute_campaign() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_campaign uuid;
begin
  if new.coupon_code is not null and new.campaign_id is null then
    select c.id into v_campaign from campaigns c join coupons cp on cp.id = c.coupon_id
     where cp.code = new.coupon_code limit 1;
    if v_campaign is not null then
      new.campaign_id := v_campaign;
    end if;
  end if;
  return new;
end $$;
create trigger trg_orders_attribute_campaign before update of coupon_code on public.orders
  for each row execute function public.attribute_campaign();

create or replace function public.log_campaign_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.campaign_id is not null and new.status = 'PAGO' and old.status is distinct from 'PAGO' then
    insert into campaign_events (campaign_id, event, profile_id, order_id)
    values (new.campaign_id, 'PEDIDO', new.customer_id, new.id);
  end if;
  return null;
end $$;
create trigger trg_orders_campaign_paid after update of status on public.orders
  for each row execute function public.log_campaign_order();

create view public.v_campaign_funnel with (security_invoker = true) as
select c.slug, c.title, c.source_channel,
       count(*) filter (where e.event = 'VISITA')   as visits,
       count(*) filter (where e.event = 'WHATSAPP') as whatsapp_clicks,
       count(*) filter (where e.event = 'CADASTRO') as signups,
       count(*) filter (where e.event = 'PEDIDO')   as orders
from public.campaigns c
left join public.campaign_events e on e.campaign_id = c.id
group by c.id;

-- RLS
alter table public.channel_fee_rules enable row level security;
alter table public.campaigns         enable row level security;
alter table public.campaign_events   enable row level security;

create policy fee_rules_staff on public.channel_fee_rules for select to authenticated using (public.is_staff());
create policy fee_rules_admin on public.channel_fee_rules for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy campaigns_admin on public.campaigns for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy campaign_events_staff on public.campaign_events for select to authenticated using (public.is_staff());

revoke execute on function public.attribute_campaign(), public.log_campaign_order() from public, anon, authenticated;

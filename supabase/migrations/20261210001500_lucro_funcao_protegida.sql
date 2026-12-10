-- Views de lucro: em vez de view com permissão do criador (alerta do Supabase), uma função protegida
-- (SECURITY DEFINER, só devolve linhas para ADMIN) e uma view comum (security_invoker) por cima dela.
drop view if exists public.v_order_profit;
drop view if exists public.v_profit_by_channel_sku;

create or replace function public.order_profit_rows()
returns table (order_id uuid, number text, channel public.sales_channel, pricing_mode public.customer_type, status public.order_status, paid_at timestamptz,
  revenue_cents int, product_cost_cents bigint, payment_fee_cents int, marketplace_fee_cents int, shipping_cost_cents int, net_profit_cents bigint, margin_percent numeric)
language sql stable security definer set search_path = public as $$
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
where o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO') and public.has_role('ADMIN')
group by o.id
$$;

create or replace function public.profit_by_channel_sku_rows()
returns table (channel public.sales_channel, month timestamptz, sku text, product_name text, variant_name text, units bigint, revenue_cents int, cost_cents int,
  fees_cents int, shipping_subsidy_cents int, net_profit_cents int, margin_percent numeric)
language sql stable security definer set search_path = public as $$
with lines as (
  select o.channel, date_trunc('month', o.paid_at) as month, oi.sku, oi.product_name, oi.variant_name, oi.quantity,
         oi.total_cents                         as item_revenue,
         oi.unit_cost_cents * oi.quantity       as item_cost,
         coalesce(oi.total_cents::numeric / nullif(o.subtotal_cents, 0), 0) as share,
         o.discount_cents, o.payment_fee_cents, o.marketplace_fee_cents,
         (o.shipping_cost_cents - o.shipping_cents) as shipping_subsidy
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO') and public.has_role('ADMIN')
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
group by channel, month, sku, product_name, variant_name
$$;

create view public.v_order_profit with (security_invoker = true) as select * from public.order_profit_rows();
create view public.v_profit_by_channel_sku with (security_invoker = true) as select * from public.profit_by_channel_sku_rows();

revoke execute on function public.order_profit_rows(), public.profit_by_channel_sku_rows() from public, anon;
grant execute on function public.order_profit_rows(), public.profit_by_channel_sku_rows() to authenticated;
revoke all on public.v_order_profit, public.v_profit_by_channel_sku from anon;
grant select on public.v_order_profit, public.v_profit_by_channel_sku to authenticated;

alter function public.stock_doc_label(text, int) set search_path = public;
alter function public.finance_is_operating_expense(text) set search_path = public;

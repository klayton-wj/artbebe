-- O custo do item (unit_cost_cents) não pode ser lido por cliente/revendedor.
-- Os relatórios de lucro rodam em funções SECURITY DEFINER, que não dependem deste grant.
revoke select on public.order_items from anon, authenticated;
grant select (id, order_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents, total_cents,
              requires_production, customization_required, customization, customization_confirmed_at, created_at)
  on public.order_items to authenticated;

-- As views de lucro passam a rodar com o dono (leem o custo) e só devolvem linhas para ADMIN.
-- Antes, um cliente conseguia ler o custo dos próprios pedidos por elas.
create or replace view public.v_order_profit with (security_invoker = false) as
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
group by o.id;


create or replace view public.v_profit_by_channel_sku with (security_invoker = false) as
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
group by channel, month, sku, product_name, variant_name;


revoke all on public.v_order_profit, public.v_profit_by_channel_sku from anon;
grant select on public.v_order_profit, public.v_profit_by_channel_sku to authenticated;

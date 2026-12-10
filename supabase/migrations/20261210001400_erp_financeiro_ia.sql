-- =============================================================================
-- FINANCEIRO PROFISSIONAL, INTELIGÊNCIA (buscas, visitas, desempenho, IA), CONFERÊNCIA DE PEDIDO, DADOS DA EMPRESA
-- =============================================================================

-- 1. CONTAS (caixa, bancos, carteiras) ------------------------------------------------
create table if not exists public.finance_accounts (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null,
  kind                   text not null default 'BANCO' check (kind in ('CAIXA', 'BANCO', 'CARTEIRA_DIGITAL')),
  opening_balance_cents  bigint not null default 0,
  active                 boolean not null default true,
  sort                   int not null default 0,
  created_at             timestamptz not null default now()
);
alter table public.finance_accounts enable row level security;
drop policy if exists finance_accounts_admin on public.finance_accounts;
create policy finance_accounts_admin on public.finance_accounts for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
revoke all on public.finance_accounts from anon;
insert into public.finance_accounts (name, kind, sort)
select * from (values ('Caixa da fábrica', 'CAIXA', 0), ('Conta bancária', 'BANCO', 1), ('Mercado Pago', 'CARTEIRA_DIGITAL', 2)) v(name, kind, sort)
where not exists (select 1 from public.finance_accounts);

alter table public.finance_entries add column if not exists account_id uuid references public.finance_accounts (id) on delete set null;
alter table public.finance_entries add column if not exists recurrence_group uuid;
alter table public.finance_entries add column if not exists payment_method text;
alter table public.finance_entries add column if not exists document_number text;
create index if not exists finance_entries_paid_idx on public.finance_entries (paid_at);

-- Compras de mercadoria NÃO entram como despesa do mês: o custo delas já aparece no CMV quando a peça é vendida.
create or replace function public.finance_is_operating_expense(p_category text) returns boolean
language sql immutable as $$ select coalesce(p_category, '') not in ('Compras de mercadoria', 'Transferência') $$;

-- Lançar uma conta repetida (aluguel, salário...) por N meses
create or replace function public.create_recurring_entry(p_entry jsonb, p_months int) returns int
language plpgsql security definer set search_path = public as $$
declare v_group uuid := gen_random_uuid(); i int; v_due date := (p_entry ->> 'due_date')::date;
begin
  if not public.has_role('ADMIN') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_months < 1 or p_months > 36 then raise exception 'Escolha de 1 a 36 meses'; end if;
  for i in 0 .. p_months - 1 loop
    insert into finance_entries (kind, description, category, counterpart, amount_cents, due_date, account_id, notes, recurrence_group, payment_method)
    values (p_entry ->> 'kind', (p_entry ->> 'description') || case when p_months > 1 then ' (' || (i + 1) || '/' || p_months || ')' else '' end,
            coalesce(p_entry ->> 'category', 'Outros'), p_entry ->> 'counterpart', (p_entry ->> 'amount_cents')::int,
            (v_due + make_interval(months => i))::date, nullif(p_entry ->> 'account_id', '')::uuid, p_entry ->> 'notes', v_group, p_entry ->> 'payment_method');
  end loop;
  return p_months;
end $$;

-- Saldos por conta (saldo inicial + recebido - pago)
create or replace function public.finance_balances() returns table (account_id uuid, name text, kind text, balance_cents bigint)
language sql stable security definer set search_path = public as $$
  select a.id, a.name, a.kind,
         a.opening_balance_cents + coalesce(sum(case when e.kind = 'RECEBER' then e.amount_cents else -e.amount_cents end)
                                            filter (where e.paid_at is not null), 0)::bigint
  from finance_accounts a left join finance_entries e on e.account_id = a.id
  where public.has_role('ADMIN') and a.active
  group by a.id order by a.sort, a.name
$$;

-- Resumo do mês (substitui o anterior: despesas sem compras de mercadoria; compras em linha própria)
create or replace function public.finance_summary(p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_from timestamptz := date_trunc('month', p_month::timestamp) at time zone 'America/Sao_Paulo';
  v_to   timestamptz := (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'America/Sao_Paulo';
  r jsonb;
begin
  if not public.has_role('ADMIN') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select jsonb_build_object(
    'month', to_char(p_month, 'YYYY-MM'),
    'orders', count(*),
    'revenue_cents', coalesce(sum(revenue_cents), 0),
    'product_cost_cents', coalesce(sum(product_cost_cents), 0),
    'fees_cents', coalesce(sum(payment_fee_cents + marketplace_fee_cents), 0),
    'shipping_cost_cents', coalesce(sum(shipping_cost_cents), 0),
    'gross_profit_cents', coalesce(sum(net_profit_cents), 0),
    'by_channel', coalesce((select jsonb_object_agg(channel, x) from (
        select channel, jsonb_build_object('orders', count(*), 'revenue_cents', sum(revenue_cents), 'profit_cents', sum(net_profit_cents)) x
        from v_order_profit where paid_at >= v_from and paid_at < v_to group by channel) s), '{}'::jsonb)
  ) into r from v_order_profit where paid_at >= v_from and paid_at < v_to;

  r := r || jsonb_build_object(
    'expenses_paid_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'PAGAR' and finance_is_operating_expense(category) and paid_at >= v_from::date and paid_at < v_to::date),
    'purchases_paid_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'PAGAR' and category = 'Compras de mercadoria' and paid_at >= v_from::date and paid_at < v_to::date),
    'other_income_cents',  (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'RECEBER' and finance_is_operating_expense(category) and paid_at >= v_from::date and paid_at < v_to::date),
    'payables_open_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'PAGAR' and paid_at is null),
    'payables_late',       (select count(*) from finance_entries where kind = 'PAGAR' and paid_at is null and due_date < current_date),
    'payables_week_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'PAGAR' and paid_at is null and due_date <= current_date + 7),
    'receivables_open_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'RECEBER' and paid_at is null),
    'by_category', coalesce((select jsonb_object_agg(category, total) from (
        select category, sum(amount_cents) total from finance_entries where kind = 'PAGAR' and finance_is_operating_expense(category)
          and paid_at >= v_from::date and paid_at < v_to::date group by category) s), '{}'::jsonb));
  r := r || jsonb_build_object('net_result_cents',
    (r ->> 'gross_profit_cents')::bigint + (r ->> 'other_income_cents')::bigint - (r ->> 'expenses_paid_cents')::bigint);
  return r;
end $$;

-- DRE gerencial do mês (cada linha com explicação simples na tela)
create or replace function public.finance_dre(p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_from timestamptz := date_trunc('month', p_month::timestamp) at time zone 'America/Sao_Paulo';
  v_to   timestamptz := (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'America/Sao_Paulo';
  o record; e record;
begin
  if not public.has_role('ADMIN') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select coalesce(sum(x.subtotal_cents), 0) gross, coalesce(sum(x.discount_cents), 0) discount, coalesce(sum(x.shipping_cents), 0) shipping_charged,
         coalesce(sum(p.product_cost_cents), 0) cmv, coalesce(sum(x.payment_fee_cents), 0) payment_fees,
         coalesce(sum(x.marketplace_fee_cents), 0) marketplace_fees, coalesce(sum(x.shipping_cost_cents), 0) shipping_paid, count(*) n
    into o
  from v_order_profit p join orders x on x.id = p.order_id
  where p.paid_at >= v_from and p.paid_at < v_to;
  select coalesce(sum(amount_cents) filter (where kind = 'PAGAR' and finance_is_operating_expense(category)), 0) expenses,
         coalesce(sum(amount_cents) filter (where kind = 'RECEBER' and finance_is_operating_expense(category)), 0) other_income
    into e
  from finance_entries where paid_at >= v_from::date and paid_at < v_to::date;
  return jsonb_build_object(
    'orders', o.n, 'gross_sales', o.gross, 'discounts', o.discount, 'shipping_charged', o.shipping_charged,
    'net_revenue', o.gross - o.discount + o.shipping_charged,
    'cmv', o.cmv, 'payment_fees', o.payment_fees, 'marketplace_fees', o.marketplace_fees, 'shipping_paid', o.shipping_paid,
    'contribution', o.gross - o.discount + o.shipping_charged - o.cmv - o.payment_fees - o.marketplace_fees - o.shipping_paid,
    'expenses', e.expenses, 'other_income', e.other_income,
    'result', o.gross - o.discount + o.shipping_charged - o.cmv - o.payment_fees - o.marketplace_fees - o.shipping_paid - e.expenses + e.other_income,
    'expenses_by_category', coalesce((select jsonb_object_agg(category, t) from (select category, sum(amount_cents) t from finance_entries
        where kind = 'PAGAR' and finance_is_operating_expense(category) and paid_at >= v_from::date and paid_at < v_to::date group by category order by 2 desc) s), '{}'::jsonb));
end $$;

-- Série de 12 meses (gráfico)
create or replace function public.finance_series(p_months int default 12) returns table (month date, revenue_cents bigint, profit_cents bigint, expenses_cents bigint, result_cents bigint, orders int)
language sql stable security definer set search_path = public as $$
  with m as (select (date_trunc('month', now() at time zone 'America/Sao_Paulo') - make_interval(months => g))::date as month
             from generate_series(0, least(greatest(p_months, 1), 36) - 1) g),
  s as (select date_trunc('month', paid_at at time zone 'America/Sao_Paulo')::date as month, sum(revenue_cents) rev, sum(net_profit_cents) prof, count(*) n
        from v_order_profit group by 1),
  f as (select date_trunc('month', paid_at)::date as month,
               sum(amount_cents) filter (where kind = 'PAGAR' and finance_is_operating_expense(category)) exp,
               sum(amount_cents) filter (where kind = 'RECEBER' and finance_is_operating_expense(category)) inc
        from finance_entries where paid_at is not null group by 1)
  select m.month, coalesce(s.rev, 0)::bigint, coalesce(s.prof, 0)::bigint, coalesce(f.exp, 0)::bigint,
         (coalesce(s.prof, 0) + coalesce(f.inc, 0) - coalesce(f.exp, 0))::bigint, coalesce(s.n, 0)::int
  from m left join s on s.month = m.month left join f on f.month = m.month
  where public.has_role('ADMIN')
  order by m.month
$$;

-- Fluxo de caixa previsto por dia (contas em aberto + vendas já recebidas)
create or replace function public.finance_cashflow(p_from date, p_to date) returns table (day date, in_cents bigint, out_cents bigint)
language sql stable security definer set search_path = public as $$
  with d as (select generate_series(p_from, least(p_to, p_from + 180), interval '1 day')::date as day),
  e as (select coalesce(paid_at, due_date) as day,
               sum(amount_cents) filter (where kind = 'RECEBER') i, sum(amount_cents) filter (where kind = 'PAGAR') o
        from finance_entries where coalesce(paid_at, due_date) between p_from and p_to and category <> 'Transferência' group by 1),
  s as (select (paid_at at time zone 'America/Sao_Paulo')::date as day, sum(total_cents) i from orders
        where paid_at is not null and status <> 'CANCELADO' and (paid_at at time zone 'America/Sao_Paulo')::date between p_from and p_to group by 1)
  select d.day, (coalesce(e.i, 0) + coalesce(s.i, 0))::bigint, coalesce(e.o, 0)::bigint
  from d left join e on e.day = d.day left join s on s.day = d.day
  where public.has_role('ADMIN')
  order by d.day
$$;

-- 2. INTELIGÊNCIA DA LOJA (sem dados pessoais: só termo buscado e contagem de visitas) ------------
create table if not exists public.search_log (
  id          bigint generated always as identity primary key,
  term        text not null check (length(term) between 2 and 80),
  results     int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists search_log_created_idx on public.search_log (created_at desc);
alter table public.search_log enable row level security;
drop policy if exists search_log_admin on public.search_log;
create policy search_log_admin on public.search_log for select to authenticated using (public.has_role('ADMIN'));
revoke all on public.search_log from anon;
revoke insert, update, delete on public.search_log from authenticated;

create table if not exists public.product_views (
  product_id  uuid not null references public.products (id) on delete cascade,
  day         date not null default (now() at time zone 'America/Sao_Paulo')::date,
  views       int not null default 0,
  primary key (product_id, day)
);
alter table public.product_views enable row level security;
drop policy if exists product_views_admin on public.product_views;
create policy product_views_admin on public.product_views for select to authenticated using (public.has_role('ADMIN'));
revoke all on public.product_views from anon;
revoke insert, update, delete on public.product_views from authenticated;

create or replace function public.log_search(p_term text, p_results int) returns void
language plpgsql security definer set search_path = public as $$
declare t text := lower(regexp_replace(trim(coalesce(p_term, '')), '\s+', ' ', 'g'));
begin
  if length(t) < 2 or length(t) > 80 then return; end if;
  -- não guarda o que parece e-mail, telefone ou documento
  if t ~ '@' or t ~ '\d{6,}' then return; end if;
  insert into search_log (term, results) values (t, greatest(coalesce(p_results, 0), 0));
end $$;

create or replace function public.track_product_view(p_product_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into product_views (product_id, day, views)
  select p_product_id, (now() at time zone 'America/Sao_Paulo')::date, 1 where exists (select 1 from products where id = p_product_id and active)
  on conflict (product_id, day) do update set views = product_views.views + 1;
$$;

-- Desempenho por produto no período, comparado com o período anterior
create or replace function public.product_performance(p_days int default 30)
returns table (product_id uuid, name text, category text, reference text, image text, active boolean,
  units int, orders int, revenue_cents bigint, profit_cents bigint, margin_percent numeric,
  units_prev int, revenue_prev_cents bigint, views int, conversion_percent numeric,
  carts int, stock_units numeric, days_since_last_sale int, rating numeric, reviews int, retail_price_cents int)
language sql stable security definer set search_path = public as $$
  with per as (select now() - make_interval(days => p_days) as since, now() - make_interval(days => 2 * p_days) as prev_since),
  sales as (
    select pv.product_id,
           sum(oi.quantity) filter (where o.paid_at >= per.since) units,
           count(distinct o.id) filter (where o.paid_at >= per.since) orders,
           sum(oi.total_cents) filter (where o.paid_at >= per.since) revenue,
           sum(oi.total_cents - oi.unit_cost_cents * oi.quantity) filter (where o.paid_at >= per.since) gross_profit,
           sum(oi.quantity) filter (where o.paid_at < per.since) units_prev,
           sum(oi.total_cents) filter (where o.paid_at < per.since) revenue_prev,
           max(o.paid_at) last_sale
    from order_items oi join orders o on o.id = oi.order_id join product_variants pv on pv.id = oi.variant_id, per
    where o.paid_at >= per.prev_since and o.status not in ('CANCELADO', 'AGUARDANDO_PAGAMENTO')
    group by pv.product_id),
  ever as (select pv.product_id, max(o.paid_at) last_sale from order_items oi join orders o on o.id = oi.order_id
           join product_variants pv on pv.id = oi.variant_id where o.paid_at is not null and o.status <> 'CANCELADO' group by 1),
  vw as (select pvw.product_id, sum(pvw.views) v from product_views pvw, per where pvw.day >= per.since::date group by 1),
  ct as (select pv.product_id, count(distinct sc.user_id) c from saved_carts sc
         cross join lateral jsonb_array_elements(sc.items) it join product_variants pv on pv.id = (it ->> 'variant_id')::uuid, per
         where sc.updated_at >= per.since group by 1),
  st as (select pv.product_id, sum(i.on_hand) filter (where i.track_stock) s from product_variants pv join inventory_items i on i.variant_id = pv.id group by 1),
  pr as (select product_id, min(retail_price_cents) price from product_variants where active group by 1)
  select p.id, p.name, c.name, p.reference, p.images[1], p.active,
         coalesce(s.units, 0)::int, coalesce(s.orders, 0)::int, coalesce(s.revenue, 0)::bigint, coalesce(s.gross_profit, 0)::bigint,
         case when coalesce(s.revenue, 0) > 0 then round(100.0 * s.gross_profit / s.revenue, 1) end,
         coalesce(s.units_prev, 0)::int, coalesce(s.revenue_prev, 0)::bigint, coalesce(vw.v, 0)::int,
         case when coalesce(vw.v, 0) > 0 then round(100.0 * coalesce(s.orders, 0) / vw.v, 2) end,
         coalesce(ct.c, 0)::int, st.s,
         case when ever.last_sale is not null then (current_date - (ever.last_sale at time zone 'America/Sao_Paulo')::date) end,
         r.average, coalesce(r.reviews, 0), pr.price
  from products p
  left join categories c on c.id = p.category_id
  left join sales s on s.product_id = p.id
  left join ever on ever.product_id = p.id
  left join vw on vw.product_id = p.id
  left join ct on ct.product_id = p.id
  left join st on st.product_id = p.id
  left join pr on pr.product_id = p.id
  left join v_product_ratings r on r.product_id = p.id
  where public.has_role('ADMIN') and p.active
  order by coalesce(s.revenue, 0) desc, p.name
$$;

create or replace function public.search_insights(p_days int default 30)
returns table (term text, searches int, avg_results numeric, zero_results int)
language sql stable security definer set search_path = public as $$
  select term, count(*)::int, round(avg(results), 1), count(*) filter (where results = 0)::int
  from search_log where created_at > now() - make_interval(days => p_days) and public.has_role('ADMIN')
  group by term order by count(*) desc limit 100
$$;

-- Relatórios da IA (gravados pela Edge Function ia-analise)
create table if not exists public.ai_reports (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'VENDAS',
  period_days  int not null,
  provider     text,
  content      jsonb not null,
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);
alter table public.ai_reports enable row level security;
drop policy if exists ai_reports_admin on public.ai_reports;
create policy ai_reports_admin on public.ai_reports for select to authenticated using (public.has_role('ADMIN'));
revoke all on public.ai_reports from anon;
revoke insert, update, delete on public.ai_reports from authenticated;

-- Limpeza: buscas com mais de 1 ano
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'limpar-buscas';
    perform cron.schedule('limpar-buscas', '17 4 * * 0', $c$delete from public.search_log where created_at < now() - interval '365 days'$c$);
  end if;
end $$;

-- 3. PEDIDOS: conferência de embalagem ------------------------------------------------------
alter table public.orders add column if not exists packed_at timestamptz;
alter table public.orders add column if not exists packed_by uuid references public.profiles (id);

create or replace function public.mark_order_packed(p_order_id uuid, p_packed boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update orders set packed_at = case when p_packed then now() end, packed_by = case when p_packed then auth.uid() end where id = p_order_id;
  if not found then raise exception 'Pedido não encontrado'; end if;
end $$;

-- 4. DADOS DA EMPRESA (documentos, catálogo, etiquetas) ------------------------------------------
alter table public.settings add column if not exists company_legal_name text;
alter table public.settings add column if not exists company_cnpj text;
alter table public.settings add column if not exists company_ie text;
alter table public.settings add column if not exists company_address text;
alter table public.settings add column if not exists company_email text;
alter table public.settings add column if not exists catalog_payment_text text;

-- 5. PERMISSÕES ----------------------------------------------------------------------------
revoke execute on function public.create_recurring_entry(jsonb, int), public.finance_balances(), public.finance_dre(date),
  public.finance_series(int), public.finance_cashflow(date, date), public.product_performance(int), public.search_insights(int),
  public.mark_order_packed(uuid, boolean) from public, anon;
grant execute on function public.create_recurring_entry(jsonb, int), public.finance_balances(), public.finance_dre(date),
  public.finance_series(int), public.finance_cashflow(date, date), public.product_performance(int), public.search_insights(int),
  public.mark_order_packed(uuid, boolean) to authenticated;
-- Loja (visitantes): só registrar busca e visita
grant execute on function public.log_search(text, int), public.track_product_view(uuid) to anon, authenticated;

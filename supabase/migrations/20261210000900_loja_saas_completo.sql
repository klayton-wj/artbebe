-- =============================================================================
-- Art Bebê — 0009: loja e SaaS completos (tudo pronto; integrações só esperam chave)
--   1. Pedidos: prioridade, lista de presentes, índices para a Central
--   2. Configurações novas (pagamento, avisos, analytics, nota fiscal)
--   3. Histórico de alterações (quem fez o quê)
--   4. Fila de avisos (e-mail e WhatsApp) + carrinho abandonado
--   5. Lista de chá de bebê / enxoval
--   6. Avaliações de produto
--   7. Financeiro (contas a pagar/receber + resumo do mês)
--   8. Clientes e recompra
--   9. Nota fiscal (NF-e)
--  10. Produção (kanban) e estoque: funções de apoio
--  11. Agendamentos (pg_cron + pg_net chamando a Edge Function de avisos)
-- Regras da casa: RLS em toda tabela nova; função interna sem EXECUTE para anon/authenticated.
-- =============================================================================

-- 1. PEDIDOS -------------------------------------------------------------------
alter table public.orders add column if not exists priority smallint not null default 0 check (priority between 0 and 2);
comment on column public.orders.priority is '0 normal, 1 alta, 2 urgente (furar a fila)';
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_channel_created_idx on public.orders (channel, created_at desc);

create or replace function public.set_order_priority(p_order_id uuid, p_priority int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_priority not between 0 and 2 then raise exception 'Prioridade inválida'; end if;
  update orders set priority = p_priority where id = p_order_id;
  if not found then raise exception 'Pedido não encontrado'; end if;
end $$;

create or replace function public.set_order_internal_notes(p_order_id uuid, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update orders set internal_notes = nullif(trim(p_notes), '') where id = p_order_id;
end $$;

-- 2. CONFIGURAÇÕES -------------------------------------------------------------
alter table public.settings
  add column if not exists payments_online_enabled boolean not null default false, -- liga o botão "Pagar agora"
  add column if not exists max_installments        int     not null default 3 check (max_installments between 1 and 12),
  add column if not exists pix_discount_percent    int     not null default 0 check (pix_discount_percent between 0 and 20),
  add column if not exists free_shipping_min_cents int,
  add column if not exists notify_email_enabled    boolean not null default false,
  add column if not exists notify_whatsapp_enabled boolean not null default false,
  add column if not exists abandoned_cart_hours    int     not null default 3 check (abandoned_cart_hours between 1 and 72),
  add column if not exists review_request_days     int     not null default 5 check (review_request_days between 1 and 30),
  add column if not exists ga4_id                  text,   -- G-XXXXXXX (público)
  add column if not exists meta_pixel_id           text,   -- público
  add column if not exists nfe_enabled             boolean not null default false,
  add column if not exists nfe_auto_on_paid        boolean not null default false,
  add column if not exists default_ncm             text    not null default '63023100'; -- roupa de cama de algodão

alter table public.products add column if not exists ncm text;   -- se vazio, usa settings.default_ncm

-- 3. HISTÓRICO ----------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_name  text,
  entity      text not null,       -- orders, products, coupons...
  entity_id   text,
  label       text,                -- ex.: número do pedido, nome do produto
  action      text not null,       -- INSERT, UPDATE, DELETE
  changes     jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_entity_idx on public.audit_log (entity, entity_id, at desc);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
alter table public.audit_log enable row level security;
drop policy if exists audit_admin_read on public.audit_log;
create policy audit_admin_read on public.audit_log for select to authenticated using (public.has_role('ADMIN'));
revoke insert, update, delete on public.audit_log from anon, authenticated;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else '{}'::jsonb end;
  v_changes jsonb := '{}'::jsonb;
  k text;
  v_watch text[] := tg_argv::text[];
  v_row jsonb := case when tg_op = 'DELETE' then v_old else v_new end;
begin
  foreach k in array v_watch loop
    if (v_old -> k) is distinct from (v_new -> k) then
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('de', v_old -> k, 'para', v_new -> k));
    end if;
  end loop;
  if tg_op = 'UPDATE' and v_changes = '{}'::jsonb then return null; end if;
  insert into audit_log (actor_id, actor_name, entity, entity_id, label, action, changes)
  values (auth.uid(), (select full_name from profiles where id = auth.uid()), tg_table_name,
          v_row ->> 'id', coalesce(v_row ->> 'number', v_row ->> 'name', v_row ->> 'code', v_row ->> 'email', v_row ->> 'sku'),
          tg_op, v_changes);
  return null;
end $$;

drop trigger if exists trg_audit_orders on public.orders;
create trigger trg_audit_orders after update on public.orders
  for each row execute function public.audit_row('status', 'priority', 'tracking_code', 'internal_notes', 'total_cents', 'discount_cents');
drop trigger if exists trg_audit_products on public.products;
create trigger trg_audit_products after insert or update or delete on public.products
  for each row execute function public.audit_row('name', 'active', 'featured', 'category_id');
drop trigger if exists trg_audit_variants on public.product_variants;
create trigger trg_audit_variants after update on public.product_variants
  for each row execute function public.audit_row('retail_price_cents', 'compare_at_price_cents', 'active');
drop trigger if exists trg_audit_coupons on public.coupons;
create trigger trg_audit_coupons after insert or update or delete on public.coupons
  for each row execute function public.audit_row('code', 'discount_type', 'discount_value', 'active', 'ends_at');
drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles after update on public.profiles
  for each row execute function public.audit_row('role', 'status', 'customer_type');
drop trigger if exists trg_audit_wholesale on public.wholesale_prices;
create trigger trg_audit_wholesale after insert or update or delete on public.wholesale_prices
  for each row execute function public.audit_row('price_cents');

-- 4. AVISOS (fila) + CARRINHO ABANDONADO ----------------------------------------
create table if not exists public.notification_queue (
  id          bigint generated always as identity primary key,
  order_id    uuid references public.orders (id) on delete cascade,
  profile_id  uuid references public.profiles (id) on delete cascade,
  channel     text not null check (channel in ('EMAIL', 'WHATSAPP')),
  template    text not null,      -- PEDIDO_RECEBIDO, PAGAMENTO_APROVADO, PEDIDO_PRONTO, PEDIDO_ENVIADO, AVALIAR, CARRINHO_ABANDONADO, REVENDA_APROVADA
  recipient   text not null,
  payload     jsonb not null default '{}'::jsonb,
  status      text not null default 'PENDENTE' check (status in ('PENDENTE', 'ENVIADO', 'ERRO', 'CANCELADO')),
  attempts    int not null default 0,
  last_error  text,
  send_after  timestamptz not null default now(),
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  unique (order_id, channel, template)
);
create index if not exists notification_queue_pending_idx on public.notification_queue (status, send_after);
alter table public.notification_queue enable row level security;
drop policy if exists notifications_staff_read on public.notification_queue;
create policy notifications_staff_read on public.notification_queue for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.notification_queue from anon, authenticated;

create or replace function public.enqueue_order_notification(p_order orders, p_template text, p_delay interval default '0')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text := nullif(p_order.customer_snapshot ->> 'email', '');
  v_phone text := public.only_digits(p_order.customer_snapshot ->> 'phone');
  v_payload jsonb := jsonb_build_object(
    'number', p_order.number, 'name', split_part(coalesce(p_order.customer_snapshot ->> 'name', ''), ' ', 1),
    'total_cents', p_order.total_cents, 'tracking_code', p_order.tracking_code,
    'ship_by', p_order.ship_by, 'estimated_delivery_at', p_order.estimated_delivery_at);
begin
  -- Marketplaces avisam o comprador por conta própria.
  if p_order.channel not in ('SITE', 'ATACADO', 'WHATSAPP') then return; end if;
  if v_email is not null then
    insert into notification_queue (order_id, profile_id, channel, template, recipient, payload, send_after)
    values (p_order.id, p_order.customer_id, 'EMAIL', p_template, v_email, v_payload, now() + p_delay)
    on conflict (order_id, channel, template) do nothing;
  end if;
  if length(coalesce(v_phone, '')) >= 10 then
    if length(v_phone) <= 11 then v_phone := '55' || v_phone; end if;
    insert into notification_queue (order_id, profile_id, channel, template, recipient, payload, send_after)
    values (p_order.id, p_order.customer_id, 'WHATSAPP', p_template, v_phone, v_payload, now() + p_delay)
    on conflict (order_id, channel, template) do nothing;
  end if;
end $$;

create or replace function public.orders_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_days int;
begin
  if tg_op = 'INSERT' then
    perform enqueue_order_notification(new, 'PEDIDO_RECEBIDO');
    delete from saved_carts where user_id = new.customer_id;
    return null;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'PAGO' then perform enqueue_order_notification(new, 'PAGAMENTO_APROVADO');
    elsif new.status = 'PRONTO_ENVIO' then perform enqueue_order_notification(new, 'PEDIDO_PRONTO');
    elsif new.status = 'ENVIADO' then perform enqueue_order_notification(new, 'PEDIDO_ENVIADO');
    elsif new.status = 'ENTREGUE' then
      select review_request_days into v_days from settings;
      perform enqueue_order_notification(new, 'AVALIAR', make_interval(days => coalesce(v_days, 5)));
    elsif new.status = 'CANCELADO' then
      update notification_queue set status = 'CANCELADO' where order_id = new.id and status = 'PENDENTE';
    end if;
  end if;
  return null;
end $$;

-- Carrinho salvo no servidor (para lembrar quem esqueceu itens). Só o próprio cliente grava.
create table if not exists public.saved_carts (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  items        jsonb not null default '[]'::jsonb,   -- [{variant_id, quantity, name}]
  subtotal_hint_cents int,
  updated_at   timestamptz not null default now(),
  reminded_at  timestamptz
);
alter table public.saved_carts enable row level security;
drop policy if exists saved_carts_own on public.saved_carts;
create policy saved_carts_own on public.saved_carts for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.saved_carts from anon, authenticated;

create or replace function public.save_cart(p_items jsonb, p_subtotal_hint_cents int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    delete from saved_carts where user_id = auth.uid(); return;
  end if;
  insert into saved_carts (user_id, items, subtotal_hint_cents, updated_at, reminded_at)
  values (auth.uid(), p_items, p_subtotal_hint_cents, now(), null)
  on conflict (user_id) do update set items = excluded.items, subtotal_hint_cents = excluded.subtotal_hint_cents, updated_at = now(), reminded_at = null;
end $$;

drop trigger if exists trg_orders_notify_ins on public.orders;
create trigger trg_orders_notify_ins after insert on public.orders for each row execute function public.orders_notify();
drop trigger if exists trg_orders_notify_upd on public.orders;
create trigger trg_orders_notify_upd after update of status on public.orders for each row execute function public.orders_notify();

create or replace function public.enqueue_abandoned_carts() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_hours int; n int := 0; v_phone text;
begin
  select abandoned_cart_hours into v_hours from settings;
  for r in
    select c.*, p.email, p.phone, p.full_name from saved_carts c join profiles p on p.id = c.user_id
    where c.reminded_at is null and c.updated_at < now() - make_interval(hours => coalesce(v_hours, 3))
      and c.updated_at > now() - interval '7 days'
      and not exists (select 1 from orders o where o.customer_id = c.user_id and o.created_at > c.updated_at)
  loop
    if r.email is not null then
      insert into notification_queue (profile_id, channel, template, recipient, payload)
      values (r.user_id, 'EMAIL', 'CARRINHO_ABANDONADO', r.email, jsonb_build_object('name', split_part(coalesce(r.full_name, ''), ' ', 1), 'items', r.items));
    end if;
    v_phone := public.only_digits(r.phone);
    if length(coalesce(v_phone, '')) >= 10 then
      if length(v_phone) <= 11 then v_phone := '55' || v_phone; end if;
      insert into notification_queue (profile_id, channel, template, recipient, payload)
      values (r.user_id, 'WHATSAPP', 'CARRINHO_ABANDONADO', v_phone, jsonb_build_object('name', split_part(coalesce(r.full_name, ''), ' ', 1), 'items', r.items));
    end if;
    update saved_carts set reminded_at = now() where user_id = r.user_id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Revenda aprovada
create or replace function public.profiles_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_phone text;
begin
  if new.customer_type = 'ATACADO' and old.status = 'EM_ANALISE' and new.status = 'ATIVO' then
    if new.email is not null then
      insert into notification_queue (profile_id, channel, template, recipient, payload)
      values (new.id, 'EMAIL', 'REVENDA_APROVADA', new.email, jsonb_build_object('name', split_part(coalesce(new.full_name, ''), ' ', 1)));
    end if;
    v_phone := public.only_digits(new.phone);
    if length(coalesce(v_phone, '')) >= 10 then
      if length(v_phone) <= 11 then v_phone := '55' || v_phone; end if;
      insert into notification_queue (profile_id, channel, template, recipient, payload)
      values (new.id, 'WHATSAPP', 'REVENDA_APROVADA', v_phone, jsonb_build_object('name', split_part(coalesce(new.full_name, ''), ' ', 1)));
    end if;
  end if;
  return null;
end $$;
drop trigger if exists trg_profiles_notify on public.profiles;
create trigger trg_profiles_notify after update of status on public.profiles for each row execute function public.profiles_notify();

-- Reenviar um aviso que deu erro (equipe)
create or replace function public.retry_notification(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update notification_queue set status = 'PENDENTE', attempts = 0, last_error = null, send_after = now() where id = p_id and status in ('ERRO', 'CANCELADO');
end $$;

-- 5. LISTA DE CHÁ DE BEBÊ / ENXOVAL -------------------------------------------
create table if not exists public.gift_lists (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  slug          text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  title         text not null check (length(title) between 3 and 80),
  baby_name     text,
  parents_names text,
  event_date    date,
  message       text check (length(message) <= 600),
  is_public     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table if not exists public.gift_list_items (
  id            uuid primary key default gen_random_uuid(),
  list_id       uuid not null references public.gift_lists (id) on delete cascade,
  variant_id    uuid not null references public.product_variants (id) on delete cascade,
  desired_qty   int  not null default 1 check (desired_qty between 1 and 50),
  note          text check (length(note) <= 200),
  sort          int  not null default 0,
  created_at    timestamptz not null default now(),
  unique (list_id, variant_id)
);
alter table public.orders add column if not exists gift_list_id uuid references public.gift_lists (id) on delete set null;
drop trigger if exists trg_gift_lists_updated on public.gift_lists;
create trigger trg_gift_lists_updated before update on public.gift_lists for each row execute function public.set_updated_at();

alter table public.gift_lists enable row level security;
alter table public.gift_list_items enable row level security;
drop policy if exists gift_lists_read on public.gift_lists;
create policy gift_lists_read on public.gift_lists for select using (is_public or owner_id = auth.uid() or public.is_staff());
drop policy if exists gift_lists_owner on public.gift_lists;
create policy gift_lists_owner on public.gift_lists for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists gift_items_read on public.gift_list_items;
create policy gift_items_read on public.gift_list_items for select using (
  exists (select 1 from gift_lists l where l.id = list_id and (l.is_public or l.owner_id = auth.uid() or public.is_staff())));
drop policy if exists gift_items_owner on public.gift_list_items;
create policy gift_items_owner on public.gift_list_items for all to authenticated
  using (exists (select 1 from gift_lists l where l.id = list_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from gift_lists l where l.id = list_id and l.owner_id = auth.uid()));
revoke insert, update, delete on public.gift_lists, public.gift_list_items from anon;

-- Lista pública com o que já foi comprado (conta pedidos pagos de qualquer pessoa, sem expor quem comprou)
create or replace function public.get_gift_list(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', l.id, 'slug', l.slug, 'title', l.title, 'baby_name', l.baby_name, 'parents_names', l.parents_names,
    'event_date', l.event_date, 'message', l.message, 'is_owner', l.owner_id = auth.uid(),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'variant_id', i.variant_id, 'desired_qty', i.desired_qty, 'note', i.note,
        'product_slug', p.slug, 'product_name', p.name, 'variant_name', v.name, 'image', p.images[1],
        'price_cents', v.retail_price_cents, 'available', v.active and p.active,
        'bought_qty', coalesce((
          select sum(oi.quantity) from orders o join order_items oi on oi.order_id = o.id
          where o.gift_list_id = l.id and oi.variant_id = i.variant_id and o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO')), 0)
      ) order by i.sort, i.created_at)
      from gift_list_items i join product_variants v on v.id = i.variant_id join products p on p.id = v.product_id
      where i.list_id = l.id), '[]'::jsonb))
  from gift_lists l
  where l.slug = lower(p_slug) and (l.is_public or l.owner_id = auth.uid() or public.is_staff());
$$;

-- Liga um pedido recém-criado à lista (só o dono do pedido, só antes do pagamento)
create or replace function public.attach_gift_list(p_order_id uuid, p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare v_list uuid;
begin
  select id into v_list from gift_lists where slug = lower(p_slug) and is_public;
  if v_list is null then raise exception 'Lista não encontrada'; end if;
  update orders set gift_list_id = v_list
  where id = p_order_id and customer_id = auth.uid() and status = 'AGUARDANDO_PAGAMENTO';
  if not found then raise exception 'Pedido não encontrado'; end if;
end $$;

-- 6. AVALIAÇÕES ----------------------------------------------------------------
create table if not exists public.product_reviews (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id) on delete cascade,
  customer_id  uuid references public.profiles (id) on delete set null,
  order_id     uuid references public.orders (id) on delete set null,
  rating       int  not null check (rating between 1 and 5),
  body         text check (length(body) <= 1500),
  photo_url    text,
  author_name  text not null,
  author_city  text,
  status       text not null default 'PENDENTE' check (status in ('PENDENTE', 'APROVADA', 'RECUSADA')),
  reply        text,
  created_at   timestamptz not null default now(),
  unique (product_id, customer_id)
);
create index if not exists product_reviews_product_idx on public.product_reviews (product_id, status, created_at desc);
alter table public.product_reviews enable row level security;
drop policy if exists reviews_public_read on public.product_reviews;
create policy reviews_public_read on public.product_reviews for select using (status = 'APROVADA' or customer_id = auth.uid() or public.is_staff());
revoke insert, update, delete on public.product_reviews from anon, authenticated;

create or replace function public.submit_review(p_product_id uuid, p_rating int, p_body text, p_photo_url text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_prof profiles;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para avaliar'; end if;
  select o.id into v_order from orders o join order_items oi on oi.order_id = o.id join product_variants v on v.id = oi.variant_id
  where o.customer_id = auth.uid() and v.product_id = p_product_id and o.status in ('PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO', 'ENVIADO', 'ENTREGUE')
  order by o.created_at desc limit 1;
  if v_order is null then raise exception 'Só quem comprou este produto pode avaliar'; end if;
  select * into v_prof from profiles where id = auth.uid();
  insert into product_reviews (product_id, customer_id, order_id, rating, body, photo_url, author_name, author_city)
  values (p_product_id, auth.uid(), v_order, p_rating, nullif(trim(p_body), ''), p_photo_url,
          split_part(coalesce(v_prof.full_name, 'Cliente'), ' ', 1),
          (select city || '/' || state from addresses where profile_id = auth.uid() order by is_default desc limit 1))
  on conflict (product_id, customer_id) do update
    set rating = excluded.rating, body = excluded.body, photo_url = excluded.photo_url, status = 'PENDENTE', created_at = now();
end $$;

create or replace function public.moderate_review(p_id uuid, p_status text, p_reply text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN', 'ATENDIMENTO') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_status not in ('APROVADA', 'RECUSADA', 'PENDENTE') then raise exception 'Situação inválida'; end if;
  update product_reviews set status = p_status, reply = coalesce(nullif(trim(p_reply), ''), reply) where id = p_id;
end $$;

create or replace view public.v_product_ratings with (security_invoker = true) as
select product_id, count(*)::int as reviews, round(avg(rating)::numeric, 1) as average
from public.product_reviews where status = 'APROVADA' group by product_id;
grant select on public.v_product_ratings to anon, authenticated;

-- 7. FINANCEIRO ----------------------------------------------------------------
create table if not exists public.finance_entries (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('PAGAR', 'RECEBER')),
  description   text not null,
  category      text not null default 'Outros',   -- Tecido, Aviamentos, Embalagem, Aluguel, Salários, Impostos, Marketing...
  counterpart   text,                             -- fornecedor ou cliente
  amount_cents  int  not null check (amount_cents > 0),
  due_date      date not null,
  paid_at       date,
  order_id      uuid references public.orders (id) on delete set null,
  notes         text,
  created_by    uuid default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index if not exists finance_entries_due_idx on public.finance_entries (due_date);
alter table public.finance_entries enable row level security;
drop policy if exists finance_admin on public.finance_entries;
create policy finance_admin on public.finance_entries for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
revoke all on public.finance_entries from anon;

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
    'expenses_paid_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'PAGAR' and paid_at >= v_from::date and paid_at < v_to::date),
    'other_income_cents',  (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'RECEBER' and paid_at >= v_from::date and paid_at < v_to::date),
    'payables_open_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'PAGAR' and paid_at is null),
    'payables_late',       (select count(*) from finance_entries where kind = 'PAGAR' and paid_at is null and due_date < current_date),
    'receivables_open_cents', (select coalesce(sum(amount_cents), 0) from finance_entries where kind = 'RECEBER' and paid_at is null),
    'by_category', coalesce((select jsonb_object_agg(category, total) from (
        select category, sum(amount_cents) total from finance_entries where kind = 'PAGAR' and paid_at >= v_from::date and paid_at < v_to::date group by category) s), '{}'::jsonb));
  r := r || jsonb_build_object('net_result_cents',
    (r ->> 'gross_profit_cents')::bigint + (r ->> 'other_income_cents')::bigint - (r ->> 'expenses_paid_cents')::bigint);
  return r;
end $$;

-- 8. CLIENTES E RECOMPRA --------------------------------------------------------
create or replace function public.customers_overview(p_search text default null, p_segment text default null)
returns table (
  key text, profile_id uuid, name text, customer_type text, phone text, email text, city text,
  orders_count int, total_cents bigint, last_order_at timestamptz, days_since int, segment text
)
language sql stable security definer set search_path = public as $$
  with base as (
    select coalesce(o.customer_id::text, 'tel:' || coalesce(public.only_digits(o.customer_snapshot ->> 'phone'), o.id::text)) as key,
           o.customer_id, o.customer_snapshot, o.pricing_mode, o.total_cents, o.created_at, o.shipping_address
    from orders o
    where o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO')
  ), agg as (
    select key, (array_agg(customer_id))[1] as profile_id,
           (array_agg(customer_snapshot ->> 'name' order by created_at desc))[1] as name,
           (array_agg(pricing_mode::text order by created_at desc))[1] as customer_type,
           (array_agg(customer_snapshot ->> 'phone' order by created_at desc))[1] as phone,
           (array_agg(customer_snapshot ->> 'email' order by created_at desc))[1] as email,
           (array_agg((shipping_address ->> 'city') || '/' || (shipping_address ->> 'state') order by created_at desc))[1] as city,
           count(*)::int as orders_count, sum(total_cents)::bigint as total_cents, max(created_at) as last_order_at
    from base group by key
  )
  select a.key, a.profile_id, a.name, a.customer_type, a.phone, a.email, a.city, a.orders_count, a.total_cents, a.last_order_at,
         (current_date - (a.last_order_at at time zone 'America/Sao_Paulo')::date) as days_since,
         case when a.customer_type = 'ATACADO' and a.last_order_at < now() - interval '60 days' then 'REVENDA_PARADA'
              when a.last_order_at < now() - interval '120 days' then 'INATIVO'
              when a.orders_count >= 2 then 'RECORRENTE'
              else 'NOVO' end as segment
  from agg a
  where public.has_role('ADMIN', 'ATENDIMENTO')
    and (p_search is null or a.name ilike '%' || p_search || '%' or a.phone like '%' || public.only_digits(p_search) || '%' or a.email ilike '%' || p_search || '%')
    and (p_segment is null or p_segment = case when a.customer_type = 'ATACADO' and a.last_order_at < now() - interval '60 days' then 'REVENDA_PARADA'
              when a.last_order_at < now() - interval '120 days' then 'INATIVO'
              when a.orders_count >= 2 then 'RECORRENTE' else 'NOVO' end)
  order by a.last_order_at desc
  limit 500;
$$;

-- 9. NOTA FISCAL -----------------------------------------------------------------
create table if not exists public.invoices (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null unique references public.orders (id) on delete cascade,
  provider    text not null default 'FOCUS_NFE',
  reference   text not null unique,              -- ref enviada ao emissor
  status      text not null default 'PENDENTE' check (status in ('PENDENTE', 'PROCESSANDO', 'AUTORIZADA', 'ERRO', 'CANCELADA')),
  number      text,
  series      text,
  access_key  text,
  pdf_url     text,
  xml_url     text,
  error       text,
  raw         jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
drop trigger if exists trg_invoices_updated on public.invoices;
create trigger trg_invoices_updated before update on public.invoices for each row execute function public.set_updated_at();
alter table public.invoices enable row level security;
drop policy if exists invoices_staff_read on public.invoices;
create policy invoices_staff_read on public.invoices for select to authenticated using (public.is_staff() or exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid()));
revoke insert, update, delete on public.invoices from anon, authenticated;

-- 10. PRODUÇÃO E ESTOQUE ---------------------------------------------------------
-- Quadro de produção: tarefas abertas com dados do pedido (a view respeita o RLS: só equipe)
create or replace view public.v_production_board with (security_invoker = true) as
select t.id, t.status, t.title, t.customization, t.customization_required, t.priority, t.order_id,
       o.number, o.channel, o.ship_by, o.priority as order_priority, o.customer_snapshot ->> 'name' as customer_name, t.updated_at
from public.production_tasks t join public.orders o on o.id = t.order_id
where t.status not in ('ENVIADO', 'CANCELADO') and o.status not in ('CANCELADO', 'AGUARDANDO_PAGAMENTO');

-- Lançar compra, produção ou ajuste de estoque (gera o movimento; o saldo é atualizado pelo trigger)
create or replace function public.register_stock_movement(p_item_id uuid, p_delta numeric, p_reason public.stock_reason, p_note text default null, p_unit_cost_cents int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN', 'PRODUCAO') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_reason not in ('PRODUCAO', 'COMPRA', 'AJUSTE') then raise exception 'Motivo inválido'; end if;
  if coalesce(p_delta, 0) = 0 then raise exception 'Informe a quantidade'; end if;
  insert into stock_movements (inventory_item_id, delta, reason, note) values (p_item_id, p_delta, p_reason, nullif(trim(p_note), ''));
  if p_unit_cost_cents is not null and p_reason = 'COMPRA' then
    update inventory_items set unit_cost_cents = p_unit_cost_cents where id = p_item_id;
  end if;
end $$;

-- 11. PERMISSÕES ------------------------------------------------------------------
-- Funções internas (triggers e fila): nunca expostas
revoke execute on function public.audit_row() from public, anon, authenticated;
revoke execute on function public.enqueue_order_notification(orders, text, interval) from public, anon, authenticated;
revoke execute on function public.orders_notify() from public, anon, authenticated;
revoke execute on function public.profiles_notify() from public, anon, authenticated;
revoke execute on function public.enqueue_abandoned_carts() from public, anon, authenticated;
-- Funções da equipe / cliente logado
revoke execute on function public.set_order_priority(uuid, int) from public, anon;
revoke execute on function public.set_order_internal_notes(uuid, text) from public, anon;
revoke execute on function public.retry_notification(bigint) from public, anon;
revoke execute on function public.save_cart(jsonb, int) from public, anon;
revoke execute on function public.attach_gift_list(uuid, text) from public, anon;
revoke execute on function public.submit_review(uuid, int, text, text) from public, anon;
revoke execute on function public.moderate_review(uuid, text, text) from public, anon;
revoke execute on function public.finance_summary(date) from public, anon;
revoke execute on function public.customers_overview(text, text) from public, anon;
revoke execute on function public.register_stock_movement(uuid, numeric, public.stock_reason, text, int) from public, anon;
grant execute on function public.set_order_priority(uuid, int), public.set_order_internal_notes(uuid, text), public.retry_notification(bigint),
  public.save_cart(jsonb, int), public.attach_gift_list(uuid, text), public.submit_review(uuid, int, text, text),
  public.moderate_review(uuid, text, text), public.finance_summary(date), public.customers_overview(text, text),
  public.register_stock_movement(uuid, numeric, public.stock_reason, text, int) to authenticated;
-- Lista de presentes pública: visitante também vê
grant execute on function public.get_gift_list(text) to anon, authenticated;
grant select on public.v_production_board to authenticated;

-- 12. AGENDAMENTOS -----------------------------------------------------------------
select cron.unschedule(jobname) from cron.job where jobname in ('carrinho-abandonado');
select cron.schedule('carrinho-abandonado', '*/15 * * * *', $$select public.enqueue_abandoned_carts()$$);

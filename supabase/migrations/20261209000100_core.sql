-- =============================================================================
-- Art Bebê — Migration 0001 (Fase 1 / MVP)
-- Cadastro PF (CPF) e PJ (CNPJ), catálogo com variações e kits, estoque por
-- ficha técnica (BOM), pedidos com preço de varejo/atacado calculado no banco,
-- pagamentos, fila de produção/bordado com SLA.
--
-- Convenção: nomes de tabelas/colunas em inglês; valores de status (enums)
-- em pt-BR MAIÚSCULO, porque aparecem direto na interface e nos relatórios.
-- Dinheiro sempre em centavos (int). Documentos (CPF/CNPJ/CEP/telefone) só
-- com dígitos (CNPJ pode ter letras A-Z, formato alfanumérico de 2026).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- ENUMS
-- -----------------------------------------------------------------------------
create type public.customer_type     as enum ('VAREJO', 'ATACADO');
create type public.user_role         as enum ('CLIENTE', 'ADMIN', 'PRODUCAO', 'ATENDIMENTO');
create type public.account_status    as enum ('ATIVO', 'EM_ANALISE', 'BLOQUEADO');
create type public.sales_channel     as enum ('SITE', 'ATACADO', 'SHOPEE', 'MERCADO_LIVRE', 'WHATSAPP');
create type public.order_status      as enum ('AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO', 'ENVIADO', 'ENTREGUE', 'CANCELADO');
create type public.payment_status    as enum ('PENDENTE', 'APROVADO', 'RECUSADO', 'ESTORNADO', 'EXPIRADO');
create type public.payment_method    as enum ('PIX', 'CARTAO', 'BOLETO', 'MARKETPLACE', 'DINHEIRO');
create type public.production_status as enum ('AGUARDANDO_DADOS', 'NA_FILA_BORDADO', 'COSTURA_ACABAMENTO', 'PRONTO_ENVIO', 'ENVIADO', 'CANCELADO');
create type public.inventory_kind    as enum ('MATERIA_PRIMA', 'PECA_BASE', 'EMBALAGEM');
create type public.stock_reason      as enum ('VENDA', 'MARKETPLACE', 'CANCELAMENTO', 'PRODUCAO', 'COMPRA', 'AJUSTE');

-- -----------------------------------------------------------------------------
-- FUNÇÕES UTILITÁRIAS
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- CPF: 11 dígitos, módulo 11.
create or replace function public.is_valid_cpf(p text) returns boolean
language plpgsql immutable as $$
declare
  d int[];
  s int;
  r int;
  i int;
begin
  if p is null or p !~ '^\d{11}$' or p ~ '^(\d)\1{10}$' then
    return false;
  end if;
  d := string_to_array(p, null)::int[];
  s := 0;
  for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  if r <> d[10] then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  return r = d[11];
end $$;

-- CNPJ numérico ou alfanumérico (Receita Federal, a partir de jul/2026):
-- 12 posições [0-9A-Z] + 2 DVs numéricos. Valor de cada caractere = ASCII - 48.
create or replace function public.is_valid_cnpj(p text) returns boolean
language plpgsql immutable as $$
declare
  w1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  w2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  s int;
  r int;
  dv1 int;
  dv2 int;
  i int;
begin
  if p is null or p !~ '^[0-9A-Z]{12}\d{2}$' or p ~ '^(.)\1{13}$' then
    return false;
  end if;
  s := 0;
  for i in 1..12 loop s := s + (ascii(substr(p, i, 1)) - 48) * w1[i]; end loop;
  r := s % 11; dv1 := case when r < 2 then 0 else 11 - r end;
  if dv1 <> (ascii(substr(p, 13, 1)) - 48) then return false; end if;
  s := 0;
  for i in 1..13 loop s := s + (ascii(substr(p, i, 1)) - 48) * w2[i]; end loop;
  r := s % 11; dv2 := case when r < 2 then 0 else 11 - r end;
  return dv2 = (ascii(substr(p, 14, 1)) - 48);
end $$;

create or replace function public.fmt_brl(p_cents bigint) returns text
language sql immutable as $$
  select 'R$ ' || replace(replace(replace(to_char(p_cents / 100.0, 'FM999,999,990.00'), ',', '#'), '.', ','), '#', '.')
$$;

create or replace function public.only_digits(p text) returns text
language sql immutable as $$ select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') $$;

create or replace function public.normalize_cnpj(p text) returns text
language sql immutable as $$ select nullif(upper(regexp_replace(coalesce(p, ''), '[^0-9A-Za-z]', '', 'g')), '') $$;

-- Feriados (para SLA em dias úteis). Cadastre também feriados municipais de SP.
create table public.holidays (
  day  date primary key,
  name text not null
);

-- Soma N dias úteis (seg-sex, fora feriados). Prazo vence às 18h (horário de SP).
create or replace function public.add_business_days(p_start timestamptz, p_days int) returns timestamptz
language plpgsql stable set search_path = public as $$
declare
  d date := (p_start at time zone 'America/Sao_Paulo')::date;
  n int := 0;
begin
  while n < greatest(p_days, 0) loop
    d := d + 1;
    if extract(isodow from d) < 6 and not exists (select 1 from holidays h where h.day = d) then
      n := n + 1;
    end if;
  end loop;
  return (d + time '18:00') at time zone 'America/Sao_Paulo';
end $$;

-- -----------------------------------------------------------------------------
-- CONFIGURAÇÕES DA LOJA (linha única)
-- -----------------------------------------------------------------------------
create table public.settings (
  id                               boolean primary key default true check (id),
  store_name                       text not null default 'Art Bebê',
  whatsapp_number                  text,                 -- só dígitos com DDI: 5511999999999
  instagram_handle                 text,
  wholesale_min_first_order_cents  int  not null default 50000,  -- kit inicial de revenda
  wholesale_min_reorder_cents      int  not null default 50000,  -- recompra (pode ser menor)
  wholesale_auto_approve           boolean not null default false,
  site_handling_business_days      int  not null default 2,      -- prazo de postagem p/ pronta entrega
  unpaid_order_expiry_minutes      int  not null default 60,     -- pedido não pago devolve o estoque
  pickup_enabled                   boolean not null default true, -- retirada na fábrica
  pickup_address                   text,
  updated_at                       timestamptz not null default now()
);
insert into public.settings default values;
create trigger trg_settings_updated before update on public.settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- CLIENTES E EQUIPE
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  customer_type      public.customer_type  not null default 'VAREJO',
  role               public.user_role      not null default 'CLIENTE',
  status             public.account_status not null default 'ATIVO',
  full_name          text not null,
  cpf                text unique check (cpf is null or public.is_valid_cpf(cpf)),
  birth_date         date,
  phone              text check (phone is null or phone ~ '^\d{10,13}$'),
  email              text not null,
  accepts_whatsapp   boolean not null default true,
  accepts_marketing  boolean not null default false,
  baby_due_date      date,     -- data prevista/nascimento do bebê (opcional, p/ campanhas)
  terms_accepted_at  timestamptz,
  privacy_version    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index on public.profiles (customer_type, status);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Dados da empresa (somente contas ATACADO).
create table public.companies (
  id                         uuid primary key default gen_random_uuid(),
  profile_id                 uuid not null unique references public.profiles (id) on delete cascade,
  cnpj                       text not null unique check (public.is_valid_cnpj(cnpj)),
  legal_name                 text not null,      -- razão social
  trade_name                 text,               -- nome fantasia
  state_registration         text,               -- inscrição estadual
  state_registration_exempt  boolean not null default false,
  business_type              text check (business_type in ('LOJA_FISICA', 'LOJA_ONLINE', 'REVENDEDORA', 'MARKETPLACE', 'OUTRO')),
  instagram                  text,
  responsible_name           text not null,
  responsible_cpf            text check (responsible_cpf is null or public.is_valid_cpf(responsible_cpf)),
  approved_at                timestamptz,
  approved_by                uuid references public.profiles (id),
  review_notes               text,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);
create trigger trg_companies_updated before update on public.companies
  for each row execute function public.set_updated_at();

create table public.addresses (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  label           text not null default 'Principal',
  recipient_name  text not null,
  cep             text not null check (cep ~ '^\d{8}$'),
  street          text not null,
  number          text not null,
  complement      text,
  district        text not null,
  city            text not null,
  state           text not null check (state ~ '^[A-Z]{2}$'),
  reference       text,
  is_default      boolean not null default false,
  created_at      timestamptz not null default now()
);
create index on public.addresses (profile_id);
create unique index addresses_one_default on public.addresses (profile_id) where is_default;

-- -----------------------------------------------------------------------------
-- PERMISSÕES (helpers usados nas policies)
-- -----------------------------------------------------------------------------
create or replace function public.has_role(variadic p_roles public.user_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role = any (p_roles) and status <> 'BLOQUEADO'
  )
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role('ADMIN', 'PRODUCAO', 'ATENDIMENTO')
$$;

create or replace function public.is_approved_wholesale() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and customer_type = 'ATACADO' and status = 'ATIVO'
  )
$$;

-- -----------------------------------------------------------------------------
-- CADASTRO: trigger em auth.users cria profile/empresa/endereço a partir do
-- raw_user_meta_data enviado pelo formulário do site (signup_source = 'site').
-- Usuários criados pelo painel do Supabase (equipe) ganham profile mínimo.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m           jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  c           jsonb := coalesce(m -> 'company', '{}'::jsonb);
  a           jsonb := m -> 'address';
  v_type      customer_type;
  v_status    account_status := 'ATIVO';
  v_name      text;
  v_cpf       text;
  v_cnpj      text;
  v_auto      boolean;
begin
  if coalesce(m ->> 'signup_source', '') <> 'site' then
    insert into profiles (id, full_name, email)
    values (new.id, coalesce(nullif(trim(m ->> 'full_name'), ''), split_part(new.email, '@', 1)), new.email);
    return new;
  end if;

  v_type := coalesce(nullif(m ->> 'customer_type', ''), 'VAREJO')::customer_type;
  v_name := nullif(trim(m ->> 'full_name'), '');
  if v_name is null then raise exception 'Nome obrigatório'; end if;
  if coalesce((m ->> 'terms_accepted')::boolean, false) is not true then
    raise exception 'É preciso aceitar os termos de uso e a política de privacidade';
  end if;

  if v_type = 'VAREJO' then
    v_cpf := public.only_digits(m ->> 'cpf');
    if not public.is_valid_cpf(v_cpf) then raise exception 'CPF inválido'; end if;
  else
    v_cnpj := public.normalize_cnpj(c ->> 'cnpj');
    if not public.is_valid_cnpj(v_cnpj) then raise exception 'CNPJ inválido'; end if;
    select wholesale_auto_approve into v_auto from settings;
    v_status := case when v_auto then 'ATIVO' else 'EM_ANALISE' end;
  end if;

  insert into profiles (
    id, customer_type, status, full_name, cpf, birth_date, phone, email,
    accepts_whatsapp, accepts_marketing, baby_due_date, terms_accepted_at, privacy_version
  ) values (
    new.id, v_type, v_status, v_name, v_cpf,
    nullif(m ->> 'birth_date', '')::date,
    public.only_digits(m ->> 'phone'),
    new.email,
    coalesce((m ->> 'accepts_whatsapp')::boolean, true),
    coalesce((m ->> 'accepts_marketing')::boolean, false),
    nullif(m ->> 'baby_due_date', '')::date,
    now(),
    m ->> 'privacy_version'
  );

  if v_type = 'ATACADO' then
    insert into companies (
      profile_id, cnpj, legal_name, trade_name, state_registration, state_registration_exempt,
      business_type, instagram, responsible_name, responsible_cpf, approved_at
    ) values (
      new.id, v_cnpj,
      coalesce(nullif(trim(c ->> 'legal_name'), ''), v_name),
      nullif(trim(c ->> 'trade_name'), ''),
      nullif(trim(c ->> 'state_registration'), ''),
      coalesce((c ->> 'state_registration_exempt')::boolean, false),
      nullif(c ->> 'business_type', ''),
      nullif(trim(c ->> 'instagram'), ''),
      v_name,
      public.only_digits(c ->> 'responsible_cpf'),
      case when v_status = 'ATIVO' then now() end
    );
  end if;

  if a is not null and jsonb_typeof(a) = 'object' then
    insert into addresses (profile_id, label, recipient_name, cep, street, number, complement, district, city, state, reference, is_default)
    values (
      new.id, 'Principal',
      coalesce(nullif(trim(a ->> 'recipient_name'), ''), v_name),
      public.only_digits(a ->> 'cep'),
      trim(a ->> 'street'), trim(a ->> 'number'), nullif(trim(a ->> 'complement'), ''),
      trim(a ->> 'district'), trim(a ->> 'city'), upper(trim(a ->> 'state')),
      nullif(trim(a ->> 'reference'), ''),
      true
    );
  end if;

  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Checagem amigável antes do signUp (o trigger acima também valida).
-- Retorna: 'OK' | 'INVALIDO' | 'JA_CADASTRADO'
create or replace function public.check_document(p_document text) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v text := public.normalize_cnpj(p_document);
begin
  if v is null then return 'INVALIDO'; end if;
  if length(v) = 11 then
    if not public.is_valid_cpf(v) then return 'INVALIDO'; end if;
    return case when exists (select 1 from profiles where cpf = v) then 'JA_CADASTRADO' else 'OK' end;
  elsif length(v) = 14 then
    if not public.is_valid_cnpj(v) then return 'INVALIDO'; end if;
    return case when exists (select 1 from companies where cnpj = v) then 'JA_CADASTRADO' else 'OK' end;
  end if;
  return 'INVALIDO';
end $$;

-- Aprovação de revendedor (painel).
create or replace function public.review_wholesale_account(p_profile_id uuid, p_approve boolean, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN', 'ATENDIMENTO') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update profiles
     set status = case when p_approve then 'ATIVO' else 'BLOQUEADO' end::account_status
   where id = p_profile_id and customer_type = 'ATACADO';
  if not found then raise exception 'Conta de atacado não encontrada'; end if;
  update companies
     set approved_at = case when p_approve then now() end,
         approved_by = auth.uid(),
         review_notes = p_notes
   where profile_id = p_profile_id;
end $$;

-- Define papel da equipe (somente ADMIN). O primeiro ADMIN é definido via SQL (README).
create or replace function public.set_user_role(p_profile_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update profiles set role = p_role where id = p_profile_id;
end $$;

-- -----------------------------------------------------------------------------
-- CATÁLOGO
-- -----------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  parent_id   uuid references public.categories (id),
  sort_order  int  not null default 0,
  active      boolean not null default true
);

create table public.products (
  id                    uuid primary key default gen_random_uuid(),
  category_id           uuid references public.categories (id),
  name                  text not null,
  slug                  text not null unique,
  description           text,
  images                text[] not null default '{}',   -- caminhos no bucket "produtos"
  is_customizable       boolean not null default false,
  -- [{ "key":"nome", "label":"Nome do bebê", "type":"text|select|date", "required":true,
  --    "max_length":14, "options":["Rosa","Azul"] }]
  customization_schema  jsonb not null default '[]'::jsonb check (jsonb_typeof(customization_schema) = 'array'),
  production_days       int  not null default 0 check (production_days >= 0),  -- dias úteis extras
  sold_retail           boolean not null default true,
  sold_wholesale        boolean not null default true,
  featured              boolean not null default false,
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index on public.products (category_id) where active;
create trigger trg_products_updated before update on public.products
  for each row execute function public.set_updated_at();

create table public.product_variants (
  id                      uuid primary key default gen_random_uuid(),
  product_id              uuid not null references public.products (id) on delete cascade,
  sku                     text not null unique,
  name                    text not null,                       -- "Safari / Berço americano"
  attributes              jsonb not null default '{}'::jsonb,  -- {"cor":"Branco","estampa":"Safari","tamanho":"..."}
  retail_price_cents      int  not null check (retail_price_cents >= 0),
  compare_at_price_cents  int  check (compare_at_price_cents is null or compare_at_price_cents >= 0),
  weight_grams            int  not null default 0,
  length_cm               numeric(6,1),
  width_cm                numeric(6,1),
  height_cm               numeric(6,1),
  sort_order              int  not null default 0,
  active                  boolean not null default true,
  created_at              timestamptz not null default now()
);
create index on public.product_variants (product_id);

-- Preço de atacado (separado para o RLS esconder de quem não é revendedor aprovado).
-- min_qty permite faixas por volume: 1 un = R$ 7,00; 12+ un = R$ 6,50...
create table public.wholesale_prices (
  variant_id        uuid not null references public.product_variants (id) on delete cascade,
  min_qty           int  not null default 1 check (min_qty >= 1),
  unit_price_cents  int  not null check (unit_price_cents >= 0),
  primary key (variant_id, min_qty)
);

-- Custo de mão de obra (costura/bordado) por unidade — só equipe vê.
create table public.variant_costs (
  variant_id         uuid primary key references public.product_variants (id) on delete cascade,
  labor_cost_cents   int not null default 0 check (labor_cost_cents >= 0),
  notes              text
);

-- -----------------------------------------------------------------------------
-- ESTOQUE COMPOSTO: itens de estoque + ficha técnica (BOM)
-- Toda variante vendável aponta para itens de estoque. Kit = variante cuja BOM
-- tem várias peças. Uma mesma peça (ex.: lençol branco) pode compor vários kits,
-- e a disponibilidade de cada kit é recalculada a partir do saldo da peça.
-- -----------------------------------------------------------------------------
create table public.inventory_items (
  id               uuid primary key default gen_random_uuid(),
  sku              text unique,
  name             text not null,
  kind             public.inventory_kind not null default 'PECA_BASE',
  unit             text not null default 'un',
  on_hand          numeric(12,3) not null default 0,   -- pode ficar negativo (venda de marketplace)
  min_stock        numeric(12,3) not null default 0,   -- alerta de reposição
  unit_cost_cents  int not null default 0,
  track_stock      boolean not null default true,      -- false = sob encomenda/ilimitado
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create trigger trg_inventory_updated before update on public.inventory_items
  for each row execute function public.set_updated_at();

create table public.bom_lines (
  variant_id         uuid not null references public.product_variants (id) on delete cascade,
  inventory_item_id  uuid not null references public.inventory_items (id) on delete restrict,
  quantity           numeric(12,3) not null check (quantity > 0),
  primary key (variant_id, inventory_item_id)
);
create index on public.bom_lines (inventory_item_id);

-- Disponível = menor floor(saldo / qtd na BOM) entre as peças controladas.
-- NULL = sem controle (sob encomenda).
create or replace function public.variant_available_qty(p_variant_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select min(floor(greatest(i.on_hand, 0) / b.quantity))::int
  from bom_lines b
  join inventory_items i on i.id = b.inventory_item_id
  where b.variant_id = p_variant_id and i.track_stock and i.active
$$;

create or replace function public.get_availability(p_variant_ids uuid[])
returns table (variant_id uuid, available int)
language sql stable security definer set search_path = public as $$
  select v.id, public.variant_available_qty(v.id)
  from product_variants v
  where v.id = any (p_variant_ids)
$$;

-- Custo unitário = insumos/peças/embalagem da BOM + mão de obra.
-- SECURITY INVOKER de propósito: dentro do place_order (definer) enxerga tudo;
-- chamada direta por cliente cai no RLS e não revela custo.
create or replace function public.variant_unit_cost(p_variant_id uuid) returns int
language sql stable security invoker set search_path = public as $$
  select (
    coalesce((select round(sum(b.quantity * i.unit_cost_cents))
              from bom_lines b join inventory_items i on i.id = b.inventory_item_id
              where b.variant_id = p_variant_id), 0)
    + coalesce((select labor_cost_cents from variant_costs where variant_id = p_variant_id), 0)
  )::int
$$;

-- -----------------------------------------------------------------------------
-- PEDIDOS
-- -----------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id                       uuid primary key default gen_random_uuid(),
  number                   text not null unique default ('AB' || nextval('public.order_number_seq')),
  customer_id              uuid references public.profiles (id),
  channel                  public.sales_channel not null default 'SITE',
  pricing_mode             public.customer_type not null default 'VAREJO',
  status                   public.order_status  not null default 'AGUARDANDO_PAGAMENTO',
  external_order_id        text,                              -- id no marketplace
  customer_snapshot        jsonb not null default '{}'::jsonb, -- nome, documento, e-mail, telefone
  shipping_address         jsonb,
  shipping_method          text,                              -- RETIRADA, PAC, SEDEX...
  subtotal_cents           int not null default 0,
  discount_cents           int not null default 0,
  shipping_cents           int not null default 0,            -- cobrado do cliente
  total_cents              int not null default 0,
  coupon_code              text,
  -- custos reais (lucro): preenchidos pelo webhook/integração ou pela equipe
  payment_fee_cents        int not null default 0,
  marketplace_fee_cents    int not null default 0,
  shipping_cost_cents      int not null default 0,            -- frete pago pela loja
  handling_business_days   int not null default 2,
  ship_by                  timestamptz,                       -- prazo limite de postagem (SLA)
  paid_at                  timestamptz,
  shipped_at               timestamptz,
  delivered_at             timestamptz,
  cancelled_at             timestamptz,
  tracking_code            text,
  notes                    text,
  internal_notes           text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (channel, external_order_id)
);
create index on public.orders (customer_id, created_at desc);
create index on public.orders (status, ship_by);
create trigger trg_orders_updated before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id                          uuid primary key default gen_random_uuid(),
  order_id                    uuid not null references public.orders (id) on delete cascade,
  variant_id                  uuid references public.product_variants (id) on delete set null,
  product_name                text not null,
  variant_name                text,
  sku                         text not null,
  quantity                    int  not null check (quantity > 0),
  unit_price_cents            int  not null check (unit_price_cents >= 0),
  total_cents                 int  not null,
  unit_cost_cents             int  not null default 0,   -- snapshot do custo (lucro real)
  requires_production         boolean not null default false,
  customization_required      boolean not null default false,
  customization               jsonb,                     -- {"nome":"Maria Luísa","cor_linha":"Rosa"}
  customization_confirmed_at  timestamptz,               -- cliente confirmou a grafia
  created_at                  timestamptz not null default now()
);
create index on public.order_items (order_id);

create table public.payments (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  provider              text not null default 'mercadopago',
  provider_payment_id   text,
  method                public.payment_method not null,
  status                public.payment_status not null default 'PENDENTE',
  amount_cents          int not null,
  fee_cents             int not null default 0,
  pix_qr_code           text,
  pix_qr_base64         text,
  pix_expires_at        timestamptz,
  checkout_url          text,
  raw                   jsonb,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (provider, provider_payment_id)
);
create index on public.payments (order_id);
create trigger trg_payments_updated before update on public.payments
  for each row execute function public.set_updated_at();

create table public.stock_movements (
  id                 bigint generated always as identity primary key,
  inventory_item_id  uuid not null references public.inventory_items (id),
  delta              numeric(12,3) not null check (delta <> 0),
  reason             public.stock_reason not null,
  order_id           uuid references public.orders (id) on delete set null,
  channel            public.sales_channel,
  note               text,
  created_by         uuid references public.profiles (id) default auth.uid(),
  created_at         timestamptz not null default now()
);
create index on public.stock_movements (inventory_item_id, created_at desc);
create index on public.stock_movements (order_id);

-- Toda movimentação atualiza o saldo (ledger -> saldo).
create or replace function public.apply_stock_movement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update inventory_items set on_hand = on_hand + new.delta where id = new.inventory_item_id;
  return new;
end $$;
create trigger trg_stock_movement_apply after insert on public.stock_movements
  for each row execute function public.apply_stock_movement();

create table public.coupons (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (code = upper(code)),
  description         text,
  discount_type       text not null check (discount_type in ('PERCENTUAL', 'VALOR_FIXO', 'FRETE_GRATIS')),
  discount_value      int  not null default 0,  -- % (0-100) ou centavos
  min_subtotal_cents  int  not null default 0,
  audience            public.customer_type,     -- null = todos
  source_channel      public.sales_channel,     -- de onde vem (ex.: QR na caixa da Shopee)
  max_uses            int,
  uses                int  not null default 0,
  one_per_customer    boolean not null default true,
  starts_at           timestamptz,
  ends_at             timestamptz,
  active              boolean not null default true,
  created_at          timestamptz not null default now()
);

-- Cotações de frete gravadas pela Edge Function (Melhor Envio ou tabela própria).
-- O cliente só escolhe a opção; o preço vem daqui, nunca do navegador.
create table public.shipping_quotes (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid references public.profiles (id) on delete cascade,
  cep         text not null check (cep ~ '^\d{8}$'),
  -- [{ "code":"PAC", "name":"Correios PAC", "price_cents":2490, "carrier_cost_cents":2190, "days":6 }]
  options     jsonb not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '2 hours'
);

-- -----------------------------------------------------------------------------
-- FILA DE PRODUÇÃO / BORDADO / COSTURA
-- -----------------------------------------------------------------------------
create table public.production_tasks (
  id                      uuid primary key default gen_random_uuid(),
  order_id                uuid not null references public.orders (id) on delete cascade,
  order_item_id           uuid not null unique references public.order_items (id) on delete cascade,
  channel                 public.sales_channel not null,
  status                  public.production_status not null,
  title                   text not null,
  quantity                int  not null,
  customization_required  boolean not null default false,
  customization           jsonb,        -- cópia de trabalho (a equipe corrige aqui)
  ship_by                 timestamptz,
  priority                int  not null default 0,   -- "furar a fila" manualmente
  assigned_to             uuid references public.profiles (id),
  checked_by              uuid references public.profiles (id),   -- conferência de grafia
  checked_at              timestamptz,
  notes                   text,
  started_at              timestamptz,
  finished_at             timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index on public.production_tasks (status, ship_by);
create index on public.production_tasks (order_id);

create table public.production_task_events (
  id           bigint generated always as identity primary key,
  task_id      uuid not null references public.production_tasks (id) on delete cascade,
  from_status  public.production_status,
  to_status    public.production_status not null,
  changed_by   uuid references public.profiles (id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index on public.production_task_events (task_id);

-- -----------------------------------------------------------------------------
-- PERSONALIZAÇÃO: validação contra o customization_schema do produto
-- -----------------------------------------------------------------------------
-- Retorna os rótulos dos campos obrigatórios que estão faltando.
create or replace function public.customization_missing(p_schema jsonb, p_data jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(coalesce(f ->> 'label', f ->> 'key')), '{}')
  from jsonb_array_elements(coalesce(p_schema, '[]'::jsonb)) f
  where coalesce((f ->> 'required')::boolean, false)
    and coalesce(trim(p_data ->> (f ->> 'key')), '') = ''
$$;

-- Mantém só as chaves do schema, valida tamanho e opções. Erro em pt-BR.
create or replace function public.clean_customization(p_product_name text, p_schema jsonb, p_data jsonb) returns jsonb
language plpgsql immutable as $$
declare
  f       jsonb;
  k       text;
  v       text;
  out     jsonb := '{}'::jsonb;
  missing text[];
begin
  missing := public.customization_missing(p_schema, p_data);
  if array_length(missing, 1) > 0 then
    raise exception 'Personalização de "%": preencha %', p_product_name, array_to_string(missing, ', ');
  end if;
  for f in select * from jsonb_array_elements(coalesce(p_schema, '[]'::jsonb)) loop
    k := f ->> 'key';
    v := nullif(trim(p_data ->> k), '');
    continue when v is null;
    if f ? 'max_length' and char_length(v) > (f ->> 'max_length')::int then
      raise exception 'Personalização de "%": "%" aceita até % caracteres', p_product_name, coalesce(f ->> 'label', k), f ->> 'max_length';
    end if;
    if f ? 'options' and not (f -> 'options') ? v then
      raise exception 'Personalização de "%": opção inválida para "%"', p_product_name, coalesce(f ->> 'label', k);
    end if;
    out := out || jsonb_build_object(k, v);
  end loop;
  return out;
end $$;

-- -----------------------------------------------------------------------------
-- PREÇO DO CARRINHO (fonte única para o site e para o place_order)
-- Regra do atacado: conta ATACADO aprovada + subtotal a preço de atacado >= mínimo
-- => todas as linhas a preço de atacado. Abaixo disso, preço de varejo e a barra
-- de progresso mostra quanto falta.
-- p_items: [{ "variant_id": "...", "quantity": 2, "customization": {...}, "customization_confirmed": true }]
-- -----------------------------------------------------------------------------
create or replace function public.price_cart_for(p_uid uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_profile        profiles;
  v_settings       settings;
  v_can_wholesale  boolean := false;
  v_min            int;
  v_base           jsonb;
  v_ws_sub         bigint;
  v_rt_sub         bigint;
  v_mode           customer_type;
  v_lines          jsonb;
  v_subtotal       bigint;
begin
  select * into v_settings from settings;
  if p_uid is not null then
    select * into v_profile from profiles where id = p_uid;
    v_can_wholesale := coalesce(v_profile.customer_type = 'ATACADO' and v_profile.status = 'ATIVO', false);
  end if;

  v_min := case
    when exists (select 1 from orders o
                 where o.customer_id = p_uid and o.pricing_mode = 'ATACADO'
                   and o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO'))
      then v_settings.wholesale_min_reorder_cents
    else v_settings.wholesale_min_first_order_cents
  end;

  with items as (
    select e.idx::int as idx,
           (e.value ->> 'variant_id')::uuid as variant_id,
           coalesce((e.value ->> 'quantity')::int, 0) as quantity
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(value, idx)
  ), totals as (
    select variant_id, sum(quantity) as total_qty from items group by variant_id
  ), base as (
    select i.idx, i.variant_id, i.quantity,
           v.retail_price_cents as retail_cents,
           case when p.sold_wholesale then
             (select w.unit_price_cents from wholesale_prices w
               where w.variant_id = i.variant_id and w.min_qty <= t.total_qty
               order by w.min_qty desc limit 1)
           end as ws_cents,
           p.name as product_name, v.name as variant_name, v.sku,
           (coalesce(v.active and p.active, false) and i.quantity > 0) as available,
           coalesce(p.sold_retail, false) as sold_retail
    from items i
    join totals t using (variant_id)
    left join product_variants v on v.id = i.variant_id
    left join products p on p.id = v.product_id
  )
  select coalesce(jsonb_agg(to_jsonb(base) order by idx), '[]'::jsonb),
         coalesce(sum(coalesce(ws_cents, retail_cents, 0)::bigint * quantity) filter (where available), 0),
         coalesce(sum(coalesce(retail_cents, 0)::bigint * quantity) filter (where available), 0)
    into v_base, v_ws_sub, v_rt_sub
  from base;

  v_mode := case when v_can_wholesale and v_ws_sub >= v_min then 'ATACADO' else 'VAREJO' end;

  select coalesce(jsonb_agg(
           (l - 'ws_cents' - 'retail_cents') || jsonb_build_object(
             'unit_price_cents', case when v_mode = 'ATACADO'
                                      then coalesce((l ->> 'ws_cents')::int, (l ->> 'retail_cents')::int)
                                      else (l ->> 'retail_cents')::int end,
             'retail_unit_price_cents', (l ->> 'retail_cents')::int,
             'wholesale_unit_price_cents', case when v_can_wholesale then (l ->> 'ws_cents')::int end
           ) order by (l ->> 'idx')::int), '[]'::jsonb)
    into v_lines
  from jsonb_array_elements(v_base) l;

  select coalesce(sum((l ->> 'unit_price_cents')::bigint * (l ->> 'quantity')::int)
                  filter (where (l ->> 'available')::boolean), 0)
    into v_subtotal
  from jsonb_array_elements(v_lines) l;

  return jsonb_build_object(
    'mode', v_mode,
    'can_wholesale', v_can_wholesale,
    'wholesale_min_cents', case when v_can_wholesale then v_min end,
    'wholesale_subtotal_cents', case when v_can_wholesale then v_ws_sub end,
    'wholesale_missing_cents', case when v_can_wholesale then greatest(v_min - v_ws_sub, 0) end,
    'retail_subtotal_cents', v_rt_sub,
    'subtotal_cents', v_subtotal,
    'lines', v_lines
  );
end $$;

-- Versão pública para o carrinho/barra de progresso (usa o usuário logado).
create or replace function public.quote_cart(p_items jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.price_cart_for(auth.uid(), p_items)
$$;

-- -----------------------------------------------------------------------------
-- CUPOM
-- -----------------------------------------------------------------------------
create or replace function public.evaluate_coupon(
  p_code text, p_uid uuid, p_mode public.customer_type, p_subtotal_cents int, p_shipping_cents int
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c coupons;
  v_discount int := 0;
begin
  if nullif(trim(p_code), '') is null then
    return jsonb_build_object('valid', false, 'message', 'Informe o cupom');
  end if;
  select * into c from coupons where code = upper(trim(p_code)) and active;
  if not found then return jsonb_build_object('valid', false, 'message', 'Cupom não encontrado'); end if;
  if c.starts_at is not null and now() < c.starts_at then return jsonb_build_object('valid', false, 'message', 'Cupom ainda não está valendo'); end if;
  if c.ends_at is not null and now() > c.ends_at then return jsonb_build_object('valid', false, 'message', 'Cupom expirado'); end if;
  if c.audience is not null and c.audience <> p_mode then
    return jsonb_build_object('valid', false, 'message',
      case when c.audience = 'ATACADO' then 'Cupom exclusivo para pedidos de atacado' else 'Cupom exclusivo para compras no varejo' end);
  end if;
  if p_subtotal_cents < c.min_subtotal_cents then
    return jsonb_build_object('valid', false, 'message', 'Valor mínimo para este cupom: ' || public.fmt_brl(c.min_subtotal_cents));
  end if;
  if c.max_uses is not null and c.uses >= c.max_uses then return jsonb_build_object('valid', false, 'message', 'Cupom esgotado'); end if;
  if c.one_per_customer and p_uid is not null and exists (
       select 1 from orders o where o.customer_id = p_uid and o.coupon_code = c.code and o.status <> 'CANCELADO') then
    return jsonb_build_object('valid', false, 'message', 'Você já usou este cupom');
  end if;

  v_discount := case c.discount_type
    when 'PERCENTUAL' then round(p_subtotal_cents * least(c.discount_value, 100) / 100.0)::int
    when 'VALOR_FIXO' then least(c.discount_value, p_subtotal_cents)
    when 'FRETE_GRATIS' then coalesce(p_shipping_cents, 0)
  end;
  return jsonb_build_object('valid', true, 'code', c.code, 'type', c.discount_type,
                            'discount_cents', v_discount, 'message', coalesce(c.description, 'Cupom aplicado'));
end $$;

create or replace function public.validate_coupon(p_code text, p_mode public.customer_type, p_subtotal_cents int, p_shipping_cents int default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.evaluate_coupon(p_code, auth.uid(), p_mode, p_subtotal_cents, p_shipping_cents)
$$;

-- -----------------------------------------------------------------------------
-- ESTOQUE DO PEDIDO
-- -----------------------------------------------------------------------------
-- Baixa as peças da BOM de todos os itens do pedido. Trava as linhas em ordem
-- (evita deadlock) e, se p_allow_negative = false, recusa quando falta peça.
create or replace function public.deduct_order_stock(p_order_id uuid, p_reason public.stock_reason, p_allow_negative boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  r          record;
  v_channel  sales_channel;
begin
  select channel into v_channel from orders where id = p_order_id;
  for r in
    select b.inventory_item_id,
           sum(oi.quantity * b.quantity) as qty,
           string_agg(distinct oi.product_name, ', ') as products
    from order_items oi
    join bom_lines b on b.variant_id = oi.variant_id
    join inventory_items i on i.id = b.inventory_item_id and i.track_stock
    where oi.order_id = p_order_id
    group by b.inventory_item_id
    order by b.inventory_item_id
  loop
    if p_allow_negative then
      perform 1 from inventory_items where id = r.inventory_item_id for update;
    else
      perform 1 from inventory_items where id = r.inventory_item_id and on_hand >= r.qty for update;
      if not found then
        raise exception 'Estoque insuficiente para: %', r.products using errcode = 'P0001';
      end if;
    end if;
    insert into stock_movements (inventory_item_id, delta, reason, order_id, channel)
    values (r.inventory_item_id, -r.qty, p_reason, p_order_id, v_channel);
  end loop;
end $$;

-- Devolve exatamente o que o pedido movimentou (independe de mudanças na BOM).
create or replace function public.restore_order_stock(p_order_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into stock_movements (inventory_item_id, delta, reason, order_id, channel, note)
  select m.inventory_item_id, -sum(m.delta), 'CANCELAMENTO', p_order_id, max(m.channel::text)::sales_channel, 'Estorno automático'
  from stock_movements m
  where m.order_id = p_order_id
  group by m.inventory_item_id
  having sum(m.delta) <> 0;
end $$;

-- -----------------------------------------------------------------------------
-- FECHAR PEDIDO (site / atacado) — chamado pelo navegador, logado.
-- Preço, estoque, cupom e frete são calculados aqui; o navegador só manda ids.
-- -----------------------------------------------------------------------------
create or replace function public.place_order(
  p_items              jsonb,
  p_address_id         uuid default null,     -- null = retirada na fábrica
  p_shipping_quote_id  uuid default null,
  p_shipping_option    text default null,
  p_coupon_code        text default null,
  p_notes              text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid          uuid := auth.uid();
  v_profile      profiles;
  v_company      companies;
  v_settings     settings;
  v_cart         jsonb;
  v_mode         customer_type;
  v_line         jsonb;
  v_item         jsonb;
  v_product      products;
  v_custom       jsonb;
  v_confirmed    boolean;
  v_order_id     uuid;
  v_number       text;
  v_address      addresses;
  v_quote        shipping_quotes;
  v_opt          jsonb;
  v_ship_cents   int := 0;
  v_ship_cost    int := 0;
  v_ship_method  text := 'RETIRADA';
  v_subtotal     int;
  v_discount     int := 0;
  v_coupon       jsonb;
  v_handling     int;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta para finalizar o pedido' using errcode = '28000';
  end if;
  select * into v_profile from profiles where id = v_uid;
  if v_profile.status = 'BLOQUEADO' then
    raise exception 'Conta bloqueada. Fale com a loja pelo WhatsApp.' using errcode = '42501';
  end if;
  select * into v_company from companies where profile_id = v_uid;
  select * into v_settings from settings;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Carrinho vazio';
  end if;

  v_cart := public.price_cart_for(v_uid, p_items);
  v_mode := (v_cart ->> 'mode')::customer_type;

  for v_line in select * from jsonb_array_elements(v_cart -> 'lines') loop
    if not (v_line ->> 'available')::boolean then
      raise exception 'Produto indisponível ou quantidade inválida: %', coalesce(v_line ->> 'product_name', 'item removido');
    end if;
    if v_mode = 'VAREJO' and not (v_line ->> 'sold_retail')::boolean then
      raise exception '"%" é vendido somente no atacado (pedido mínimo de %)', v_line ->> 'product_name',
        public.fmt_brl(coalesce((v_cart ->> 'wholesale_min_cents')::int, v_settings.wholesale_min_first_order_cents));
    end if;
  end loop;

  -- Endereço e frete
  if p_address_id is not null then
    select * into v_address from addresses where id = p_address_id and profile_id = v_uid;
    if not found then raise exception 'Endereço não encontrado'; end if;
  end if;

  if p_shipping_quote_id is not null then
    if v_address.id is null then raise exception 'Escolha o endereço de entrega'; end if;
    select * into v_quote from shipping_quotes
     where id = p_shipping_quote_id and (profile_id = v_uid or profile_id is null) and expires_at > now();
    if not found then raise exception 'Cotação de frete expirada. Calcule o frete novamente.'; end if;
    if v_quote.cep <> v_address.cep then raise exception 'O CEP do frete não confere com o endereço'; end if;
    select o into v_opt from jsonb_array_elements(v_quote.options) o where o ->> 'code' = p_shipping_option;
    if v_opt is null then raise exception 'Opção de frete inválida'; end if;
    v_ship_cents  := (v_opt ->> 'price_cents')::int;
    v_ship_cost   := coalesce((v_opt ->> 'carrier_cost_cents')::int, v_ship_cents);
    v_ship_method := coalesce(v_opt ->> 'name', p_shipping_option);
  elsif not v_settings.pickup_enabled then
    raise exception 'Escolha uma opção de frete';
  end if;

  insert into orders (
    customer_id, channel, pricing_mode, customer_snapshot, shipping_address, shipping_method,
    shipping_cents, shipping_cost_cents, notes
  ) values (
    v_uid,
    case when v_mode = 'ATACADO' then 'ATACADO' else 'SITE' end::sales_channel,
    v_mode,
    jsonb_build_object(
      'name', coalesce(v_company.legal_name, v_profile.full_name),
      'contact_name', v_profile.full_name,
      'document', coalesce(v_company.cnpj, v_profile.cpf),
      'email', v_profile.email,
      'phone', v_profile.phone
    ),
    case when v_address.id is not null then to_jsonb(v_address) - 'profile_id' - 'created_at' end,
    v_ship_method, v_ship_cents, v_ship_cost, nullif(trim(p_notes), '')
  ) returning id, number into v_order_id, v_number;

  -- Itens (com personalização validada)
  for v_line in select * from jsonb_array_elements(v_cart -> 'lines') loop
    v_item := p_items -> ((v_line ->> 'idx')::int - 1);
    select p.* into v_product
      from products p join product_variants v on v.product_id = p.id
     where v.id = (v_line ->> 'variant_id')::uuid;

    v_custom := null;
    v_confirmed := false;
    if v_product.is_customizable then
      v_custom := public.clean_customization(v_product.name, v_product.customization_schema, coalesce(v_item -> 'customization', '{}'::jsonb));
      v_confirmed := coalesce((v_item ->> 'customization_confirmed')::boolean, false);
      if not v_confirmed then
        raise exception 'Confirme a grafia do bordado de "%" antes de finalizar', v_product.name;
      end if;
    end if;

    insert into order_items (
      order_id, variant_id, product_name, variant_name, sku, quantity,
      unit_price_cents, total_cents, unit_cost_cents,
      requires_production, customization_required, customization, customization_confirmed_at
    ) values (
      v_order_id, (v_line ->> 'variant_id')::uuid, v_line ->> 'product_name', v_line ->> 'variant_name', v_line ->> 'sku',
      (v_line ->> 'quantity')::int,
      (v_line ->> 'unit_price_cents')::int,
      (v_line ->> 'unit_price_cents')::int * (v_line ->> 'quantity')::int,
      public.variant_unit_cost((v_line ->> 'variant_id')::uuid),
      v_product.is_customizable or v_product.production_days > 0,
      v_product.is_customizable,
      v_custom,
      case when v_confirmed then now() end
    );
  end loop;

  -- Estoque (falha aqui desfaz tudo)
  perform public.deduct_order_stock(v_order_id, 'VENDA', false);

  -- Totais, cupom e prazo
  select coalesce(sum(total_cents), 0) into v_subtotal from order_items where order_id = v_order_id;

  if nullif(trim(p_coupon_code), '') is not null then
    v_coupon := public.evaluate_coupon(p_coupon_code, v_uid, v_mode, v_subtotal, v_ship_cents);
    if not (v_coupon ->> 'valid')::boolean then raise exception '%', v_coupon ->> 'message'; end if;
    v_discount := (v_coupon ->> 'discount_cents')::int;
    update coupons set uses = uses + 1 where code = v_coupon ->> 'code';
  end if;

  select v_settings.site_handling_business_days + coalesce(max(p.production_days), 0)
    into v_handling
  from order_items oi
  join product_variants v on v.id = oi.variant_id
  join products p on p.id = v.product_id
  where oi.order_id = v_order_id;

  update orders set
    subtotal_cents = v_subtotal,
    discount_cents = v_discount,
    coupon_code = v_coupon ->> 'code',
    total_cents = greatest(v_subtotal - v_discount + v_ship_cents, 0),
    handling_business_days = v_handling
  where id = v_order_id;

  return jsonb_build_object(
    'order_id', v_order_id,
    'number', v_number,
    'pricing_mode', v_mode,
    'total_cents', greatest(v_subtotal - v_discount + v_ship_cents, 0)
  );
end $$;

-- -----------------------------------------------------------------------------
-- PAGAMENTO CONFIRMADO (chamado SOMENTE pela Edge Function do webhook)
-- Idempotente: o gateway pode mandar o mesmo aviso várias vezes.
-- -----------------------------------------------------------------------------
create or replace function public.create_production_tasks(p_order_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  insert into production_tasks (
    order_id, order_item_id, channel, status, title, quantity,
    customization_required, customization, ship_by
  )
  select o.id, oi.id, o.channel,
         case
           when oi.customization_required
                and (oi.customization_confirmed_at is null
                     or array_length(public.customization_missing(p.customization_schema, oi.customization), 1) > 0)
             then 'AGUARDANDO_DADOS'
           when oi.customization_required then 'NA_FILA_BORDADO'
           else 'COSTURA_ACABAMENTO'
         end::production_status,
         oi.quantity || 'x ' || oi.product_name || coalesce(' — ' || oi.variant_name, ''),
         oi.quantity,
         oi.customization_required,
         oi.customization,
         o.ship_by
  from orders o
  join order_items oi on oi.order_id = o.id
  left join product_variants v on v.id = oi.variant_id
  left join products p on p.id = v.product_id
  where o.id = p_order_id and oi.requires_production
  on conflict (order_item_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.confirm_order_payment(
  p_order_id             uuid,
  p_provider             text,
  p_provider_payment_id  text,
  p_method               public.payment_method,
  p_amount_cents         int,
  p_fee_cents            int default 0,
  p_raw                  jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o orders;
  v_reopened boolean := false;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado'; end if;

  insert into payments (order_id, provider, provider_payment_id, method, status, amount_cents, fee_cents, raw)
  values (p_order_id, p_provider, p_provider_payment_id, p_method, 'APROVADO', p_amount_cents, coalesce(p_fee_cents, 0), p_raw)
  on conflict (provider, provider_payment_id) do update
    set status = 'APROVADO', fee_cents = excluded.fee_cents, raw = coalesce(excluded.raw, payments.raw);

  if o.status not in ('AGUARDANDO_PAGAMENTO', 'CANCELADO') then
    return jsonb_build_object('order_id', o.id, 'status', o.status, 'already_paid', true);
  end if;

  if o.status = 'CANCELADO' then
    -- Pagamento caiu depois da expiração: reabre e baixa estoque mesmo que negativo.
    perform set_config('artbebe.reopening', 'on', true);
    v_reopened := true;
  end if;

  update orders set
    status = 'PAGO',
    paid_at = now(),
    cancelled_at = null,
    payment_fee_cents = payment_fee_cents + coalesce(p_fee_cents, 0),
    ship_by = public.add_business_days(now(), handling_business_days),
    internal_notes = case when v_reopened
                          then concat_ws(E'\n', internal_notes, 'Pagamento recebido após expiração — conferir estoque.')
                          else internal_notes end
  where id = p_order_id;

  if v_reopened then
    perform public.deduct_order_stock(p_order_id, 'VENDA', true);
  end if;

  perform public.create_production_tasks(p_order_id);

  return jsonb_build_object('order_id', o.id, 'status', 'PAGO', 'reopened', v_reopened);
end $$;

-- Cancela pedidos não pagos após o prazo (agendar com pg_cron a cada 10 min).
create or replace function public.expire_unpaid_orders() returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  update orders o set status = 'CANCELADO', internal_notes = concat_ws(E'\n', internal_notes, 'Expirado sem pagamento')
   where o.status = 'AGUARDANDO_PAGAMENTO'
     and o.channel in ('SITE', 'ATACADO')
     and o.created_at < now() - make_interval(mins => (select unpaid_order_expiry_minutes from settings))
     and not exists (select 1 from payments p where p.order_id = o.id and p.method = 'BOLETO' and p.status = 'PENDENTE');
  get diagnostics n = row_count;
  return n;
end $$;

-- Envio (painel): marca pedido e tarefas como ENVIADO.
create or replace function public.mark_order_shipped(p_order_id uuid, p_tracking_code text, p_shipping_cost_cents int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN', 'PRODUCAO', 'ATENDIMENTO') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update orders set
    status = 'ENVIADO',
    shipped_at = now(),
    tracking_code = nullif(trim(p_tracking_code), ''),
    shipping_cost_cents = coalesce(p_shipping_cost_cents, shipping_cost_cents)
  where id = p_order_id and status in ('PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO');
  if not found then raise exception 'Pedido não está pronto para envio'; end if;
  update production_tasks set status = 'ENVIADO'
   where order_id = p_order_id and status not in ('ENVIADO', 'CANCELADO');
end $$;

-- -----------------------------------------------------------------------------
-- TRIGGERS DE PEDIDO E PRODUÇÃO
-- -----------------------------------------------------------------------------
create or replace function public.orders_before_update() returns trigger
language plpgsql as $$
begin
  if old.status = 'CANCELADO' and new.status <> 'CANCELADO'
     and coalesce(current_setting('artbebe.reopening', true), '') <> 'on' then
    raise exception 'Pedido cancelado não pode ser reaberto pelo painel';
  end if;
  if new.status = 'CANCELADO' and old.status <> 'CANCELADO' then
    new.cancelled_at := now();
  end if;
  if new.status = 'ENTREGUE' and new.delivered_at is null then
    new.delivered_at := now();
  end if;
  return new;
end $$;
create trigger trg_orders_before_update before update on public.orders
  for each row execute function public.orders_before_update();

-- Cancelar (por qualquer caminho) devolve o estoque e cancela as tarefas.
create or replace function public.orders_after_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.restore_order_stock(new.id);
  update production_tasks set status = 'CANCELADO'
   where order_id = new.id and status not in ('ENVIADO', 'CANCELADO');
  return null;
end $$;
create trigger trg_orders_after_cancel after update of status on public.orders
  for each row when (new.status = 'CANCELADO' and old.status is distinct from 'CANCELADO')
  execute function public.orders_after_cancel();

create or replace function public.production_tasks_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- Não libera para o bordado sem os dados completos e conferidos.
    if old.status = 'AGUARDANDO_DADOS' and new.status in ('NA_FILA_BORDADO', 'COSTURA_ACABAMENTO', 'PRONTO_ENVIO')
       and new.customization_required then
      if array_length(public.customization_missing(
           (select p.customization_schema from order_items oi
              join product_variants v on v.id = oi.variant_id
              join products p on p.id = v.product_id
             where oi.id = new.order_item_id), new.customization), 1) > 0 then
        raise exception 'Preencha os dados do bordado antes de liberar a tarefa';
      end if;
      new.checked_by := coalesce(new.checked_by, auth.uid());
      new.checked_at := coalesce(new.checked_at, now());
    end if;
    if new.status in ('COSTURA_ACABAMENTO', 'PRONTO_ENVIO') and new.started_at is null then
      new.started_at := now();
    end if;
    if new.status = 'PRONTO_ENVIO' then
      new.finished_at := now();
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_production_tasks_before before insert or update on public.production_tasks
  for each row execute function public.production_tasks_before();

create or replace function public.production_tasks_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into production_task_events (task_id, from_status, to_status)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status);

    update orders o set status = case
        when not exists (select 1 from production_tasks t
                          where t.order_id = o.id and t.status not in ('PRONTO_ENVIO', 'ENVIADO', 'CANCELADO'))
          then 'PRONTO_ENVIO'
        else 'EM_PRODUCAO'
      end::order_status
    where o.id = new.order_id and o.status in ('PAGO', 'EM_PRODUCAO', 'PRONTO_ENVIO');
  end if;
  return null;
end $$;
create trigger trg_production_tasks_after after insert or update on public.production_tasks
  for each row execute function public.production_tasks_after();

-- -----------------------------------------------------------------------------
-- VIEWS DO PAINEL (security_invoker: respeitam o RLS de quem consulta)
-- -----------------------------------------------------------------------------
create view public.v_production_queue with (security_invoker = true) as
select t.*,
       o.number as order_number,
       o.customer_snapshot ->> 'name' as customer_name,
       o.customer_snapshot ->> 'phone' as customer_phone,
       case
         when t.status in ('ENVIADO', 'CANCELADO') then 'OK'
         when t.ship_by is null then 'SEM_PRAZO'
         when now() > t.ship_by then 'ATRASADO'
         when t.ship_by - now() < interval '24 hours' then 'URGENTE'
         when t.ship_by - now() < interval '48 hours' then 'ATENCAO'
         else 'NO_PRAZO'
       end as urgency
from public.production_tasks t
join public.orders o on o.id = t.order_id;

create view public.v_variant_stock with (security_invoker = true) as
select v.id as variant_id, v.sku, p.name as product_name, v.name as variant_name,
       public.variant_available_qty(v.id) as available,
       public.variant_unit_cost(v.id) as unit_cost_cents,
       v.retail_price_cents
from public.product_variants v
join public.products p on p.id = v.product_id;

create view public.v_inventory_alerts with (security_invoker = true) as
select i.*, (i.on_hand <= 0) as out_of_stock
from public.inventory_items i
where i.active and i.track_stock and i.on_hand <= i.min_stock;

-- -----------------------------------------------------------------------------
-- STORAGE: fotos de produto (bucket público, upload só pela equipe)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values ('produtos', 'produtos', true)
    on conflict (id) do nothing;
    execute $p$ create policy "produtos: equipe envia" on storage.objects for insert to authenticated
                with check (bucket_id = 'produtos' and public.has_role('ADMIN')) $p$;
    execute $p$ create policy "produtos: equipe altera" on storage.objects for update to authenticated
                using (bucket_id = 'produtos' and public.has_role('ADMIN')) $p$;
    execute $p$ create policy "produtos: equipe apaga" on storage.objects for delete to authenticated
                using (bucket_id = 'produtos' and public.has_role('ADMIN')) $p$;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.settings               enable row level security;
alter table public.holidays               enable row level security;
alter table public.profiles               enable row level security;
alter table public.companies              enable row level security;
alter table public.addresses              enable row level security;
alter table public.categories             enable row level security;
alter table public.products               enable row level security;
alter table public.product_variants       enable row level security;
alter table public.wholesale_prices       enable row level security;
alter table public.variant_costs          enable row level security;
alter table public.inventory_items        enable row level security;
alter table public.bom_lines              enable row level security;
alter table public.stock_movements        enable row level security;
alter table public.orders                 enable row level security;
alter table public.order_items            enable row level security;
alter table public.payments               enable row level security;
alter table public.coupons                enable row level security;
alter table public.shipping_quotes        enable row level security;
alter table public.production_tasks       enable row level security;
alter table public.production_task_events enable row level security;

-- Configurações e feriados: leitura pública, escrita ADMIN
create policy settings_read  on public.settings for select using (true);
create policy settings_write on public.settings for update to authenticated using (public.has_role('ADMIN'));
create policy holidays_read  on public.holidays for select using (true);
create policy holidays_write on public.holidays for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));

-- Perfis: cada um vê/edita o seu (colunas limitadas por GRANT abaixo); equipe vê todos
create policy profiles_read   on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy companies_read   on public.companies for select to authenticated using (profile_id = auth.uid() or public.is_staff());
create policy companies_update on public.companies for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create policy addresses_own on public.addresses for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy addresses_staff_read on public.addresses for select to authenticated using (public.is_staff());

-- Catálogo: público vê o que está ativo; ADMIN gerencia tudo
create policy categories_read  on public.categories for select using (active or public.is_staff());
create policy categories_write on public.categories for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy products_read    on public.products for select using (active or public.is_staff());
create policy products_write   on public.products for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy variants_read    on public.product_variants for select using (active or public.is_staff());
create policy variants_write   on public.product_variants for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));

-- Preço de atacado: só revendedor aprovado e equipe
create policy wholesale_read  on public.wholesale_prices for select to authenticated using (public.is_approved_wholesale() or public.is_staff());
create policy wholesale_write on public.wholesale_prices for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));

-- Custos e estoque: só equipe (PRODUCAO pode lançar movimentações)
create policy costs_staff     on public.variant_costs for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy inventory_read  on public.inventory_items for select to authenticated using (public.is_staff());
create policy inventory_write on public.inventory_items for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy bom_read        on public.bom_lines for select to authenticated using (public.is_staff());
create policy bom_write       on public.bom_lines for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy movements_read  on public.stock_movements for select to authenticated using (public.is_staff());
create policy movements_insert on public.stock_movements for insert to authenticated
  with check (public.has_role('ADMIN', 'PRODUCAO') and order_id is null and reason in ('PRODUCAO', 'COMPRA', 'AJUSTE'));

-- Pedidos: cliente vê os seus; equipe vê e atualiza (status via triggers/RPCs)
create policy orders_read   on public.orders for select to authenticated using (customer_id = auth.uid() or public.is_staff());
create policy orders_update on public.orders for update to authenticated using (public.has_role('ADMIN', 'ATENDIMENTO')) with check (public.has_role('ADMIN', 'ATENDIMENTO'));
create policy order_items_read on public.order_items for select to authenticated
  using (public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy order_items_staff_update on public.order_items for update to authenticated
  using (public.has_role('ADMIN', 'ATENDIMENTO')) with check (public.has_role('ADMIN', 'ATENDIMENTO'));
create policy payments_read on public.payments for select to authenticated
  using (public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));

create policy coupons_staff on public.coupons for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create policy shipping_quotes_own on public.shipping_quotes for select to authenticated using (profile_id = auth.uid());

-- Produção: equipe
create policy tasks_read   on public.production_tasks for select to authenticated using (public.is_staff());
create policy tasks_update on public.production_tasks for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy task_events_read on public.production_task_events for select to authenticated using (public.is_staff());

-- -----------------------------------------------------------------------------
-- GRANTS (o Supabase dá ALL para anon/authenticated por padrão; aqui restringimos)
-- -----------------------------------------------------------------------------
revoke update on public.profiles from anon, authenticated;
grant  update (full_name, phone, birth_date, accepts_whatsapp, accepts_marketing, baby_due_date) on public.profiles to authenticated;
revoke update on public.companies from anon, authenticated;
grant  update (trade_name, state_registration, state_registration_exempt, business_type, instagram) on public.companies to authenticated;
revoke insert, delete on public.profiles, public.companies from anon, authenticated;
revoke insert, update, delete on public.orders, public.order_items, public.payments, public.shipping_quotes, public.production_task_events from anon;
revoke insert, delete on public.orders, public.order_items, public.payments, public.shipping_quotes, public.production_task_events from authenticated;
revoke update on public.payments, public.shipping_quotes, public.production_task_events from authenticated;

-- Funções internas: só service_role (Edge Functions) ou outras funções
revoke execute on function public.price_cart_for(uuid, jsonb)                                from public, anon, authenticated;
revoke execute on function public.evaluate_coupon(text, uuid, public.customer_type, int, int) from public, anon, authenticated;
revoke execute on function public.deduct_order_stock(uuid, public.stock_reason, boolean)     from public, anon, authenticated;
revoke execute on function public.restore_order_stock(uuid)                                  from public, anon, authenticated;
revoke execute on function public.create_production_tasks(uuid)                              from public, anon, authenticated;
revoke execute on function public.confirm_order_payment(uuid, text, text, public.payment_method, int, int, jsonb) from public, anon, authenticated;
revoke execute on function public.expire_unpaid_orders()                                     from public, anon, authenticated;
revoke execute on function public.handle_new_user()                                          from public, anon, authenticated;
grant  execute on function public.price_cart_for(uuid, jsonb), public.confirm_order_payment(uuid, text, text, public.payment_method, int, int, jsonb),
                           public.expire_unpaid_orders(), public.create_production_tasks(uuid) to service_role;
revoke execute on function public.place_order(jsonb, uuid, uuid, text, text, text) from public, anon;
grant  execute on function public.place_order(jsonb, uuid, uuid, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- AGENDAMENTO (pg_cron) — habilite a extensão em Database > Extensions
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expirar-pedidos-nao-pagos', '*/10 * * * *', 'select public.expire_unpaid_orders()');
  end if;
exception when others then
  raise notice 'pg_cron não agendado: %', sqlerrm;
end $$;

-- =============================================================================
-- ESTOQUE PROFISSIONAL
-- Códigos de barras (EAN-13 interno, prefixo 20 = uso interno; GS1 depois), fornecedores,
-- documentos de entrada / saída / inventário com custo médio, NF de compra e leitura por código.
-- =============================================================================

-- 1. CÓDIGOS ------------------------------------------------------------------
create or replace function public.ean13_with_check(p12 text) returns text
language sql immutable set search_path = public as $$
  select p12 || ((10 - (sum(
    substr(p12, i, 1)::int * case when i % 2 = 0 then 3 else 1 end
  ) % 10)) % 10)::text
  from generate_series(1, 12) i
$$;

create sequence if not exists public.internal_barcode_seq start 1;
create or replace function public.next_internal_barcode() returns text
language sql volatile security definer set search_path = public as $$
  select public.ean13_with_check('20' || lpad(nextval('internal_barcode_seq')::text, 10, '0'))
$$;

alter table public.product_variants add column if not exists barcode text;
alter table public.product_variants add column if not exists barcode_kind text not null default 'INTERNO'
  check (barcode_kind in ('INTERNO', 'GS1'));
create unique index if not exists product_variants_barcode_key on public.product_variants (barcode) where barcode is not null;

update public.product_variants set barcode = public.next_internal_barcode() where barcode is null;

create or replace function public.variant_fill_barcode() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.barcode is null or trim(new.barcode) = '' then new.barcode := public.next_internal_barcode(); new.barcode_kind := 'INTERNO'; end if;
  if new.barcode_kind = 'GS1' and new.barcode !~ '^\d{8}$|^\d{12,14}$' then
    raise exception 'EAN inválido: use só números (8, 12, 13 ou 14 dígitos)';
  end if;
  return new;
end $$;
drop trigger if exists trg_variant_barcode on public.product_variants;
create trigger trg_variant_barcode before insert or update of barcode, barcode_kind on public.product_variants
  for each row execute function public.variant_fill_barcode();

-- Itens de estoque: vínculo com a variação (produto acabado), código próprio (matérias-primas), local
alter table public.inventory_items add column if not exists variant_id uuid references public.product_variants (id) on delete set null;
alter table public.inventory_items add column if not exists barcode text;
alter table public.inventory_items add column if not exists location text;
create unique index if not exists inventory_items_variant_key on public.inventory_items (variant_id) where variant_id is not null;
create unique index if not exists inventory_items_barcode_key on public.inventory_items (barcode) where barcode is not null;

-- Liga cada peça pronta à variação quando a ficha é 1 para 1 (caso do catálogo importado)
with one_to_one as (
  select b.inventory_item_id, min(b.variant_id::text)::uuid as variant_id
  from bom_lines b join inventory_items i on i.id = b.inventory_item_id
  where i.kind = 'PECA_BASE' and b.quantity = 1
  group by b.inventory_item_id having count(*) = 1
), unique_variant as (
  select o.* from one_to_one o
  where (select count(*) from bom_lines b2 join inventory_items i2 on i2.id = b2.inventory_item_id
         where b2.variant_id = o.variant_id and i2.kind = 'PECA_BASE') = 1
)
update public.inventory_items i set variant_id = u.variant_id
from unique_variant u where u.inventory_item_id = i.id and i.variant_id is null;

update public.inventory_items set barcode = public.next_internal_barcode() where barcode is null and variant_id is null;

create or replace function public.inventory_fill_barcode() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.variant_id is null and (new.barcode is null or trim(new.barcode) = '') then new.barcode := public.next_internal_barcode(); end if;
  return new;
end $$;
drop trigger if exists trg_inventory_barcode on public.inventory_items;
create trigger trg_inventory_barcode before insert on public.inventory_items
  for each row execute function public.inventory_fill_barcode();

-- Garante um item de estoque para a variação (cria "peça pronta" sob encomenda, ficha 1:1)
create or replace function public.ensure_variant_stock_item(p_variant_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v record;
begin
  if not public.has_role('ADMIN', 'PRODUCAO') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select id into v_id from inventory_items where variant_id = p_variant_id;
  if v_id is not null then return v_id; end if;
  select pv.sku, pv.name as vname, p.name as pname into v
  from product_variants pv join products p on p.id = pv.product_id where pv.id = p_variant_id;
  if not found then raise exception 'Variação não encontrada'; end if;
  insert into inventory_items (sku, name, kind, unit, track_stock, variant_id)
  values ('EST-' || v.sku, v.pname || case when v.vname is null or v.vname in ('', 'Único', 'Tamanho único') then '' else ' — ' || v.vname end,
          'PECA_BASE', 'un', false, p_variant_id)
  on conflict (sku) do update set variant_id = excluded.variant_id
  returning id into v_id;
  insert into bom_lines (variant_id, inventory_item_id, quantity) values (p_variant_id, v_id, 1)
  on conflict do nothing;
  return v_id;
end $$;

-- 2. FORNECEDORES ---------------------------------------------------------------
create table if not exists public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  cnpj        text unique,
  name        text not null,
  trade_name  text,
  phone       text,
  email       text,
  contact     text,
  city        text,
  notes       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.suppliers enable row level security;
drop policy if exists suppliers_read on public.suppliers;
create policy suppliers_read on public.suppliers for select to authenticated using (public.has_role('ADMIN', 'PRODUCAO'));
drop policy if exists suppliers_write on public.suppliers;
create policy suppliers_write on public.suppliers for all to authenticated using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
revoke all on public.suppliers from anon;

-- Código do produto no fornecedor -> nosso item (lembra na próxima NF)
create table if not exists public.supplier_items (
  supplier_id       uuid not null references public.suppliers (id) on delete cascade,
  supplier_code     text not null,
  inventory_item_id uuid not null references public.inventory_items (id) on delete cascade,
  unit_factor       numeric(12,3) not null default 1 check (unit_factor > 0),
  primary key (supplier_id, supplier_code)
);
alter table public.supplier_items enable row level security;
drop policy if exists supplier_items_read on public.supplier_items;
create policy supplier_items_read on public.supplier_items for select to authenticated using (public.has_role('ADMIN', 'PRODUCAO'));
revoke all on public.supplier_items from anon;
revoke insert, update, delete on public.supplier_items from authenticated;

alter table public.inventory_items add column if not exists supplier_id uuid references public.suppliers (id) on delete set null;

create or replace function public.upsert_supplier(p_cnpj text, p_name text, p_trade_name text default null, p_phone text default null,
  p_email text default null, p_city text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_doc text := nullif(upper(regexp_replace(coalesce(p_cnpj, ''), '[^0-9A-Za-z]', '', 'g')), '');
begin
  if not public.has_role('ADMIN', 'PRODUCAO') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Informe o nome do fornecedor'; end if;
  if v_doc is not null then select id into v_id from suppliers where cnpj = v_doc; end if;
  if v_id is null then
    insert into suppliers (cnpj, name, trade_name, phone, email, city) values (v_doc, trim(p_name), p_trade_name, p_phone, p_email, p_city) returning id into v_id;
  end if;
  return v_id;
end $$;

-- 3. DOCUMENTOS DE ESTOQUE ---------------------------------------------------------
create sequence if not exists public.stock_document_seq start 1;
create table if not exists public.stock_documents (
  id                   uuid primary key default gen_random_uuid(),
  number               int not null default nextval('public.stock_document_seq') unique,
  kind                 text not null check (kind in ('ENTRADA', 'SAIDA', 'INVENTARIO')),
  reason               public.stock_reason not null,
  status               text not null default 'RASCUNHO' check (status in ('RASCUNHO', 'CONFIRMADO', 'CANCELADO')),
  supplier_id          uuid references public.suppliers (id),
  invoice_number       text,
  invoice_series       text,
  invoice_key          text check (invoice_key is null or invoice_key ~ '^\d{44}$'),
  invoice_date         date,
  invoice_total_cents  int,
  freight_cents        int not null default 0,
  notes                text,
  created_by           uuid default auth.uid() references public.profiles (id),
  confirmed_by         uuid references public.profiles (id),
  confirmed_at         timestamptz,
  cancelled_at         timestamptz,
  created_at           timestamptz not null default now()
);
create unique index if not exists stock_documents_invoice_key on public.stock_documents (invoice_key) where invoice_key is not null and status <> 'CANCELADO';
create index if not exists stock_documents_created_idx on public.stock_documents (created_at desc);

create table if not exists public.stock_document_items (
  id                 uuid primary key default gen_random_uuid(),
  document_id        uuid not null references public.stock_documents (id) on delete cascade,
  inventory_item_id  uuid not null references public.inventory_items (id),
  quantity           numeric(12,3) not null check (quantity >= 0),   -- inventário: quantidade contada
  unit_cost_cents    int not null default 0 check (unit_cost_cents >= 0),
  system_qty         numeric(12,3),                                   -- saldo do sistema no momento da confirmação
  supplier_code      text,
  description        text,
  sort               int not null default 0
);
create index if not exists stock_document_items_doc_idx on public.stock_document_items (document_id, sort);

alter table public.stock_movements add column if not exists document_id uuid references public.stock_documents (id) on delete set null;
create index if not exists stock_movements_document_idx on public.stock_movements (document_id);

alter table public.stock_documents enable row level security;
alter table public.stock_document_items enable row level security;
drop policy if exists stock_docs_read on public.stock_documents;
create policy stock_docs_read on public.stock_documents for select to authenticated using (public.has_role('ADMIN', 'PRODUCAO'));
drop policy if exists stock_docs_insert on public.stock_documents;
create policy stock_docs_insert on public.stock_documents for insert to authenticated
  with check (public.has_role('ADMIN', 'PRODUCAO') and status = 'RASCUNHO');
drop policy if exists stock_docs_update on public.stock_documents;
create policy stock_docs_update on public.stock_documents for update to authenticated
  using (public.has_role('ADMIN', 'PRODUCAO') and status = 'RASCUNHO') with check (status = 'RASCUNHO');
drop policy if exists stock_docs_delete on public.stock_documents;
create policy stock_docs_delete on public.stock_documents for delete to authenticated using (public.has_role('ADMIN', 'PRODUCAO') and status = 'RASCUNHO');

drop policy if exists stock_doc_items_read on public.stock_document_items;
create policy stock_doc_items_read on public.stock_document_items for select to authenticated using (public.has_role('ADMIN', 'PRODUCAO'));
drop policy if exists stock_doc_items_write on public.stock_document_items;
create policy stock_doc_items_write on public.stock_document_items for all to authenticated
  using (public.has_role('ADMIN', 'PRODUCAO') and exists (select 1 from stock_documents d where d.id = document_id and d.status = 'RASCUNHO'))
  with check (public.has_role('ADMIN', 'PRODUCAO') and exists (select 1 from stock_documents d where d.id = document_id and d.status = 'RASCUNHO'));
revoke all on public.stock_documents, public.stock_document_items from anon;

-- Ligação com o financeiro (duplicatas da NF)
alter table public.finance_entries add column if not exists stock_document_id uuid references public.stock_documents (id) on delete set null;

create or replace function public.stock_doc_label(p_kind text, p_number int) returns text
language sql immutable as $$
  select case p_kind when 'ENTRADA' then 'ENT-' when 'SAIDA' then 'SAI-' else 'INV-' end || lpad(p_number::text, 5, '0')
$$;

-- Confirma o documento: gera movimentos, custo médio, vínculo fornecedor x item e contas a pagar
create or replace function public.confirm_stock_document(p_id uuid, p_installments jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  d   stock_documents;
  r   record;
  v_delta numeric;
  v_label text;
  v_supplier text;
  v_inst jsonb;
  v_n int := 0;
begin
  if not public.has_role('ADMIN', 'PRODUCAO') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select * into d from stock_documents where id = p_id for update;
  if not found then raise exception 'Documento não encontrado'; end if;
  if d.status <> 'RASCUNHO' then raise exception 'Este documento já foi confirmado ou cancelado'; end if;
  if not exists (select 1 from stock_document_items where document_id = p_id) then raise exception 'Adicione pelo menos um item'; end if;
  v_label := stock_doc_label(d.kind, d.number);

  for r in
    select di.*, i.on_hand, i.unit_cost_cents as item_cost, i.name, i.track_stock
    from stock_document_items di join inventory_items i on i.id = di.inventory_item_id
    where di.document_id = p_id order by di.sort
    for update of i
  loop
    if d.kind = 'ENTRADA' then
      if r.quantity <= 0 then continue; end if;
      if r.unit_cost_cents > 0 and d.reason in ('COMPRA', 'PRODUCAO') then
        update inventory_items set unit_cost_cents = round(
          (greatest(r.on_hand, 0) * r.item_cost + r.quantity * r.unit_cost_cents) / (greatest(r.on_hand, 0) + r.quantity))
        where id = r.inventory_item_id;
      end if;
      v_delta := r.quantity;
      if d.supplier_id is not null and coalesce(r.supplier_code, '') <> '' then
        insert into supplier_items (supplier_id, supplier_code, inventory_item_id) values (d.supplier_id, r.supplier_code, r.inventory_item_id)
        on conflict (supplier_id, supplier_code) do update set inventory_item_id = excluded.inventory_item_id;
      end if;
    elsif d.kind = 'SAIDA' then
      if r.quantity <= 0 then continue; end if;
      if r.track_stock and r.on_hand < r.quantity then
        raise exception 'Saldo insuficiente de "%": tem %, saída de %', r.name, r.on_hand, r.quantity;
      end if;
      v_delta := -r.quantity;
    else -- INVENTARIO
      v_delta := r.quantity - r.on_hand;
      update stock_document_items set system_qty = r.on_hand where id = r.id;
    end if;
    if v_delta <> 0 then
      insert into stock_movements (inventory_item_id, delta, reason, note, document_id)
      values (r.inventory_item_id, v_delta, d.reason, v_label, p_id);
    end if;
  end loop;

  update stock_documents set status = 'CONFIRMADO', confirmed_by = auth.uid(), confirmed_at = now() where id = p_id;

  -- Duplicatas da NF viram contas a pagar (só o dono lança no financeiro)
  if d.kind = 'ENTRADA' and p_installments is not null and jsonb_typeof(p_installments) = 'array' and public.has_role('ADMIN') then
    select coalesce(trade_name, name) into v_supplier from suppliers where id = d.supplier_id;
    for v_inst in select * from jsonb_array_elements(p_installments) loop
      v_n := v_n + 1;
      if coalesce((v_inst ->> 'amount_cents')::int, 0) > 0 then
        insert into finance_entries (kind, description, category, counterpart, amount_cents, due_date, stock_document_id, notes)
        values ('PAGAR', 'NF ' || coalesce(d.invoice_number, v_label) || case when jsonb_array_length(p_installments) > 1 then ' (' || v_n || '/' || jsonb_array_length(p_installments) || ')' else '' end,
                'Compras de mercadoria', v_supplier, (v_inst ->> 'amount_cents')::int, (v_inst ->> 'due_date')::date, p_id, v_label);
      end if;
    end loop;
  end if;
end $$;

-- Cancela: estorna os movimentos e apaga contas a pagar ainda não pagas
create or replace function public.cancel_stock_document(p_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d stock_documents; m record;
begin
  if not public.has_role('ADMIN') then raise exception 'Só o dono pode cancelar documentos de estoque' using errcode = '42501'; end if;
  select * into d from stock_documents where id = p_id for update;
  if not found or d.status = 'CANCELADO' then raise exception 'Documento não encontrado ou já cancelado'; end if;
  if d.status = 'CONFIRMADO' then
    for m in select inventory_item_id, sum(delta) as delta from stock_movements where document_id = p_id group by inventory_item_id loop
      if m.delta <> 0 then
        insert into stock_movements (inventory_item_id, delta, reason, note, document_id)
        values (m.inventory_item_id, -m.delta, 'AJUSTE', 'Estorno de ' || stock_doc_label(d.kind, d.number) || coalesce(': ' || p_reason, ''), p_id);
      end if;
    end loop;
    delete from finance_entries where stock_document_id = p_id and paid_at is null;
  end if;
  update stock_documents set status = 'CANCELADO', cancelled_at = now(),
         notes = concat_ws(' | ', notes, 'Cancelado: ' || coalesce(p_reason, 'sem motivo')) where id = p_id;
end $$;

-- 4. LEITURA DE CÓDIGO (câmera, leitor USB ou digitado) --------------------------------
create or replace function public.lookup_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c text := trim(p_code);
  v record;
  i record;
  v_item uuid;
begin
  if not public.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if c = '' then return null; end if;
  -- QR das etiquetas traz um link .../produto/slug/?v=<barcode>
  if c ~ '[?&]v=' then c := substring(c from '[?&]v=([^&#]+)'); end if;

  select pv.id, pv.sku, pv.name as vname, pv.barcode, p.name as pname, p.reference, p.images[1] as image
    into v
  from product_variants pv join products p on p.id = pv.product_id
  where pv.barcode = c or upper(pv.sku) = upper(c) limit 1;
  if found then
    select id into v_item from inventory_items where variant_id = v.id;
    if v_item is null and public.has_role('ADMIN', 'PRODUCAO') then v_item := public.ensure_variant_stock_item(v.id); end if;
    select * into i from inventory_items where id = v_item;
    return jsonb_build_object('type', 'variant', 'variant_id', v.id, 'inventory_item_id', v_item, 'sku', v.sku, 'barcode', v.barcode,
      'name', v.pname || case when coalesce(v.vname, '') in ('', 'Único', 'Tamanho único') then '' else ' — ' || v.vname end,
      'reference', v.reference, 'image', v.image, 'on_hand', i.on_hand, 'unit', coalesce(i.unit, 'un'), 'track_stock', i.track_stock,
      'unit_cost_cents', case when public.has_role('ADMIN', 'PRODUCAO') then i.unit_cost_cents end);
  end if;

  select * into i from inventory_items where barcode = c or upper(sku) = upper(c) limit 1;
  if found then
    return jsonb_build_object('type', 'item', 'variant_id', i.variant_id, 'inventory_item_id', i.id, 'sku', i.sku, 'barcode', i.barcode,
      'name', i.name, 'on_hand', i.on_hand, 'unit', i.unit, 'track_stock', i.track_stock,
      'unit_cost_cents', case when public.has_role('ADMIN', 'PRODUCAO') then i.unit_cost_cents end);
  end if;
  return null;
end $$;

-- 5. POSIÇÃO DE ESTOQUE (valor, giro e cobertura) --------------------------------------
create or replace view public.v_stock_position with (security_invoker = true) as
select i.id, i.sku, i.name, i.kind, i.unit, i.on_hand, i.min_stock, i.unit_cost_cents, i.track_stock, i.active, i.location,
       i.variant_id, coalesce(pv.barcode, i.barcode) as barcode, pv.sku as variant_sku, p.reference, p.name as product_name, p.id as product_id,
       p.images[1] as image, i.supplier_id, s.name as supplier_name,
       round(greatest(i.on_hand, 0) * i.unit_cost_cents)::bigint as value_cents,
       (i.track_stock and i.on_hand <= i.min_stock) as below_min,
       coalesce(out30.qty, 0) as out_30d,
       case when coalesce(out30.qty, 0) > 0 then round(greatest(i.on_hand, 0) / (out30.qty / 30.0))::int end as coverage_days,
       last.at as last_movement_at
from public.inventory_items i
left join public.product_variants pv on pv.id = i.variant_id
left join public.products p on p.id = pv.product_id
left join public.suppliers s on s.id = i.supplier_id
left join lateral (select -sum(m.delta) as qty from public.stock_movements m
                   where m.inventory_item_id = i.id and m.delta < 0 and m.reason in ('VENDA', 'MARKETPLACE', 'CONSUMO')
                     and m.created_at > now() - interval '30 days') out30 on true
left join lateral (select max(m.created_at) as at from public.stock_movements m where m.inventory_item_id = i.id) last on true;

-- Movimentos visíveis para a equipe de estoque (kardex) com nome de quem lançou
create or replace view public.v_stock_movements with (security_invoker = true) as
select m.id, m.inventory_item_id, m.delta, m.reason, m.note, m.order_id, m.channel, m.document_id, m.created_at,
       pr.full_name as created_by_name, o.number as order_number, d.kind as document_kind, d.number as document_number
from public.stock_movements m
left join public.profiles pr on pr.id = m.created_by
left join public.orders o on o.id = m.order_id
left join public.stock_documents d on d.id = m.document_id;

-- 6. PERMISSÕES ----------------------------------------------------------------------
revoke execute on function public.next_internal_barcode(), public.variant_fill_barcode(), public.inventory_fill_barcode() from public, anon, authenticated;
revoke execute on function public.ensure_variant_stock_item(uuid), public.upsert_supplier(text, text, text, text, text, text),
  public.confirm_stock_document(uuid, jsonb), public.cancel_stock_document(uuid, text), public.lookup_code(text) from public, anon;
grant execute on function public.ensure_variant_stock_item(uuid), public.upsert_supplier(text, text, text, text, text, text),
  public.confirm_stock_document(uuid, jsonb), public.cancel_stock_document(uuid, text), public.lookup_code(text) to authenticated;
revoke all on public.v_stock_position, public.v_stock_movements from anon;
grant select on public.v_stock_position, public.v_stock_movements to authenticated;

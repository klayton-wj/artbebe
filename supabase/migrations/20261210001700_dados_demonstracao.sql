-- Dados de demonstração para apresentar o sistema à empresa.
-- Tudo o que admin_seed_demo() cria fica anotado em demo_records e sai inteiro com admin_remove_demo_data().
-- Contas de demonstração usam e-mails @demo.artbebe.invalid (o domínio .invalid nunca recebe e-mail).

create table if not exists public.demo_records (
  id         bigserial primary key,
  tbl        text not null,
  rec_id     uuid,
  rec_key    text,
  extra      jsonb,
  created_at timestamptz not null default now()
);
alter table public.demo_records enable row level security;
-- Sem policies: ninguém lê ou grava direto, só as funções abaixo (SECURITY DEFINER).
revoke all on public.demo_records from public, anon, authenticated;

create or replace function public.admin_demo_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN') then raise exception 'Só o dono pode ver isso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'loaded',   exists (select 1 from demo_records),
    'orders',   (select count(*) from demo_records where tbl = 'orders'),
    'accounts', (select count(*) from profiles where email like '%@demo.artbebe.invalid'));
end $$;

create or replace function public.admin_seed_demo()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v        uuid[];  -- variantes ativas, na ordem do catálogo
  vname    text[];
  vprod    text[];
  vsku     text[];
  vprice   int[];
  vitem    uuid[];
  r        record;
  it       text;
  parts    text[];
  idx      int;
  qty      int;
  unit     int;
  v_cust   jsonb;
  v_custs  jsonb;
  v_order  uuid;
  v_doc    uuid;
  v_sup    uuid;
  v_created timestamptz;
  v_sub    int;
  v_ship   int;
  v_shipc  int;
  v_method text;
  v_pfee   int;
  v_mfee   int;
  v_mode   customer_type;
  v_acc_banco uuid;
  v_acc_mp    uuid;
  v_acc_caixa uuid;
  v_n      int := 0;
  m        date;
  v_qtys   int[];
  v_mins   int[];
  t        text;
  d        int;
begin
  if not public.has_role('ADMIN') then raise exception 'Só o dono pode carregar a demonstração' using errcode = '42501'; end if;
  if exists (select 1 from demo_records) then raise exception 'A demonstração já está carregada. Apague antes de carregar de novo.'; end if;
  perform setseed(0.42);

  select array_agg(x.id order by x.o, x.sort_order), array_agg(x.vname order by x.o, x.sort_order),
         array_agg(x.pname order by x.o, x.sort_order), array_agg(x.sku order by x.o, x.sort_order),
         array_agg(x.retail_price_cents order by x.o, x.sort_order), array_agg(x.item order by x.o, x.sort_order)
    into v, vname, vprod, vsku, vprice, vitem
  from (select pv.id, pv.name vname, p.name pname, pv.sku, pv.retail_price_cents, pv.sort_order,
               case when p.name like 'Almofada%' then 1 when p.name like 'Jogo de Len%' then 2 when p.name like 'Kit de Ber%' then 3
                    when p.name like 'Kit Pano%' then 4 when p.name like 'Len%' then 5 when p.name like 'Ninho%' then 6 else 9 end o,
               (select i.id from inventory_items i where i.variant_id = pv.id) item
          from product_variants pv join products p on p.id = pv.product_id
         where p.active and pv.active) x;
  if coalesce(array_length(v, 1), 0) < 20 then raise exception 'A demonstração espera os 20 itens do catálogo atual (achou %)', coalesce(array_length(v, 1), 0); end if;

  -- Preço de atacado (58% do varejo) e mão de obra (8%) onde ainda não tem
  for idx in 1 .. array_length(v, 1) loop
    if not exists (select 1 from wholesale_prices where variant_id = v[idx]) then
      insert into wholesale_prices (variant_id, min_qty, unit_price_cents) values (v[idx], 1, round(vprice[idx] * 0.58 / 10) * 10);
      insert into demo_records (tbl, rec_id) values ('wholesale_prices', v[idx]);
    end if;
    if not exists (select 1 from variant_costs where variant_id = v[idx]) then
      insert into variant_costs (variant_id, labor_cost_cents, notes) values (v[idx], round(vprice[idx] * 0.08), 'Demonstração');
      insert into demo_records (tbl, rec_id) values ('variant_costs', v[idx]);
    end if;
  end loop;

  -- Estoque das peças prontas: mínimo e entrada de produção (custo médio = 30% do varejo)
  v_qtys := array[8,0,6,3,10,5, 6,9,4,2,7,5,3,8, 4, 25, 30,12,8, 2];
  v_mins := array[4,4,4,4,4,4, 4,4,4,4,4,4,4,4, 2, 10, 10,10,10, 3];
  insert into stock_documents (kind, reason, status, notes, created_at)
  values ('ENTRADA', 'PRODUCAO', 'RASCUNHO', 'Produção da semana (demonstração)', now() - interval '20 days') returning id into v_doc;
  insert into demo_records (tbl, rec_id) values ('stock_documents', v_doc);
  for idx in 1 .. array_length(v, 1) loop
    if vitem[idx] is null then continue; end if;
    insert into demo_records (tbl, rec_id, extra)
    select 'inventory_items', i.id, jsonb_build_object('min_stock', i.min_stock, 'unit_cost_cents', i.unit_cost_cents)
      from inventory_items i where i.id = vitem[idx];
    update inventory_items set min_stock = v_mins[idx] where id = vitem[idx];
    if v_qtys[idx] > 0 then
      insert into stock_document_items (document_id, inventory_item_id, quantity, unit_cost_cents, sort)
      values (v_doc, vitem[idx], v_qtys[idx], round(vprice[idx] * 0.30), idx);
    end if;
  end loop;
  perform public.confirm_stock_document(v_doc, null);

  -- Fornecedor e nota de compra de embalagens e linha, com 2 parcelas no contas a pagar
  insert into suppliers (cnpj, name, trade_name, phone, email, contact, city, notes)
  values ('11222333000181', 'Distribuidora Ninar Embalagens Ltda', 'Ninar Embalagens', '11999990000', 'vendas@ninar.demo.artbebe.invalid', 'Roberto', 'São Paulo/SP', 'Fornecedor de demonstração')
  returning id into v_sup;
  insert into demo_records (tbl, rec_id) values ('suppliers', v_sup);
  insert into stock_documents (kind, reason, status, supplier_id, invoice_number, invoice_series, invoice_date, invoice_total_cents, notes, created_at)
  values ('ENTRADA', 'COMPRA', 'RASCUNHO', v_sup, '004512', '1', current_date - 6, 103000, 'Compra de embalagens (demonstração)', now() - interval '6 days')
  returning id into v_doc;
  insert into demo_records (tbl, rec_id) values ('stock_documents', v_doc);
  for r in select i.id, i.name, i.min_stock, i.unit_cost_cents, x.q, x.c, x.s from inventory_items i
             join (values ('Linha de bordado (consumo médio)', 300, 40, 1), ('Caixa Art Bebê kit berço', 50, 900, 2), ('Saco plástico individual', 1000, 30, 3)) x(n, q, c, s)
               on x.n = i.name and i.variant_id is null loop
    insert into demo_records (tbl, rec_id, extra) values ('inventory_items', r.id, jsonb_build_object('min_stock', r.min_stock, 'unit_cost_cents', r.unit_cost_cents));
    if r.name like 'Linha%' then update inventory_items set min_stock = 100 where id = r.id; end if;
    insert into stock_document_items (document_id, inventory_item_id, quantity, unit_cost_cents, supplier_code, description, sort)
    values (v_doc, r.id, r.q, r.c, 'NN-' || r.s, r.name, r.s);
  end loop;
  perform public.confirm_stock_document(v_doc, jsonb_build_array(
    jsonb_build_object('amount_cents', 51500, 'due_date', current_date + 8),
    jsonb_build_object('amount_cents', 51500, 'due_date', current_date + 38)));

  -- Clientes (as contas de demonstração são criadas pela função "apresentacao"; sem elas, os pedidos ficam sem conta)
  v_custs := jsonb_build_array(
    jsonb_build_object('name','Juliana Martins','email','juliana@demo.artbebe.invalid','phone','11987650001','doc','52998224725','city','São Paulo','state','SP','district','Vila Mariana','street','Rua Domingos de Morais','number','1200','cep','04010100'),
    jsonb_build_object('name','Mariana Souza','email','mariana@demo.artbebe.invalid','phone','19987650002','doc','11144477735','city','Campinas','state','SP','district','Cambuí','street','Rua Coronel Quirino','number','450','cep','13025001'),
    jsonb_build_object('name','Camila Ribeiro','email','camila@demo.artbebe.invalid','phone','31987650003','doc','39053344705','city','Belo Horizonte','state','MG','district','Savassi','street','Rua Pernambuco','number','880','cep','30130150'),
    jsonb_build_object('name','Patrícia Lima','email','patricia@demo.artbebe.invalid','phone','41987650004','doc','71428793860','city','Curitiba','state','PR','district','Batel','street','Avenida do Batel','number','1550','cep','80420090'),
    jsonb_build_object('name','Fernanda Alves','email','fernanda@demo.artbebe.invalid','phone','21987650005','doc','87748248800','city','Rio de Janeiro','state','RJ','district','Tijuca','street','Rua Conde de Bonfim','number','300','cep','20520053'),
    jsonb_build_object('name','Renata Gomes','email','renata@demo.artbebe.invalid','phone','13987650006','doc','25634428777','city','Santos','state','SP','district','Gonzaga','street','Avenida Ana Costa','number','420','cep','11060002'),
    jsonb_build_object('name','Bebê & Cia Enxovais Ltda','email','revenda@demo.artbebe.invalid','phone','16987650007','doc','12345678000195','city','Ribeirão Preto','state','SP','district','Centro','street','Rua General Osório','number','95','cep','14010000'));

  select id into v_acc_banco from finance_accounts where name ilike 'Conta banc%' limit 1;
  select id into v_acc_mp    from finance_accounts where name ilike 'Mercado Pago%' limit 1;
  select id into v_acc_caixa from finance_accounts where name ilike 'Caixa%' limit 1;

  -- Pedidos dos últimos 70 dias: (dias atrás, canal, situação, cliente [-1 = comprador de marketplace], itens "variante:qtd")
  for r in select * from (values
    (68,'SITE','ENTREGUE',1,'15:1'), (64,'MERCADO_LIVRE','ENTREGUE',-1,'7:1'), (61,'ATACADO','ENTREGUE',6,'1:6,9:6,16:12'),
    (57,'SITE','ENTREGUE',2,'20:1,16:2'), (52,'SHOPEE','ENTREGUE',-1,'10:1'), (49,'SITE','ENTREGUE',3,'3:1'),
    (45,'WHATSAPP','ENTREGUE',4,'15:1'), (41,'MERCADO_LIVRE','ENTREGUE',-1,'8:2'), (38,'ATACADO','ENTREGUE',6,'15:2,20:4,7:6'),
    (34,'SITE','ENTREGUE',5,'5:1,16:3'), (30,'SHOPEE','ENTREGUE',-1,'2:1'), (27,'SITE','ENTREGUE',0,'11:1,17:2'),
    (24,'MERCADO_LIVRE','ENTREGUE',-1,'20:1'), (21,'SITE','CANCELADO',1,'4:1'), (19,'ATACADO','ENVIADO',6,'1:6,6:6,12:6,16:12'),
    (16,'SITE','ENVIADO',2,'15:1'), (14,'WHATSAPP','ENTREGUE',-1,'9:1,16:2'), (12,'SHOPEE','ENVIADO',-1,'13:1'),
    (10,'SITE','PRONTO_ENVIO',3,'20:1,3:1'), (8,'MERCADO_LIVRE','PRONTO_ENVIO',-1,'7:1'), (7,'SITE','EM_PRODUCAO',4,'15:1'),
    (6,'ATACADO','EM_PRODUCAO',6,'15:3,20:3'), (5,'SITE','EM_PRODUCAO',0,'1:1,16:2'), (4,'SHOPEE','EM_PRODUCAO',-1,'14:1'),
    (3,'SITE','PAGO',5,'10:1,18:2'), (2,'MERCADO_LIVRE','PAGO',-1,'5:1'), (1,'SITE','PAGO',1,'15:1'),
    (0,'SITE','AGUARDANDO_PAGAMENTO',2,'20:1'), (0,'WHATSAPP','AGUARDANDO_PAGAMENTO',-1,'7:1,16:1')
  ) as o(days, channel, status, cust, items) loop
    v_n := v_n + 1;
    v_created := date_trunc('hour', now()) - make_interval(days => r.days, hours => (v_n * 7) % 11);
    if r.days = 0 then v_created := now() - make_interval(hours => 1 + v_n % 3); end if;
    v_mode := case when r.channel = 'ATACADO' then 'ATACADO' else 'VAREJO' end;
    if r.cust >= 0 then
      v_cust := v_custs -> r.cust;
    else
      v_cust := jsonb_build_object('name', (array['Tatiane R.','Daniela F.','Priscila M.','Vanessa C.','Simone A.','Larissa T.','Gabriela S.','Roberta L.','Michele D.','Kelly B.','Joana P.'])[1 + v_n % 11],
                                   'city', (array['Porto Alegre','Salvador','Goiânia','Recife','Florianópolis','Fortaleza'])[1 + v_n % 6],
                                   'state', (array['RS','BA','GO','PE','SC','CE'])[1 + v_n % 6]);
    end if;

    -- Frete e taxas por canal
    v_method := case r.channel when 'MERCADO_LIVRE' then 'Mercado Envios' when 'SHOPEE' then 'Shopee Xpress'
                  when 'ATACADO' then 'Transportadora' when 'WHATSAPP' then 'RETIRADA' else (case when v_n % 3 = 0 then 'PAC' else 'SEDEX' end) end;
    v_ship  := case r.channel when 'SITE' then (case when v_method = 'PAC' then 1990 else 2890 end) when 'ATACADO' then 6500 else 0 end;
    v_shipc := case r.channel when 'SITE' then v_ship - 200 when 'ATACADO' then 5800 else 0 end;

    insert into orders (customer_id, channel, pricing_mode, status, customer_snapshot, shipping_address, shipping_method,
                        shipping_cents, shipping_cost_cents, created_at, internal_notes, external_order_id)
    values ((select id from profiles where email = v_cust ->> 'email'), r.channel::sales_channel, v_mode, 'AGUARDANDO_PAGAMENTO',
            jsonb_build_object('name', v_cust ->> 'name', 'email', v_cust ->> 'email', 'phone', v_cust ->> 'phone', 'document', v_cust ->> 'doc'),
            case when v_cust ? 'street' and v_method <> 'RETIRADA' then jsonb_build_object('recipient_name', v_cust ->> 'name', 'street', v_cust ->> 'street', 'number', v_cust ->> 'number',
              'district', v_cust ->> 'district', 'city', v_cust ->> 'city', 'state', v_cust ->> 'state', 'cep', v_cust ->> 'cep')
              else jsonb_build_object('city', v_cust ->> 'city', 'state', v_cust ->> 'state') end,
            v_method, v_ship, v_shipc, v_created, '[DEMONSTRAÇÃO]',
            case when r.channel in ('MERCADO_LIVRE', 'SHOPEE') then 'DEMO-' || (200000 + v_n * 137) end)
    returning id into v_order;
    insert into demo_records (tbl, rec_id) values ('orders', v_order);

    v_sub := 0;
    foreach it in array string_to_array(r.items, ',') loop
      parts := string_to_array(it, ':');
      idx := parts[1]::int; qty := parts[2]::int;
      unit := case when v_mode = 'ATACADO' then coalesce((select unit_price_cents from wholesale_prices where variant_id = v[idx] order by min_qty limit 1), vprice[idx]) else vprice[idx] end;
      insert into order_items (order_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents, total_cents, unit_cost_cents, requires_production, created_at)
      values (v_order, v[idx], vprod[idx], vname[idx], vsku[idx], qty, unit, unit * qty, public.variant_unit_cost(v[idx]), true, v_created);
      v_sub := v_sub + unit * qty;
    end loop;

    v_pfee := case r.channel when 'SITE' then round(v_sub * 0.0399) else 0 end;
    v_mfee := case r.channel when 'MERCADO_LIVRE' then round(v_sub * 0.16) + 600 when 'SHOPEE' then round(v_sub * 0.14) + 400 else 0 end;
    update orders set subtotal_cents = v_sub, total_cents = v_sub + v_ship, payment_fee_cents = v_pfee, marketplace_fee_cents = v_mfee,
           handling_business_days = 7, ship_by = v_created + interval '9 days', priority = case when r.days in (7, 10) then 1 else 0 end
     where id = v_order;

    -- Avança a situação como aconteceria de verdade
    if r.status <> 'AGUARDANDO_PAGAMENTO' then
      update orders set status = case when r.status = 'CANCELADO' then 'CANCELADO' else 'PAGO' end::order_status,
             paid_at = case when r.status = 'CANCELADO' then null else v_created + interval '2 hours' end
       where id = v_order;
    end if;
    if r.status in ('EM_PRODUCAO', 'PRONTO_ENVIO') then
      insert into production_tasks (order_id, order_item_id, channel, status, title, quantity, ship_by, priority, created_at, started_at, finished_at)
      select v_order, oi.id, r.channel::sales_channel,
             (case when r.status = 'PRONTO_ENVIO' then 'PRONTO_ENVIO' when row_number() over (order by oi.created_at, oi.id) = 1 and r.days <= 5 then 'NA_FILA_BORDADO' else 'COSTURA_ACABAMENTO' end)::production_status,
             oi.product_name || coalesce(' - ' || oi.variant_name, ''), oi.quantity, v_created + interval '9 days', 0, v_created + interval '3 hours',
             v_created + interval '1 day', case when r.status = 'PRONTO_ENVIO' then v_created + interval '6 days' end
        from order_items oi where oi.order_id = v_order;
    end if;
    if r.status in ('ENVIADO', 'ENTREGUE') then
      update orders set status = 'ENVIADO', packed_at = v_created + interval '5 days', shipped_at = v_created + interval '6 days',
             tracking_code = case when r.channel in ('SITE', 'ATACADO') then 'QB' || lpad((734512 + v_n * 811)::text, 9, '0') || 'BR' end
       where id = v_order;
    end if;
    if r.status = 'ENTREGUE' then
      update orders set status = 'ENTREGUE', delivered_at = least(v_created + interval '10 days', now() - interval '1 hour') where id = v_order;
    end if;
  end loop;

  -- Os avisos automáticos dos pedidos de demonstração não devem sair
  delete from notification_queue where order_id in (select rec_id from demo_records where tbl = 'orders');

  -- Contas a pagar e receber dos últimos 3 meses
  for m in select generate_series(date_trunc('month', current_date) - interval '2 months', date_trunc('month', current_date), interval '1 month')::date loop
    for r in select * from (values
      ('Aluguel do galpão', 'Aluguel', 'Imobiliária Central', 280000, 5),
      ('Folha das costureiras', 'Salários', 'Equipe', 640000, 5),
      ('Facção - acabamento', 'Costureiras e facção', 'Ateliê Ponto Fino', 185000, 8),
      ('Energia e água', 'Energia e água', 'Enel / Sabesp', 64000, 12),
      ('Internet e telefone', 'Internet e telefone', 'Vivo', 12000, 15),
      ('Contador', 'Contador', 'Escritório Contábil', 45000, 20),
      ('Anúncios no Instagram', 'Marketing e anúncios', 'Meta', 60000, 22),
      ('Simples Nacional', 'Impostos', 'Receita Federal', 98000, 20)
    ) as e(descr, cat, who, amount, dueday) loop
      insert into finance_entries (kind, description, category, counterpart, amount_cents, due_date, paid_at, account_id, payment_method, notes)
      values ('PAGAR', r.descr, r.cat, r.who, r.amount + ((extract(month from m)::int * 37) % 9) * 1000,
              make_date(extract(year from m)::int, extract(month from m)::int, r.dueday),
              case when make_date(extract(year from m)::int, extract(month from m)::int, r.dueday) < current_date and not (m = date_trunc('month', current_date)::date and r.cat = 'Costureiras e facção')
                   then make_date(extract(year from m)::int, extract(month from m)::int, r.dueday) end,
              case when r.cat in ('Salários', 'Aluguel') then v_acc_banco else coalesce(v_acc_banco, v_acc_caixa) end, 'PIX', '[DEMONSTRAÇÃO]')
      returning id into v_doc;
      insert into demo_records (tbl, rec_id) values ('finance_entries', v_doc);
    end loop;
  end loop;
  insert into finance_entries (kind, description, category, counterpart, amount_cents, due_date, paid_at, account_id, payment_method, notes)
  values ('RECEBER', 'Revenda Bebê & Cia - boleto 30 dias', 'Revenda (boleto/fiado)', 'Bebê & Cia Enxovais', 198000, current_date + 24, null, v_acc_banco, 'BOLETO', '[DEMONSTRAÇÃO]')
  returning id into v_doc;
  insert into demo_records (tbl, rec_id) values ('finance_entries', v_doc);

  -- O que os clientes buscaram (alguns termos sem resultado: oportunidade de produto)
  for r in select * from (values ('kit berço', 22, 1), ('lençol', 18, 3), ('almofada amamentação', 14, 1), ('ninho redutor', 11, 1),
      ('kit berço menino', 9, 1), ('mosquiteiro', 8, 0), ('trocador', 7, 0), ('toalha com capuz', 6, 0), ('saia de berço', 5, 0),
      ('fralda bordada', 5, 0), ('protetor de berço', 4, 1), ('manta', 4, 0)) as s(term, n, res) loop
    for d in 1 .. r.n loop
      insert into search_log (term, results, created_at) values (r.term, r.res, now() - make_interval(days => (d * 7 + length(r.term)) % 29, hours => d % 13))
      returning id::text into t;
      insert into demo_records (tbl, rec_key) values ('search_log', t);
    end loop;
  end loop;

  -- Visitas por produto nos últimos 30 dias
  for r in select p.id, p.name from products p where p.active loop
    for d in 0 .. 29 loop
      qty := case when r.name ilike 'Kit de Berço%' then 30 when r.name ilike 'Lençol com%' then 26 when r.name ilike 'Almofada%' then 18
                  when r.name ilike 'Jogo de Lençol%' then 16 when r.name ilike 'Ninho%' then 12 else 6 end + (d * 7 + length(r.name)) % 9;
      insert into product_views (product_id, day, views) values (r.id, current_date - d, qty)
      on conflict (product_id, day) do update set views = product_views.views + excluded.views;
      insert into demo_records (tbl, rec_id, rec_key, extra) values ('product_views', r.id, (current_date - d)::text, jsonb_build_object('views', qty));
    end loop;
  end loop;

  -- Avaliações esperando aprovação (não aparecem na loja enquanto não forem aprovadas)
  for r in select * from (values (15, 'Juliana M.', 'São Paulo/SP', 5, 'Avaliação de demonstração: o kit chegou lindo, tecido macio e acabamento caprichado.'),
                                 (20, 'Camila R.', 'Belo Horizonte/MG', 4, 'Avaliação de demonstração: o ninho é ótimo, só achei a entrega um pouco demorada.')) as a(vi, author, city, rating, body) loop
    insert into product_reviews (product_id, customer_id, rating, body, author_name, author_city, status, created_at)
    values ((select product_id from product_variants where id = v[r.vi]), (select id from profiles where email = case when r.vi = 15 then 'juliana@demo.artbebe.invalid' else 'camila@demo.artbebe.invalid' end),
            r.rating, r.body, r.author, r.city, 'PENDENTE', now() - interval '1 day')
    returning id into v_doc;
    insert into demo_records (tbl, rec_id) values ('product_reviews', v_doc);
  end loop;

  -- Lista de chá de bebê de uma cliente de demonstração
  if exists (select 1 from profiles where email = 'juliana@demo.artbebe.invalid') then
    insert into gift_lists (owner_id, slug, title, baby_name, parents_names, event_date, message, is_public)
    values ((select id from profiles where email = 'juliana@demo.artbebe.invalid'), 'demo-cha-da-alice', 'Chá de bebê da Alice (demonstração)', 'Alice', 'Juliana e Rafael',
            current_date + 21, 'Oi, família! Escolhemos o enxoval da Alice na Art Bebê. Obrigada pelo carinho!', true)
    returning id into v_doc;
    insert into demo_records (tbl, rec_id) values ('gift_lists', v_doc);
    insert into gift_list_items (list_id, variant_id, desired_qty, sort)
    select v_doc, v[x.i], x.q, x.s from (values (15, 1, 1), (3, 1, 2), (11, 2, 3), (20, 1, 4), (16, 3, 5)) x(i, q, s);
  end if;

  -- Exemplo de relatório da IA (com as chaves de IA ligadas, o sistema escreve um igual com os números reais)
  insert into ai_reports (kind, period_days, provider, content, created_by)
  values ('vendas', 30, 'exemplo', jsonb_build_object(
    'resumo', 'Exemplo de relatório com dados de demonstração. Nos últimos 30 dias o Kit de Berço em Linho foi o campeão de faturamento e o atacado respondeu por quase metade da receita. O Lençol com Elástico tem muitas visitas e poucas vendas, e várias buscas terminaram sem resultado, o que indica produtos que os clientes procuram e a loja ainda não oferece.',
    'destaques', jsonb_build_array(
      jsonb_build_object('titulo', 'Kit de Berço em Linho puxa o faturamento', 'detalhe', 'É o produto de maior receita e de boa margem. Vale destacar na página inicial e no Instagram.'),
      jsonb_build_object('titulo', 'Revendedores compram em volume', 'detalhe', 'Os pedidos de atacado têm ticket médio bem maior que o varejo. Uma campanha para novos revendedores pode acelerar o crescimento.')),
    'alertas', jsonb_build_array(
      jsonb_build_object('titulo', 'Estoque baixo no Ninho Redutor', 'detalhe', 'Restam 2 unidades e o mínimo é 3. Programe a produção para não perder vendas.'),
      jsonb_build_object('titulo', 'Taxas dos marketplaces', 'detalhe', 'No Mercado Livre e na Shopee a taxa leva cerca de 15% da venda. Confira se o preço nesses canais cobre a taxa.')),
    'produtos_parados', jsonb_build_array(
      jsonb_build_object('produto', 'Lençol com Elástico', 'motivo_provavel', 'Muitas visitas e poucas vendas: as fotos não mostram o tecido de perto e a descrição é curta.', 'acao', 'Trocar a foto principal e detalhar medidas e tecido.')),
    'buscas', jsonb_build_array(
      jsonb_build_object('termo', 'mosquiteiro', 'leitura', '8 buscas sem nenhum produto encontrado.', 'acao', 'Avaliar incluir mosquiteiro no catálogo.'),
      jsonb_build_object('termo', 'trocador', 'leitura', '7 buscas sem resultado.', 'acao', 'Um trocador combinando com os kits pode virar venda casada.')),
    'acoes', jsonb_build_array(
      jsonb_build_object('prioridade', 'Alta', 'acao', 'Produzir Ninho Redutor e Almofada Marinho', 'porque', 'Estão abaixo do mínimo ou zerados.'),
      jsonb_build_object('prioridade', 'Média', 'acao', 'Testar mosquiteiro e trocador', 'porque', 'São as buscas mais frequentes sem resultado.'),
      jsonb_build_object('prioridade', 'Média', 'acao', 'Melhorar fotos do Lençol com Elástico', 'porque', 'Muita visita e pouca venda.'))),
    auth.uid())
  returning id into v_doc;
  insert into demo_records (tbl, rec_id) values ('ai_reports', v_doc);

  return public.admin_demo_status();
end $$;

create or replace function public.admin_remove_demo_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if not public.has_role('ADMIN') then raise exception 'Só o dono pode apagar a demonstração' using errcode = '42501'; end if;

  -- Pedidos (itens, tarefas, avisos e histórico vão junto)
  delete from audit_log where entity = 'orders' and entity_id in (select rec_id::text from demo_records where tbl = 'orders');
  delete from orders where id in (select rec_id from demo_records where tbl = 'orders');

  -- Documentos de estoque: desfaz o saldo, apaga movimentos, parcelas e itens
  for r in select rec_id from demo_records where tbl = 'stock_documents' loop
    update inventory_items i set on_hand = i.on_hand - s.delta
      from (select inventory_item_id, sum(delta) delta from stock_movements where document_id = r.rec_id group by 1) s
     where i.id = s.inventory_item_id;
    delete from stock_movements where document_id = r.rec_id;
    delete from finance_entries where stock_document_id = r.rec_id;
    delete from stock_document_items where document_id = r.rec_id;
    delete from stock_documents where id = r.rec_id;
  end loop;
  -- Mínimo e custo como estavam antes
  update inventory_items i set min_stock = (d.extra ->> 'min_stock')::numeric, unit_cost_cents = (d.extra ->> 'unit_cost_cents')::int
    from demo_records d where d.tbl = 'inventory_items' and d.rec_id = i.id;
  delete from supplier_items where supplier_id in (select rec_id from demo_records where tbl = 'suppliers');
  delete from suppliers where id in (select rec_id from demo_records where tbl = 'suppliers');

  delete from wholesale_prices where variant_id in (select rec_id from demo_records where tbl = 'wholesale_prices');
  delete from variant_costs where variant_id in (select rec_id from demo_records where tbl = 'variant_costs');
  delete from finance_entries where id in (select rec_id from demo_records where tbl = 'finance_entries');
  delete from search_log where id::text in (select rec_key from demo_records where tbl = 'search_log');
  update product_views pv set views = pv.views - (d.extra ->> 'views')::int
    from demo_records d where d.tbl = 'product_views' and d.rec_id = pv.product_id and d.rec_key = pv.day::text;
  delete from product_views where views <= 0;
  delete from product_reviews where id in (select rec_id from demo_records where tbl = 'product_reviews');
  delete from gift_lists where id in (select rec_id from demo_records where tbl = 'gift_lists');
  delete from ai_reports where id in (select rec_id from demo_records where tbl = 'ai_reports');

  -- Contas de demonstração (o .invalid garante que nenhuma conta real é atingida)
  delete from orders where customer_id in (select id from profiles where email like '%@demo.artbebe.invalid');
  delete from auth.users where email like '%@demo.artbebe.invalid';
  get diagnostics n = row_count;

  delete from demo_records;
  return jsonb_build_object('removed', true, 'accounts_removed', n);
end $$;

-- Código de uso único para a função "apresentacao" entregar sessões ao robô que tira os prints
create or replace function public.consume_presentation_code(p_code text)
returns boolean language plpgsql security definer set search_path = public, vault as $$
declare v text; ok boolean := false;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'apresentacao_codigo';
  if v is null then return false; end if;
  ok := split_part(v, '|', 1) = p_code and extract(epoch from now()) < split_part(v, '|', 2)::numeric;
  delete from vault.secrets where name = 'apresentacao_codigo'; -- vale uma vez, acertando ou não
  return ok;
end $$;

revoke execute on function public.admin_demo_status() from public, anon;
revoke execute on function public.admin_seed_demo() from public, anon;
revoke execute on function public.admin_remove_demo_data() from public, anon;
grant execute on function public.admin_demo_status() to authenticated;
grant execute on function public.admin_seed_demo() to authenticated;
grant execute on function public.admin_remove_demo_data() to authenticated;
revoke execute on function public.consume_presentation_code(text) from public, anon, authenticated;
grant execute on function public.consume_presentation_code(text) to service_role;

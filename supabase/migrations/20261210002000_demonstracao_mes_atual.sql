-- Demonstração: vendas também no mês corrente (inclusive hoje) e o dinheiro das vendas entrando na conta bancária,
-- para o painel não abrir com "resultado do mês" negativo nem saldo bancário no vermelho.
-- Os repasses usam a categoria "Transferência", que fica fora do resultado (DRE) e do fluxo de caixa, então nada conta em dobro.

create or replace function public.demo_seed_mes_atual()
returns void language plpgsql security definer set search_path = public as $$
declare
  v uuid[]; vname text[]; vprod text[]; vsku text[]; vprice int[];
  varejo text[] := array['juliana','mariana','camila','patricia','fernanda','renata'];
  d int; k int; n int; idx int; qty int; unit int; v_sub int; v_ship int; v_nitems int;
  v_order uuid; v_created timestamptz; v_channel text; v_prof profiles; v_banco uuid; v_id uuid; m date;
begin
  select array_agg(x.id order by x.o, x.sort_order), array_agg(x.vname order by x.o, x.sort_order), array_agg(x.pname order by x.o, x.sort_order),
         array_agg(x.sku order by x.o, x.sort_order), array_agg(x.retail_price_cents order by x.o, x.sort_order)
    into v, vname, vprod, vsku, vprice
  from (select pv.id, pv.name vname, p.name pname, pv.sku, pv.retail_price_cents, pv.sort_order,
               case when p.name like 'Almofada%' then 1 when p.name like 'Jogo de Len%' then 2 when p.name like 'Kit de Ber%' then 3
                    when p.name like 'Kit Pano%' then 4 when p.name like 'Len%' then 5 when p.name like 'Ninho%' then 6 else 9 end o
          from product_variants pv join products p on p.id = pv.product_id where p.active and pv.active) x;

  for d in 0 .. 8 loop
    for k in 1 .. (case when d = 4 then 3 else 2 end) loop
      v_channel := case when d = 4 and k = 3 then 'ATACADO' when (d + k) % 3 = 0 then 'MERCADO_LIVRE' when (d + k) % 5 = 0 then 'SHOPEE' else 'SITE' end;
      v_created := case when d = 0 then now() - make_interval(hours => k * 2) else date_trunc('hour', now()) - make_interval(days => d, hours => 3 + k * 4) end;
      select * into v_prof from profiles where email = (case when v_channel = 'ATACADO' then 'revenda' when v_channel = 'SITE' then varejo[1 + (d + k) % 6] end) || '@demo.artbebe.invalid';
      v_ship := case v_channel when 'SITE' then 2890 when 'ATACADO' then 6500 else 0 end;
      insert into orders (customer_id, channel, pricing_mode, status, customer_snapshot, shipping_address, shipping_method, shipping_cents, shipping_cost_cents, created_at, internal_notes, external_order_id)
      values (v_prof.id, v_channel::sales_channel, case when v_channel = 'ATACADO' then 'ATACADO' else 'VAREJO' end::customer_type, 'AGUARDANDO_PAGAMENTO',
              jsonb_build_object('name', coalesce(case when v_channel = 'ATACADO' then 'Bebê & Cia Enxovais Ltda' end, v_prof.full_name, (array['Aline P.','Bianca N.','Cristina V.','Débora L.'])[1 + (d + k) % 4]),
                                 'email', v_prof.email, 'phone', v_prof.phone),
              jsonb_build_object('city', (array['São Paulo','Campinas','Curitiba','Santos'])[1 + (d + k) % 4], 'state', 'SP'),
              case v_channel when 'MERCADO_LIVRE' then 'Mercado Envios' when 'SHOPEE' then 'Shopee Xpress' when 'ATACADO' then 'Transportadora' else 'SEDEX' end,
              v_ship, greatest(v_ship - 300, 0), v_created, '[DEMONSTRAÇÃO]',
              case when v_channel in ('MERCADO_LIVRE', 'SHOPEE') then 'DEMO-' || (400000 + d * 10 + k) end)
      returning id into v_order;
      insert into demo_records (tbl, rec_id) values ('orders', v_order);
      v_sub := 0;
      v_nitems := case when v_channel = 'ATACADO' then 4 else 1 end;
      for idx in 1 .. v_nitems loop
        n := case when v_channel = 'ATACADO' then (array[15, 1, 9, 20])[idx] when (d + k) % 4 = 0 then 15 else (array[7, 3, 16, 10, 5, 12, 20, 8])[1 + (d * 3 + k) % 8] end;
        qty := case when v_channel = 'ATACADO' then 6 else 1 end;
        unit := case when v_channel = 'ATACADO' then coalesce((select unit_price_cents from wholesale_prices where variant_id = v[n] order by min_qty limit 1), vprice[n]) else vprice[n] end;
        insert into order_items (order_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents, total_cents, unit_cost_cents, requires_production, created_at)
        values (v_order, v[n], vprod[n], vname[n], vsku[n], qty, unit, unit * qty, public.variant_unit_cost(v[n]), true, v_created);
        v_sub := v_sub + unit * qty;
      end loop;
      update orders set subtotal_cents = v_sub, total_cents = v_sub + v_ship,
             payment_fee_cents = case when v_channel = 'SITE' then round(v_sub * 0.0399) else 0 end,
             marketplace_fee_cents = case v_channel when 'MERCADO_LIVRE' then round(v_sub * 0.16) + 600 when 'SHOPEE' then round(v_sub * 0.14) + 400 else 0 end,
             handling_business_days = 7, ship_by = v_created + interval '9 days', status = 'PAGO', paid_at = v_created + interval '1 hour'
       where id = v_order;
      if d >= 3 then
        update orders set status = 'ENVIADO', packed_at = v_created + interval '2 days', shipped_at = v_created + interval '2 days',
               tracking_code = case when v_channel in ('SITE', 'ATACADO') then 'QB' || lpad((912345 + d * 31 + k)::text, 9, '0') || 'BR' end
         where id = v_order;
      end if;
    end loop;
  end loop;
  delete from notification_queue where order_id in (select rec_id from demo_records where tbl = 'orders');

  -- Saldo inicial e repasses das vendas na conta bancária (fora do resultado: categoria Transferência)
  select id into v_banco from finance_accounts where name ilike 'Conta banc%' limit 1;
  insert into finance_entries (kind, description, category, counterpart, amount_cents, due_date, paid_at, account_id, payment_method, notes)
  values ('RECEBER', 'Saldo trazido do banco', 'Transferência', 'Conta da empresa', 1200000, (date_trunc('month', current_date) - interval '2 months')::date,
          (date_trunc('month', current_date) - interval '2 months')::date, v_banco, 'PIX', '[DEMONSTRAÇÃO]')
  returning id into v_id;
  insert into demo_records (tbl, rec_id) values ('finance_entries', v_id);
  for m in select generate_series(date_trunc('month', current_date) - interval '2 months', date_trunc('month', current_date), interval '1 month')::date loop
    insert into finance_entries (kind, description, category, counterpart, amount_cents, due_date, paid_at, account_id, payment_method, notes)
    select 'RECEBER', 'Repasse das vendas do mês', 'Transferência', 'Site, marketplaces e revendas', sum(o.total_cents - o.payment_fee_cents - o.marketplace_fee_cents)::int,
           least((m + interval '1 month - 1 day')::date, current_date), least((m + interval '1 month - 1 day')::date, current_date), v_banco, 'PIX', '[DEMONSTRAÇÃO]'
      from orders o join demo_records r on r.rec_id = o.id and r.tbl = 'orders'
     where o.paid_at >= m and o.paid_at < m + interval '1 month' and o.status <> 'CANCELADO'
    having sum(o.total_cents) > 0
    returning id into v_id;
    if v_id is not null then insert into demo_records (tbl, rec_id) values ('finance_entries', v_id); end if;
    v_id := null;
  end loop;
end $$;
revoke execute on function public.demo_seed_mes_atual() from public, anon, authenticated;

alter function public.admin_seed_demo() rename to demo_seed_v2;
revoke execute on function public.demo_seed_v2() from public, anon, authenticated;

create or replace function public.admin_seed_demo()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN') then raise exception 'Só o dono pode carregar a demonstração' using errcode = '42501'; end if;
  perform public.demo_seed_v2();
  perform public.demo_seed_mes_atual();
  return public.admin_demo_status();
end $$;
revoke execute on function public.admin_seed_demo() from public, anon;
grant execute on function public.admin_seed_demo() to authenticated;

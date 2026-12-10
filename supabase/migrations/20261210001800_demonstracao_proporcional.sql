-- Demonstração na escala de uma fábrica pequena: mais pedidos ao longo dos 70 dias,
-- despesas menores e custo das peças em 30% do preço, para o resultado do mês ficar realista.
-- admin_seed_demo() passa a chamar a carga base (demo_seed_base) e depois faz estes ajustes.

alter function public.admin_seed_demo() rename to demo_seed_base;
revoke execute on function public.demo_seed_base() from public, anon, authenticated;

create or replace function public.admin_seed_demo()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid[]; vname text[]; vprod text[]; vsku text[]; vprice int[];
  varejo text[] := array['juliana','mariana','camila','patricia','fernanda','renata'];
  d int; k int; n int; idx int; qty int; unit int; v_sub int; v_ship int;
  v_order uuid; v_created timestamptz; v_channel text; v_email text; v_prof profiles; v_name text;
  v_status text; v_nitems int;
begin
  if not public.has_role('ADMIN') then raise exception 'Só o dono pode carregar a demonstração' using errcode = '42501'; end if;
  perform public.demo_seed_base();

  -- Custo das peças: entrada a 24% e mão de obra a 6% do preço de varejo
  update inventory_items i set unit_cost_cents = round(pv.retail_price_cents * 0.24)
    from product_variants pv where pv.id = i.variant_id and i.id in (select rec_id from demo_records where tbl = 'inventory_items');
  update variant_costs vc set labor_cost_cents = round(pv.retail_price_cents * 0.06)
    from product_variants pv where pv.id = vc.variant_id and vc.variant_id in (select rec_id from demo_records where tbl = 'variant_costs');

  -- Despesas de uma fábrica pequena (cerca de 45% do que a carga base lançou)
  update finance_entries set amount_cents = round(amount_cents * 0.45 / 1000) * 1000
   where id in (select rec_id from demo_records where tbl = 'finance_entries') and kind = 'PAGAR';

  select array_agg(x.id order by x.o, x.sort_order), array_agg(x.vname order by x.o, x.sort_order), array_agg(x.pname order by x.o, x.sort_order),
         array_agg(x.sku order by x.o, x.sort_order), array_agg(x.retail_price_cents order by x.o, x.sort_order)
    into v, vname, vprod, vsku, vprice
  from (select pv.id, pv.name vname, p.name pname, pv.sku, pv.retail_price_cents, pv.sort_order,
               case when p.name like 'Almofada%' then 1 when p.name like 'Jogo de Len%' then 2 when p.name like 'Kit de Ber%' then 3
                    when p.name like 'Kit Pano%' then 4 when p.name like 'Len%' then 5 when p.name like 'Ninho%' then 6 else 9 end o
          from product_variants pv join products p on p.id = pv.product_id where p.active and pv.active) x;

  -- Pedidos já entregues ou enviados ao longo dos 70 dias (os recentes, em produção, vêm da carga base)
  for d in 9 .. 70 loop
    n := case when d % 7 in (0, 6) then 1 else 2 end + case when d % 5 = 0 then 1 else 0 end;
    for k in 1 .. n loop
      v_channel := case when d % 9 = 0 and k = 1 then 'ATACADO' when (d + k) % 4 = 0 then 'MERCADO_LIVRE' when (d + k) % 7 = 0 then 'SHOPEE'
                        when (d + k) % 11 = 0 then 'WHATSAPP' else 'SITE' end;
      v_created := date_trunc('hour', now()) - make_interval(days => d, hours => (d * 5 + k * 3) % 12);
      v_email := case when v_channel = 'ATACADO' then 'revenda' when v_channel = 'SITE' then varejo[1 + (d + k) % 6] end;
      select * into v_prof from profiles where email = v_email || '@demo.artbebe.invalid';
      v_name := coalesce(v_prof.full_name, (array['Aline P.','Bianca N.','Cristina V.','Débora L.','Elaine M.','Flávia R.','Giovana T.','Helô S.'])[1 + (d + k) % 8]);
      if v_channel = 'ATACADO' then v_name := 'Bebê & Cia Enxovais Ltda'; end if;
      v_ship := case v_channel when 'SITE' then 2890 when 'ATACADO' then 6500 else 0 end;

      insert into orders (customer_id, channel, pricing_mode, status, customer_snapshot, shipping_address, shipping_method, shipping_cents, shipping_cost_cents, created_at, internal_notes, external_order_id)
      values (v_prof.id, v_channel::sales_channel, case when v_channel = 'ATACADO' then 'ATACADO' else 'VAREJO' end::customer_type, 'AGUARDANDO_PAGAMENTO',
              jsonb_build_object('name', v_name, 'email', v_prof.email, 'phone', v_prof.phone),
              jsonb_build_object('city', (array['São Paulo','Campinas','Belo Horizonte','Curitiba','Rio de Janeiro','Santos','Ribeirão Preto','Salvador'])[1 + (d + k) % 8], 'state', 'SP'),
              case v_channel when 'MERCADO_LIVRE' then 'Mercado Envios' when 'SHOPEE' then 'Shopee Xpress' when 'ATACADO' then 'Transportadora' when 'WHATSAPP' then 'RETIRADA' else 'SEDEX' end,
              v_ship, greatest(v_ship - 300, 0), v_created, '[DEMONSTRAÇÃO]',
              case when v_channel in ('MERCADO_LIVRE', 'SHOPEE') then 'DEMO-' || (300000 + d * 10 + k) end)
      returning id into v_order;
      insert into demo_records (tbl, rec_id) values ('orders', v_order);

      v_sub := 0;
      v_nitems := case when v_channel = 'ATACADO' then 4 else 1 + (d + k) % 2 end;
      for idx in 1 .. v_nitems loop
        -- O Kit de Berço (15) aparece mais, o Lençol com Elástico (17-19) quase não vende
        n := case when (d + k + idx) % 5 = 0 then 15 else 1 + ((d * 13 + k * 7 + idx * 3) % 20) end;
        if n between 17 and 19 and (d + idx) % 6 <> 0 then n := 7 + (d % 8); end if;
        qty := case when v_channel = 'ATACADO' then 6 else 1 end;
        unit := case when v_channel = 'ATACADO' then coalesce((select unit_price_cents from wholesale_prices where variant_id = v[n] order by min_qty limit 1), vprice[n]) else vprice[n] end;
        insert into order_items (order_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents, total_cents, unit_cost_cents, requires_production, created_at)
        values (v_order, v[n], vprod[n], vname[n], vsku[n], qty, unit, unit * qty, public.variant_unit_cost(v[n]), true, v_created);
        v_sub := v_sub + unit * qty;
      end loop;
      v_status := case when d <= 12 then 'ENVIADO' else 'ENTREGUE' end;
      update orders set subtotal_cents = v_sub, total_cents = v_sub + v_ship,
             payment_fee_cents = case when v_channel = 'SITE' then round(v_sub * 0.0399) else 0 end,
             marketplace_fee_cents = case v_channel when 'MERCADO_LIVRE' then round(v_sub * 0.16) + 600 when 'SHOPEE' then round(v_sub * 0.14) + 400 else 0 end,
             handling_business_days = 7, ship_by = v_created + interval '9 days', status = 'PAGO', paid_at = v_created + interval '2 hours'
       where id = v_order;
      update orders set status = 'ENVIADO', packed_at = v_created + interval '5 days', shipped_at = v_created + interval '6 days',
             tracking_code = case when v_channel in ('SITE', 'ATACADO') then 'QB' || lpad((812345 + d * 31 + k)::text, 9, '0') || 'BR' end
       where id = v_order;
      if v_status = 'ENTREGUE' then
        update orders set status = 'ENTREGUE', delivered_at = v_created + interval '10 days' where id = v_order;
      end if;
    end loop;
  end loop;

  -- Custo dos itens já lançados acompanha o custo novo
  update order_items oi set unit_cost_cents = public.variant_unit_cost(oi.variant_id)
   where oi.order_id in (select rec_id from demo_records where tbl = 'orders');
  delete from notification_queue where order_id in (select rec_id from demo_records where tbl = 'orders');

  return public.admin_demo_status();
end $$;

revoke execute on function public.admin_seed_demo() from public, anon;
grant execute on function public.admin_seed_demo() to authenticated;

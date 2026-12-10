-- =============================================================================
-- Art Bebê — Migration 0004: permissões explícitas da Data API
-- Projetos novos do Supabase podem não dar acesso automático às tabelas para
-- os papéis anon/authenticated. Sem isso, o login funciona mas a leitura do
-- perfil falha ("permission denied for table profiles") e a conta fica
-- carregando. Este arquivo concede o acesso de forma explícita e refaz as
-- restrições da 0001. Pode rodar mais de uma vez.
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

-- O RLS continua decidindo QUAIS linhas cada um vê. Abaixo, o que nunca pode.
revoke update on public.profiles from anon, authenticated;
grant  update (full_name, phone, birth_date, accepts_whatsapp, accepts_marketing, baby_due_date) on public.profiles to authenticated;
revoke update on public.companies from anon, authenticated;
grant  update (trade_name, state_registration, state_registration_exempt, business_type, instagram) on public.companies to authenticated;
revoke insert, delete on public.profiles, public.companies from anon, authenticated;
revoke insert, update, delete on public.orders, public.order_items, public.payments, public.shipping_quotes, public.production_task_events from anon;
revoke insert, delete on public.orders, public.order_items, public.payments, public.shipping_quotes, public.production_task_events from authenticated;
revoke update on public.payments, public.shipping_quotes, public.production_task_events from authenticated;

revoke execute on function public.price_cart_for(uuid, jsonb)                                from public, anon, authenticated;
revoke execute on function public.evaluate_coupon(text, uuid, public.customer_type, int, int) from public, anon, authenticated;
revoke execute on function public.deduct_order_stock(uuid, public.stock_reason, boolean)     from public, anon, authenticated;
revoke execute on function public.restore_order_stock(uuid)                                  from public, anon, authenticated;
revoke execute on function public.create_production_tasks(uuid)                              from public, anon, authenticated;
revoke execute on function public.confirm_order_payment(uuid, text, text, public.payment_method, int, int, jsonb) from public, anon, authenticated;
revoke execute on function public.expire_unpaid_orders()                                     from public, anon, authenticated;
revoke execute on function public.handle_new_user()                                          from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, uuid, uuid, text, text, text)           from public, anon;
revoke execute on function public.import_marketplace_order(public.sales_channel, text, jsonb, jsonb, jsonb, timestamptz, int, int, int, timestamptz) from public, anon, authenticated;
revoke execute on function public.enqueue_stock_sync()                                       from public, anon, authenticated;
revoke execute on function public.attribute_campaign(), public.log_campaign_order()          from public, anon, authenticated;

-- Tabelas criadas depois desta migration já nascem com o acesso padrão.
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

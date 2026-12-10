-- Art Bebê — 0010: segredos internos no Vault + agendamento da fila de avisos (pg_net)
-- cron_secret: o pg_cron usa para chamar a função "notificar".
-- integration_secret: o integrador (Bling/Tiny/Make) manda no cabeçalho x-integration-secret; o dono vê no painel.
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'cron_secret', 'Chamada interna do pg_cron às Edge Functions');
  end if;
  if not exists (select 1 from vault.secrets where name = 'integration_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'integration_secret', 'Integrador de marketplaces (x-integration-secret)');
  end if;
end $$;

-- Só as Edge Functions (service_role) leem
create or replace function public.internal_secret(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name and p_name in ('cron_secret', 'integration_secret');
$$;
revoke execute on function public.internal_secret(text) from public, anon, authenticated;
grant execute on function public.internal_secret(text) to service_role;

-- O dono copia o segredo do integrador no painel
create or replace function public.admin_integration_secret() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role('ADMIN') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = 'integration_secret');
end $$;
revoke execute on function public.admin_integration_secret() from public, anon;
grant execute on function public.admin_integration_secret() to authenticated;

-- A cada 2 minutos, se houver aviso pendente, chama a função "notificar"
create or replace function public.dispatch_notifications() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from notification_queue where status = 'PENDENTE' and send_after <= now()) then return; end if;
  perform net.http_post(
    url := 'https://qvzdqpvwnfydwhzgydhp.supabase.co/functions/v1/notificar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', public.internal_secret('cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000);
end $$;
revoke execute on function public.dispatch_notifications() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname = 'enviar-avisos';
select cron.schedule('enviar-avisos', '*/2 * * * *', $$select public.dispatch_notifications()$$);

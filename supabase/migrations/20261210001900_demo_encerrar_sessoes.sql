-- Encerra as sessões das contas de demonstração (usado pela função "apresentacao" depois dos prints).
create or replace function public.end_demo_sessions()
returns int language plpgsql security definer set search_path = public, auth as $$
declare n int;
begin
  delete from auth.sessions where user_id in (select id from auth.users where email like '%@demo.artbebe.invalid');
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.end_demo_sessions() from public, anon, authenticated;
grant execute on function public.end_demo_sessions() to service_role;

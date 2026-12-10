-- Produção não precisa ver CPF, telefone, endereço e empresa dos clientes (LGPD: só quem atende vê).
-- Produção continua vendo o próprio perfil e os perfis da equipe (nome de quem lançou movimentos de estoque).
-- Os pedidos continuam com o nome no próprio pedido (customer_snapshot), necessário para o bordado.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('ADMIN', 'ATENDIMENTO') or (public.has_role('PRODUCAO') and role <> 'CLIENTE'));

drop policy if exists addresses_staff_read on public.addresses;
create policy addresses_staff_read on public.addresses for select to authenticated using (public.has_role('ADMIN', 'ATENDIMENTO'));

drop policy if exists companies_read on public.companies;
create policy companies_read on public.companies for select to authenticated
  using (profile_id = auth.uid() or public.has_role('ADMIN', 'ATENDIMENTO'));

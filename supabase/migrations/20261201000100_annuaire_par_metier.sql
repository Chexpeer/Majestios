-- Entreprises du bâtiment d'un département, comptées par métier (chiffres agrégés, aucune entreprise nommée).
create or replace function public.building_companies_by_trade(p_department text)
returns table (groupe text, nombre integer)
language sql stable security definer set search_path = '' as $$
  select left(c.naf, 5)::text, count(*)::integer
  from public.building_companies c
  where c.departement = upper(trim(p_department))
  group by 1
  order by 2 desc;
$$;
revoke all on function public.building_companies_by_trade(text) from public;
grant execute on function public.building_companies_by_trade(text) to anon, authenticated;

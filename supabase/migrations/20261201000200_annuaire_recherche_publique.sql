-- Annuaire public du bâtiment : recherche par département et métier.
-- Personnes morales uniquement (forme juridique hors 1xxx = entrepreneur individuel), département obligatoire, 20 résultats par page.
create or replace function public.search_building_companies(p_department text, p_naf text default null, p_offset integer default 0)
returns table (siren text, nom text, naf text, tranche_effectif text, date_creation date, commune text, code_postal text, departement text, total integer)
language sql stable security definer set search_path = '' as $$
  select c.siren, c.nom, c.naf, c.tranche_effectif, c.date_creation, c.commune, c.code_postal, c.departement, (count(*) over ())::integer
  from public.building_companies c
  where upper(trim(p_department)) ~ '^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$'
    and c.departement = upper(trim(p_department))
    and (p_naf is null or (p_naf ~ '^[0-9]{2}(\.[0-9]{2})?$' and c.naf like p_naf || '%'))
    and c.nom is not null
    and coalesce(c.forme_juridique, '') !~ '^1'
  order by c.tranche_effectif desc nulls last, c.nom
  limit 20 offset least(greatest(coalesce(p_offset, 0), 0), 400);
$$;
revoke all on function public.search_building_companies(text, text, integer) from public;
grant execute on function public.search_building_companies(text, text, integer) to anon, authenticated;

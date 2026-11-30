-- Vitrine publique des chantiers privés : sans SIREN ni adresse précise (données ouvertes SDES, entreprises uniquement).
create or replace function public.list_private_works(p_department text default null, p_destination smallint default null, p_offset integer default 0)
returns table (demandeur_nom text, localite text, departement text, destination_principale smallint, nature_projet smallint, surface_m2 integer, date_autorisation date)
language sql stable security definer set search_path = '' as $$
  select t.demandeur_nom, t.localite, t.departement, t.destination_principale, t.nature_projet, round(t.surface_locaux_creee_m2)::integer, t.date_autorisation
  from public.private_works_permits t
  where t.demandeur_nom is not null
    and (p_department is null or t.departement = upper(p_department))
    and (p_destination is null or t.destination_principale = p_destination)
    and t.date_autorisation >= current_date - interval '12 months'
    and coalesce(t.surface_locaux_creee_m2, 0) >= 500
  order by t.date_autorisation desc, t.surface_locaux_creee_m2 desc nulls last
  limit 10 offset least(greatest(coalesce(p_offset, 0), 0), 200);
$$;
create or replace function public.private_works_meta()
returns table (total bigint, derniere_synchro timestamptz)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.private_works_permits where coalesce(surface_locaux_creee_m2, 0) >= 500 and demandeur_nom is not null),
         (select last_successful_sync_at from public.official_data_sources where source_key = 'sdes_sitadel_locaux');
$$;
revoke all on function public.list_private_works(text, smallint, integer), public.private_works_meta() from public;
grant execute on function public.list_private_works(text, smallint, integer), public.private_works_meta() to anon, authenticated;

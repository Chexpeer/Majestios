-- Vitrine publique : les plus gros chantiers (surface) en tête, puis les plus récents.
create or replace function public.list_private_works(p_department text default null, p_destination smallint default null, p_offset integer default 0, p_famille text default null)
returns table (demandeur_nom text, localite text, departement text, destination_principale smallint, nature_projet smallint, surface_m2 integer, date_autorisation date, famille text, nb_logements integer)
language sql stable security definer set search_path = '' as $$
  select t.demandeur_nom, t.localite, t.departement, t.destination_principale, t.nature_projet,
         round(coalesce(t.surface_locaux_creee_m2, t.surface_habitable_m2))::integer, t.date_autorisation,
         case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end, t.nb_logements
  from public.private_works_permits t
  where t.demandeur_nom is not null
    and (p_department is null or t.departement = upper(p_department))
    and (p_destination is null or t.destination_principale = p_destination)
    and (p_famille is null or t.source_key = case p_famille when 'logements' then 'sdes_sitadel_logements' else 'sdes_sitadel_locaux' end)
    and t.date_autorisation >= current_date - interval '12 months'
    and ((t.source_key = 'sdes_sitadel_locaux' and coalesce(t.surface_locaux_creee_m2, 0) >= 500)
      or (t.source_key = 'sdes_sitadel_logements' and coalesce(t.nb_logements, 0) >= 5))
  order by coalesce(t.surface_locaux_creee_m2, t.surface_habitable_m2) desc nulls last, t.date_autorisation desc
  limit 10 offset least(greatest(coalesce(p_offset, 0), 0), 200);
$$;

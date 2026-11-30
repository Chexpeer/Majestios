-- Fiche détaillée des chantiers privés : champs supplémentaires pour l'affichage public.
-- L'adresse n'est exposée que pour une personne morale (forme juridique hors 1xxx = entrepreneur individuel / particulier).
drop function if exists public.list_private_works(text, smallint, integer, text);
create or replace function public.list_private_works(p_department text default null, p_destination smallint default null, p_offset integer default 0, p_famille text default null)
returns table (demandeur_nom text, localite text, departement text, destination_principale smallint, nature_projet smallint, surface_m2 integer, date_autorisation date, famille text, nb_logements integer, note integer, note_detail jsonb,
               code_postal text, adresse text, demandeur_siren text, demandeur_ape text, demandeur_forme_juridique text, superficie_terrain_m2 numeric, surfaces_creees jsonb, date_ouverture date, date_achevement date)
language sql stable security definer set search_path = '' as $$
  select q.demandeur_nom, q.localite, q.departement, q.destination_principale, q.nature_projet, q.surface_m2, q.date_autorisation, q.famille, q.nb_logements,
         (select sum(v::int) from jsonb_each_text(q.nd) e(k, v))::integer, q.nd,
         q.code_postal, q.adresse, q.demandeur_siren, q.demandeur_ape, q.demandeur_forme_juridique, q.superficie_terrain_m2, q.surfaces_creees, q.date_ouverture, q.date_achevement
  from (
    select t.demandeur_nom, t.localite, t.departement, t.destination_principale, t.nature_projet,
           round(coalesce(t.surface_locaux_creee_m2, t.surface_habitable_m2))::integer as surface_m2, t.date_autorisation,
           case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end as famille, t.nb_logements,
           public.private_works_note(case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end, t.surface_locaux_creee_m2, t.nb_logements, t.etat_dau, t.date_autorisation, t.nature_projet, t.demandeur_siren) as nd,
           t.code_postal::text as code_postal,
           case when t.demandeur_siren ~ '^[0-9]{9}$' and t.demandeur_forme_juridique::text !~ '^1' then t.adresse end as adresse,
           t.demandeur_siren::text as demandeur_siren, t.demandeur_ape::text as demandeur_ape, t.demandeur_forme_juridique::text as demandeur_forme_juridique,
           t.superficie_terrain_m2::numeric as superficie_terrain_m2, t.surfaces_creees, t.date_ouverture, t.date_achevement
    from public.private_works_permits t
    where t.demandeur_nom is not null
      and (p_department is null or t.departement = upper(p_department))
      and (p_destination is null or t.destination_principale = p_destination)
      and (p_famille is null or t.source_key = case p_famille when 'logements' then 'sdes_sitadel_logements' else 'sdes_sitadel_locaux' end)
      and t.date_autorisation >= current_date - interval '12 months'
      and ((t.source_key = 'sdes_sitadel_locaux' and coalesce(t.surface_locaux_creee_m2, 0) >= 500)
        or (t.source_key = 'sdes_sitadel_logements' and coalesce(t.nb_logements, 0) >= 5))
  ) q
  order by 10 desc nulls last, q.surface_m2 desc nulls last, q.date_autorisation desc
  limit 10 offset least(greatest(coalesce(p_offset, 0), 0), 200);
$$;
revoke all on function public.list_private_works(text, smallint, integer, text) from public;
grant execute on function public.list_private_works(text, smallint, integer, text) to anon, authenticated;

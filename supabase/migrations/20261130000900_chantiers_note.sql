-- Note /20 d'un chantier privé : uniquement à partir des données officielles du permis, détail vérifiable.
create or replace function public.private_works_note(p_famille text, p_surface numeric, p_logements integer, p_etat smallint, p_date date, p_nature smallint, p_siren text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'taille', case when p_famille = 'logements' then
        case when coalesce(p_logements,0) >= 100 then 10 when coalesce(p_logements,0) >= 50 then 8 when coalesce(p_logements,0) >= 20 then 6 when coalesce(p_logements,0) >= 10 then 5 when coalesce(p_logements,0) >= 5 then 3 else 0 end
      else
        case when coalesce(p_surface,0) >= 20000 then 10 when coalesce(p_surface,0) >= 5000 then 8 when coalesce(p_surface,0) >= 2000 then 6 when coalesce(p_surface,0) >= 1000 then 5 when coalesce(p_surface,0) >= 500 then 4 when coalesce(p_surface,0) >= 100 then 2 else 0 end
      end,
    'avancement', case when p_etat = 5 then 3 when p_etat = 2 then 1 else 0 end,
    'fraicheur', case when p_date is null then 0 when current_date - p_date <= 30 then 4 when current_date - p_date <= 90 then 3 when current_date - p_date <= 180 then 2 when current_date - p_date <= 365 then 1 else 0 end,
    'nature', case when p_nature = 1 then 2 when p_nature in (2,3) then 1 else 0 end,
    'demandeur', case when coalesce(p_siren,'') ~ '^[0-9]{9}$' then 1 else 0 end
  )
$$;
grant execute on function public.private_works_note(text, numeric, integer, smallint, date, smallint, text) to anon, authenticated;

drop function if exists public.list_private_works(text, smallint, integer, text);
create or replace function public.list_private_works(p_department text default null, p_destination smallint default null, p_offset integer default 0, p_famille text default null)
returns table (demandeur_nom text, localite text, departement text, destination_principale smallint, nature_projet smallint, surface_m2 integer, date_autorisation date, famille text, nb_logements integer, note integer, note_detail jsonb)
language sql stable security definer set search_path = '' as $$
  select q.demandeur_nom, q.localite, q.departement, q.destination_principale, q.nature_projet, q.surface_m2, q.date_autorisation, q.famille, q.nb_logements,
         (select sum(v::int) from jsonb_each_text(q.nd) e(k, v))::integer, q.nd
  from (
    select t.demandeur_nom, t.localite, t.departement, t.destination_principale, t.nature_projet,
           round(coalesce(t.surface_locaux_creee_m2, t.surface_habitable_m2))::integer as surface_m2, t.date_autorisation,
           case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end as famille, t.nb_logements,
           public.private_works_note(case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end, t.surface_locaux_creee_m2, t.nb_logements, t.etat_dau, t.date_autorisation, t.nature_projet, t.demandeur_siren) as nd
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

drop function if exists public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer, text, integer);
create or replace function public.cheexpeer_chantiers_liste(p_departement text default null, p_destination smallint default null, p_surface_min numeric default 100, p_mois integer default 12, p_limit integer default 30, p_famille text default null, p_logements_min integer default 5)
returns table (num_dau text, date_autorisation date, etat_dau smallint, departement text, localite text, code_postal text, adresse text, demandeur_nom text, demandeur_siren text,
               destination_principale smallint, nature_projet smallint, surface_locaux_creee_m2 numeric, surfaces_creees jsonb, famille text, nb_logements integer, surface_habitable_m2 numeric, note integer, note_detail jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.caller_internal_rank() is null then raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  return query
  select q.num_dau, q.date_autorisation, q.etat_dau, q.departement, q.localite, q.code_postal, q.adresse, q.demandeur_nom, q.demandeur_siren,
         q.destination_principale, q.nature_projet, q.surface_locaux_creee_m2, q.surfaces_creees, q.famille, q.nb_logements, q.surface_habitable_m2,
         (select sum(v::int) from jsonb_each_text(q.nd) e(k, v))::integer, q.nd
  from (
    select t.num_dau, t.date_autorisation, t.etat_dau, t.departement, t.localite, t.code_postal, t.adresse, t.demandeur_nom, t.demandeur_siren,
           t.destination_principale, t.nature_projet, t.surface_locaux_creee_m2, t.surfaces_creees,
           case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end as famille, t.nb_logements, t.surface_habitable_m2,
           public.private_works_note(case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end, t.surface_locaux_creee_m2, t.nb_logements, t.etat_dau, t.date_autorisation, t.nature_projet, t.demandeur_siren) as nd
    from public.private_works_permits t
    where (p_departement is null or t.departement = upper(p_departement))
      and (p_destination is null or t.destination_principale = p_destination)
      and (p_famille is null or t.source_key = case p_famille when 'logements' then 'sdes_sitadel_logements' else 'sdes_sitadel_locaux' end)
      and ((t.source_key = 'sdes_sitadel_locaux' and coalesce(t.surface_locaux_creee_m2, 0) >= coalesce(p_surface_min, 0))
        or (t.source_key = 'sdes_sitadel_logements' and coalesce(t.nb_logements, 0) >= coalesce(p_logements_min, 5)))
      and t.date_autorisation >= (current_date - make_interval(months => least(greatest(coalesce(p_mois, 12), 1), 24)))
      and t.demandeur_nom is not null
  ) q
  order by 17 desc nulls last, q.date_autorisation desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
end $$;
revoke all on function public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer, text, integer) from public, anon;
grant execute on function public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer, text, integer) to authenticated;

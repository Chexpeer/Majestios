-- Lecture des chantiers privés (permis de construire) pour l'équipe interne : lecture seule.
create or replace function public.cheexpeer_chantiers_liste(p_departement text default null, p_destination smallint default null, p_surface_min numeric default 100, p_mois integer default 12, p_limit integer default 30)
returns table (num_dau text, date_autorisation date, etat_dau smallint, departement text, localite text, code_postal text, adresse text, demandeur_nom text, demandeur_siren text,
               destination_principale smallint, nature_projet smallint, surface_locaux_creee_m2 numeric, surfaces_creees jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.caller_internal_rank() is null then raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  return query
  select t.num_dau, t.date_autorisation, t.etat_dau, t.departement, t.localite, t.code_postal, t.adresse, t.demandeur_nom, t.demandeur_siren,
         t.destination_principale, t.nature_projet, t.surface_locaux_creee_m2, t.surfaces_creees
  from public.private_works_permits t
  where (p_departement is null or t.departement = upper(p_departement))
    and (p_destination is null or t.destination_principale = p_destination)
    and coalesce(t.surface_locaux_creee_m2, 0) >= coalesce(p_surface_min, 0)
    and t.date_autorisation >= (current_date - make_interval(months => least(greatest(coalesce(p_mois, 12), 1), 24)))
    and t.demandeur_nom is not null
  order by t.date_autorisation desc, t.surface_locaux_creee_m2 desc nulls last
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
end $$;
revoke all on function public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer) from public, anon;
grant execute on function public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer) to authenticated;

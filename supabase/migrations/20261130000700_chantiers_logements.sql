-- Chantiers privés, 2e famille : permis de logements neufs (SDES Sitadel « logements »), personnes morales, au moins 5 logements.
alter table public.private_works_permits
  add column if not exists nb_logements integer,
  add column if not exists nb_logements_collectifs integer,
  add column if not exists nb_logements_individuels integer,
  add column if not exists surface_habitable_m2 numeric;
create index if not exists private_works_source_idx on public.private_works_permits (source_key, departement, date_autorisation desc);

insert into public.official_data_sources
  (source_key, display_name, authority_name, source_kind, official_homepage, api_documentation_url, access_mode, connector_status, refresh_policy, notes)
values
  ('sdes_sitadel_logements', 'Permis de construire — logements neufs', 'SDES (ministère de la Transition écologique)', 'open_data',
   'https://www.data.gouv.fr/fr/datasets/689c42fa521ccf80ce954f83/',
   'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/8b35affb-55fc-4c1f-915b-7750f974446a',
   'api', 'active', 'Synchronisation côté serveur, reprise possible ; fenêtre glissante de 12 mois, au moins 5 logements créés, demandeur personne morale ; les permis qui sortent de la fenêtre sont retirés.',
   'Chantiers privés (logements neufs) : promoteurs, lotisseurs, bailleurs ; nombre de logements, surface habitable.')
on conflict (source_key) do nothing;
update public.official_data_sources set last_successful_sync_at = null where source_key = 'sdes_sitadel_logements' and last_successful_sync_at is not null and not exists (select 1 from public.private_works_permits where source_key = 'sdes_sitadel_logements');

-- La fin de synchronisation des locaux ne doit retirer que les permis de locaux.
create or replace function public.cheexpeer_chantiers_finish(p_run uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.private_works_permits where source_key = 'sdes_sitadel_locaux' and vu_run is distinct from p_run;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.cheexpeer_chantiers_upsert_v2(p_run uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.private_works_permits as t
    (num_dau, source_key, type_dau, etat_dau, date_autorisation, date_ouverture, date_achevement, departement, commune_insee, localite, code_postal, adresse,
     demandeur_nom, demandeur_siren, demandeur_siret, demandeur_ape, demandeur_forme_juridique, nature_projet, destination_principale,
     surface_locaux_creee_m2, surfaces_creees, superficie_terrain_m2, nb_logements, nb_logements_collectifs, nb_logements_individuels, surface_habitable_m2, vu_run)
  select distinct on (r.num_dau) r.num_dau, r.source_key, r.type_dau, r.etat_dau, r.date_autorisation, r.date_ouverture, r.date_achevement, r.departement, r.commune_insee, r.localite, r.code_postal, r.adresse,
         r.demandeur_nom, r.demandeur_siren, r.demandeur_siret, r.demandeur_ape, r.demandeur_forme_juridique, r.nature_projet, r.destination_principale,
         r.surface_locaux_creee_m2, coalesce(r.surfaces_creees, '{}'::jsonb), r.superficie_terrain_m2, r.nb_logements, r.nb_logements_collectifs, r.nb_logements_individuels, r.surface_habitable_m2, p_run
  from jsonb_to_recordset(p_rows) as r(num_dau text, source_key text, type_dau text, etat_dau smallint, date_autorisation date, date_ouverture date, date_achevement date,
         departement text, commune_insee text, localite text, code_postal text, adresse text, demandeur_nom text, demandeur_siren text, demandeur_siret text,
         demandeur_ape text, demandeur_forme_juridique integer, nature_projet smallint, destination_principale smallint,
         surface_locaux_creee_m2 numeric, surfaces_creees jsonb, superficie_terrain_m2 numeric, nb_logements integer, nb_logements_collectifs integer, nb_logements_individuels integer, surface_habitable_m2 numeric)
  where r.num_dau is not null and length(r.num_dau) > 5 and r.source_key in ('sdes_sitadel_locaux', 'sdes_sitadel_logements')
  order by r.num_dau
  on conflict (num_dau) do update set
    source_key = excluded.source_key, type_dau = excluded.type_dau, etat_dau = excluded.etat_dau, date_autorisation = excluded.date_autorisation,
    date_ouverture = excluded.date_ouverture, date_achevement = excluded.date_achevement, departement = excluded.departement,
    commune_insee = excluded.commune_insee, localite = excluded.localite, code_postal = excluded.code_postal, adresse = excluded.adresse,
    demandeur_nom = excluded.demandeur_nom, demandeur_siren = excluded.demandeur_siren, demandeur_siret = excluded.demandeur_siret,
    demandeur_ape = excluded.demandeur_ape, demandeur_forme_juridique = excluded.demandeur_forme_juridique,
    nature_projet = excluded.nature_projet, destination_principale = excluded.destination_principale,
    surface_locaux_creee_m2 = excluded.surface_locaux_creee_m2, surfaces_creees = excluded.surfaces_creees,
    superficie_terrain_m2 = excluded.superficie_terrain_m2, nb_logements = excluded.nb_logements, nb_logements_collectifs = excluded.nb_logements_collectifs,
    nb_logements_individuels = excluded.nb_logements_individuels, surface_habitable_m2 = excluded.surface_habitable_m2,
    vu_run = excluded.vu_run, observed_at = now(), updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.cheexpeer_chantiers_finish_v2(p_run uuid, p_source text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_source not in ('sdes_sitadel_locaux', 'sdes_sitadel_logements') then raise exception 'SOURCE_INCONNUE'; end if;
  delete from public.private_works_permits where source_key = p_source and vu_run is distinct from p_run;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cheexpeer_chantiers_upsert_v2(uuid, jsonb), public.cheexpeer_chantiers_finish_v2(uuid, text) from public, anon, authenticated;
grant execute on function public.cheexpeer_chantiers_upsert_v2(uuid, jsonb), public.cheexpeer_chantiers_finish_v2(uuid, text) to service_role;

-- Lecture interne (Cheexpeer) : filtre par famille.
drop function if exists public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer);
create or replace function public.cheexpeer_chantiers_liste(p_departement text default null, p_destination smallint default null, p_surface_min numeric default 100, p_mois integer default 12, p_limit integer default 30, p_famille text default null, p_logements_min integer default 5)
returns table (num_dau text, date_autorisation date, etat_dau smallint, departement text, localite text, code_postal text, adresse text, demandeur_nom text, demandeur_siren text,
               destination_principale smallint, nature_projet smallint, surface_locaux_creee_m2 numeric, surfaces_creees jsonb, famille text, nb_logements integer, surface_habitable_m2 numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.caller_internal_rank() is null then raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  return query
  select t.num_dau, t.date_autorisation, t.etat_dau, t.departement, t.localite, t.code_postal, t.adresse, t.demandeur_nom, t.demandeur_siren,
         t.destination_principale, t.nature_projet, t.surface_locaux_creee_m2, t.surfaces_creees,
         case t.source_key when 'sdes_sitadel_logements' then 'logements' else 'locaux' end, t.nb_logements, t.surface_habitable_m2
  from public.private_works_permits t
  where (p_departement is null or t.departement = upper(p_departement))
    and (p_destination is null or t.destination_principale = p_destination)
    and (p_famille is null or t.source_key = case p_famille when 'logements' then 'sdes_sitadel_logements' else 'sdes_sitadel_locaux' end)
    and ((t.source_key = 'sdes_sitadel_locaux' and coalesce(t.surface_locaux_creee_m2, 0) >= coalesce(p_surface_min, 0))
      or (t.source_key = 'sdes_sitadel_logements' and coalesce(t.nb_logements, 0) >= coalesce(p_logements_min, 5)))
    and t.date_autorisation >= (current_date - make_interval(months => least(greatest(coalesce(p_mois, 12), 1), 24)))
    and t.demandeur_nom is not null
  order by t.date_autorisation desc, t.surface_locaux_creee_m2 desc nulls last, t.nb_logements desc nulls last
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
end $$;
revoke all on function public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer, text, integer) from public, anon;
grant execute on function public.cheexpeer_chantiers_liste(text, smallint, numeric, integer, integer, text, integer) to authenticated;

-- Alertes : même règle de seuil pour les deux familles.
create or replace function public.cheexpeer_chantiers_nouveaux(p_departement text, p_destination smallint, p_surface_min numeric, p_depuis timestamptz)
returns table (num_dau text, date_autorisation date, departement text, localite text, demandeur_nom text, demandeur_siren text, destination_principale smallint, surface_locaux_creee_m2 numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.caller_internal_rank() is null then raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  return query
  select t.num_dau, t.date_autorisation, t.departement, t.localite, t.demandeur_nom, t.demandeur_siren, t.destination_principale, t.surface_locaux_creee_m2
  from public.private_works_permits t
  where t.first_seen_at > p_depuis
    and (p_departement is null or t.departement = upper(p_departement))
    and (p_destination is null or t.destination_principale = p_destination)
    and ((t.source_key = 'sdes_sitadel_locaux' and coalesce(t.surface_locaux_creee_m2, 0) >= coalesce(p_surface_min, 100))
      or (t.source_key = 'sdes_sitadel_logements' and coalesce(t.nb_logements, 0) >= 5))
    and t.demandeur_nom is not null
  order by t.first_seen_at desc, t.surface_locaux_creee_m2 desc nulls last
  limit 50;
end $$;

-- Vitrine publique : filtre par famille (bâtiments d'activité ≥ 500 m², logements ≥ 5).
drop function if exists public.list_private_works(text, smallint, integer);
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
  order by t.date_autorisation desc, coalesce(t.surface_locaux_creee_m2, t.surface_habitable_m2) desc nulls last
  limit 10 offset least(greatest(coalesce(p_offset, 0), 0), 200);
$$;
drop function if exists public.private_works_meta();
create or replace function public.private_works_meta()
returns table (total bigint, derniere_synchro timestamptz, total_logements bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.private_works_permits where source_key = 'sdes_sitadel_locaux' and coalesce(surface_locaux_creee_m2, 0) >= 500 and demandeur_nom is not null),
         (select max(last_successful_sync_at) from public.official_data_sources where source_key in ('sdes_sitadel_locaux', 'sdes_sitadel_logements')),
         (select count(*) from public.private_works_permits where source_key = 'sdes_sitadel_logements' and coalesce(nb_logements, 0) >= 5 and demandeur_nom is not null);
$$;
revoke all on function public.list_private_works(text, smallint, integer, text), public.private_works_meta() from public;
grant execute on function public.list_private_works(text, smallint, integer, text), public.private_works_meta() to anon, authenticated;

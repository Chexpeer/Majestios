-- Chantiers privés : permis de construire (locaux non résidentiels) publiés chaque mois par le SDES (base Sitadel).
-- Seuls les permis déposés par des personnes morales sont publiés : aucun particulier.
create table if not exists public.private_works_permits (
  num_dau text primary key,
  type_dau text,
  etat_dau smallint not null,                 -- 2 autorisé, 5 commencé, 6 achevé (vérifié sur les dates du fichier)
  date_autorisation date,
  date_ouverture date,
  date_achevement date,
  departement text,
  commune_insee text,
  localite text,
  code_postal text,
  adresse text,
  demandeur_nom text,
  demandeur_siren text,
  demandeur_siret text,
  demandeur_ape text,
  demandeur_forme_juridique integer,
  nature_projet smallint,                     -- 1 nouvelle construction, 2 travaux sur construction existante
  destination_principale smallint,            -- 2 hébergement hôtelier, 3 bureaux, 4 commerce, 5 artisanat, 6 industrie, 7 agricole, 8 entrepôt, 9 service public
  surface_locaux_creee_m2 numeric,
  surfaces_creees jsonb not null default '{}'::jsonb,
  superficie_terrain_m2 numeric,
  source_key text not null default 'sdes_sitadel_locaux',
  vu_run uuid,
  observed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists private_works_departement_idx on public.private_works_permits (departement, date_autorisation desc);
create index if not exists private_works_siren_idx on public.private_works_permits (demandeur_siren);
create index if not exists private_works_destination_idx on public.private_works_permits (destination_principale);
alter table public.private_works_permits enable row level security;
revoke all on public.private_works_permits from anon, authenticated;

insert into public.official_data_sources
  (source_key, display_name, authority_name, source_kind, official_homepage, api_documentation_url, access_mode, connector_status, refresh_policy, notes)
values
  ('sdes_sitadel_locaux', 'Permis de construire — locaux non résidentiels', 'SDES (ministère de la Transition écologique)', 'open_data',
   'https://www.data.gouv.fr/fr/datasets/689c42fa521ccf80ce954f83/',
   'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/f8f0700f-806c-40a7-83b1-f21cf507e7c4',
   'api', 'active', 'Synchronisation côté serveur, reprise possible ; fenêtre glissante de 12 mois, au moins 100 m² de locaux créés, les permis qui sortent de la fenêtre sont retirés.',
   'Chantiers privés : demandeur (personnes morales), adresse du terrain, nature, destination, surfaces.')
on conflict (source_key) do nothing;

create or replace function public.cheexpeer_chantiers_upsert(p_run uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.private_works_permits as t
    (num_dau, type_dau, etat_dau, date_autorisation, date_ouverture, date_achevement, departement, commune_insee, localite, code_postal, adresse,
     demandeur_nom, demandeur_siren, demandeur_siret, demandeur_ape, demandeur_forme_juridique, nature_projet, destination_principale,
     surface_locaux_creee_m2, surfaces_creees, superficie_terrain_m2, vu_run)
  select distinct on (r.num_dau) r.num_dau, r.type_dau, r.etat_dau, r.date_autorisation, r.date_ouverture, r.date_achevement, r.departement, r.commune_insee, r.localite, r.code_postal, r.adresse,
         r.demandeur_nom, r.demandeur_siren, r.demandeur_siret, r.demandeur_ape, r.demandeur_forme_juridique, r.nature_projet, r.destination_principale,
         r.surface_locaux_creee_m2, coalesce(r.surfaces_creees, '{}'::jsonb), r.superficie_terrain_m2, p_run
  from jsonb_to_recordset(p_rows) as r(num_dau text, type_dau text, etat_dau smallint, date_autorisation date, date_ouverture date, date_achevement date,
         departement text, commune_insee text, localite text, code_postal text, adresse text, demandeur_nom text, demandeur_siren text, demandeur_siret text,
         demandeur_ape text, demandeur_forme_juridique integer, nature_projet smallint, destination_principale smallint,
         surface_locaux_creee_m2 numeric, surfaces_creees jsonb, superficie_terrain_m2 numeric)
  where r.num_dau is not null and length(r.num_dau) > 5
  order by r.num_dau
  on conflict (num_dau) do update set
    type_dau = excluded.type_dau, etat_dau = excluded.etat_dau, date_autorisation = excluded.date_autorisation,
    date_ouverture = excluded.date_ouverture, date_achevement = excluded.date_achevement, departement = excluded.departement,
    commune_insee = excluded.commune_insee, localite = excluded.localite, code_postal = excluded.code_postal, adresse = excluded.adresse,
    demandeur_nom = excluded.demandeur_nom, demandeur_siren = excluded.demandeur_siren, demandeur_siret = excluded.demandeur_siret,
    demandeur_ape = excluded.demandeur_ape, demandeur_forme_juridique = excluded.demandeur_forme_juridique,
    nature_projet = excluded.nature_projet, destination_principale = excluded.destination_principale,
    surface_locaux_creee_m2 = excluded.surface_locaux_creee_m2, surfaces_creees = excluded.surfaces_creees,
    superficie_terrain_m2 = excluded.superficie_terrain_m2, vu_run = excluded.vu_run, observed_at = now(), updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.cheexpeer_chantiers_finish(p_run uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.private_works_permits where vu_run is distinct from p_run;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.cheexpeer_chantiers_upsert(uuid, jsonb), public.cheexpeer_chantiers_finish(uuid) from public, anon, authenticated;
grant execute on function public.cheexpeer_chantiers_upsert(uuid, jsonb), public.cheexpeer_chantiers_finish(uuid) to service_role;

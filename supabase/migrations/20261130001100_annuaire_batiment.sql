-- Annuaire du bâtiment : entreprises actives du BTP (NAF 41, 42, 43), copie locale de l'annuaire officiel (DINUM, données Sirene).
-- Jamais lisible depuis le navigateur ; les entreprises non diffusibles sont écartées ; mise à jour mensuelle avec reprise.
create table if not exists public.building_companies (
  siren text primary key check (siren ~ '^[0-9]{9}$'),
  siret_siege text check (siret_siege ~ '^[0-9]{14}$'),
  nom text,
  naf text,
  forme_juridique text,
  tranche_effectif text,
  categorie text,
  date_creation date,
  adresse text,
  code_postal text,
  commune text,
  departement text,
  latitude double precision,
  longitude double precision,
  source_key text not null default 'dinum_annuaire_btp',
  vu_run uuid,
  observed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists building_companies_dep_naf_idx on public.building_companies (departement, naf);
create index if not exists building_companies_naf_idx on public.building_companies (naf);
alter table public.building_companies enable row level security;
revoke all on public.building_companies from anon, authenticated;

create table if not exists public.naf_batiment (code text primary key, libelle text not null);
insert into public.naf_batiment (code, libelle) values
 ('41.10A','Promotion immobilière de logements'),('41.10B','Promotion immobilière de bureaux'),('41.10C','Promotion immobilière d''autres bâtiments'),('41.10D','Supports juridiques de programmes'),
 ('41.20A','Construction de maisons individuelles'),('41.20B','Construction d''autres bâtiments'),
 ('42.11Z','Construction de routes et autoroutes'),('42.12Z','Construction de voies ferrées'),('42.13A','Construction d''ouvrages d''art'),('42.13B','Construction et entretien de tunnels'),
 ('42.21Z','Construction de réseaux pour fluides'),('42.22Z','Construction de réseaux électriques et de télécommunications'),('42.91Z','Construction d''ouvrages maritimes et fluviaux'),('42.99Z','Construction d''autres ouvrages de génie civil'),
 ('43.11Z','Travaux de démolition'),('43.12A','Travaux de terrassement courants et travaux préparatoires'),('43.12B','Travaux de terrassement spécialisés ou de grande masse'),('43.13Z','Forages et sondages'),
 ('43.21A','Travaux d''installation électrique dans tous locaux'),('43.21B','Travaux d''installation électrique sur la voie publique'),('43.22A','Travaux d''installation d''eau et de gaz en tous locaux'),
 ('43.22B','Travaux d''installation d''équipements thermiques et de climatisation'),('43.29A','Travaux d''isolation'),('43.29B','Autres travaux d''installation n.c.a.'),
 ('43.31Z','Travaux de plâtrerie'),('43.32A','Travaux de menuiserie bois et PVC'),('43.32B','Travaux de menuiserie métallique et serrurerie'),('43.32C','Agencement de lieux de vente'),
 ('43.33Z','Travaux de revêtement des sols et des murs'),('43.34Z','Travaux de peinture et vitrerie'),('43.39Z','Autres travaux de finition'),
 ('43.91A','Travaux de charpente'),('43.91B','Travaux de couverture par éléments'),('43.99A','Travaux d''étanchéification'),('43.99B','Travaux de montage de structures métalliques'),
 ('43.99C','Travaux de maçonnerie générale et gros œuvre de bâtiment'),('43.99D','Autres travaux spécialisés de construction'),('43.99E','Location avec opérateur de matériel de construction')
on conflict (code) do update set libelle = excluded.libelle;
alter table public.naf_batiment enable row level security;
create policy naf_batiment_lecture on public.naf_batiment for select to anon, authenticated using (true);
grant select on public.naf_batiment to anon, authenticated;

insert into public.official_data_sources
  (source_key, display_name, authority_name, source_kind, official_homepage, api_documentation_url, access_mode, connector_status, refresh_policy, notes)
values
  ('dinum_annuaire_btp', 'Annuaire des entreprises du bâtiment', 'DINUM (données Sirene, INSEE)', 'open_data',
   'https://annuaire-entreprises.data.gouv.fr/', 'https://recherche-entreprises.api.gouv.fr/docs/',
   'api', 'active', 'Synchronisation côté serveur, reprise possible ; entreprises actives des codes NAF 41.20, 42 et 43, siège, diffusion publique uniquement ; celles qui disparaissent sont retirées.',
   'Entreprises du bâtiment et des travaux publics : activité, forme juridique, effectif, siège.')
on conflict (source_key) do nothing;

create or replace function public.cheexpeer_btp_upsert(p_run uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.building_companies as t (siren, siret_siege, nom, naf, forme_juridique, tranche_effectif, categorie, date_creation, adresse, code_postal, commune, departement, latitude, longitude, vu_run)
  select distinct on (r.siren) r.siren, r.siret_siege, r.nom, r.naf, r.forme_juridique, r.tranche_effectif, r.categorie, r.date_creation, r.adresse, r.code_postal, r.commune, r.departement, r.latitude, r.longitude, p_run
  from jsonb_to_recordset(p_rows) as r(siren text, siret_siege text, nom text, naf text, forme_juridique text, tranche_effectif text, categorie text, date_creation date, adresse text, code_postal text, commune text, departement text, latitude double precision, longitude double precision)
  where r.siren ~ '^[0-9]{9}$'
  order by r.siren
  on conflict (siren) do update set siret_siege = excluded.siret_siege, nom = excluded.nom, naf = excluded.naf, forme_juridique = excluded.forme_juridique,
    tranche_effectif = excluded.tranche_effectif, categorie = excluded.categorie, date_creation = excluded.date_creation, adresse = excluded.adresse,
    code_postal = excluded.code_postal, commune = excluded.commune, departement = excluded.departement, latitude = excluded.latitude, longitude = excluded.longitude,
    vu_run = excluded.vu_run, observed_at = now(), updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.cheexpeer_btp_finish(p_run uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.building_companies where vu_run is distinct from p_run;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cheexpeer_btp_upsert(uuid, jsonb), public.cheexpeer_btp_finish(uuid) from public, anon, authenticated;
grant execute on function public.cheexpeer_btp_upsert(uuid, jsonb), public.cheexpeer_btp_finish(uuid) to service_role;

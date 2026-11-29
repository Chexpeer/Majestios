-- Base nationale des entreprises RGE (ADEME) : copie locale, mise à jour côté serveur, jamais lisible depuis le navigateur.
create table public.company_rge_contacts (
  siret text primary key check (siret ~ '^[0-9]{14}$'),
  siren text not null check (siren ~ '^[0-9]{9}$'),
  nom text,
  adresse text,
  code_postal text,
  commune text,
  departement text,
  telephone text,
  email text,
  site_web text,
  fiche_qualitenr text,
  latitude double precision,
  longitude double precision,
  domaines text[] not null default '{}',
  source_key text not null default 'ademe_rge',
  vu_run uuid,
  observed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index company_rge_siren_idx on public.company_rge_contacts (siren);
create index company_rge_departement_idx on public.company_rge_contacts (departement);
create index company_rge_domaines_idx on public.company_rge_contacts using gin (domaines);

alter table public.company_rge_contacts enable row level security;
revoke all on public.company_rge_contacts from anon, authenticated;

insert into public.official_data_sources
  (source_key, display_name, authority_name, source_kind, official_homepage, api_documentation_url, access_mode, connector_status, refresh_policy, notes)
values
  ('ademe_rge', 'Liste des entreprises RGE', 'ADEME', 'open_data',
   'https://data.ademe.fr/datasets/liste-des-entreprises-rge-2',
   'https://data.ademe.fr/data-fair/api/v1/datasets/liste-des-entreprises-rge-2',
   'api', 'active', 'Synchronisation côté serveur, reprise possible ; les entreprises qui quittent la liste sont retirées à la fin d''un passage complet.',
   'Coordonnées publiques (adresse, téléphone, e-mail, site) des entreprises qualifiées RGE.')
on conflict (source_key) do nothing;

-- Fusion d'un lot de lignes : au sein d'un même passage les qualifications s'additionnent, d'un passage à l'autre elles sont remplacées.
create or replace function public.cheexpeer_base_upsert_rge(p_run uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.company_rge_contacts as t
    (siret, siren, nom, adresse, code_postal, commune, departement, telephone, email, site_web, fiche_qualitenr, latitude, longitude, domaines, vu_run)
  select r.siret, left(r.siret, 9), r.nom, r.adresse, r.code_postal, r.commune, r.departement, r.telephone, r.email, r.site_web, r.fiche_qualitenr,
         r.latitude, r.longitude, coalesce(r.domaines, '{}'), p_run
  from jsonb_to_recordset(p_rows) as r(siret text, nom text, adresse text, code_postal text, commune text, departement text, telephone text,
         email text, site_web text, fiche_qualitenr text, latitude double precision, longitude double precision, domaines text[])
  where r.siret ~ '^[0-9]{14}$'
  on conflict (siret) do update set
    nom = case when t.vu_run = excluded.vu_run then coalesce(nullif(excluded.nom, ''), t.nom) else excluded.nom end,
    adresse = case when t.vu_run = excluded.vu_run then coalesce(nullif(excluded.adresse, ''), t.adresse) else excluded.adresse end,
    code_postal = case when t.vu_run = excluded.vu_run then coalesce(nullif(excluded.code_postal, ''), t.code_postal) else excluded.code_postal end,
    commune = case when t.vu_run = excluded.vu_run then coalesce(nullif(excluded.commune, ''), t.commune) else excluded.commune end,
    departement = case when t.vu_run = excluded.vu_run then coalesce(nullif(excluded.departement, ''), t.departement) else excluded.departement end,
    telephone = case when t.vu_run = excluded.vu_run then coalesce(excluded.telephone, t.telephone) else excluded.telephone end,
    email = case when t.vu_run = excluded.vu_run then coalesce(excluded.email, t.email) else excluded.email end,
    site_web = case when t.vu_run = excluded.vu_run then coalesce(excluded.site_web, t.site_web) else excluded.site_web end,
    fiche_qualitenr = case when t.vu_run = excluded.vu_run then coalesce(excluded.fiche_qualitenr, t.fiche_qualitenr) else excluded.fiche_qualitenr end,
    latitude = coalesce(excluded.latitude, t.latitude),
    longitude = coalesce(excluded.longitude, t.longitude),
    domaines = case when t.vu_run = excluded.vu_run
      then array(select distinct d from unnest(t.domaines || excluded.domaines) d order by d) else excluded.domaines end,
    vu_run = excluded.vu_run, observed_at = now(), updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Fin d'un passage complet : retire les entreprises qui ne figurent plus dans la liste.
create or replace function public.cheexpeer_base_finish_rge(p_run uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.company_rge_contacts where vu_run is distinct from p_run;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.cheexpeer_base_upsert_rge(uuid, jsonb), public.cheexpeer_base_finish_rge(uuid) from public, anon, authenticated;
grant execute on function public.cheexpeer_base_upsert_rge(uuid, jsonb), public.cheexpeer_base_finish_rge(uuid) to service_role;

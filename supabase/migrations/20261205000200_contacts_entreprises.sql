-- « Trouver le téléphone » : mémoire des coordonnées trouvées (une seule recherche payante par entreprise) et décompte quotidien par membre.
-- Tables privées (aucun accès direct) ; seules les deux fonctions ci-dessous, réservées à la fonction serveur (service_role), y touchent.
-- Retour arrière : drop function public.company_contact_state(uuid, text), public.company_contact_store(uuid, text, jsonb) ; drop table private.company_contact_lookups, private.company_contact_cache.

create table if not exists private.company_contact_cache (
  siren text primary key check (siren ~ '^[0-9]{9}$'),
  fiche jsonb not null,
  collected_on date not null default current_date,
  collected_by uuid references auth.users(id) on delete set null
);
create table if not exists private.company_contact_lookups (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  siren text not null check (siren ~ '^[0-9]{9}$'),
  created_at timestamptz not null default now()
);
create index if not exists company_contact_lookups_user_idx on private.company_contact_lookups (user_id, created_at);
alter table private.company_contact_cache enable row level security;
alter table private.company_contact_lookups enable row level security;
revoke all on private.company_contact_cache, private.company_contact_lookups from public, anon, authenticated;

create or replace function public.company_contact_state(p_user uuid, p_siren text)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'cached', (select c.fiche from private.company_contact_cache c where c.siren = p_siren),
    'collected_on', (select c.collected_on from private.company_contact_cache c where c.siren = p_siren),
    'used_today', (select count(*) from private.company_contact_lookups l where l.user_id = p_user and l.created_at >= date_trunc('day', now()))
  );
$$;
create or replace function public.company_contact_store(p_user uuid, p_siren text, p_fiche jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.company_contact_cache (siren, fiche, collected_on, collected_by) values (p_siren, p_fiche, current_date, p_user)
    on conflict (siren) do update set fiche = excluded.fiche, collected_on = excluded.collected_on, collected_by = excluded.collected_by;
  insert into private.company_contact_lookups (user_id, siren) values (p_user, p_siren);
end $$;
revoke all on function public.company_contact_state(uuid, text), public.company_contact_store(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.company_contact_state(uuid, text), public.company_contact_store(uuid, text, jsonb) to service_role;

-- Alertes « nouveaux chantiers privés » : propres à chaque membre de l'équipe interne.
alter table public.private_works_permits add column if not exists first_seen_at timestamptz not null default now();

create table if not exists public.private_works_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  label text not null check (char_length(label) between 3 and 160),
  departement text check (departement is null or departement ~ '^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$'),
  destination smallint check (destination is null or destination between 1 and 9),
  surface_min numeric not null default 100 check (surface_min between 100 and 100000),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists private_works_alerts_user_idx on public.private_works_alerts (user_id);
alter table public.private_works_alerts enable row level security;
revoke all on public.private_works_alerts from anon;
grant select, insert, update, delete on public.private_works_alerts to authenticated;
create or replace function public.cheexpeer_est_equipe()
returns boolean language sql stable security definer set search_path = '' as $$ select private.caller_internal_rank() is not null $$;
revoke all on function public.cheexpeer_est_equipe() from public, anon;
grant execute on function public.cheexpeer_est_equipe() to authenticated;
drop policy if exists private_works_alerts_own on public.private_works_alerts;
create policy private_works_alerts_own on public.private_works_alerts for all to authenticated
  using (user_id = (select auth.uid()) and (select public.cheexpeer_est_equipe()))
  with check (user_id = (select auth.uid()) and (select public.cheexpeer_est_equipe()));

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
    and coalesce(t.surface_locaux_creee_m2, 0) >= coalesce(p_surface_min, 100)
    and t.demandeur_nom is not null
  order by t.first_seen_at desc, t.surface_locaux_creee_m2 desc nulls last
  limit 50;
end $$;
revoke all on function public.cheexpeer_chantiers_nouveaux(text, smallint, numeric, timestamptz) from public, anon;
grant execute on function public.cheexpeer_chantiers_nouveaux(text, smallint, numeric, timestamptz) to authenticated;

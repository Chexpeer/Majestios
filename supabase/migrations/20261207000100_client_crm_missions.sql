-- CRM client : missions. Une mission = un fichier d'entreprises distinct (ses entreprises, sa file d'appels, ses compteurs).
-- Chaque membre ne voit et ne gère que ses missions. 30 missions au plus par membre, 2000 entreprises au plus par mission, 20000 échanges au plus par membre (au lieu de 1000).
-- Les entreprises existantes sont rangées dans une mission « Ma première mission » (une par membre concerné). Le même SIREN peut figurer dans deux missions.
-- Retour arrière : alter table public.client_crm_companies drop constraint client_crm_companies_mission_siren_key ;
--   (vérifier qu'aucun SIREN n'est en double chez un même membre) alter table public.client_crm_companies add constraint client_crm_companies_user_id_siren_key unique (user_id, siren) ;
--   alter table public.client_crm_companies drop column mission_id ; drop table public.client_crm_missions cascade ; drop function private.client_crm_missions_cap ;
--   remettre les plafonds de 20261206000400 (2000 par membre) et 20261206000200 (1000 échanges).

create table if not exists public.client_crm_missions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index if not exists client_crm_missions_nom_idx on public.client_crm_missions (user_id, lower(nom));
alter table public.client_crm_missions enable row level security;
revoke all on public.client_crm_missions from public, anon, authenticated;
grant select, insert, delete on public.client_crm_missions to authenticated;
grant update (nom) on public.client_crm_missions to authenticated;
create policy client_crm_missions_select on public.client_crm_missions for select to authenticated using (user_id = (select auth.uid()));
create policy client_crm_missions_insert on public.client_crm_missions for insert to authenticated with check (user_id = (select auth.uid()));
create policy client_crm_missions_update on public.client_crm_missions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy client_crm_missions_delete on public.client_crm_missions for delete to authenticated using (user_id = (select auth.uid()));

create or replace function private.client_crm_missions_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_crm_missions m where m.user_id = new.user_id) >= 30 then
    raise exception 'client_crm_missions_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.client_crm_missions_cap() from public, anon, authenticated;
create trigger client_crm_missions_cap before insert on public.client_crm_missions for each row execute function private.client_crm_missions_cap();

insert into public.client_crm_missions (user_id, nom)
  select distinct c.user_id, 'Ma première mission' from public.client_crm_companies c
  where not exists (select 1 from public.client_crm_missions m where m.user_id = c.user_id);
alter table public.client_crm_companies add column if not exists mission_id uuid references public.client_crm_missions(id) on delete cascade;
update public.client_crm_companies c set mission_id = (select m.id from public.client_crm_missions m where m.user_id = c.user_id order by m.created_at limit 1) where c.mission_id is null;
alter table public.client_crm_companies alter column mission_id set not null;
alter table public.client_crm_companies drop constraint if exists client_crm_companies_user_id_siren_key;
alter table public.client_crm_companies add constraint client_crm_companies_mission_siren_key unique (mission_id, siren);
create index if not exists client_crm_companies_mission_idx on public.client_crm_companies (mission_id, relance_le);

alter policy client_crm_insert on public.client_crm_companies
  with check (user_id = (select auth.uid()) and exists (select 1 from public.client_crm_missions m where m.id = mission_id and m.user_id = (select auth.uid())));

create or replace function private.client_crm_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_crm_companies c where c.mission_id = new.mission_id) >= 2000 then
    raise exception 'client_crm_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create or replace function private.client_crm_events_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_crm_events e where e.user_id = new.user_id) >= 20000 then
    raise exception 'client_crm_events_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- CRM client : historique daté des échanges par entreprise (appel, mail, rendez-vous, note) et statut « rdv ».
-- Chaque membre ne voit et ne gère que ses lignes. Une entrée ne se modifie pas : elle s'ajoute ou se supprime. 1 000 entrées au plus par membre.
-- Retour arrière : drop table public.client_crm_events cascade ; drop function private.client_crm_events_cap, private.client_crm_events_touch ;
--   update public.client_crm_companies set statut = 'en_discussion' where statut = 'rdv' ; puis remettre la liste de statuts de 20261206000100.

alter table public.client_crm_companies drop constraint if exists client_crm_companies_statut_check;
alter table public.client_crm_companies add constraint client_crm_companies_statut_check
  check (statut in ('a_contacter','envoyer_mail','contacte','rdv','en_discussion','gagne','perdu'));

create table if not exists public.client_crm_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.client_crm_companies(id) on delete cascade,
  kind text not null check (kind in ('appel','mail','rdv','note')),
  body text check (body is null or char_length(body) <= 1000),
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists client_crm_events_company_idx on public.client_crm_events (company_id, happened_at desc);
create index if not exists client_crm_events_user_idx on public.client_crm_events (user_id);
alter table public.client_crm_events enable row level security;
revoke all on public.client_crm_events from public, anon, authenticated;
grant select, insert, delete on public.client_crm_events to authenticated;

drop policy if exists client_crm_events_select on public.client_crm_events;
drop policy if exists client_crm_events_insert on public.client_crm_events;
drop policy if exists client_crm_events_delete on public.client_crm_events;
create policy client_crm_events_select on public.client_crm_events for select to authenticated using (user_id = (select auth.uid()));
create policy client_crm_events_insert on public.client_crm_events for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.client_crm_companies c where c.id = company_id and c.user_id = (select auth.uid())));
create policy client_crm_events_delete on public.client_crm_events for delete to authenticated using (user_id = (select auth.uid()));

create or replace function private.client_crm_events_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_crm_events e where e.user_id = new.user_id) >= 1000 then
    raise exception 'client_crm_events_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
-- Un échange ajouté remet à jour la date de dernière activité de l'entreprise.
create or replace function private.client_crm_events_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.client_crm_companies set statut = statut where id = new.company_id and user_id = new.user_id;
  return new;
end $$;
revoke all on function private.client_crm_events_cap(), private.client_crm_events_touch() from public, anon, authenticated;
drop trigger if exists client_crm_events_cap on public.client_crm_events;
create trigger client_crm_events_cap before insert on public.client_crm_events for each row execute function private.client_crm_events_cap();
drop trigger if exists client_crm_events_touch on public.client_crm_events;
create trigger client_crm_events_touch after insert on public.client_crm_events for each row execute function private.client_crm_events_touch();

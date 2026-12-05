-- CRM client (personnel) : chaque titulaire d'espace suit ses propres entreprises (statut, relance, note). Distinct du CRM interne de l'équipe.
-- Chaque membre ne voit et ne modifie que ses lignes ; 200 entreprises au plus par membre. Aucun lien avec les tables du CRM interne.
-- Retour arrière : drop table public.client_crm_companies cascade ; drop function private.client_crm_cap, private.client_crm_touch.

create table if not exists public.client_crm_companies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  siren text not null check (siren ~ '^[0-9]{9}$'),
  nom text not null check (char_length(nom) between 1 and 160),
  commune text check (commune is null or char_length(commune) <= 80),
  telephone text check (telephone is null or char_length(telephone) <= 30),
  site_web text check (site_web is null or (char_length(site_web) <= 300 and site_web ~ '^https?://')),
  statut text not null default 'a_contacter' check (statut in ('a_contacter','contacte','en_discussion','gagne','perdu')),
  relance_le date,
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, siren)
);
create index if not exists client_crm_companies_user_idx on public.client_crm_companies (user_id, relance_le);
alter table public.client_crm_companies enable row level security;
revoke all on public.client_crm_companies from public, anon, authenticated;
grant select, insert, update, delete on public.client_crm_companies to authenticated;
-- Le membre ne peut modifier que ces colonnes (jamais le propriétaire ni la date de création).
revoke update on public.client_crm_companies from authenticated;
grant update (nom, commune, telephone, site_web, statut, relance_le, note) on public.client_crm_companies to authenticated;

drop policy if exists client_crm_select on public.client_crm_companies;
drop policy if exists client_crm_insert on public.client_crm_companies;
drop policy if exists client_crm_update on public.client_crm_companies;
drop policy if exists client_crm_delete on public.client_crm_companies;
create policy client_crm_select on public.client_crm_companies for select to authenticated using (user_id = (select auth.uid()));
create policy client_crm_insert on public.client_crm_companies for insert to authenticated with check (user_id = (select auth.uid()));
create policy client_crm_update on public.client_crm_companies for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy client_crm_delete on public.client_crm_companies for delete to authenticated using (user_id = (select auth.uid()));

create or replace function private.client_crm_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_crm_companies c where c.user_id = new.user_id) >= 200 then
    raise exception 'client_crm_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create or replace function private.client_crm_touch()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
revoke all on function private.client_crm_cap(), private.client_crm_touch() from public, anon, authenticated;
drop trigger if exists client_crm_cap on public.client_crm_companies;
create trigger client_crm_cap before insert on public.client_crm_companies for each row execute function private.client_crm_cap();
drop trigger if exists client_crm_touch on public.client_crm_companies;
create trigger client_crm_touch before update on public.client_crm_companies for each row execute function private.client_crm_touch();

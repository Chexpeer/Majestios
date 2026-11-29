-- Suivi des appels d'offres : un titulaire d'espace garde les appels d'offres (BOAMP) qui l'intéressent, avec l'état de son dossier
-- de candidature (pièces prêtes, statut). Chaque membre ne voit et ne modifie que son propre suivi. Aucune donnée n'est partagée.
-- Retour arrière : drop table public.tender_follows cascade ; drop function private.tender_follows_cap.

create table if not exists public.tender_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source text not null default 'BOAMP' check (source = 'BOAMP'),
  reference text not null check (char_length(reference) between 3 and 40),
  title text not null check (char_length(title) between 1 and 400),
  buyer text check (buyer is null or char_length(buyer) <= 200),
  department text check (department is null or char_length(department) <= 3),
  deadline timestamptz,
  official_url text check (official_url is null or (official_url ~ '^https://' and char_length(official_url) <= 500)),
  verdict jsonb not null default '{}'::jsonb check (pg_column_size(verdict) <= 20000),
  pieces jsonb not null default '{}'::jsonb check (pg_column_size(pieces) <= 8000),
  status text not null default 'suivi' check (status in ('suivi','en_preparation','depose','abandonne')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, reference)
);
create index if not exists tender_follows_user_idx on public.tender_follows (user_id, created_at);
alter table public.tender_follows enable row level security;
revoke all on public.tender_follows from public, anon, authenticated;
grant select, insert, update, delete on public.tender_follows to authenticated;

drop policy if exists tender_follows_select on public.tender_follows;
drop policy if exists tender_follows_insert on public.tender_follows;
drop policy if exists tender_follows_update on public.tender_follows;
drop policy if exists tender_follows_delete on public.tender_follows;
create policy tender_follows_select on public.tender_follows for select to authenticated using (user_id = (select auth.uid()));
create policy tender_follows_insert on public.tender_follows for insert to authenticated with check (user_id = (select auth.uid()));
create policy tender_follows_update on public.tender_follows for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tender_follows_delete on public.tender_follows for delete to authenticated using (user_id = (select auth.uid()));

drop trigger if exists tender_follows_updated_at on public.tender_follows;
create trigger tender_follows_updated_at before update on public.tender_follows for each row execute function public.set_updated_at();

-- Au plus 30 appels d'offres suivis par membre.
create or replace function private.tender_follows_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.tender_follows t where t.user_id = new.user_id) >= 30 then
    raise exception 'follow_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.tender_follows_cap() from public, anon, authenticated;
drop trigger if exists tender_follows_cap on public.tender_follows;
create trigger tender_follows_cap before insert on public.tender_follows for each row execute function private.tender_follows_cap();

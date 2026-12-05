-- « Mes veilles » : un titulaire d'espace enregistre jusqu'à 5 recherches d'opportunités (catégorie, public/privé, département, mot-clé)
-- depuis la page de résultats, pour les relancer en un clic. Chaque membre ne voit et ne modifie que ses propres veilles.
-- Retour arrière : drop table public.saved_searches cascade ; drop function private.saved_searches_cap.

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 160),
  category text not null check (category ~ '^[a-z0-9-]{1,60}$'),
  market text check (market is null or market in ('public', 'private')),
  department text check (department is null or department ~ '^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$'),
  query text check (query is null or char_length(query) between 3 and 80),
  created_at timestamptz not null default now()
);
create index if not exists saved_searches_user_idx on public.saved_searches (user_id, created_at);
alter table public.saved_searches enable row level security;
revoke all on public.saved_searches from public, anon, authenticated;
grant select, insert, delete on public.saved_searches to authenticated;

drop policy if exists saved_searches_select on public.saved_searches;
drop policy if exists saved_searches_insert on public.saved_searches;
drop policy if exists saved_searches_delete on public.saved_searches;
create policy saved_searches_select on public.saved_searches for select to authenticated using (user_id = (select auth.uid()));
create policy saved_searches_insert on public.saved_searches for insert to authenticated with check (user_id = (select auth.uid()));
create policy saved_searches_delete on public.saved_searches for delete to authenticated using (user_id = (select auth.uid()));

-- Au plus 5 veilles par membre.
create or replace function private.saved_searches_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.saved_searches s where s.user_id = new.user_id) >= 5 then
    raise exception 'saved_search_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.saved_searches_cap() from public, anon, authenticated;
drop trigger if exists saved_searches_cap on public.saved_searches;
create trigger saved_searches_cap before insert on public.saved_searches for each row execute function private.saved_searches_cap();

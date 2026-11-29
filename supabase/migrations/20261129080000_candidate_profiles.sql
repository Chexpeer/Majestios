-- Fiche entreprise du candidat : informations saisies une fois (SIREN, métier, qualifications déclarées, chiffre d'affaires, références,
-- assurance) et réutilisées pour préremplir le dossier de chaque appel d'offres. Une seule fiche par membre, visible uniquement par lui.
-- Retour arrière : drop table public.candidate_profiles cascade.

create table if not exists public.candidate_profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  siren text check (siren is null or siren ~ '^[0-9]{9}$'),
  company_name text check (company_name is null or char_length(company_name) <= 200),
  department text check (department is null or char_length(department) <= 3),
  trade text check (trade is null or char_length(trade) <= 80),
  qualifs jsonb not null default '{}'::jsonb check (pg_column_size(qualifs) <= 1000),
  revenue numeric check (revenue is null or (revenue >= 0 and revenue <= 1e11)),
  references_level smallint not null default 0 check (references_level in (0, 2, 3)),
  decennale text check (decennale is null or decennale in ('oui', 'non')),
  updated_at timestamptz not null default now()
);
alter table public.candidate_profiles enable row level security;
revoke all on public.candidate_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.candidate_profiles to authenticated;
drop policy if exists candidate_profiles_select on public.candidate_profiles;
drop policy if exists candidate_profiles_insert on public.candidate_profiles;
drop policy if exists candidate_profiles_update on public.candidate_profiles;
drop policy if exists candidate_profiles_delete on public.candidate_profiles;
create policy candidate_profiles_select on public.candidate_profiles for select to authenticated using (user_id = (select auth.uid()));
create policy candidate_profiles_insert on public.candidate_profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy candidate_profiles_update on public.candidate_profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy candidate_profiles_delete on public.candidate_profiles for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists candidate_profiles_updated_at on public.candidate_profiles;
create trigger candidate_profiles_updated_at before update on public.candidate_profiles for each row execute function public.set_updated_at();

-- Présentation et références d'une fiche vérifiée : rédigées par l'entreprise (compte rattaché), relues avant affichage public.
create table if not exists public.company_profiles (
  siren text primary key check (siren ~ '^[0-9]{9}$'),
  user_id uuid references auth.users(id) on delete set null,
  presentation text check (presentation is null or char_length(presentation) <= 600),
  company_references text check (company_references is null or char_length(company_references) <= 800),
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected')),
  pub_presentation text,
  pub_references text,
  decision_note text check (decision_note is null or char_length(decision_note) <= 500),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists company_profiles_status_idx on public.company_profiles (status, updated_at);
create index if not exists company_profiles_user_idx on public.company_profiles (user_id);
create index if not exists company_profiles_decided_by_idx on public.company_profiles (decided_by);
alter table public.company_profiles enable row level security;
revoke all on public.company_profiles from anon, authenticated;

create or replace function public.my_verified_companies()
returns table (siren text, nom text, presentation text, company_references text, status text, decision_note text)
language sql stable security definer set search_path = '' as $$
  select k.siren, b.nom, p.presentation, p.company_references, p.status, p.decision_note
  from public.company_claims k
  join public.building_companies b on b.siren = k.siren
  left join public.company_profiles p on p.siren = k.siren
  where k.user_id = (select auth.uid()) and k.status = 'approved';
$$;
revoke all on function public.my_verified_companies() from public, anon;
grant execute on function public.my_verified_companies() to authenticated;

create or replace function public.save_company_profile(p_siren text, p_presentation text, p_references text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_pres text := trim(coalesce(p_presentation, '')); v_refs text := trim(coalesce(p_references, ''));
begin
  if v_uid is null or not exists (select 1 from public.company_claims k where k.user_id = v_uid and k.siren = p_siren and k.status = 'approved') then raise exception 'not_verified' using errcode = 'P0001'; end if;
  if char_length(v_pres) > 600 or char_length(v_refs) > 800 or char_length(v_pres) + char_length(v_refs) < 20 then raise exception 'invalid_text' using errcode = 'P0001'; end if;
  if (v_pres || ' ' || v_refs) ~* '(https?://|www\.|[^@\s]+@[^@\s]+\.[a-z]{2,}|(\+33|0)[1-9]([ .-]?[0-9]{2}){4})' then raise exception 'contact_in_text' using errcode = 'P0001'; end if;
  insert into public.company_profiles (siren, user_id, presentation, company_references, status, updated_at)
  values (p_siren, v_uid, nullif(v_pres, ''), nullif(v_refs, ''), 'pending', now())
  on conflict (siren) do update set user_id = v_uid, presentation = excluded.presentation, company_references = excluded.company_references, status = 'pending', decision_note = null, updated_at = now();
  return 'ok';
end $$;
revoke all on function public.save_company_profile(text, text, text) from public, anon;
grant execute on function public.save_company_profile(text, text, text) to authenticated;

create or replace function public.company_profiles_queue(p_limit integer default 50)
returns table (siren text, company_name text, commune text, presentation text, company_references text, email text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.announcement_is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select p.siren, b.nom, b.commune, p.presentation, p.company_references, lower(u.email)::text, p.updated_at
    from public.company_profiles p
    left join public.building_companies b on b.siren = p.siren
    left join auth.users u on u.id = p.user_id
    where p.status = 'pending'
    order by p.updated_at asc
    limit least(greatest(coalesce(p_limit, 50), 1), 100);
end $$;
revoke all on function public.company_profiles_queue(integer) from public, anon;
grant execute on function public.company_profiles_queue(integer) to authenticated;

create or replace function public.decide_company_profile(p_siren text, p_decision text, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not private.announcement_is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_decision not in ('publish', 'reject') then raise exception 'invalid_decision' using errcode = 'P0001'; end if;
  if p_decision = 'reject' and char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'note_required' using errcode = 'P0001'; end if;
  if p_decision = 'publish' then
    update public.company_profiles set status = 'published', pub_presentation = presentation, pub_references = company_references,
      decision_note = null, decided_by = v_uid, decided_at = now() where siren = p_siren and status = 'pending';
  else
    update public.company_profiles set status = 'rejected', decision_note = trim(p_note), decided_by = v_uid, decided_at = now() where siren = p_siren and status = 'pending';
  end if;
  if not found then raise exception 'not_pending' using errcode = 'P0001'; end if;
  return 'ok';
end $$;
revoke all on function public.decide_company_profile(text, text, text) from public, anon;
grant execute on function public.decide_company_profile(text, text, text) to authenticated;

-- Recherche publique : ajoute la présentation et les références publiées (rédigées par l'entreprise).
drop function if exists public.search_building_companies(text, text, integer);
create or replace function public.search_building_companies(p_department text, p_naf text default null, p_offset integer default 0)
returns table (siren text, nom text, naf text, tranche_effectif text, date_creation date, commune text, code_postal text, departement text, total integer, verifiee boolean, presentation text, company_references text)
language sql stable security definer set search_path = '' as $$
  select c.siren, c.nom, c.naf, c.tranche_effectif, c.date_creation, c.commune, c.code_postal, c.departement, (count(*) over ())::integer,
         exists (select 1 from public.company_claims k where k.siren = c.siren and k.status = 'approved'),
         p.pub_presentation, p.pub_references
  from public.building_companies c
  left join public.company_profiles p on p.siren = c.siren
  where upper(trim(p_department)) ~ '^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$'
    and c.departement = upper(trim(p_department))
    and (p_naf is null or (p_naf ~ '^[0-9]{2}(\.[0-9]{2})?$' and c.naf like p_naf || '%'))
    and c.nom is not null
    and coalesce(c.forme_juridique, '') !~ '^1'
  order by c.tranche_effectif desc nulls last, c.nom
  limit 20 offset least(greatest(coalesce(p_offset, 0), 0), 400);
$$;
revoke all on function public.search_building_companies(text, text, integer) from public;
grant execute on function public.search_building_companies(text, text, integer) to anon, authenticated;

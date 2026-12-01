-- « C'est mon entreprise » : demande de rattachement d'un compte membre à une fiche de l'annuaire du bâtiment.
-- Aucune validation automatique : la décision est prise à la main par la relecture interne (même habilitation que les annonces).
create table if not exists public.company_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  siren text not null check (siren ~ '^[0-9]{9}$'),
  claimant_name text not null check (char_length(claimant_name) between 2 and 120),
  claimant_role text not null check (char_length(claimant_role) between 2 and 80),
  phone text check (phone is null or char_length(phone) <= 30),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decision_note text check (decision_note is null or char_length(decision_note) <= 500),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists company_claims_user_siren_idx on public.company_claims (user_id, siren) where status in ('pending', 'approved');
create unique index if not exists company_claims_siren_approved_idx on public.company_claims (siren) where status = 'approved';
create index if not exists company_claims_status_idx on public.company_claims (status, created_at);
create index if not exists company_claims_decided_by_idx on public.company_claims (decided_by);
alter table public.company_claims enable row level security;
revoke all on public.company_claims from anon, authenticated;

create or replace function public.claim_company(p_siren text, p_name text, p_role text, p_phone text, p_consent boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from public.organization_members m where m.user_id = v_uid) then raise exception 'account_required' using errcode = 'P0001'; end if;
  if p_consent is distinct from true then raise exception 'consent_required' using errcode = 'P0001'; end if;
  if p_siren !~ '^[0-9]{9}$' or not exists (select 1 from public.building_companies c where c.siren = p_siren) then raise exception 'unknown_company' using errcode = 'P0001'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120 or char_length(trim(coalesce(p_role, ''))) not between 2 and 80 or char_length(coalesce(p_phone, '')) > 30 then raise exception 'invalid_text' using errcode = 'P0001'; end if;
  if exists (select 1 from public.company_claims c where c.siren = p_siren and c.status = 'approved') then raise exception 'already_claimed' using errcode = 'P0001'; end if;
  if exists (select 1 from public.company_claims c where c.user_id = v_uid and c.siren = p_siren and c.status = 'pending') then raise exception 'already_pending' using errcode = 'P0001'; end if;
  if (select count(*) from public.company_claims c where c.user_id = v_uid and c.created_at > now() - interval '24 hours') >= 3 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  insert into public.company_claims (user_id, siren, claimant_name, claimant_role, phone) values (v_uid, p_siren, trim(p_name), trim(p_role), nullif(trim(coalesce(p_phone, '')), ''));
  return 'ok';
end $$;
revoke all on function public.claim_company(text, text, text, text, boolean) from public, anon;
grant execute on function public.claim_company(text, text, text, text, boolean) to authenticated;

create or replace function public.company_claims_queue(p_status text default 'pending', p_limit integer default 50)
returns table (id uuid, siren text, company_name text, commune text, claimant_name text, claimant_role text, phone text, email text, status text, decision_note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.announcement_is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select c.id, c.siren, b.nom, b.commune, c.claimant_name, c.claimant_role, c.phone, lower(u.email)::text, c.status, c.decision_note, c.created_at
    from public.company_claims c
    left join public.building_companies b on b.siren = c.siren
    left join auth.users u on u.id = c.user_id
    where c.status = coalesce(p_status, 'pending')
    order by c.created_at asc
    limit least(greatest(coalesce(p_limit, 50), 1), 100);
end $$;
revoke all on function public.company_claims_queue(text, integer) from public, anon;
grant execute on function public.company_claims_queue(text, integer) to authenticated;

create or replace function public.decide_company_claim(p_id uuid, p_decision text, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not private.announcement_is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'invalid_decision' using errcode = 'P0001'; end if;
  if p_decision = 'reject' and char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'note_required' using errcode = 'P0001'; end if;
  update public.company_claims set status = case p_decision when 'approve' then 'approved' else 'rejected' end,
    decision_note = nullif(trim(coalesce(p_note, '')), ''), decided_by = v_uid, decided_at = now()
  where id = p_id and status = 'pending';
  if not found then raise exception 'not_pending' using errcode = 'P0001'; end if;
  return 'ok';
end $$;
revoke all on function public.decide_company_claim(uuid, text, text) from public, anon;
grant execute on function public.decide_company_claim(uuid, text, text) to authenticated;

-- Recherche publique : ajoute l'indication « fiche vérifiée » (revendication approuvée).
drop function if exists public.search_building_companies(text, text, integer);
create or replace function public.search_building_companies(p_department text, p_naf text default null, p_offset integer default 0)
returns table (siren text, nom text, naf text, tranche_effectif text, date_creation date, commune text, code_postal text, departement text, total integer, verifiee boolean)
language sql stable security definer set search_path = '' as $$
  select c.siren, c.nom, c.naf, c.tranche_effectif, c.date_creation, c.commune, c.code_postal, c.departement, (count(*) over ())::integer,
         exists (select 1 from public.company_claims k where k.siren = c.siren and k.status = 'approved')
  from public.building_companies c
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

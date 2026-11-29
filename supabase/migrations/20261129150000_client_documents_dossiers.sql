-- Coffre « Mes documents » et dossiers à soumettre : le client dépose ses pièces (Kbis, attestations, assurances…) dans un espace
-- privé, constitue un dossier puis le soumet à MajestiOS. Chaque membre ne voit que ses propres pièces ; l'administrateur interne
-- ne voit que les dossiers déjà soumis. Aucun accès public.
-- Retour arrière : drop table public.client_dossiers, public.client_documents cascade ; delete from storage.buckets where id = 'client-documents' ;
--   drop function public.submit_dossier, public.admin_review_dossier, public.admin_list_dossiers, private.is_internal_admin,
--   private.client_documents_guard, private.client_dossiers_guard.

-- Administrateur interne (propriétaire ou admin de l'organisation interne).
create or replace function private.is_internal_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m join public.organizations o on o.id = m.organization_id
    where m.user_id = (select auth.uid()) and o.kind = 'internal' and m.role in ('owner', 'admin')
  );
$$;
revoke all on function private.is_internal_admin() from public, anon;
grant execute on function private.is_internal_admin() to authenticated;

-- Espace de stockage privé : PDF, JPEG, PNG, 10 Mo maximum.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-documents', 'client-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

create table if not exists public.client_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('kbis', 'urssaf', 'fiscale', 'decennale', 'rc_pro', 'qualification', 'bilan', 'references', 'autre')),
  label text check (label is null or char_length(label) <= 120),
  file_path text not null unique check (char_length(file_path) <= 300),
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  valid_until date,
  created_at timestamptz not null default now(),
  check (file_path like user_id::text || '/%')
);
create index if not exists client_documents_user_idx on public.client_documents (user_id, created_at);

create table if not exists public.client_dossiers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  follow_id uuid references public.tender_follows(id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  message text check (message is null or char_length(message) <= 2000),
  document_ids uuid[] not null default '{}' check (cardinality(document_ids) <= 40),
  status text not null default 'brouillon' check (status in ('brouillon', 'soumis', 'a_completer', 'complet', 'clos')),
  submitted_at timestamptz,
  admin_note text check (admin_note is null or char_length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists client_dossiers_follow_uq on public.client_dossiers (user_id, follow_id) where follow_id is not null;
create index if not exists client_dossiers_status_idx on public.client_dossiers (status, submitted_at);

-- Garde-fous.
create or replace function private.client_documents_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.client_documents d where d.user_id = new.user_id) >= 40 then
      raise exception 'document_limit_reached' using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- suppression : impossible tant que la pièce figure dans un dossier déjà soumis
  if exists (select 1 from public.client_dossiers t where old.id = any(t.document_ids) and t.status in ('soumis', 'complet')) then
    raise exception 'document_in_submitted_dossier' using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function private.client_documents_guard() from public, anon, authenticated;
drop trigger if exists client_documents_cap on public.client_documents;
create trigger client_documents_cap before insert on public.client_documents for each row execute function private.client_documents_guard();
drop trigger if exists client_documents_keep on public.client_documents;
create trigger client_documents_keep before delete on public.client_documents for each row execute function private.client_documents_guard();

create or replace function private.client_dossiers_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.client_dossiers t where t.user_id = new.user_id) >= 30 then
    raise exception 'dossier_limit_reached' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(new.document_ids) as x(id)
    where not exists (select 1 from public.client_documents d where d.id = x.id and d.user_id = new.user_id)
  ) then
    raise exception 'document_not_yours' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.client_dossiers_guard() from public, anon, authenticated;
drop trigger if exists client_dossiers_guard on public.client_dossiers;
create trigger client_dossiers_guard before insert or update of document_ids on public.client_dossiers for each row execute function private.client_dossiers_guard();
drop trigger if exists client_dossiers_updated_at on public.client_dossiers;
create trigger client_dossiers_updated_at before update on public.client_dossiers for each row execute function public.set_updated_at();

-- Droits : le client ne choisit jamais lui-même le statut, ni la note de l'administrateur.
alter table public.client_documents enable row level security;
alter table public.client_dossiers enable row level security;
revoke all on public.client_documents, public.client_dossiers from public, anon, authenticated;
grant select, delete on public.client_documents to authenticated;
grant insert (kind, label, file_path, file_name, mime, size_bytes, valid_until) on public.client_documents to authenticated;
grant update (label, valid_until) on public.client_documents to authenticated;
grant select, delete on public.client_dossiers to authenticated;
grant insert (follow_id, title, message, document_ids) on public.client_dossiers to authenticated;
grant update (title, message, document_ids) on public.client_dossiers to authenticated;

drop policy if exists client_documents_select on public.client_documents;
drop policy if exists client_documents_insert on public.client_documents;
drop policy if exists client_documents_update on public.client_documents;
drop policy if exists client_documents_delete on public.client_documents;
drop policy if exists client_documents_admin_read on public.client_documents;
create policy client_documents_select on public.client_documents for select to authenticated using (user_id = (select auth.uid()));
create policy client_documents_insert on public.client_documents for insert to authenticated with check (user_id = (select auth.uid()));
create policy client_documents_update on public.client_documents for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy client_documents_delete on public.client_documents for delete to authenticated using (user_id = (select auth.uid()));
create policy client_documents_admin_read on public.client_documents for select to authenticated using (
  private.is_internal_admin()
  and exists (select 1 from public.client_dossiers t where client_documents.id = any(t.document_ids) and t.status <> 'brouillon')
);

drop policy if exists client_dossiers_select on public.client_dossiers;
drop policy if exists client_dossiers_insert on public.client_dossiers;
drop policy if exists client_dossiers_update on public.client_dossiers;
drop policy if exists client_dossiers_delete on public.client_dossiers;
drop policy if exists client_dossiers_admin_read on public.client_dossiers;
create policy client_dossiers_select on public.client_dossiers for select to authenticated using (user_id = (select auth.uid()));
create policy client_dossiers_insert on public.client_dossiers for insert to authenticated with check (user_id = (select auth.uid()));
create policy client_dossiers_update on public.client_dossiers for update to authenticated
  using (user_id = (select auth.uid()) and status in ('brouillon', 'a_completer'))
  with check (user_id = (select auth.uid()) and status in ('brouillon', 'a_completer'));
create policy client_dossiers_delete on public.client_dossiers for delete to authenticated using (user_id = (select auth.uid()) and status = 'brouillon');
create policy client_dossiers_admin_read on public.client_dossiers for select to authenticated using (private.is_internal_admin() and status <> 'brouillon');

-- Stockage : chaque membre n'accède qu'à son dossier <user_id>/…, l'administrateur interne seulement aux pièces de dossiers soumis.
drop policy if exists client_documents_obj_select on storage.objects;
drop policy if exists client_documents_obj_insert on storage.objects;
drop policy if exists client_documents_obj_delete on storage.objects;
drop policy if exists client_documents_obj_admin on storage.objects;
create policy client_documents_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'client-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy client_documents_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'client-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy client_documents_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'client-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy client_documents_obj_admin on storage.objects for select to authenticated
  using (
    bucket_id = 'client-documents' and private.is_internal_admin()
    and exists (
      select 1 from public.client_documents d join public.client_dossiers t on d.id = any(t.document_ids)
      where d.file_path = storage.objects.name and t.status <> 'brouillon'
    )
  );

-- Soumettre : le client passe son dossier à « soumis » (il faut au moins une pièce).
create or replace function public.submit_dossier(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.client_dossiers
     set status = 'soumis', submitted_at = now(), admin_note = case when status = 'a_completer' then admin_note else null end
   where id = p_id and user_id = (select auth.uid()) and status in ('brouillon', 'a_completer') and cardinality(document_ids) > 0;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.submit_dossier(uuid) from public, anon;
grant execute on function public.submit_dossier(uuid) to authenticated;

-- Administrateur : liste des dossiers reçus (avec l'e-mail du client et le nom de son entreprise) et décision.
create or replace function public.admin_list_dossiers()
returns table (id uuid, title text, status text, message text, admin_note text, submitted_at timestamptz, document_ids uuid[], client_email text, company_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_internal_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select t.id, t.title, t.status, t.message, t.admin_note, t.submitted_at, t.document_ids, u.email::text, p.company_name
      from public.client_dossiers t
      join auth.users u on u.id = t.user_id
      left join public.candidate_profiles p on p.user_id = t.user_id
     where t.status <> 'brouillon'
     order by (t.status = 'soumis') desc, t.submitted_at desc nulls last
     limit 200;
end $$;
revoke all on function public.admin_list_dossiers() from public, anon;
grant execute on function public.admin_list_dossiers() to authenticated;

create or replace function public.admin_review_dossier(p_id uuid, p_status text, p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.is_internal_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('a_completer', 'complet', 'clos') then raise exception 'invalid_status' using errcode = '22023'; end if;
  update public.client_dossiers set status = p_status, admin_note = nullif(left(trim(coalesce(p_note, '')), 2000), '')
   where id = p_id and status <> 'brouillon';
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.admin_review_dossier(uuid, text, text) from public, anon;
grant execute on function public.admin_review_dossier(uuid, text, text) to authenticated;

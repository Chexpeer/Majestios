-- CRM client : nom du responsable (interlocuteur) saisi par le membre sur chaque fiche, et plafond porté de 200 à 2000 entreprises par membre.
-- Retour arrière : alter table public.client_crm_companies drop column responsable ; remettre 200 dans private.client_crm_cap (migration 20261205000300).
alter table public.client_crm_companies add column if not exists responsable text check (responsable is null or char_length(responsable) <= 120);
grant update (responsable) on public.client_crm_companies to authenticated;
create or replace function private.client_crm_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_crm_companies c where c.user_id = new.user_id) >= 2000 then
    raise exception 'client_crm_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Mise à jour automatique mensuelle de la base nationale RGE.
-- Le secret partagé est dans le coffre (vault) sous le nom « cheexpeer_cron_secret » ; il est créé hors Git.
create extension if not exists pg_net with schema extensions;

create or replace function public.cheexpeer_cron_secret_ok(p_secret text)
returns boolean
language sql
security definer
set search_path = public, vault
as $$
  select coalesce((select decrypted_secret = p_secret from vault.decrypted_secrets where name = 'cheexpeer_cron_secret' limit 1), false);
$$;

revoke all on function public.cheexpeer_cron_secret_ok(text) from public, anon, authenticated;
grant execute on function public.cheexpeer_cron_secret_ok(text) to service_role;

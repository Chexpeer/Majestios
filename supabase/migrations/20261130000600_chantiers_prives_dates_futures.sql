-- Une date d'autorisation postérieure à aujourd'hui est une erreur de saisie de la source : elle est ignorée (le permis n'apparaît plus dans les listes).
create or replace function public.cheexpeer_chantiers_nettoyer()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.localite := nullif(btrim(regexp_replace(new.localite, '[ÃÂ][\u0080-\u009f]', '', 'g')), '');
  new.adresse := nullif(btrim(regexp_replace(new.adresse, '[ÃÂ][\u0080-\u009f]', '', 'g')), '');
  new.demandeur_nom := nullif(btrim(regexp_replace(new.demandeur_nom, '[ÃÂ][\u0080-\u009f]', '', 'g')), '');
  if new.date_autorisation > current_date then new.date_autorisation := null; end if;
  return new;
end $$;
update public.private_works_permits set localite = localite where date_autorisation > current_date;

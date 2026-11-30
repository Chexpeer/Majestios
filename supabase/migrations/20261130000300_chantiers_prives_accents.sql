-- La source SDES contient des accents abîmés (ex. « CHAÃ\u0082Â\u0082TELLERAULT ») : on retire les caractères parasites à l'enregistrement.
create or replace function public.cheexpeer_chantiers_nettoyer()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.localite := nullif(btrim(regexp_replace(new.localite, '[ÃÂ][\u0080-\u009f]', '', 'g')), '');
  new.adresse := nullif(btrim(regexp_replace(new.adresse, '[ÃÂ][\u0080-\u009f]', '', 'g')), '');
  new.demandeur_nom := nullif(btrim(regexp_replace(new.demandeur_nom, '[ÃÂ][\u0080-\u009f]', '', 'g')), '');
  return new;
end $$;
drop trigger if exists chantiers_nettoyer on public.private_works_permits;
create trigger chantiers_nettoyer before insert or update on public.private_works_permits for each row execute function public.cheexpeer_chantiers_nettoyer();
update public.private_works_permits set localite = localite where localite ~ '[ÃÂ]' or adresse ~ '[ÃÂ]' or demandeur_nom ~ '[ÃÂ]';

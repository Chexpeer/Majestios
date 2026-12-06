-- CRM client : nouveau statut « envoyer_mail » (Envoyer un mail). Seule la liste des statuts autorisés change ; aucune donnée n'est modifiée.
-- Retour arrière : remettre la liste d'origine (a_contacter, contacte, en_discussion, gagne, perdu) après avoir repassé les fiches « envoyer_mail » en « a_contacter ».
alter table public.client_crm_companies drop constraint if exists client_crm_companies_statut_check;
alter table public.client_crm_companies add constraint client_crm_companies_statut_check
  check (statut in ('a_contacter','envoyer_mail','contacte','en_discussion','gagne','perdu'));

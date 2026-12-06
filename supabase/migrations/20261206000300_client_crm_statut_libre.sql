-- CRM client : la liste des statuts est désormais gérée par le site (crm-perso.mjs) ; la base vérifie seulement la forme (lettres minuscules et « _ », 30 caractères au plus).
-- Ajouter un statut ne demande donc plus de modifier la base. Chaque membre ne voit que ses propres lignes (inchangé).
-- Retour arrière : remettre la liste fermée de 20261206000200 après avoir repassé les statuts inconnus (ex. « regle ») en « gagne ».
alter table public.client_crm_companies drop constraint if exists client_crm_companies_statut_check;
alter table public.client_crm_companies add constraint client_crm_companies_statut_check check (statut ~ '^[a-z_]{1,30}$');

# Site MajestiOS — état au 06/12/2026 (espace personnel, CRM, veilles)

Document de référence pour reprendre le travail sans reposer les questions déjà traitées. Tout est en production sur https://majestios.vercel.app (aucun nom de domaine personnalisé).

## 1. Principe voulu par le propriétaire
Chaque rubrique présente un **échantillon limité** (visiteur : 20 lignes, ou 3 pour les listes courtes ; membre : 40, ou 10). L'accès au **CRM** (espace personnel gratuit) donne plus de fonctionnalités. Aucune page vitrine vide : chaque page ouvre un outil réel ou un échantillon, et renvoie vers le CRM. Tout ce qui est affiché aux clients est objectif et vérifiable.

## 2. Ce qui existe
| Élément | Contenu | Données / code |
|---|---|---|
| Fiche entreprise BODACC | Boutons « Trouver le téléphone » et « Ajouter à mon CRM » ; lien « Chercher sur le web » | `opportunity-search.js`, `bodacc-fiche.mjs` |
| Téléphone | Google Maps uniquement (pas l'ADEME : décision du propriétaire). Membre connecté seulement, 10 recherches par jour, résultat gardé 30 jours s'il est vide | fonction `find-company-contact`, `google-lieu-core.mjs`, `company-contact-core.mjs`, `contact-entreprise.mjs`, migration `20261205000200` |
| CRM personnel | Page « CRM » (`suivi-commercial.html`) : entreprises ajoutées, statut (à contacter, envoyer un mail, contacté, **rendez-vous**, en discussion, gagné, **réglé**, perdu ; la liste est dans `STATUTS` de `crm-perso.mjs`), date de relance, note, retrait. 200 entreprises maximum. Visiteur : présentation seulement. Ajouts du 06/12 : recherche (nom, ville, SIREN, note) ; filtre par statut avec compteurs ; ajout à la main (nom + SIREN) ; export CSV pour Excel ; bandeau « relances à faire » et bouton « Reporter de 7 jours » ; date de dernière mise à jour et alerte rouge après 30 jours sans nouvelles (hors gagné/perdu) ; bouton « Trouver le téléphone » sur chaque fiche (mêmes règles que sur les fiches BODACC : membre connecté, 10 recherches par jour) ; **historique daté des échanges** par fiche (appel, mail, rendez-vous, note ; ajout et suppression, pas de modification ; 1 000 entrées au plus par membre) ; liens **« Ajouter à Google Agenda »** pour un rendez-vous futur et pour la date de relance (simple page de création d'événement de Google : aucun accès au compte ni à l'agenda). Un rendez-vous ajouté à l'historique met la fiche au statut « Rendez-vous » | table `public.client_crm_companies` (droits par membre), `crm-perso.mjs`, `crm-ajout.mjs`, `crm-perso-ui.js`, migrations `20261205000300`, `20261206000100` (statut « envoyer un mail »), `20261206000200` (historique et statut « rdv ») et `20261206000300` (statuts libres) |
| Veille BODACC | 5 cartes : créations, ventes et cessions, modifications, procédures collectives, radiations | `bodacc-veille-entreprises.html` |
| Intelligence économique | Choix d'un département : qui gagne les marchés publics (titulaires d'au moins 2 marchés sur 6 mois) et annonces légales des 90 derniers jours. Visiteur 3 lignes, membre 10 | `intelligence-eco.mjs`, `intelligence-eco-ui.js` |
| Veille des marchés | 4 accès (appels d'offres, marchés attribués, chantiers privés, entreprises à suivre) et « Mes veilles » intégrées | `veille-marches.html`, `veilles-ui.js` |
| Réseau | Guide en 3 étapes et 3 accès (entreprises actives, annonces de sous-traitance, CRM) | `reseaux-synergies.html` |
| Nous rejoindre | Renvoie vers la création de l'espace personnel gratuit | `nous-rejoindre.html` |
| Appels d'offres publics | Guide en 3 points (critères, délais, pièces) et 3 accès (marchés attribués, veille, CRM) | `marches-publics.html` |

Marchés attribués : 168 220 lignes du 23/05 au 23/11/2026 (`private.awarded_contracts`). Chantiers privés : 22 309 permis (`private_works_permits`), page `marches-prives.html`.
- **Import de fichier CRM** (`crm-import.mjs`) : CSV (Excel enregistré en CSV), jusqu'à 25 Mo, séparateur détecté, aperçu avant import, choix manuel des colonnes si les titres ne sont pas reconnus. SIREN (9 chiffres) obligatoire par ligne ; les entreprises déjà présentes sont ignorées ; plafond de 200 entreprises respecté.
- **Aide SIREN à l'import** : si le fichier n'a pas de SIREN, choisir « Mon fichier n'a pas de SIREN » ; le CRM interroge l'annuaire officiel (recherche-entreprises.api.gouv.fr, données publiques, sans DB ni clé) avec nom + ville, une requête à la fois. Une entreprise n'est retenue que si elle est unique, en activité et que tous les mots significatifs du nom correspondent ; sinon la ligne est refusée avec la raison (rien n'est deviné). Le membre voit le nom officiel et le SIREN avant de cliquer « Importer ».
- **Responsable et plafond** : champ « Nom du responsable » sur chaque fiche (modifiable, ajout manuel, colonne « Responsable/Contact » à l'import, export CSV, recherche) ; plafond porté à 2000 entreprises par membre (migration 20261206000400 ; retour arrière indiqué dans le fichier).

## 3. Base de données (production `qxaghcifdhugfskuscoc`, essayé d'abord sur le test `qrlnnfjstoeliymxtkbk`)
- Cache et compteurs de coordonnées dans le schéma `private` (service_role uniquement).
- `client_crm_companies` : lecture/écriture par le membre propriétaire seulement ; un visiteur n'a aucun accès. Table `client_crm_events` (historique) : mêmes droits par membre (lecture, ajout, suppression ; aucun accès visiteur). Statuts : la base vérifie seulement la forme (`^[a-z_]{1,30}$`, migration `20261206000300`) ; la liste est gérée par le site, donc **ajouter un statut ne demande plus de modifier la base**. Migrations appliquées sur le test puis sur la production avec l'accord du propriétaire le 06/12/2026. Retour arrière de la dernière : remettre la liste fermée de `20261206000200` après avoir repassé les statuts inconnus (ex. « regle ») en « gagne ».
- Secret `GOOGLE_MAPS_API_KEY` posé par le propriétaire (non visible par Claude).

## 4. Règles de travail
Une question à la fois, français simple ; pas de modification de base sans essai sur le test puis « OUI » du propriétaire pour la production ; Claude fusionne les demandes de modification, déclenche le déploiement Vercel et vérifie la page en ligne ; Claude n'attribue ni ne modifie aucun rôle ; rien n'est acheté ni envoyé au nom du propriétaire sans accord explicite.

## 5. En attente (décision du propriétaire)
Nom de domaine, changement d'hébergement, expéditeur e-mail dédié et alertes par e-mail : **mis de côté** (« pas pour le moment »). Liste « Entreprises susceptibles de sous-traiter » depuis LinkedIn : refusée. Idée « Marchés à renouveler » : non validée.

## 6. Vérifications
329 tests de logique, `verify-site` (44 pages), `verify-architecture` : tous passent. Essai réel du propriétaire (06/12) : recherche, filtre, ajout à la main et export du CRM fonctionnent. Les relances, la date de mise à jour, le téléphone sur les fiches et le statut « envoyer un mail » sont publiés, essais en navigateur avec base simulée. Note de reprise : après un déploiement, un navigateur peut garder l'ancienne version des fichiers (le propriétaire n'a d'abord pas vu les nouveautés) ; recharger avec Ctrl+Maj+R règle le problème.

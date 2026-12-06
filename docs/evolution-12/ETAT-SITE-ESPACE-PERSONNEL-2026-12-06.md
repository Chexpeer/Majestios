# Site MajestiOS — état au 06/12/2026 (espace personnel, CRM, veilles)

Document de référence pour reprendre le travail sans reposer les questions déjà traitées. Tout est en production sur https://majestios.vercel.app (aucun nom de domaine personnalisé).

## 1. Principe voulu par le propriétaire
Chaque rubrique présente un **échantillon limité** (visiteur : 20 lignes, ou 3 pour les listes courtes ; membre : 40, ou 10). L'accès au **CRM** (espace personnel gratuit) donne plus de fonctionnalités. Aucune page vitrine vide : chaque page ouvre un outil réel ou un échantillon, et renvoie vers le CRM. Tout ce qui est affiché aux clients est objectif et vérifiable.

## 2. Ce qui existe
| Élément | Contenu | Données / code |
|---|---|---|
| Fiche entreprise BODACC | Boutons « Trouver le téléphone » et « Ajouter à mon CRM » ; lien « Chercher sur le web » | `opportunity-search.js`, `bodacc-fiche.mjs` |
| Téléphone | Google Maps uniquement (pas l'ADEME : décision du propriétaire). Membre connecté seulement, 10 recherches par jour, résultat gardé 30 jours s'il est vide | fonction `find-company-contact`, `google-lieu-core.mjs`, `company-contact-core.mjs`, `contact-entreprise.mjs`, migration `20261205000200` |
| CRM personnel | Page « CRM » (`suivi-commercial.html`) : entreprises ajoutées, statut (à contacter, contacté, en discussion, gagné, perdu), date de relance, note, retrait. 200 entreprises maximum. Visiteur : présentation seulement | table `public.client_crm_companies` (droits par membre), `crm-perso.mjs`, `crm-ajout.mjs`, `crm-perso-ui.js`, migration `20261205000300` |
| Veille BODACC | 5 cartes : créations, ventes et cessions, modifications, procédures collectives, radiations | `bodacc-veille-entreprises.html` |
| Intelligence économique | Choix d'un département : qui gagne les marchés publics (titulaires d'au moins 2 marchés sur 6 mois) et annonces légales des 90 derniers jours. Visiteur 3 lignes, membre 10 | `intelligence-eco.mjs`, `intelligence-eco-ui.js` |
| Veille des marchés | 4 accès (appels d'offres, marchés attribués, chantiers privés, entreprises à suivre) et « Mes veilles » intégrées | `veille-marches.html`, `veilles-ui.js` |
| Réseau | Guide en 3 étapes et 3 accès (entreprises actives, annonces de sous-traitance, CRM) | `reseaux-synergies.html` |
| Nous rejoindre | Renvoie vers la création de l'espace personnel gratuit | `nous-rejoindre.html` |
| Appels d'offres publics | Guide en 3 points (critères, délais, pièces) et 3 accès (marchés attribués, veille, CRM) | `marches-publics.html` |

Marchés attribués : 168 220 lignes du 23/05 au 23/11/2026 (`private.awarded_contracts`). Chantiers privés : 22 309 permis (`private_works_permits`), page `marches-prives.html`.

## 3. Base de données (production `qxaghcifdhugfskuscoc`, essayé d'abord sur le test `qrlnnfjstoeliymxtkbk`)
- Cache et compteurs de coordonnées dans le schéma `private` (service_role uniquement).
- `client_crm_companies` : lecture/écriture par le membre propriétaire seulement ; un visiteur n'a aucun accès.
- Secret `GOOGLE_MAPS_API_KEY` posé par le propriétaire (non visible par Claude).

## 4. Règles de travail
Une question à la fois, français simple ; pas de modification de base sans essai sur le test puis « OUI » du propriétaire pour la production ; Claude fusionne les demandes de modification, déclenche le déploiement Vercel et vérifie la page en ligne ; Claude n'attribue ni ne modifie aucun rôle ; rien n'est acheté ni envoyé au nom du propriétaire sans accord explicite.

## 5. En attente (décision du propriétaire)
Nom de domaine, changement d'hébergement, expéditeur e-mail dédié et alertes par e-mail : **mis de côté** (« pas pour le moment »). Liste « Entreprises susceptibles de sous-traiter » depuis LinkedIn : refusée. Idée « Marchés à renouveler » : non validée.

## 6. Vérifications
320 tests de logique, `verify-site` (44 pages), `verify-architecture` : tous passent. Le propriétaire n'a pas encore signalé d'essai réel du bouton « Ajouter à mon CRM ».

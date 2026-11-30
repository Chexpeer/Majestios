# Chantiers privés (permis de construire) — 30/11/2026

## Objectif
Sortir du seul marché public : repérer les chantiers privés autorisés (permis de construire de locaux non résidentiels) et proposer, pour chacun, les entreprises du bon métier près du chantier, avec dirigeants, téléphones et e-mails.

## Source
SDES, base Sitadel « locaux » (jeu de données officiel, API DiDo). Seuls les permis déposés par des personnes morales sont retenus (SIREN du demandeur à 9 chiffres) : aucun particulier.
Filtres : autorisés ou commencés (état 2 ou 5), autorisation dans les 12 derniers mois, au moins 100 m² de locaux créés. Environ 22 000 permis pour la France.

## Base
- Table `private_works_permits` (lecture interdite aux visiteurs et aux clients).
- Source officielle `sdes_sitadel_locaux`.
- Synchronisation : fonction `cheexpeer-chantiers-sync`, reprise possible département par département ; les permis sortis de la fenêtre de 12 mois sont retirés en fin de passage.
- Mise à jour automatique : tâche `chantiers-prives-mensuel` (le 1er de chaque mois, 7 h–10 h UTC, toutes les 5 minutes, ignorée si une synchronisation a réussi depuis moins de 25 jours). Même mécanisme de secret que la base RGE.

## Cheexpeer
Onglet « Chantiers privés » de l'administration : filtres département, type de bâtiment, surface ; liste des permis (entreprise, SIREN, adresse, surface, date, n° de permis) ; bouton « Trouver les entreprises » qui lance la recherche existante (métier + département, entreprise du permis exclue) avec dirigeants, téléphones et e-mails (base RGE nationale). Lecture réservée à l'équipe interne (`cheexpeer_chantiers_liste`).

## Correctif en cours de route
Un lot contenant deux fois le même permis faisait échouer l'enregistrement : l'enregistrement ignore désormais les doublons.

## Production
Migrations appliquées, fonction déployée, remplissage initial par une tâche temporaire toutes les 2 minutes (retirée une fois la base complète), site publié (PR #133).

## Ajouts du 30/11/2026 (après la première livraison)
- **Accueil** : deux cartes, « Marchés publics » (BOAMP, DECP) et « Marchés privés » (permis de construire, SDES).
- **Page Marchés privés (publique)** : ouvre sur les chantiers autorisés (500 m² et plus, 12 derniers mois), filtres département et type de bâtiment. Sans compte : nom de l'entreprise, commune, type, surface, date ; ni SIREN ni adresse précise (ils restent dans Cheexpeer). Les annonces des entreprises restent sous les chantiers.
- **BODACC** : réservé à la veille des entreprises (lien depuis la page Marchés privés), il n'est plus présenté comme source des marchés privés.
- **Cheexpeer, onglet Chantiers privés** : trois boutons par chantier (entreprises du métier près du chantier ; dirigeant du maître d'ouvrage via l'annuaire officiel ; téléphone et e-mail via la mission fiches de contacts) et alertes « nouveaux chantiers » propres à chaque membre (limite de 10), comparées à la date de première apparition du permis dans la base.
- **Qualité des données** : accents abîmés de la source nettoyés à l'enregistrement ; dates d'autorisation postérieures à aujourd'hui ignorées.
- **Décision du propriétaire** : seuil public maintenu à 500 m² pour le moment ; Cheexpeer garde 100 m².
- **Pistes** : permis de logements neufs (promoteurs, lotissements) ; alertes par e-mail.

## Ajout du 30/11/2026 — logements neufs (promoteurs, lotisseurs)

- Deuxième famille dans la même base `private_works_permits` : source `sdes_sitadel_logements` (SDES Sitadel « logements », fichier DiDo 8b35affb-55fc-4c1f-915b-7750f974446a).
- Règle : permis autorisés ou commencés sur 12 mois, **au moins 5 logements créés**, demandeur **personne morale** (SIREN valide) : aucun particulier. Environ 6 500 permis par an.
- Champs ajoutés : nombre de logements (total, collectifs, individuels), surface habitable.
- Mise à jour : fonction `cheexpeer-logements-sync`, cron mensuel `logements-prives-mensuel` (le 1er, 11 h–14 h UTC). Le retrait des permis sortis de la fenêtre est limité à chaque source (`cheexpeer_chantiers_finish_v2`).
- Côté équipe : filtre « Famille » dans l'onglet Chantiers privés. Côté public : filtre « Type de chantier » (bâtiments d'activité ≥ 500 m², logements neufs ≥ 5 logements).

## Ajout du 30/11/2026 — compteur des nouveaux chantiers

- Un compteur doré sur l'onglet « Chantiers privés » de Cheexpeer indique le nombre de nouveaux chantiers (permis uniques, toutes alertes confondues) apparus depuis la dernière visite. Il tombe à zéro avec « Marquer comme vu ».
- Pas d'envoi d'e-mail : il manque un service d'envoi dédié et un nom de domaine (voir l'audit produit). À brancher plus tard.

## Ajout du 30/11/2026 — note /20 des chantiers

Note automatique, calculée par la base (`private_works_note`) uniquement à partir des données officielles du permis ; le détail s'affiche sur chaque chantier (public et Cheexpeer) et la liste est classée par note.

| Critère | Points | Règle |
|---|---|---|
| Taille | 0–10 | locaux : ≥20 000 m² = 10 ; ≥5 000 = 8 ; ≥2 000 = 6 ; ≥1 000 = 5 ; ≥500 = 4 ; ≥100 = 2. Logements : ≥100 = 10 ; ≥50 = 8 ; ≥20 = 6 ; ≥10 = 5 ; ≥5 = 3 |
| Avancement | 0–3 | chantier commencé = 3 ; autorisé = 1 |
| Fraîcheur | 0–4 | autorisation ≤30 j = 4 ; ≤90 j = 3 ; ≤180 j = 2 ; ≤365 j = 1 |
| Nature | 0–2 | construction neuve = 2 ; travaux sur existant = 1 |
| Demandeur identifié | 0–1 | SIREN valide = 1 |

La note mesure l'intérêt du chantier, pas la qualité du maître d'ouvrage.

## Ajout du 30/11/2026 — « Préparer ma prise de contact »

Sur chaque chantier de la page publique, un bouton prépare un brouillon de message pour le maître d'ouvrage : faits du permis (projet, lieu, date d'autorisation) + entreprise, métier, références et coordonnées saisis par le visiteur. Le texte est généré dans le navigateur, rien n'est envoyé par MajestiOS ; le visiteur relit et envoie lui-même. Les champs saisis sont mémorisés localement (navigateur) pour les chantiers suivants.

## Fiche détaillée et annuaire du bâtiment (30/11/2026)

- **Fiche détaillée** : bouton « Voir le détail » sur chaque chantier (adresse, surfaces par usage, terrain, dates de travaux, forme juridique, activité en clair, lien vers la fiche officielle). L'adresse n'est exposée que pour une société identifiée (SIREN valide, forme juridique hors entrepreneur individuel). Migration `20261130001000` (production appliquée).
- **Annuaire du bâtiment** : table `building_companies` (siège des entreprises actives NAF 41.20, 42 et 43 **déclarant au moins un salarié**), source `dinum_annuaire_btp` (annuaire officiel DINUM, données Sirene), fonction `cheexpeer-annuaire-batiment-sync` (reprise possible, 4 appels en parallèle, arrêt propre sur limite de débit, non-diffusibles écartés). Migration `20261130001100` appliquée sur Test et en production (30/11/2026, après accord du propriétaire). Planification : tâche de remplissage initial toutes les 2 minutes (`annuaire-batiment-remplissage`, se retire seule à la fin) puis `annuaire-batiment-mensuel` (`*/2 3-23 1 * *`). Les deux ne partent que si la base fait moins de 470 Mo (limite de l'offre gratuite : 500 Mo).
- Les promoteurs (NAF 41.10) sont volontairement exclus : ce sont des maîtres d'ouvrage. Leur libellé d'activité sert seulement à décrire les demandeurs de permis.
- **Volume** : environ 340 octets par entreprise. Sur un échantillon réel, 22 % des entreprises du bâtiment déclarent au moins un salarié : l'annuaire est estimé à 130 000–250 000 entreprises (45 à 85 Mo). Base de production avant chargement : 323 Mo, offre Supabase gratuite : **surveiller la taille** ; les entrepreneurs sans salarié ne sont pas chargés (à revoir si l'offre change).

# Cheexpeer — état consolidé au 27/11/2026

Document de référence pour reprendre le travail sans reposer les questions déjà traitées.

## 1. Ce qui fonctionne (validé par le propriétaire le 25/11)
- **Page Cheexpeer** (`admin-cheexpeer.html`) : une seule zone, trois entrées : *Annonce* (numéro d'avis), *Marché attribué*, *Métier + département*. Un formulaire, un bouton, un résultat. Le test « Vérifier que Cheexpeer répond » est rangé en bas.
- **Un clic enchaîne tout** : demande → accord → exécution → lecture. Le clic du propriétaire vaut décision (trace : « Lancé d'un clic par un administrateur »). Ensuite les fiches contacts (dirigeants, téléphones, e-mails, site) sont lancées automatiquement.
- **Note /20 toujours calculée** (même sans lieu de chantier) et affichée en première colonne, meilleures en haut, présente aussi dans le fichier téléchargé (Excel / Google Sheets). Sans chantier connu, la proximité compte 2 points si même département, 1 si même région. Méthode : `supabase/functions/_shared/mission-score-core.mjs` (seuils provisoires).
- **Métier choisi par son nom** dans une liste de 18 métiers ; le code NAF se remplit seul.
- **Majestios Bot** : bulle flottante (compacte), lecture seule.
- Style en onglets colorés commun à Cheexpeer, CRM interne et Recherches ciblées.

### Ajouts du 27/11/2026
- **Détail de la note** : un clic sur une note /20 affiche les critères (métier, qualifications, références, situation financière, capacité sur le chantier, proximité) avec points et statut. Le serveur envoie ce détail sous forme compacte `[points, état]` (états : c confirmé, p en partie, n non prouvé, x contradictoire, a non applicable).
- **Présélection** : bouton « Télécharger la présélection (10 meilleures) » après la liste (notes + dirigeants, téléphones, e-mails).
- **Mes chantiers à reprendre** (premier onglet) : pour une entreprise qui cherche des chantiers en sous-traitance. Un seul renseignement : le SIREN. Cheexpeer lit métier (NAF), département et effectif dans l'annuaire officiel, cherche les marchés attribués des 12 derniers mois (fonction existante `list_awarded_contracts`, aucun changement de base), puis note chaque chantier /20 : métier (5), proximité (5 : même département / 3 : même région / 1 : hors région), taille du marché par salarié (5), sous-traitance déjà déclarée (3), fraîcheur (2). Critères non évaluables exclus du calcul. Zone au choix : région (par défaut) ou département. Le bouton « Analyser » lance la recherche existante (gagnant, entreprises voisines, contacts). Code : `cheexpeer-command.mjs` (`noteChantier`, `classerChantiers`), test navigateur `admin-cheexpeer-chantiers`.
- 18 métiers pris en charge (liste `METIERS_CHANTIER`).
- **Alertes** : bouton « Me prévenir des nouveaux chantiers » : crée jusqu'à 2 alertes (une par mot-clé du métier, dans le département de l'entreprise) dans la table existante `contract_alerts` (5 alertes max par membre, droits par membre, aucun changement de base). La liste « Mes alertes » indique les nouveaux chantiers depuis la dernière consultation (Voir / Marquer comme vu / Supprimer). Les alertes se consultent à l'ouverture de la page ; **aucun e-mail n'est envoyé** (à décider).
- Limite : note provisoire ; les appels d'offres privés ne sont pas dans les données.

### Veille concurrence (27/11/2026)
Aucun concurrent identifié ne note des entreprises pour la sous-traitance après attribution. Tendios : évaluation d'offres pour acheteurs ; Saqara (Chantier Privé), BTP Connect : appels d'offres privés ; Remporte : analyse de DCE avec score. Pistes retenues pour les appels d'offres : présélection, chances de réussite, alertes métier + département, résumé d'annonce, équipes de groupement. Décision du propriétaire : l'utilisateur cible est l'entreprise qui cherche des chantiers en sous-traitance.

## 2. Mis en production (Supabase `qxaghcifdhugfskuscoc`)
- `cheexpeer-mission-run` version 3 : note toujours calculée. Retour arrière possible (version précédente, bundle conservé hors dépôt).
- Autres fonctions Cheexpeer inchangées. Liste d'origines autorisées alignée dans le code (`cheexpeer-api.mjs`) : majestios.com, www.majestios.com, majestios.vercel.app, branches evolution-10 et evolution-12.
- `cheexpeer-chat` (Majestios Bot) : pas republié en production.

## 3. Limites connues (normales, pas des erreurs)
- Téléphone : lu sur Google Maps ; e-mail : lu sur le site de l'entreprise s'il le publie. Mesure du 25/11 sur 30 entreprises : téléphones 25–26, e-mails 8–15, sites 17–21. « non trouvé » = rien trouvé, rien n'est inventé.
- Le serveur d'analyse ne peut pas être testé depuis l'environnement de Claude (réseau fermé) : l'essai réel se fait depuis la page.
- Outils `analyse_marche` et `opportunite_attribution` désactivés dans le registre de production (à activer sur décision du propriétaire).

## 4. Vérifications
- 209 tests de logique + tests navigateur (dont `admin-cheexpeer` et `admin-cheexpeer-chaine`) : tous passent.
- Déploiement preview : branche `evolution-12`, commit `1687bbc`, état READY. `cheexpeer-mission-run` version 4 en production.

## 5. Reste à décider (par le propriétaire)
- Saisie libre d'un métier (« plombier ») en plus de la liste ?
- Envoi des alertes par e-mail (nécessite un expéditeur et l'accord du propriétaire).
- Envoi des entreprises retenues vers le CRM (brouillons de prospection, nettoyage CRM : en attente).
- Passage de la branche d'essai vers `main` : sur décision du propriétaire uniquement.


## Accueil : démonstration en un champ
- Page d'accueil (index.html) : section « Essayez, c'est gratuit » (demo-chantiers.mjs/.css). Le visiteur saisit un SIREN, sans inscription ; le site lit métier et département (annuaire des entreprises) et affiche les 3 meilleurs chantiers notés avec le détail de la note, puis invite à créer l'espace. Rien n'est enregistré.
- Test : tests/demo-chantiers.browser.cjs (branché dans la CI).
- Démo d'accueil, mise à jour 28/11 : le champ accepte un SIREN, ou un métier (mots libres ou code NAF/APE) avec un département. Si l'activité d'un SIREN n'est pas dans la liste (METIERS_CHANTIER, 25 activités dont 33.20A–D), un champ « votre métier » apparaît. Phrase claire et 3 étapes ajoutées au-dessus de la démo.
- 28/11 : le moteur de recherche d'appels d'offres a été retiré de la page d'accueil (il reste dans les rubriques Marchés publics, Marchés privés, etc.). Les liens « Modifier les critères » et le retour des résultats pointent vers marches-publics.html / marches-prives.html. La démo d'accueil est compacte et translucide.
- 28/11 : cube d'accueil centré (la colonne de l'ancien moteur est supprimée), une couleur par rubrique, face du dessus = logo + phrase, face du dessous = explication du concept.
- 28/11 : chiffres de preuve sous le cube, lus en direct via awarded_contracts_meta (public) : marchés attribués, entreprises attributaires, acheteurs publics, période. Masqués si la base ne répond pas.

- Accompagnement, étape 1 (aperçu, pas encore en production) : « Mes chances sur un appel d'offres » dans pages/marches/accompagnement-appels-offres.html. SIREN ou métier + département → appels d'offres ouverts du BOAMP (données ouvertes), notés /20 (métier, proximité, délai), pièces à préparer cochables, lien vers l'avis officiel, bouton « Être accompagné ». La note classe, elle ne prédit pas l'attribution. Aucune inscription, rien d'enregistré. Fichiers : chances-ao-core.mjs, chances-ao.mjs, chances-ao.css ; tests : tests/chances-ao.test.mjs, tests/chances-ao.browser.cjs.

- Accompagnement, refonte (28/11, décision du propriétaire) : la note /20 est supprimée (elle n'évaluait pas l'entreprise). « Les appels d'offres faits pour vous » : après SIREN ou métier + département, 4 questions (qualifications, CA, chantiers comparables, décennale), puis pour chaque avis les exigences LUES dans le texte de l'avis BOAMP (champ donnees : RGE, Qualibat, Qualifelec, QualiPV, CA avec seuil si cité, références, assurance, diplôme) avec la phrase citée, face au dossier : OK / Manque / À vérifier, et un verdict. Vérifié automatiquement avec un SIREN : certificats RGE actifs (liste ADEME, organisme Qualibat/Qualifelec/Qualit'EnR) et CA publié (annuaire). Non vérifiable : Qualibat/Qualifelec hors RGE, attestations URSSAF/fiscales, références, assurance. Si l'avis renvoie au règlement de consultation, la ligne est « à vérifier » (jamais devinée). Constat : sur 300 avis travaux ouverts, 173 détaillent leurs capacités dans le texte, 45 renvoient au règlement (« Cf. RC »), les avis européens (JOUE) ont des critères de sélection structurés.

- Accompagnement, suivi (29/11) : table public.tender_follows (migration supabase/migrations/20261128220000_tender_follows.sql, droits par membre, 30 suivis max). CRÉÉE SUR LA BASE DE TEST UNIQUEMENT ; pas encore sur la production. Le site (supabase-config.js) pointe vers la production : « Suivre » ne fonctionnera en production qu'après la migration, à faire sur décision du propriétaire. Interface : bouton « Suivre cet appel d'offres » (membre connecté) dans les résultats, section « Mes appels d'offres suivis » (statut du dossier, pièces cochées enregistrées, retrait). Sans session : invitation à créer l'espace avec retour vers la page (?retour=accompagnement). Tests : tests/suivi-ao.browser.cjs.

- Accompagnement, fiche entreprise (29/11) : table public.candidate_profiles (migration supabase/migrations/20261129080000_candidate_profiles.sql, une fiche par membre, droits par membre). CRÉÉE SUR LA BASE DE TEST UNIQUEMENT. Interface : case « Garder ces réponses dans ma fiche entreprise » (décochée par défaut tant qu'il n'y a pas de fiche), questionnaire et formulaire préremplis, bouton « Effacer ma fiche entreprise ». Seules les qualifications déclarées ou vérifiées sont gardées (une vérification est refaite à chaque recherche). Sans la table en production, la lecture de la fiche échoue en silence et le parcours normal continue. Tests : tests/suivi-ao.browser.cjs, tests/chances-ao.test.mjs.

## 2026-11-29 — Certifications de tous les métiers
- Le questionnaire de « Les appels d'offres faits pour vous » ne se limite plus au RGE : 14 certifications courantes (RGE, Qualibat, Qualifelec, QualiPV, ISO 9001/14001/45001, MASE, amiante, CACES, habilitations électriques, Qualiopi, OPQIBI, FNTP) + un champ libre « autre certification, norme ou agrément ».
- Les ISO demandées par un avis sont détectées quel que soit leur numéro. Tout ce qui est déclaré reste signalé « déclaré, non vérifiable » ; seul le RGE (ADEME) est vérifié.
- Table `candidate_profiles` créée en production (RLS, une fiche par membre).

## 2026-11-29 — Dossier guidé (étape 1)
- Bouton « Préparer mon dossier » sur chaque appel d'offres suivi : télécharge une trame texte préremplie (identité et certifications de la fiche, exigences de l'avis avec leur état, pièces cochées, plan du mémoire technique). Ce qui est inconnu est marqué « à compléter ». Aucune IA, aucune base modifiée.
- Reste à décider par le propriétaire : brouillon du mémoire technique par Cheexpeer (lecture seule, relu par un humain) — outil fermé tant qu'il n'est pas activé.

## 2026-11-29 — Mission « brouillon de mémoire technique » (étape 2, construite, NON activée)
- Décision du propriétaire : lancée par lui seul pour le moment (administrateurs), pas de bouton côté membre.
- Entrée : la trame téléchargée via « Préparer mon dossier » (6 000 caractères au plus), collée dans le Centre de commande. Sortie : 8 rubriques de brouillon, ce qui manque marqué « À COMPLÉTER », avertissement de relecture. Le texte de l'avis est traité comme une donnée, jamais comme une consigne.
- Garde-fous : autonomie 0, validation humaine toujours exigée (serveur + base), outil désactivé dans le registre, aucun envoi, échec propre si l'IA n'est pas configurée.
- Base de TEST : migration appliquée (20261129120000). PRODUCTION : migration non appliquée, fonctions non redéployées, outil fermé. Activation = décision du propriétaire (clé IA côté serveur `CHEEXPEER_AI_API_KEY`, coût à l'appel).
- 2026-11-29 (suite) : import du fichier « dossier-candidature.txt » dans le Centre de commande (plus de copier-coller obligatoire). PRODUCTION : migration appliquée (type autorisé, outil `memoire_technique` FERMÉ), fonction `cheexpeer-mission-submit` redéployée (v5). La fonction `cheexpeer-mission-run` n'est PAS redéployée : à faire au moment de l'activation, avec la clé IA côté serveur.

## 2026-11-29 — Coffre « Mes documents » et dossiers à soumettre (Test uniquement)
- Migration `20261129150000_client_documents_dossiers.sql` : espace de stockage privé `client-documents` (PDF/JPEG/PNG, 10 Mo), tables `client_documents` et `client_dossiers`, fonctions `submit_dossier`, `admin_list_dossiers`, `admin_review_dossier`, aide `private.is_internal_admin`. **Appliquée sur Test, PAS sur production** (en attente de l'accord du propriétaire).
- Protections vérifiées sur Test (essais annulés automatiquement) : un client ne voit rien chez un autre ; il ne peut ni écrire dans un autre dossier de stockage, ni se donner le statut « complet », ni joindre la pièce d'autrui ; une pièce d'un dossier envoyé ne peut plus être supprimée ni le dossier modifié ; l'administrateur interne ne voit que les dossiers déjà envoyés (jamais les brouillons) et leurs pièces ; un non-administrateur est refusé.
- Côté client : sections « Mes documents » et « Mes dossiers à soumettre » dans la page Accompagnement (visibles connecté). Côté administrateur : section « Dossiers reçus des clients » dans le poste de commandement (pièces, message, décision : complet / à compléter / clôturer).
- Pas de déploiement du site tant que la migration n'est pas en production (les sections s'afficheraient sans base).

## 2026-11-29 — Mises à jour de la journée (production)
- Coffre « Mes documents » et dossiers à soumettre : migration appliquée en production (PR #123) ; sélecteur de métiers (PR #124) ; brouillon de mémoire technique activé.
- Coordonnées ADEME (RGE) : adresse, téléphone, e-mail, site, avec la source de chaque information (PR #125 à #129). Détail : `EVOLUTION-ADEME-RGE-COORDONNEES-2026-11-29.md`.
- Base nationale RGE dans Supabase (58 758 établissements), mise à jour automatique le 1er de chaque mois, lue en priorité par les missions (`cheexpeer-mission-run` v9, `cheexpeer-base-sync` v2). PR #130.
- Correction des e-mails « mailto: » dupliqués ; filtre des e-mails d'hébergeur.
- Connexion : un propriétaire ou administrateur interne arrive dans l'administration. Bureau d'administration : bloc « Accès rapides » retiré (PR #131).
- Limites inchangées : 20 à 30 entreprises par mission, 30 fiches de contacts par mission ; la base RGE ne couvre que les entreprises RGE.

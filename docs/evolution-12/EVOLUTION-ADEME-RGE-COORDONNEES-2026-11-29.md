# Évolution décidée le 29/11/2026 — Coordonnées : l'ADEME (RGE) d'abord

*Décision du propriétaire, à documenter avant de coder. Travail sur la branche `evolution-12` et la base de test d'abord ; rien en production sans son accord.*

## Décision
Dans les missions Cheexpeer **« Métier + département »** (prospects de sous-traitance) et **« fiches de contacts »**, consulter **en premier** la liste officielle des entreprises RGE de l'ADEME (data.ademe.fr, jeu `liste-des-entreprises-rge-2`, API data-fair, recherche par SIRET). Elle fournit téléphone, e-mail et site web.
Google Maps et la lecture des sites web ne servent **qu'à compléter ce qui manque**.
**Chaque information indique sa provenance** : ADEME / Google / site web.

## Pourquoi
Constat du 29/11 (extraction jointe par le propriétaire, `entreprises_PV_PAC_electricite_RGE.csv`, recontrôlée le 29/11) : sur les **19 908** entreprises RGE photovoltaïque / pompe à chaleur / électricité, **toutes ont un e-mail** et **19 780 un téléphone** (site web : 16 458). Aujourd'hui Cheexpeer ne trouve que 8 à 15 e-mails sur 30.

## Deux réserves relevées dans l'extraction (à respecter dans la construction)
1. **Le champ « site internet » n'est pas toujours le site de l'entreprise.** Sur 16 458 valeurs, **10 450 sont un lien vers la fiche de l'annuaire Qualit'EnR** (`qualit-enr.org/entreprises/…`) ; seuls 6 008 sont de vrais sites d'entreprise. Règle : un lien `qualit-enr.org` s'affiche comme « fiche Qualit'EnR (ADEME) », jamais comme « site web » ; il n'est pas lu pour y chercher des e-mails (l'e-mail ADEME est déjà là) et ne sert pas de site à Google/lecture de site.
2. **Les e-mails sont en grande partie des boîtes personnelles** (gmail, orange, wanadoo, hotmail… : plus de la moitié). Règle : conserver la provenance « ADEME » et classer l'e-mail « générique » ou « nominatif » comme prévu dans la fiche de la mission (proposition déjà validée : génériques par défaut). Le volet juridique reste géré par le propriétaire.

## Priorités précisées par le propriétaire (29/11, après-midi)
Ce qui compte : **nom, téléphone, e-mail, adresse**. Le **site web n'est pas urgent**.
Conséquences : l'adresse de l'établissement est reprise de l'ADEME (sinon du registre officiel) avec sa provenance ; Google Maps n'est appelé **que si le téléphone ou l'e-mail manque** (un site web manquant ne déclenche plus rien) ; l'écran affiche une colonne « Adresse ».

## Ordre des sources (par entreprise)
1. **ADEME** (par SIRET) : téléphone, e-mail, site web (si vrai site).
2. **Google Maps** : seulement pour ce qui manque (téléphone ou e-mail ; le site web seul ne déclenche pas Google), pour les entreprises sans ligne ADEME ou avec un champ vide.
3. **Lecture du site web** : seulement pour l'e-mail ou le téléphone qui manquent encore, sur un vrai site d'entreprise.
Une entreprise non RGE n'a pas de ligne ADEME : le comportement actuel (Google puis site) continue, inchangé.

## Provenance affichée
Chaque champ (téléphone, e-mail, site web) porte `source` : « ADEME (RGE) », « Google Maps » ou « site de l'entreprise ». Le résultat de la mission et l'écran l'affichent ; la liste des sources de la mission indique « ADEME (liste des entreprises RGE) » quand elle a servi.

## Conception technique
- Le SIRET d'une entreprise vient de l'annuaire officiel (établissement siège, ou établissement correspondant à la commune demandée) ; la mission « fiches de contacts » ne reçoit aujourd'hui qu'un SIREN. Recherche ADEME : `…/datasets/liste-des-entreprises-rge-2/lines?qs=siret:"<14 chiffres>"`, avec repli sur tous les établissements de l'entreprise (`siret:<siren>*`).
- Plusieurs lignes possibles par SIRET (une par qualification) : on retient les coordonnées de la première ligne qui en porte, les plus fréquentes en cas de désaccord.
- Plafonds : 30 entreprises par mission (inchangé), délai court par requête, une panne de l'ADEME n'interrompt pas la mission (on passe aux sources suivantes et on le dit).
- Noms de colonnes : **confirmés par un appel réel** à l'API le 29/11/2026 (depuis la base de test, car le réseau de l'espace de travail est bloqué vers l'ADEME) : `siret`, `nom_entreprise`, `telephone`, `email`, `site_internet`, `code_postal`, `commune` (plus, non utilisés, `domaine`, `organisme`, `lien_date_debut`, `lien_date_fin`). Les deux formes de recherche employées sont vérifiées : `qs=siret:<siren>*` (tous les établissements d'une entreprise) et `qs=siret:(a OR b …)` (lot, par paquets de 20). Une ligne par qualification : un même SIRET revient plusieurs fois (3 lignes pour l'entreprise essayée), d'où la fusion des lignes.
- **À noter** : la date de fin de la qualification (`lien_date_fin`) est dans le jeu ; la ligne essayée portait une date de fin déjà passée (13/09/2025). Les coordonnées restent exploitables, mais la mission **ne prétend pas** que l'entreprise est RGE en cours de validité : seule la provenance « ADEME (RGE) » est indiquée.
- Aucun changement de base de données : l'outil existe déjà, seul le code de la mission change. Déploiement de la fonction sur la base de test d'abord.

## Étape suivante, plus tard (non construite ici)
Une **base nationale des entreprises par métier** (annuaire officiel + ADEME), dans Supabase, **sans limite** pour l'administrateur et Cheexpeer, **mise à jour automatiquement côté serveur**. À cadrer séparément : volumétrie (le fichier annuaire électricité/chauffage joint fait ~28 Mo), calendrier de mise à jour, droits d'accès, coût de stockage.

## Garde-fous inchangés
Lecture seule, autonomie 0, validation humaine obligatoire, rien d'envoyé, rien dans le CRM sans validation.

## Essai réel du 29/11 (administration en ligne, chauffage, dép. 86, 30 entreprises)
E-mails trouvés : 18 sur 30 (13 ADEME, 5 site de l'entreprise) contre 8 à 15 avant ; téléphones : 27 sur 30 (13 ADEME, 13 Google Maps, 1 site). Seules les entreprises RGE figurent à l'ADEME.
Constat : quelques e-mails parasites venaient de la lecture du site (hébergeur ou éditeur du site, ex. webflow.com). Correction : on ne garde que les e-mails du domaine du site de l'entreprise ; à défaut, les boîtes personnelles (gmail, orange…) ; jamais ceux d'un tiers.
Décision du propriétaire (29/11) : mise en production de la fonction, puis de l'affichage de l'adresse.

## Base nationale RGE dans Supabase (29/11/2026, en production)
- **Table** `company_rge_contacts` (clé : SIRET) : nom, adresse, code postal, commune, département, téléphone, e-mail, site web ou fiche Qualit'EnR, domaines de qualification, position GPS. Droits fermés aux navigateurs (RLS active, accès réservé au service). Migrations `20261129230000_base_nationale_rge.sql` et `20261129235500_base_rge_planification.sql`, appliquées sur Test et production.
- **Contenu en production** : 58 758 établissements (liste officielle ADEME complète, 156 104 lignes regroupées par établissement). Seules les entreprises RGE y figurent.
- **Remplissage** : fonction `cheexpeer-base-sync` (réservée aux administrateurs internes, reprend là où elle s'est arrêtée, ~90 s par passage ; retire les entreprises disparues de la liste). Suivi dans `official_source_sync_runs`.
- **Mise à jour automatique** : tâche `rge-base-mensuelle` (pg_cron + pg_net), le 1er de chaque mois toutes les 5 minutes entre 3 h et 7 h UTC. Le secret de l'appel automatique est dans le coffre de la base (`cheexpeer_cron_secret`), vérifié par `cheexpeer_cron_secret_ok` ; jamais dans Git ni le navigateur. Un appel est ignoré si la dernière mise à jour a moins de 25 jours, sinon il continue ou démarre une mise à jour. Test réel du 29/11 : réponse « rien à faire ».
- **Lecture par Cheexpeer** (`cheexpeer-mission-run` v9) : les missions lisent d'abord la base locale (un SIREN ou un lot de SIRET), puis l'ADEME en direct si la base est vide ou en erreur ; si la base est remplie et que l'entreprise n'y est pas, aucun appel ADEME (elle n'est pas RGE).
- **Comparaison avant/après** (chauffage, dép. 86, 30 entreprises) : résultats identiques (30 adresses, 27 téléphones, 18 e-mails), sans e-mail parasite ; 13 entreprises servies par la base (« ADEME (RGE) »).
- **Défauts connus** : pour une entreprise dont seul le siège est RGE, l'adresse affichée est celle du siège même hors département (ex. Portes-lès-Valence, Courbevoie) ; un site « example.com » peut venir de Google Maps (non corrigé).
- Reste à faire : base Test à remettre au niveau (fonctions et remplissage), base élargie aux entreprises non RGE (annuaire par métier), bouton d'administration pour lancer la mise à jour à la main.

## Corrections liées (29/11/2026)
- E-mail dupliqué ou déformé à partir d'un lien « mailto: » : seul l'e-mail propre est gardé (fonction v8).
- Après connexion, un propriétaire ou administrateur interne arrive directement dans l'administration (`auth-espace-membre.js`) ; les membres ne sont pas concernés.
- Page d'administration : bloc « Accès rapides » retiré (doublon avec le menu Modules).

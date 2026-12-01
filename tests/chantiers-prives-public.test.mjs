import test from "node:test";
import assert from "node:assert/strict";
import { ficheDetail, sirenLien, buildRequest, normalize, metaText, entreprisesLocales } from "../chantiers-prives-public.mjs";

test("requête publique : valeurs invalides ignorées, page bornée", () => {
  assert.deepEqual(buildRequest({ departement: "86", destination: "3", page: 2 }), { p_department: "86", p_destination: 3, p_offset: 20, p_famille: null });
  assert.deepEqual(buildRequest({ departement: "x;--", destination: "1", page: -4 }), { p_department: null, p_destination: null, p_offset: 0, p_famille: null });
  assert.equal(buildRequest({ page: 999 }).p_offset, 200);
});
test("normalisation : adresse et registre seulement si la base les fournit", () => {
  const [c] = normalize([{ demandeur_nom: "ACME", localite: "NICE", departement: "06", destination_principale: 3, nature_projet: 1, surface_m2: 15118, date_autorisation: "2026-05-13", }]);
  assert.equal(c.nom, "ACME"); assert.equal(c.type, "Bureaux"); assert.equal(c.nature, "Construction neuve"); assert.equal(c.date, "13/05/2026");
  assert.equal(c.adresse, null); assert.equal(c.siren, null); assert.deepEqual(c.detail, []);
  assert.deepEqual(normalize(null), []);
});
test("bandeau de transparence", () => {
  assert.match(metaText([{ total: 17252, derniere_synchro: "2026-11-30T00:00:00Z" }]), /17.252 chantiers privés/);
  assert.match(metaText([]), /12 derniers mois/);
});

import { noteDetailTexte } from "../chantiers-prives-public.mjs";
test("note : détail lisible et borné, pas de détail inventé", () => {
  assert.equal(noteDetailTexte(null), null);
  assert.match(noteDetailTexte({ taille: 10, avancement: 3, fraicheur: 4, nature: 2, demandeur: 1 }), /^taille 10\/10 · avancement 3\/3 · fraîcheur 4\/4 · nature 2\/2 · demandeur identifié 1\/1$/);
  assert.match(noteDetailTexte({ taille: 99, avancement: -3 }), /taille 10\/10 · avancement 0\/3/);
  assert.equal(normalize([{ demandeur_nom: "X", note: 19, note_detail: { taille: 10 } }])[0].note, 19);
});

import { buildContactMessage } from "../chantiers-prives-public.mjs";
test("prise de contact : faits du permis + saisie, rien d'inventé", () => {
  assert.equal(buildContactMessage({ chantier: {}, entreprise: "", metier: "" }), null);
  const m = buildContactMessage({ chantier: { type: "Entrepôt", surface: "115 327 m²", lieu: "SAINT-SAULVE (59)", date: "04/11/2026" }, entreprise: "Elec Nord", metier: "électricité", references: "Entrepôt 40 000 m², Lille\n\nUsine, Douai", contact: "06 00 00 00 00" });
  assert.match(m, /Entrepôt, 115 327 m²/); assert.match(m, /SAINT-SAULVE \(59\)/); assert.match(m, /04\/11\/2026/);
  assert.match(m, /Elec Nord est spécialisée en électricité/); assert.match(m, /- Entrepôt 40 000 m², Lille\n- Usine, Douai/); assert.match(m, /06 00 00 00 00$/);
});

test("fiche détaillée : adresse, surfaces, dates, forme, APE, lien registre", () => {
  const r = { adresse: "47 RUE DES FONTENELLES", code_postal: "79460", localite: "MAGNA", surfaces_creees: { industrie: 20979, bureaux: 0 }, superficie_terrain_m2: "4807", date_ouverture: "2026-09-30", date_achevement: null, demandeur_forme_juridique: "5710", demandeur_ape: "46.73A", demandeur_siren: "123456789" };
  const d = Object.fromEntries(ficheDetail(r));
  assert.equal(d["Adresse du chantier"], "47 RUE DES FONTENELLES, 79460 MAGNA");
  assert.equal(d["Surfaces créées"].includes("Industrie"), true);
  assert.equal(d["Surfaces créées"].includes("Bureaux"), false);
  assert.equal(d["Début des travaux déclaré"], "30/09/2026");
  assert.equal(d["Forme juridique"], "SAS");
  assert.equal(d["Activité du demandeur"], "Commerce de gros de bois et de matériaux de construction (46.73A)");
  assert.equal(Object.fromEntries(ficheDetail({ demandeur_ape: "99.99Z" }))["Activité du demandeur"], "code APE 99.99Z");
  assert.equal(sirenLien(r), "https://annuaire-entreprises.data.gouv.fr/entreprise/123456789");
  assert.deepEqual(ficheDetail({}), []);
  assert.equal(sirenLien({ demandeur_siren: "abc" }), null);
});
test("message de contact : l'adresse du chantier est citée quand elle est connue", () => {
  const m = buildContactMessage({ chantier: { type: "Industrie", adresse: "1 RUE X, 79460 MAGNA", lieu: "MAGNA (79)" }, entreprise: "Elec", metier: "électricité" });
  assert.match(m, /situé 1 RUE X, 79460 MAGNA/);
});
test("entreprises du département : chiffres agrégés, rien d'inventé", () => {
  const t = entreprisesLocales([{ groupe: "43.99", nombre: 1200 }, { groupe: "43.21", nombre: 800 }, { groupe: "99.99", nombre: 5 }], "86");
  assert.match(t, /entreprises du bâtiment déclarant au moins un salarié \(département 86\)/);
  assert.match(t, /en maçonnerie et autres travaux spécialisés/); assert.match(t, /en électricité/); assert.match(t, /Source : Sirene/);
  assert.equal(entreprisesLocales([], "86"), null); assert.equal(entreprisesLocales([{ groupe: "43.99", nombre: 0 }], "86"), null); assert.equal(entreprisesLocales(null, "86"), null);
});
test("entreprises du département pour un métier choisi", () => {
  const rows = [{ groupe: "43.99", nombre: 1200 }, { groupe: "43.21", nombre: 800 }];
  assert.match(entreprisesLocales(rows, "86", "43.21"), /^800 entreprises en électricité déclarant au moins un salarié \(département 86\)\. Source : Sirene\.$/);
  assert.equal(entreprisesLocales(rows, "86", "43.22"), null);
});

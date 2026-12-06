import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, preparerImport } from "../crm-import.mjs";
import { exporterCsv } from "../crm-perso.mjs";

test("parseCsv : séparateurs, guillemets, retours à la ligne et BOM", () => {
  assert.deepEqual(parseCsv('﻿a;b\r\n"x;1";"dit ""oui"""\n'), [["a", "b"], ["x;1", 'dit "oui"']]);
  assert.deepEqual(parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv('a;b\n"ligne1\nligne2";z'), [["a", "b"], ["ligne1\nligne2", "z"]]);
});

test("preparerImport : lignes valides, statuts et dates en français", () => {
  const csv = "Entreprise;SIREN;Ville;Téléphone;Statut;Relance;Note\nAlpha;123 456 789;Lyon;04 78 00 00 00;Contacté;15/01/2027;rappeler\nBeta;987654321;;;;;\n";
  const r = preparerImport(csv);
  assert.equal(r.entrees.length, 2);
  assert.deepEqual(r.entrees[0], { siren: "123456789", nom: "Alpha", commune: "Lyon", telephone: "04 78 00 00 00", site_web: null, responsable: null, statut: "contacte", relance_le: "2027-01-15", note: "rappeler" });
  assert.equal(r.entrees[1].statut, "a_contacter");
});

test("preparerImport : rien n'est deviné, tout est signalé", () => {
  const csv = "Nom;SIREN;Statut;Relance\nSans siren;;;\nSiren court;12345;;\nOK;111222333;Inconnu;\nDate;111222334;;31/02/2027\nDoublon;111222335;;\nDoublon bis;111222335;;\nExistante;999888777;;\n";
  const r = preparerImport(csv, { existants: new Set(["999888777"]) });
  assert.equal(r.entrees.length, 1);
  assert.equal(r.ignorees.length, 4);
  assert.match(r.ignorees[0].raison, /SIREN/);
  assert.match(r.ignorees[2].raison, /statut/);
  assert.match(r.ignorees[3].raison, /date/);
  assert.equal(r.dejaPresentes, 2);
});

test("preparerImport : limite de places, SIRET accepté, colonnes obligatoires", () => {
  const csv = "Entreprise;SIRET\nA;12345678900011\nB;22345678900022\nC;98765432100033\n";
  const r = preparerImport(csv, { places: 2 });
  assert.equal(r.entrees.length, 2); assert.equal(r.entrees[0].siren, "123456789"); assert.equal(r.horsLimite, 1);
  assert.match(preparerImport("Foo;Bar\n1;2").erreur, /Colonnes/);
  assert.match(preparerImport("").erreur, /vide/);
});

test("aller-retour : un export du CRM se réimporte, et la protection anti-formule est retirée", () => {
  const rows = [{ nom: "=Piège", siren: "123456789", commune: "Lyon", telephone: "04", site_web: "https://a.fr", statut: "rdv", relance_le: "2027-02-03", note: "x;y" }];
  const r = preparerImport(exporterCsv(rows));
  assert.equal(r.entrees[0].nom, "=Piège"); assert.equal(r.entrees[0].statut, "rdv"); assert.equal(r.entrees[0].relance_le, "2027-02-03"); assert.equal(r.entrees[0].note, "x;y");
});

test("classeur Excel reconnu avec un message clair", () => {
  assert.match(preparerImport("PK\u0003\u0004xxxx").erreur, /Enregistrer sous/);
});

test("colonnes non reconnues : les titres sont rendus et un choix manuel fonctionne", () => {
  const csv = "Société X;N° identification;Localité\nZeta;555666777;Brest\n";
  const r = preparerImport(csv);
  assert.equal(r.colonnesAChoisir, true); assert.deepEqual(r.entetes, ["Société X", "N° identification", "Localité"]);
  const r2 = preparerImport(csv, { colonnes: { nom: 0, siren: 1, commune: 2 } });
  assert.equal(r2.erreur, undefined); assert.equal(r2.entrees[0].nom, "Zeta"); assert.equal(r2.entrees[0].commune, "Brest");
  assert.equal(preparerImport(csv, { colonnes: { nom: 9, siren: 1 } }).colonnesAChoisir, true);
});

import { choisirCorrespondance, entreeApparieeDe, urlRecherche } from "../crm-import.mjs";
const rep = (siren, nom, commune, etat = "A") => ({ siren, nom_complet: nom, nom_raison_sociale: nom, etat_administratif: etat, siege: { libelle_commune: commune } });
test("fichier sans SIREN : candidats lus à partir du nom", () => {
  const r = preparerImport("Entreprise;Ville\nBoulangerie Dupont;Lyon\nBoulangerie Dupont;Lyon\n;Paris\n", { colonnes: { siren: -2 } });
  assert.equal(r.sansSiren, true); assert.equal(r.entrees.length, 1); assert.equal(r.entrees[0].nom, "Boulangerie Dupont"); assert.equal(r.ignorees.length, 1); assert.equal(r.dejaPresentes, 1);
});
test("choisirCorrespondance : unique et sûre seulement", () => {
  const ok = choisirCorrespondance({ nom: "Boulangerie Dupont", commune: "Lyon" }, [rep("111111111", "SARL BOULANGERIE DUPONT ET FILS", "LYON 1ER"), rep("222222222", "BOULANGERIE MARTIN", "LYON 2EME")]);
  assert.equal(ok.siren, "111111111");
  assert.match(choisirCorrespondance({ nom: "Boulangerie Dupont", commune: "Lyon" }, [rep("111111111", "BOULANGERIE DUPONT", "LYON 1ER"), rep("333333333", "BOULANGERIE DUPONT", "LYON 3EME")]).raison, /2 entreprises possibles/);
  assert.match(choisirCorrespondance({ nom: "Boulangerie Dupont", commune: "Lyon" }, [rep("111111111", "BOULANGERIE DUPONT", "PARIS")]).raison, /aucune/);
  assert.match(choisirCorrespondance({ nom: "Boulangerie Dupont", commune: "" }, [rep("111111111", "BOULANGERIE DUPONT", "PARIS", "C")]).raison, /aucune/);
  assert.match(choisirCorrespondance({ nom: "SARL", commune: "" }, [rep("111111111", "SARL X", "A")]).raison, /trop court/);
});
test("entreeApparieeDe et urlRecherche", () => {
  const e = entreeApparieeDe({ nom: "Dupont", commune: "Lyon", telephone: "04", site_web: "", statut: "contacte", relance_le: null, note: null }, "123456789");
  assert.equal(e.siren, "123456789"); assert.equal(e.statut, "contacte");
  assert.equal(entreeApparieeDe({ nom: "X" }, "12"), null);
  assert.match(urlRecherche("Dupont & Fils", "Lyon"), /q=Dupont%20%26%20Fils%20Lyon$/);
});
test("import : colonne Responsable reconnue", () => {
  const r = preparerImport("Entreprise;SIREN;Responsable\nDupont;123456789;Paul Martin\n");
  assert.equal(r.entrees[0].responsable, "Paul Martin");
});
test("import : anciens statuts rangés dans le plus proche", () => {
  const r = preparerImport("Entreprise;SIREN;Statut\nA;123456789;Envoyer un mail\nB;987654321;Réglé\n");
  assert.deepEqual(r.entrees.map((e) => e.statut), ["contacte", "gagne"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildEntry, groupeRelance, trierEntreprises, statutLibelle, messageErreurCrm, STATUTS } from "../crm-perso.mjs";

test("fiche → ligne : SIREN et nom obligatoires, site web http(s) seulement", () => {
  assert.equal(buildEntry({ siren: "12", nom: "X" }), null);
  assert.equal(buildEntry({ siren: "133374033", nom: "  " }), null);
  const e = buildEntry({ siren: "133 374 033", nom: "LE  FOURNIL", commune: "Valbonne", telephone: "04 93 00 00 00", site_web: "javascript:alert(1)" });
  assert.deepEqual(e, { siren: "133374033", nom: "LE FOURNIL", commune: "Valbonne", telephone: "04 93 00 00 00", site_web: null });
  assert.equal(buildEntry({ siren: "133374033", nom: "X", site_web: "https://x.fr" }).site_web, "https://x.fr");
});
test("relances classées", () => {
  const t = new Date("2026-12-05T10:00:00Z");
  assert.equal(groupeRelance("2026-12-01", t), "retard"); assert.equal(groupeRelance("2026-12-05", t), "aujourdhui");
  assert.equal(groupeRelance("2026-12-09", t), "avenir"); assert.equal(groupeRelance(null, t), "sans");
});
test("tri : retard, aujourd'hui, à venir, sans date", () => {
  const t = new Date("2026-12-05T10:00:00Z");
  const r = trierEntreprises([{ nom: "D" }, { nom: "C", relance_le: "2026-12-20" }, { nom: "B", relance_le: "2026-12-05" }, { nom: "A", relance_le: "2026-11-30" }], t);
  assert.deepEqual(r.map((x) => x.nom), ["A", "B", "C", "D"]);
});
test("statuts et messages", () => {
  assert.equal(STATUTS.length, 6); assert.equal(statutLibelle("envoyer_mail"), "Envoyer un mail"); assert.equal(statutLibelle("en_discussion"), "En discussion"); assert.equal(statutLibelle("?"), "À contacter");
  assert.match(messageErreurCrm({ message: "client_crm_limit_reached" }), /200/);
  assert.match(messageErreurCrm({ code: "23505" }), /déjà/);
});

import { filtrerEntreprises, compterParStatut, exporterCsv } from "../crm-perso.mjs";
const echantillon = [
  { nom: "Alpha Bâtiment", commune: "Lyon", siren: "123456789", statut: "a_contacter", note: "rappeler en mars" },
  { nom: "Beta", commune: "Paris", siren: "987654321", statut: "gagne", note: null }
];
test("filtrerEntreprises : statut et texte", () => {
  assert.equal(filtrerEntreprises(echantillon).length, 2);
  assert.equal(filtrerEntreprises(echantillon, { statut: "gagne" })[0].nom, "Beta");
  assert.equal(filtrerEntreprises(echantillon, { texte: "LYON" })[0].nom, "Alpha Bâtiment");
  assert.equal(filtrerEntreprises(echantillon, { texte: "mars" }).length, 1);
  assert.equal(filtrerEntreprises(echantillon, { statut: "perdu" }).length, 0);
});
test("compterParStatut : toutes les clés", () => {
  assert.deepEqual(compterParStatut(echantillon), { a_contacter: 1, envoyer_mail: 0, contacte: 0, en_discussion: 0, gagne: 1, perdu: 0 });
});
test("exporterCsv : en-tête, échappement et protection contre les formules", () => {
  const csv = exporterCsv([{ nom: '=CMD("x")', siren: "123456789", commune: 'Saint "Jo"', statut: "contacte", note: "a\nb" }]);
  assert.ok(csv.startsWith("﻿\"Entreprise\";\"SIREN\""));
  assert.ok(csv.includes("\"'=CMD(\"\"x\"\")\""));
  assert.ok(csv.includes("\"Saint \"\"Jo\"\"\""));
  assert.ok(csv.includes("\"Contacté\""));
  assert.ok(csv.includes("\"a b\""));
});

import { reporterRelance, relancesATraiter } from "../crm-perso.mjs";
test("reporterRelance : +7 jours, passage de mois et d'année", () => {
  assert.equal(reporterRelance(7, new Date(2026, 11, 6)), "2026-12-13");
  assert.equal(reporterRelance(7, new Date(2026, 11, 28)), "2027-01-04");
  assert.equal(reporterRelance(0, new Date(2026, 0, 1)), "2026-01-02");
});
test("relancesATraiter : retard et aujourd'hui seulement", () => {
  const t = new Date(2026, 11, 6, 12);
  const l = [{ relance_le: "2026-12-01" }, { relance_le: "2026-12-06" }, { relance_le: "2026-12-20" }, { relance_le: null }];
  assert.equal(relancesATraiter(l, t).length, 2);
});

import { joursDepuis, ancienneteFiche } from "../crm-perso.mjs";
test("ancienneté d'une fiche : texte et alerte à 30 jours", () => {
  const t = new Date("2026-12-06T12:00:00Z");
  assert.equal(joursDepuis("2026-12-06T08:00:00Z", t), 0);
  assert.equal(joursDepuis("nimporte quoi", t), null);
  assert.equal(ancienneteFiche({ updated_at: "2026-12-05T08:00:00Z", statut: "contacte" }, t).texte, "Dernière mise à jour : hier");
  assert.deepEqual(ancienneteFiche({ updated_at: "2026-10-01T00:00:00Z", statut: "contacte" }, t).ancienne, true);
  assert.equal(ancienneteFiche({ updated_at: "2026-10-01T00:00:00Z", statut: "gagne" }, t).ancienne, false);
  assert.equal(ancienneteFiche({}, t).texte, "");
});

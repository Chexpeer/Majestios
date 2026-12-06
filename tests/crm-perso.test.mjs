import test from "node:test";
import assert from "node:assert/strict";
import { buildEntry, groupeRelance, trierEntreprises, statutLibelle, messageErreurCrm, STATUTS } from "../crm-perso.mjs";

test("fiche → ligne : SIREN et nom obligatoires, site web http(s) seulement", () => {
  assert.equal(buildEntry({ siren: "12", nom: "X" }), null);
  assert.equal(buildEntry({ siren: "133374033", nom: "  " }), null);
  const e = buildEntry({ siren: "133 374 033", nom: "LE  FOURNIL", commune: "Valbonne", telephone: "04 93 00 00 00", site_web: "javascript:alert(1)" });
  assert.deepEqual(e, { siren: "133374033", nom: "LE FOURNIL", commune: "Valbonne", telephone: "04 93 00 00 00", site_web: null, responsable: null });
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
  assert.equal(STATUTS.length, 6); assert.equal(statutLibelle("regle"), "Gagné"); assert.equal(statutLibelle("rdv"), "Rendez-vous"); assert.equal(statutLibelle("envoyer_mail"), "Contacté"); assert.equal(statutLibelle("en_discussion"), "En discussion"); assert.equal(statutLibelle("?"), "À contacter");
  assert.match(messageErreurCrm({ message: "client_crm_limit_reached" }), /2000/);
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
  assert.deepEqual(compterParStatut(echantillon), { a_contacter: 1, contacte: 0, rdv: 0, en_discussion: 0, gagne: 1, perdu: 0 });
  assert.equal(compterParStatut([{ statut: "envoyer_mail" }, { statut: "regle" }]).contacte, 1);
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

import { buildEvent, lienGoogleAgenda, lienGoogleAgendaJour, typeEchangeLibelle } from "../crm-perso.mjs";
test("buildEvent : type valide et contenu obligatoires", () => {
  assert.equal(buildEvent({ company_id: "x", kind: "appel", body: "  Message laissé  " }).body, "Message laissé");
  assert.equal(buildEvent({ company_id: "x", kind: "inconnu", body: "a" }), null);
  assert.equal(buildEvent({ kind: "note", body: "a" }), null);
  assert.equal(buildEvent({ company_id: "x", kind: "note", body: "   " }), null);
  assert.equal(buildEvent({ company_id: "x", kind: "rdv", happened_at: "2026-12-10T14:30:00Z" }).happened_at, "2026-12-10T14:30:00.000Z");
  assert.equal(buildEvent({ company_id: "x", kind: "rdv", body: "a", happened_at: "pas une date" }), null);
  assert.equal(typeEchangeLibelle("mail"), "Mail");
});
test("liens Google Agenda : rendez-vous et relance", () => {
  const u = new URL(lienGoogleAgenda({ titre: "RDV Alpha", debut: "2026-12-10T14:30:00Z", details: "SIREN 123" }));
  assert.equal(u.origin + u.pathname, "https://calendar.google.com/calendar/render");
  assert.equal(u.searchParams.get("dates"), "20261210T143000Z/20261210T153000Z");
  assert.equal(u.searchParams.get("text"), "RDV Alpha");
  assert.equal(lienGoogleAgenda({ debut: "nimporte quoi" }), null);
  const j = new URL(lienGoogleAgendaJour({ titre: "Relancer Alpha", jour: "2026-12-31" }));
  assert.equal(j.searchParams.get("dates"), "20261231/20270101");
  assert.equal(lienGoogleAgendaJour({ jour: "" }), null);
});
test("statut réglé : pas d'alerte « sans nouvelles »", () => {
  assert.equal(ancienneteFiche({ updated_at: "2026-01-01T00:00:00Z", statut: "regle" }, new Date("2026-12-06T12:00:00Z")).ancienne, false);
});

test("responsable : conservé, tronqué, exporté et recherché", () => {
  const e = buildEntry({ siren: "123456789", nom: "X", responsable: "  Mme  Durand " });
  assert.equal(e.responsable, "Mme Durand");
  assert.equal(buildEntry({ siren: "123456789", nom: "X" }).responsable, null);
  assert.equal(filtrerEntreprises([{ nom: "A", statut: "contacte", responsable: "Paul Martin" }], { texte: "martin" }).length, 1);
  assert.match(exporterCsv([{ nom: "A", siren: "123456789", responsable: "Paul", statut: "contacte" }]), /Responsable/);
});

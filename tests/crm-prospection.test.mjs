import test from "node:test";
import assert from "node:assert/strict";
import { lienAppel, fileAppels, villesDeLaFile, appliquerResultat, RESULTATS, compterAppels } from "../crm-prospection.mjs";

const J = new Date("2026-12-06T12:00:00Z");
const r = (o) => ({ id: o.nom, nom: o.nom, statut: "a_contacter", telephone: "04 78 00 00 00", commune: "Lyon", relance_le: null, ...o });

test("lienAppel : chiffres et + seulement", () => {
  assert.equal(lienAppel("04 78 00 00 00"), "tel:0478000000");
  assert.equal(lienAppel("+33 4 78 00 00 00"), "tel:+33478000000");
  assert.equal(lienAppel("javascript:alert(1)"), null);
  assert.equal(lienAppel("123"), null);
  assert.equal(lienAppel(""), null);
});
test("fileAppels : relances d'abord, téléphone obligatoire, statuts clos exclus, filtre ville", () => {
  const rows = [r({ nom: "B" }), r({ nom: "A", relance_le: "2026-12-05" }), r({ nom: "C", relance_le: "2026-12-06", statut: "contacte" }), r({ nom: "D", telephone: "" }), r({ nom: "E", statut: "perdu" }), r({ nom: "F", relance_le: "2026-12-20" }), r({ nom: "G", commune: "Paris" }), r({ nom: "H", statut: "rdv" })];
  assert.deepEqual(fileAppels(rows, { today: J }).map((x) => x.nom), ["A", "C", "B", "G"]);
  assert.deepEqual(fileAppels(rows, { today: J, commune: "paris" }).map((x) => x.nom), ["G"]);
  assert.deepEqual(villesDeLaFile(rows), ["Lyon", "Paris"]);
});
test("appliquerResultat : relance, statut, historique", () => {
  const a = appliquerResultat(r({ nom: "X" }), "pas_reponse", { note: "ligne occupée", today: J });
  assert.deepEqual(a.maj, { relance_le: "2026-12-08" }); assert.equal(a.event.kind, "appel"); assert.equal(a.event.body, "Pas de réponse — ligne occupée");
  assert.equal(appliquerResultat(r({ nom: "X" }), "rappeler", { today: J }).erreur, "Choisissez la date du rappel.");
  const b = appliquerResultat(r({ nom: "X" }), "rappeler", { dateRappel: "2026-12-10", today: J });
  assert.deepEqual(b.maj, { relance_le: "2026-12-10", statut: "contacte" }); assert.match(b.event.body, /10\/12\/2026/);
  const c = appliquerResultat(r({ nom: "X" }), "pas_interesse", { today: J }); assert.deepEqual(c.maj, { relance_le: null, statut: "perdu" });
  const d = appliquerResultat(r({ nom: "X" }), "rdv", { dateRdv: "2026-12-12T10:00", note: "chez eux", today: J });
  assert.equal(d.maj.statut, "rdv"); assert.equal(d.event.kind, "rdv"); assert.ok(d.event.happened_at);
  assert.equal(appliquerResultat(r({ nom: "X" }), "bidon").erreur, "Résultat inconnu.");
});
test("un appel sans suite ne rétrograde pas un statut avancé", () => {
  assert.equal(appliquerResultat(r({ nom: "X", statut: "rdv" }), "rappeler", { dateRappel: "2026-12-10" }).maj.statut, undefined);
  assert.equal(appliquerResultat(r({ nom: "X", statut: "rdv" }), "interesse", { today: J }).maj.statut, undefined);
  assert.equal(appliquerResultat(r({ nom: "X", statut: "en_discussion" }), "rappeler", { dateRappel: "2026-12-10" }).maj.statut, undefined);
});
test("compterAppels et résultats déclarés", () => {
  assert.equal(compterAppels([{ kind: "appel" }, { kind: "rdv" }, { kind: "note" }]), 2);
  assert.equal(RESULTATS.length, 7);
});

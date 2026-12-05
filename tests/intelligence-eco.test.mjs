import test from "node:test";
import assert from "node:assert/strict";
import { depuisJour, departementValide, lignesVisibles, bodaccStatsUrl, regrouperBodacc, lignesTitulaires, LIGNES_VISITEUR, LIGNES_MEMBRE } from "../intelligence-eco.mjs";

test("période de 90 jours", () => { assert.equal(depuisJour(new Date("2026-12-05T10:00:00Z")), "2026-09-06"); });
test("département valide", () => { assert.equal(departementValide("06"), true); assert.equal(departementValide("2a"), true); assert.equal(departementValide("99"), false); assert.equal(departementValide(""), false); });
test("aperçu visiteur, détail membre", () => { assert.equal(lignesVisibles(false), LIGNES_VISITEUR); assert.equal(lignesVisibles(true), LIGNES_MEMBRE); assert.ok(LIGNES_MEMBRE > LIGNES_VISITEUR); });
test("adresse BODACC : département et date obligatoires, guillemets retirés", () => {
  assert.equal(bodaccStatsUrl("", "2026-09-06"), ""); assert.equal(bodaccStatsUrl("Alpes-Maritimes", "hier"), "");
  const u = new URL(bodaccStatsUrl('Alpes"-Maritimes', "2026-09-06"));
  assert.match(u.searchParams.get("where"), /departement_nom_officiel = "Alpes-Maritimes" AND dateparution >= date'2026-09-06'/);
  assert.equal(u.searchParams.get("group_by"), "familleavis_lib");
});
test("regroupement : créations + immatriculations, procédures regroupées, zéros conservés", () => {
  const r = regrouperBodacc({ results: [{ familleavis_lib: "Créations", n: 10 }, { familleavis_lib: "Immatriculations", n: 5 }, { familleavis_lib: "Procédures collectives", n: 2 }, { familleavis_lib: "Procédures de conciliation", n: 1 }, { familleavis_lib: "Annonces diverses", n: 99 }] });
  assert.equal(r.length, 5); assert.equal(r[0].total, 15); assert.equal(r[1].total, 0); assert.equal(r[3].total, 3);
  assert.deepEqual(regrouperBodacc(null).map((x) => x.total), [0, 0, 0, 0, 0]);
});
test("titulaires : tronqués, sans nom ignorés, médiane absente = null", () => {
  const l = lignesTitulaires([{ winner_name: "A", contracts: 4, median_amount: 1000 }, { winner_name: "", contracts: 3 }, { winner_name: "B", contracts: 2, median_amount: null }], 3);
  assert.deepEqual(l.map((x) => x.nom), ["A", "B"]); assert.equal(l[1].median, null); assert.equal(lignesTitulaires(null, 3).length, 0);
});

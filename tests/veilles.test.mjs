import test from "node:test";
import assert from "node:assert/strict";
import { MAX_VEILLES, buildSavedSearch, veilleUrl } from "../veilles.mjs";

test("au plus 5 veilles par membre", () => { assert.equal(MAX_VEILLES, 5); });
test("une veille exige une catégorie valable ; les valeurs invalides sont ignorées", () => {
  assert.equal(buildSavedSearch(new URLSearchParams("")), null);
  assert.equal(buildSavedSearch(new URLSearchParams("categorie=all")), null);
  assert.equal(buildSavedSearch(new URLSearchParams("categorie=DROP TABLE")), null);
  const v = buildSavedSearch(new URLSearchParams("categorie=bodacc-creations&marche=private&departement=06&q=ab"), { categorie: "Créations et implantations", departement: "Alpes-Maritimes" });
  assert.deepEqual(v, { label: "Créations et implantations · Alpes-Maritimes", category: "bodacc-creations", market: "private", department: "06", query: null });
});
test("département inconnu et marché inconnu sont écartés, mot-clé gardé dans le libellé", () => {
  const v = buildSavedSearch(new URLSearchParams("categorie=travaux&marche=x&departement=99&q=mairie"));
  assert.deepEqual(v, { label: "travaux · « mairie »", category: "travaux", market: null, department: null, query: "mairie" });
});
test("le lien de relance reconstitue la recherche", () => {
  const url = veilleUrl({ category: "bodacc-creations", market: "private", department: "06", query: "restaurant" });
  assert.equal(url, "resultats-recherche.html?categorie=bodacc-creations&marche=private&departement=06&q=restaurant");
  assert.equal(veilleUrl({ category: "travaux", market: null, department: null, query: null }), "resultats-recherche.html?categorie=travaux");
});

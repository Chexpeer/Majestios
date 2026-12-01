import test from "node:test";
import assert from "node:assert/strict";
import { decouper } from "../chiffres-couleur.mjs";

test("découpage : les nombres sont isolés, le reste du texte est conservé", () => {
  const p = decouper("5 341 entreprises dans le département 33 · 15 118 m²");
  assert.deepEqual(p.filter((x) => x.chiffre).map((x) => x.texte), ["5 341", "33", "15 118"]);
  assert.equal(p.map((x) => x.texte).join(""), "5 341 entreprises dans le département 33 · 15 118 m²");
});
test("découpage : plages d'effectifs, dates et textes sans chiffre", () => {
  assert.deepEqual(decouper("10 à 19 salariés").filter((x) => x.chiffre).map((x) => x.texte), ["10", "19"]);
  assert.deepEqual(decouper("autorisé le 13/05/2026").filter((x) => x.chiffre).map((x) => x.texte), ["13", "05", "2026"]);
  assert.deepEqual(decouper("Électricité"), [{ texte: "Électricité", chiffre: false }]);
  assert.deepEqual(decouper(""), []);
});

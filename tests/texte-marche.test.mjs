import test from "node:test";
import assert from "node:assert/strict";
import { reparerTitre, attributaires } from "../texte-marche.mjs";
test("titres : œuvre et tiret retrouvés", () => {
  assert.equal(reparerTitre("Démolition, gros ?uvre, charpente"), "Démolition, gros œuvre, charpente");
  assert.equal(reparerTitre("Lyon 1er ? les Subsistances"), "Lyon 1er – les Subsistances");
  assert.equal(reparerTitre("Quelle question ?"), "Quelle question ?");
  assert.equal(reparerTitre(null), "");
});
test("attributaires : liste lisible", () => {
  assert.equal(attributaires("Entreprise Peix"), "Entreprise Peix");
  assert.equal(attributaires("A · B · C"), "A, B et C");
  assert.equal(attributaires("A · A"), "A");
  assert.equal(attributaires(""), "attributaire non publié");
});

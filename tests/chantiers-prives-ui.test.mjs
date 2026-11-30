import test from "node:test";
import assert from "node:assert/strict";
import { chantiersRequest, resumePermis, destinationLibelle } from "../chantiers-prives-ui.mjs";

test("requête : valeurs invalides ignorées, surface plancher 100", () => {
  assert.deepEqual(chantiersRequest({ departement: "86", destination: "3", surfaceMin: "500" }), { p_departement: "86", p_destination: 3, p_surface_min: 500, p_mois: 12, p_limit: 30, p_famille: null });
  const r = chantiersRequest({ departement: "xx'; drop", destination: "42", surfaceMin: "5" });
  assert.equal(r.p_departement, null); assert.equal(r.p_destination, null); assert.equal(r.p_surface_min, 100);
  assert.equal(chantiersRequest({ departement: "2a" }).p_departement, "2A");
});
test("résumé lisible", () => {
  assert.match(resumePermis({ destination_principale: 6, nature_projet: 1, surface_locaux_creee_m2: 12217 }), /^Industrie · Construction neuve · 12.217 m²$/);
  assert.equal(destinationLibelle(null), "Destination non précisée");
});

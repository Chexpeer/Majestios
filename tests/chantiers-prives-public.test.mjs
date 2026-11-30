import test from "node:test";
import assert from "node:assert/strict";
import { buildRequest, normalize, metaText } from "../chantiers-prives-public.mjs";

test("requête publique : valeurs invalides ignorées, page bornée", () => {
  assert.deepEqual(buildRequest({ departement: "86", destination: "3", page: 2 }), { p_department: "86", p_destination: 3, p_offset: 20, p_famille: null });
  assert.deepEqual(buildRequest({ departement: "x;--", destination: "1", page: -4 }), { p_department: null, p_destination: null, p_offset: 0, p_famille: null });
  assert.equal(buildRequest({ page: 999 }).p_offset, 200);
});
test("normalisation : ni SIREN ni adresse précise", () => {
  const [c] = normalize([{ demandeur_nom: "ACME", localite: "NICE", departement: "06", destination_principale: 3, nature_projet: 1, surface_m2: 15118, date_autorisation: "2026-05-13", demandeur_siren: "123456789", adresse: "1 rue X" }]);
  assert.equal(c.nom, "ACME"); assert.equal(c.type, "Bureaux"); assert.equal(c.nature, "Construction neuve"); assert.equal(c.date, "13/05/2026");
  assert.equal(JSON.stringify(c).includes("123456789"), false); assert.equal(JSON.stringify(c).includes("rue"), false);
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

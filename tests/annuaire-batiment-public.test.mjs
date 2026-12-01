import test from "node:test";
import assert from "node:assert/strict";
import { buildRequest, normalize, totalTexte, TRANCHES } from "../annuaire-batiment-public.mjs";

test("requête : département obligatoire, métier et page bornés", () => {
  assert.equal(buildRequest({ departement: "" }), null);
  assert.equal(buildRequest({ departement: "x;--" }), null);
  assert.deepEqual(buildRequest({ departement: "86", metier: "43.21", page: 2 }), { p_department: "86", p_naf: "43.21", p_offset: 40 });
  assert.deepEqual(buildRequest({ departement: "2a", metier: "n'importe quoi", page: -3 }), { p_department: "2A", p_naf: null, p_offset: 0 });
  assert.equal(buildRequest({ departement: "86", page: 999 }).p_offset, 400);
});
test("normalisation : lien officiel, libellés, lignes invalides écartées", () => {
  const rows = normalize([
    { siren: "123456789", nom: "DUPONT ELECTRICITE", naf: "43.21A", tranche_effectif: "12", date_creation: "2012-05-03", commune: "POITIERS", code_postal: "86000" },
    { siren: "abc", nom: "X" }, { siren: "123456780", nom: null }, null
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].metier, rows[0].lieu, rows[0].effectif, rows[0].creation], ["Électricité", "POITIERS (86000)", "20 à 49 salariés", "créée en 2012"]);
  assert.equal(rows[0].lien, "https://annuaire-entreprises.data.gouv.fr/entreprise/123456789");
  assert.equal(normalize(null).length, 0);
});
test("total et tranches", () => {
  assert.match(totalTexte([{ total: 1234 }], "86"), /1[\s  ]234 entreprises du bâtiment .* département 86.*Sirene/);
  assert.equal(totalTexte([], "86"), null);
  assert.equal(TRANCHES["53"], "10 000 salariés et plus");
});
test("total avec métier choisi", () => {
  assert.match(totalTexte([{ total: 92 }], "86", "43.21"), /^92 entreprises en électricité \(société, au moins un salarié\) dans le département 86/);
});
import { buildClaim, revendicationMessage } from "../annuaire-batiment-public.mjs";
test("demande de rattachement : champs contrôlés, confirmation obligatoire", () => {
  assert.equal(buildClaim({ siren: "12", nom: "Jean Dupont", fonction: "gérant", confirme: true }).ok, false);
  assert.equal(buildClaim({ siren: "123456789", nom: "J", fonction: "gérant", confirme: true }).ok, false);
  assert.equal(buildClaim({ siren: "123456789", nom: "Jean Dupont", fonction: "gérant", confirme: false }).ok, false);
  assert.deepEqual(buildClaim({ siren: "123456789", nom: " Jean  Dupont ", fonction: "gérant", telephone: "", confirme: true }), { ok: true, params: { p_siren: "123456789", p_name: "Jean Dupont", p_role: "gérant", p_phone: null, p_consent: true } });
});
test("messages d'erreur lisibles", () => {
  assert.match(revendicationMessage(new Error('{"message":"already_claimed"}')), /déjà été rattachée/);
  assert.match(revendicationMessage(new Error("boom")), /réessayez plus tard/);
  assert.equal(normalize([{ siren: "123456789", nom: "A", verifiee: true }])[0].verifiee, true);
});
import { buildProfile } from "../annuaire-batiment-public.mjs";
test("présentation : bornes et liste de références", () => {
  assert.equal(buildProfile({ siren: "123456789", presentation: "court" }).ok, false);
  assert.equal(buildProfile({ siren: "123456789", presentation: "x".repeat(601) }).ok, false);
  const ok = buildProfile({ siren: "123456789", presentation: "Plomberie et chauffage depuis 2005.", references: "Rénovation de 40 logements\n\n  Hôtel à Niort  " });
  assert.deepEqual(ok.params, { p_siren: "123456789", p_presentation: "Plomberie et chauffage depuis 2005.", p_references: "Rénovation de 40 logements\nHôtel à Niort" });
  const [c] = normalize([{ siren: "123456789", nom: "A", presentation: " Texte ", company_references: "a\n\nb" }]);
  assert.equal(c.presentation, "Texte"); assert.deepEqual(c.references, ["a", "b"]);
  assert.match(revendicationMessage(new Error("contact_in_text")), /coordonnées/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { decouper } from "../chiffres-couleur.mjs";
const nb = (t) => decouper(t).filter((x) => x.chiffre).map((x) => x.texte);
test("seuls les nombres d'entreprises sont mis en évidence", () => {
  const t = "3 144 entreprises du bâtiment déclarant au moins un salarié (département 33) : 565 en construction de bâtiments, 502 en plomberie, 409 en peinture et vitrerie. Source : Sirene.";
  assert.deepEqual(nb(t), ["3 144", "565", "502", "409"]);
  assert.equal(decouper(t).map((x) => x.texte).join(""), t);
});
test("département, surfaces, dates et effectifs restent inchangés", () => {
  assert.deepEqual(nb("département 33 · 15 118 m² · autorisé le 13/05/2026 · 10 à 19 salariés"), []);
  assert.deepEqual(nb(""), []);
});

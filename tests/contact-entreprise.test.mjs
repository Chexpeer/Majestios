import test from "node:test";
import assert from "node:assert/strict";
import { lignesCoordonnees, messageErreur, demanderCoordonnees, MESSAGES } from "../contact-entreprise.mjs";

test("lignes : seulement ce qui existe, avec la source", () => {
  assert.deepEqual(lignesCoordonnees({}), []);
  const l = lignesCoordonnees({ telephone: "04 93 00 00 00", telephone_source: "Google Maps", site_web: "https://x.fr", emails: ["a@x.fr"] });
  assert.equal(l[0].label, "Téléphone"); assert.equal(l[0].source, "Google Maps"); assert.equal(l.length, 3);
});
test("messages d'erreur clairs", () => {
  assert.equal(messageErreur("DAILY_LIMIT"), MESSAGES.DAILY_LIMIT);
  assert.equal(messageErreur("INCONNU"), MESSAGES.ECHEC);
});
test("sans session : aucun appel au serveur", async () => {
  let appels = 0;
  const r = await demanderCoordonnees({ siren: "133374033" }, { tokenFn: async () => null, fetchImpl: async () => { appels++; } });
  assert.deepEqual(r, { ok: false, error: "AUTH" }); assert.equal(appels, 0);
});
test("avec session : appel authentifié, réponse relayée", async () => {
  let vu;
  const r = await demanderCoordonnees({ siren: "133374033", nom: "X" }, { tokenFn: async () => "jeton", fetchImpl: async (url, init) => { vu = { url, init }; return { ok: true, json: async () => ({ ok: true, coordonnees: { telephone: "1" } }) }; } });
  assert.equal(r.ok, true); assert.match(vu.url, /find-company-contact$/); assert.equal(vu.init.headers.authorization, "Bearer jeton");
});

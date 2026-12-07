import test from "node:test";
import assert from "node:assert/strict";
import { nomMissionValide, choisirMissionActive, chargerMissionActive, messageErreurMission, MAX_MISSIONS } from "../crm-missions.mjs";

test("nomMissionValide", () => {
  assert.equal(nomMissionValide("  Client   Dupont "), "Client Dupont");
  assert.equal(nomMissionValide(""), null); assert.equal(nomMissionValide("x".repeat(81)), null); assert.equal(nomMissionValide(undefined), null);
});
test("choisirMissionActive : voulue, sinon la première", () => {
  const m = [{ id: "a" }, { id: "b" }];
  assert.equal(choisirMissionActive(m, "b").id, "b"); assert.equal(choisirMissionActive(m, "zzz").id, "a"); assert.equal(choisirMissionActive([], "a"), null);
});
test("chargerMissionActive : crée la première mission si aucune", async () => {
  let inseree = null;
  const client = { from: () => ({ select() { return { order: () => Promise.resolve({ data: [], error: null }), single: () => Promise.resolve({ data: { id: "n1", nom: inseree.nom }, error: null }) }; }, insert(v) { inseree = v; return { select: () => ({ single: () => Promise.resolve({ data: { id: "n1", nom: v.nom }, error: null }) }) }; } }) };
  const r = await chargerMissionActive(client);
  assert.equal(r.mission.id, "n1"); assert.equal(inseree.nom, "Ma première mission");
});
test("chargerMissionActive : erreur transmise", async () => {
  const client = { from: () => ({ select: () => ({ order: () => Promise.resolve({ data: null, error: { message: "x" } }) }) }) };
  assert.ok((await chargerMissionActive(client)).error);
});
test("messageErreurMission", () => {
  assert.match(messageErreurMission({ message: "client_crm_missions_limit_reached" }), new RegExp(String(MAX_MISSIONS)));
  assert.match(messageErreurMission({ code: "23505" }), /même nom|de ce nom/);
});
import { separerNouvelles } from "../crm-missions.mjs";
test("separerNouvelles : doublons et déjà présentes", () => {
  const r = separerNouvelles([{ siren: "1" }, { siren: "2" }, { siren: "1" }, { siren: "3" }], ["2"]);
  assert.deepEqual(r.nouvelles.map((e) => e.siren), ["1", "3"]); assert.equal(r.dejaLa, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import { validateMemoireInput, runMemoireMission, parseMemoire, SYSTEM_PROMPT, MISSION_TYPE_MEMOIRE } from "../supabase/functions/_shared/mission-memoire-core.mjs";
import { validateSubmissionPayload } from "../supabase/functions/_shared/cheexpeer-api.mjs";
import { executeMission } from "../supabase/functions/_shared/mission-runner-core.mjs";
import { dossierCandidature } from "../chances-ao-core.mjs";

const trame = dossierCandidature({ title: "Rénovation école", buyer: "Mairie", verdict: { lignes: [{ label: "MASE", statut: "manquant", detail: "Non déclarée" }] } }, { nom: "Plomberie Test", qualifs: {}, autres: [] });
const fakeOut = (n = 8) => JSON.stringify({ rubriques: Array.from({ length: n }, (_, i) => ({ titre: "x" + i, brouillon: "Texte " + i, a_completer: ["Effectif"] })) });

test("entrée : seule la trame MajestiOS est acceptée", () => {
  assert.equal(validateMemoireInput({ trame }).ok, true);
  assert.equal(validateMemoireInput({ trame: "court" }).ok, false);
  assert.equal(validateMemoireInput({ trame: "x".repeat(200) }).ok, false);
  assert.equal(validateMemoireInput({ trame, autre: 1 }).ok, false);
  assert.equal(validateMemoireInput({ trame: trame + "x".repeat(6500) }).ok, false);
});
test("soumission : validation humaine toujours exigée", () => {
  const base = { organization_id: "11111111-1111-4111-8111-111111111111", mission_type: MISSION_TYPE_MEMOIRE, title: "Mémoire", input: { trame } };
  assert.equal(validateSubmissionPayload(base).value.requires_approval, true);
  assert.equal(validateSubmissionPayload({ ...base, requires_approval: false }).ok, false);
  assert.equal(validateSubmissionPayload({ ...base, input: { trame: "non" } }).ok, false);
});
test("exécution : appelle l'IA avec la trame comme donnée, rend 8 rubriques dans l'ordre, sans effet externe", async () => {
  let req; const r = await runMemoireMission({ trame }, { analyze: async (x) => { req = x; return fakeOut(); }, now: new Date("2026-11-29T10:00:00Z") });
  assert.equal(r.rubriques.length, 8); assert.equal(r.rubriques[0].titre, "Présentation de l'entreprise"); assert.equal(r.effets_externes, false);
  assert.equal(req.input.trame, trame); assert.match(req.system_prompt, /DONNÉE/); assert.match(SYSTEM_PROMPT, /n'invente aucun fait/);
  assert.match(r.avertissement, /relire/);
});
test("échecs propres : IA absente, sortie incomplète ou illisible", async () => {
  await assert.rejects(runMemoireMission({ trame }, {}), { code: "AI_NOT_CONFIGURED" });
  await assert.rejects(runMemoireMission({ trame }, { analyze: async () => fakeOut(3) }), { code: "AI_BAD_OUTPUT" });
  await assert.rejects(runMemoireMission({ trame }, { analyze: async () => "pas du json" }), { code: "AI_BAD_OUTPUT" });
  await assert.rejects(runMemoireMission({ trame: "nope" }, { analyze: async () => fakeOut() }), { code: "INVALID_INPUT" });
  assert.throws(() => parseMemoire(JSON.stringify({ rubriques: [] })));
});
test("exécuteur : type reconnu en autonomie 0 seulement", async () => {
  const m = { mission_type: MISSION_TYPE_MEMOIRE, autonomy_level: 0, mission_input: { trame } };
  assert.equal((await executeMission(m, { analyze: async () => fakeOut() })).rubriques.length, 8);
  await assert.rejects(executeMission({ ...m, autonomy_level: 1 }, { analyze: async () => fakeOut() }), { code: "UNSUPPORTED_TYPE" });
});

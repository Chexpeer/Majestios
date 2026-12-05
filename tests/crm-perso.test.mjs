import test from "node:test";
import assert from "node:assert/strict";
import { buildEntry, groupeRelance, trierEntreprises, statutLibelle, messageErreurCrm, STATUTS } from "../crm-perso.mjs";

test("fiche → ligne : SIREN et nom obligatoires, site web http(s) seulement", () => {
  assert.equal(buildEntry({ siren: "12", nom: "X" }), null);
  assert.equal(buildEntry({ siren: "133374033", nom: "  " }), null);
  const e = buildEntry({ siren: "133 374 033", nom: "LE  FOURNIL", commune: "Valbonne", telephone: "04 93 00 00 00", site_web: "javascript:alert(1)" });
  assert.deepEqual(e, { siren: "133374033", nom: "LE FOURNIL", commune: "Valbonne", telephone: "04 93 00 00 00", site_web: null });
  assert.equal(buildEntry({ siren: "133374033", nom: "X", site_web: "https://x.fr" }).site_web, "https://x.fr");
});
test("relances classées", () => {
  const t = new Date("2026-12-05T10:00:00Z");
  assert.equal(groupeRelance("2026-12-01", t), "retard"); assert.equal(groupeRelance("2026-12-05", t), "aujourdhui");
  assert.equal(groupeRelance("2026-12-09", t), "avenir"); assert.equal(groupeRelance(null, t), "sans");
});
test("tri : retard, aujourd'hui, à venir, sans date", () => {
  const t = new Date("2026-12-05T10:00:00Z");
  const r = trierEntreprises([{ nom: "D" }, { nom: "C", relance_le: "2026-12-20" }, { nom: "B", relance_le: "2026-12-05" }, { nom: "A", relance_le: "2026-11-30" }], t);
  assert.deepEqual(r.map((x) => x.nom), ["A", "B", "C", "D"]);
});
test("statuts et messages", () => {
  assert.equal(STATUTS.length, 5); assert.equal(statutLibelle("en_discussion"), "En discussion"); assert.equal(statutLibelle("?"), "À contacter");
  assert.match(messageErreurCrm({ message: "client_crm_limit_reached" }), /200/);
  assert.match(messageErreurCrm({ code: "23505" }), /déjà/);
});

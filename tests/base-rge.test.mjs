import test from "node:test";
import assert from "node:assert/strict";
import { preparerLot, departementDepuisCodePostal, synchroniserRge } from "../supabase/functions/_shared/base-rge-core.mjs";

test("département depuis le code postal", () => {
  assert.equal(departementDepuisCodePostal("86000"), "86");
  assert.equal(departementDepuisCodePostal("97400"), "974");
  assert.equal(departementDepuisCodePostal("20000"), "");
  assert.equal(departementDepuisCodePostal("abc"), "");
});

test("un établissement, plusieurs qualifications : domaines regroupés, coordonnées nettoyées", () => {
  const lot = preparerLot([
    { siret: "12345678901234", nom_entreprise: "A", domaine: "Chauffage", telephone: "05 49 00 00 00", email: "x@orange.fr", site_internet: "https://www.qualit-enr.org/fiche/1", code_postal: "86000", commune: "POITIERS", latitude: 46.5, longitude: 0.3 },
    { siret: "12345678901234", nom_entreprise: "A", domaine: "Isolation" },
    { siret: "bad", domaine: "X" },
  ]);
  assert.equal(lot.length, 1);
  assert.deepEqual(lot[0].domaines, ["Chauffage", "Isolation"]);
  assert.equal(lot[0].departement, "86");
  assert.equal(lot[0].site_web, null);
  assert.match(lot[0].fiche_qualitenr, /qualit-enr/);
  assert.equal(lot[0].latitude, 46.5);
});

test("synchronisation : reprise, enregistrement par lot et fin de passage", async () => {
  const appels = [];
  const runs = [];
  const admin = {
    from(t) {
      const q = { _t: t, select() { return q; }, eq() { return q; }, order() { return q; }, limit() { return q; },
        maybeSingle: async () => (t === "official_data_sources" ? { data: { id: "S" } } : { data: null }),
        insert() { return { select() { return { single: async () => ({ data: { id: "R", records_seen: 0, execution_metadata: {} } }) }; } }; },
        update(v) { runs.push([t, v]); return q; } };
      return q;
    },
    rpc: async (n, a) => { appels.push([n, a]); return { data: n.endsWith("finish_rge") ? 2 : 1, error: null }; },
  };
  const pages = [
    { total: 3, next: "https://x/lines?after=A1", results: [{ siret: "12345678901234", domaine: "Chauffage" }] },
    { total: 3, results: [{ siret: "12345678901235", domaine: "Isolation" }] },
  ];
  let i = 0;
  const r = await synchroniserRge(admin, { fetchImpl: async () => ({ ok: true, json: async () => pages[i++] }), budgetMs: 10000 });
  assert.equal(r.termine, true);
  assert.equal(r.lignes_lues, 2);
  assert.equal(r.retirees, 2);
  assert.equal(appels.filter(([n]) => n === "cheexpeer_base_upsert_rge").length, 2);
  assert.ok(runs.some(([t, v]) => t === "official_source_sync_runs" && v.run_status === "succeeded"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { transformerEntreprise, synchroniserAnnuaireBatiment, CODES_NAF } from "../supabase/functions/_shared/annuaire-batiment-core.mjs";

const ok = { siren: "123456789", nom_complet: "ELEC DUPONT", activite_principale: "43.21A", tranche_effectif_salarie: "11", nature_juridique: "5710", tranche_effectif_salarie: "11", categorie_entreprise: "PME", date_creation: "2010-05-01",
  siege: { siret: "12345678900011", adresse: "1 RUE X 86000 POITIERS", code_postal: "86000", libelle_commune: "POITIERS", departement: "86", latitude: "46.58", longitude: "0.34" } };

test("entreprise du bâtiment : champs officiels, rien d'inventé", () => {
  const e = transformerEntreprise(ok);
  assert.equal(e.siren, "123456789"); assert.equal(e.naf, "43.21A"); assert.equal(e.departement, "86"); assert.equal(e.latitude, 46.58);
  assert.equal(e.siret_siege, "12345678900011"); assert.equal(e.forme_juridique, "5710");
});
test("écartées : SIREN invalide, non diffusible, hors bâtiment", () => {
  assert.equal(transformerEntreprise({ ...ok, siren: "12" }), null);
  assert.equal(transformerEntreprise({ ...ok, nom_complet: "[NON-DIFFUSIBLE]" }), null);
  assert.equal(transformerEntreprise({ ...ok, statut_diffusion: "P" }), null);
  assert.equal(transformerEntreprise({ ...ok, activite_principale: "56.10A" }), null);
  assert.equal(transformerEntreprise({ ...ok, tranche_effectif_salarie: "NN" }), null);
  assert.equal(transformerEntreprise({ ...ok, tranche_effectif_salarie: "00" }), null);
  assert.ok(CODES_NAF.length === 34 && !CODES_NAF.some((c) => c.startsWith('41.10')));
});
function faux() {
  const appels = []; const rpc = [];
  const table = (rows) => ({ select: () => table(rows), eq: () => table(rows), order: () => table(rows), limit: () => table(rows), maybeSingle: async () => ({ data: rows[0] ?? null }), single: async () => ({ data: rows[0] }), insert: () => table([{ id: "r1", records_seen: 0, execution_metadata: { c: 0, d: 0, page: 1, gardees: 0, tronques: 0 } }]), update: () => table(rows) });
  const admin = { from: (t) => (t === "official_data_sources" ? table([{ id: "s1", last_successful_sync_at: null }]) : table([])), rpc: async (n, a) => { rpc.push([n, a]); return { data: 0, error: null }; } };
  return { admin, appels, rpc };
}
test("synchronisation : une page, puis arrêt propre sur limite de débit (429)", async () => {
  const { admin, rpc } = faux(); let n = 0;
  const fetchImpl = async (u) => { n++; if (n === 1) return { ok: true, status: 200, json: async () => ({ results: [ok], total_results: 1 }) }; return { ok: false, status: 429 }; };
  const r = await synchroniserAnnuaireBatiment(admin, { fetchImpl, pauseMs: 0, departements: ["86"] });
  assert.equal(r.limite, true); assert.equal(r.termine, false); assert.equal(r.gardees, 1);
  assert.equal(rpc[0][0], "cheexpeer_btp_upsert"); assert.equal(rpc[0][1].p_rows[0].siren, "123456789");
});

test("synchronisation : départements en parallèle, puis pages suivantes d'un seul département", async () => {
  const { admin } = faux(); const urls = [];
  const fetchImpl = async (u) => { urls.push(u.searchParams.get("departement") + ":" + u.searchParams.get("page")); if (urls.length > 5) return { ok: false, status: 429 };
    return { ok: true, status: 200, json: async () => (u.searchParams.get("departement") === "79" && u.searchParams.get("page") === "1" ? { results: Array(25).fill(ok), total_results: 40 } : { results: [ok], total_results: 1 }) }; };
  await synchroniserAnnuaireBatiment(admin, { fetchImpl, pauseMs: 0, departements: ["86", "79", "17"] });
  assert.deepEqual(urls.slice(0, 4), ["86:1", "79:1", "17:1", "79:2"]);
});

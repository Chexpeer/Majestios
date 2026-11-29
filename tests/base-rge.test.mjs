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

import { lireRgeParSiren, lireRgeParSirets } from "../supabase/functions/_shared/ademe-rge-core.mjs";

const fauxAdmin = (lignes, { erreur = false, total = lignes.length } = {}) => ({
  from() {
    const q = { _head: false,
      select(_c, opt) { q._head = !!opt?.head; return q; },
      eq() { return q; }, in() { return q; }, limit() { return q; },
      then(res) { res(q._head ? { count: total, error: null } : { data: erreur ? null : lignes, error: erreur ? { message: "x" } : null }); } };
    return q;
  },
});
const interdit = async () => { throw new Error("ADEME en direct interdit"); };

test("lecture par SIREN : la copie locale répond sans appeler l'ADEME", async () => {
  const admin = fauxAdmin([{ siret: "12345678900011", nom: "A", adresse: "1 RUE X", code_postal: "86000", commune: "POITIERS", telephone: "05 49 00 00 00", email: "a@a.fr", site_web: null, fiche_qualitenr: null }]);
  const r = await lireRgeParSiren("123456789", { admin, fetchImpl: interdit });
  assert.equal(r.email, "a@a.fr");
  assert.equal(r.source, "ADEME (RGE)");
});

test("lecture par lot : une seule requête locale, sans ADEME", async () => {
  const admin = fauxAdmin([{ siret: "12345678900011", nom: "A", adresse: "", code_postal: "86000", commune: "P", telephone: null, email: "a@a.fr", site_web: null, fiche_qualitenr: null }]);
  const r = await lireRgeParSirets(["12345678900011", "12345678900029"], { admin, fetchImpl: interdit });
  assert.equal(r.coordonnees.size, 1);
  assert.equal(r.depuis, "base locale");
});

test("copie locale vide ou illisible : repli sur l'ADEME en direct", async () => {
  const direct = async () => ({ ok: true, json: async () => ({ results: [{ siret: "12345678900011", nom_entreprise: "A", email: "b@b.fr" }] }) });
  for (const admin of [fauxAdmin([], { total: 0 }), fauxAdmin([], { erreur: true })]) {
    const r = await lireRgeParSiren("123456789", { admin, fetchImpl: direct });
    assert.equal(r.email, "b@b.fr");
  }
});

test("entreprise absente d'une copie locale remplie : non RGE, sans appel direct", async () => {
  const r = await lireRgeParSiren("123456789", { admin: fauxAdmin([], { total: 50000 }), fetchImpl: interdit });
  assert.equal(r, null);
});

test("appel automatique : ignoré si la dernière mise à jour est récente, lancé si elle est ancienne", async () => {
  const faire = (derniere) => ({
    from(t) {
      const q = { select() { return q; }, eq() { return q; }, order() { return q; }, limit() { return q; },
        maybeSingle: async () => (t === "official_data_sources" ? { data: { id: "S", last_successful_sync_at: derniere } } : { data: null }),
        insert() { return { select() { return { single: async () => ({ data: { id: "R", records_seen: 0, execution_metadata: {} } }) }; } }; },
        update() { return q; } };
      return q;
    },
    rpc: async () => ({ data: 0, error: null }),
  });
  let appelsReseau = 0;
  const fetchImpl = async () => { appelsReseau++; return { ok: true, json: async () => ({ total: 0, results: [] }) }; };
  const recent = new Date(Date.now() - 3 * 86400000).toISOString();
  const ancien = new Date(Date.now() - 40 * 86400000).toISOString();
  const r1 = await synchroniserRge(faire(recent), { fetchImpl, planifie: true });
  assert.equal(r1.ignore, true);
  assert.equal(appelsReseau, 0);
  const r2 = await synchroniserRge(faire(ancien), { fetchImpl, planifie: true });
  assert.equal(r2.termine, true);
  assert.equal(appelsReseau, 1);
});

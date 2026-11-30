import test from "node:test";
import assert from "node:assert/strict";
import { transformerPermis, synchroniserChantiers, dateDebutFenetre, DEPARTEMENTS } from "../supabase/functions/_shared/chantiers-prives-core.mjs";

test("départements : métropole, Corse et outre-mer, sans doublon", () => {
  assert.equal(new Set(DEPARTEMENTS).size, DEPARTEMENTS.length);
  assert.ok(DEPARTEMENTS.includes("86") && DEPARTEMENTS.includes("2A") && DEPARTEMENTS.includes("974"));
  assert.ok(!DEPARTEMENTS.includes("20"));
});

test("permis : demandeur sans SIREN valide, ou achevé/annulé, écartés", () => {
  const base = { NUM_DAU: "0860072600003", ETAT_DAU: 2, SIREN_DEM: "904766862", SIRET_DEM: "90476686200018", DENOM_DEM: "LES CHAUVEAUX", DEP_CODE: "86", ADR_NUM_TER: "0", ADR_LIBVOIE_TER: "LES CHAUVEAUX", ADR_LOCALITE_TER: "ANTRAN", DESTINATION_PRINCIPALE: 4, SURF_LOC_CREEE: 86, SURF_COM_CREEE: 86, SURF_BUR_CREEE: 0, DATE_REELLE_AUTORISATION: "2026-10-12" };
  const p = transformerPermis(base);
  assert.equal(p.demandeur_siren, "904766862");
  assert.equal(p.adresse, "LES CHAUVEAUX");
  assert.deepEqual(p.surfaces_creees, { commerce: 86 });
  assert.equal(p.surface_locaux_creee_m2, 86);
  assert.equal(p.date_autorisation, "2026-10-12");
  assert.equal(transformerPermis({ ...base, SIREN_DEM: null }), null);
  assert.equal(transformerPermis({ ...base, ETAT_DAU: 6 }), null);
  assert.equal(transformerPermis({ ...base, ETAT_DAU: 5 }).etat_dau, 5);
});

test("fenêtre de 12 mois", () => {
  assert.equal(dateDebutFenetre(Date.parse("2026-11-30T00:00:00Z")), "2025-11-30");
});

function faux(derniere = null) {
  const appels = [];
  const admin = {
    from(t) {
      const q = { select() { return q; }, eq() { return q; }, order() { return q; }, limit() { return q; },
        maybeSingle: async () => (t === "official_data_sources" ? { data: { id: "S", last_successful_sync_at: derniere } } : { data: null }),
        insert() { return { select() { return { single: async () => ({ data: { id: "R", records_seen: 0, execution_metadata: {} } }) }; } }; },
        update() { return q; } };
      return q;
    },
    rpc: async (n, a) => { appels.push([n, a]); return { data: n.includes("finish") ? 3 : 1, error: null }; },
  };
  return { admin, appels };
}

test("synchronisation : pages de 100, filtre département et date, fin du passage", async () => {
  const { admin, appels } = faux();
  const urls = [];
  const fetchImpl = async (u) => {
    urls.push(String(u));
    const dep = new URL(u).searchParams.get("DEP_CODE");
    return { ok: true, json: async () => ({ total: 0, data: dep === "eq:01" ? [{ NUM_DAU: "0100012600001", ETAT_DAU: 2, SIREN_DEM: "123456789", DEP_CODE: "01" }] : [] }) };
  };
  const r = await synchroniserChantiers(admin, { fetchImpl, now: () => 1795000000000 });
  assert.equal(r.termine, true);
  assert.equal(r.gardees, 1);
  assert.equal(r.retirees, 3);
  assert.equal(urls.length, DEPARTEMENTS.length);
  assert.match(urls[0], /DEP_CODE=eq%3A01/);
  assert.match(urls[0], /DATE_REELLE_AUTORISATION=gte%3A\d{4}-\d{2}-\d{2}/);
  assert.match(urls[0], /ETAT_DAU=in%3A2%2C5/);
  assert.match(urls[0], /SURF_LOC_CREEE=gte%3A100/);
  assert.equal(appels.filter(([n]) => n === "cheexpeer_chantiers_upsert_v2").length, 1);
});

test("appel automatique : ignoré si récent", async () => {
  const { admin } = faux(new Date(Date.now() - 2 * 86400000).toISOString());
  let reseau = 0;
  const r = await synchroniserChantiers(admin, { fetchImpl: async () => { reseau++; return { ok: true, json: async () => ({}) }; }, planifie: true });
  assert.equal(r.ignore, true);
  assert.equal(reseau, 0);
});

test("logements : seuil 5 logements, source dédiée, fin limitée à cette source", async () => {
  const { admin, appels } = faux();
  const urls = [];
  const fetchImpl = async (u) => {
    urls.push(String(u));
    const dep = new URL(u).searchParams.get("DEP_CODE");
    return { ok: true, json: async () => ({ total: 0, data: dep === "eq:01" ? [
      { NUM_DAU: "0100012600001", ETAT_DAU: 2, SIREN_DEM: "123456789", NB_LGT_TOT_CREES: 13, SURF_HAB_CREEE: 1295 },
      { NUM_DAU: "0100012600002", ETAT_DAU: 2, SIREN_DEM: "123456789", NB_LGT_TOT_CREES: 2 }] : [] }) };
  };
  const r = await synchroniserChantiers(admin, { fetchImpl, famille: "logements", now: () => 1795000000000 });
  assert.equal(r.gardees, 1);
  assert.match(urls[0], /8b35affb/);
  assert.match(urls[0], /NB_LGT_TOT_CREES=gte%3A5/);
  const up = appels.find(([n]) => n === "cheexpeer_chantiers_upsert_v2");
  assert.equal(up[1].p_rows[0].source_key, "sdes_sitadel_logements");
  assert.equal(up[1].p_rows[0].nb_logements, 13);
  assert.equal(appels.find(([n]) => n === "cheexpeer_chantiers_finish_v2")[1].p_source, "sdes_sitadel_logements");
});

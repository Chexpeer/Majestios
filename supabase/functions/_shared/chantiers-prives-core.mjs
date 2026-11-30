// Copie locale des permis de construire (locaux non résidentiels) du SDES : fenêtre de 12 mois, par département, reprise possible.
const DIDO = "https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/";
const SOURCE_KEY = "sdes_sitadel_locaux";
const FAMILLES = {
  locaux: { source_key: "sdes_sitadel_locaux", url: DIDO + "f8f0700f-806c-40a7-83b1-f21cf507e7c4/rows", seuil: ["SURF_LOC_CREEE", 100] },
  logements: { source_key: "sdes_sitadel_logements", url: DIDO + "8b35affb-55fc-4c1f-915b-7750f974446a/rows", seuil: ["NB_LGT_TOT_CREES", 5] },
};
const CHAMPS_LOGEMENTS = ["NUM_DAU", "TYPE_DAU", "ETAT_DAU", "DATE_REELLE_AUTORISATION", "DATE_REELLE_DOC", "DATE_REELLE_DAACT", "DEP_CODE", "COMM",
  "ADR_NUM_TER", "ADR_LIBVOIE_TER", "ADR_LIEUDIT_TER", "ADR_LOCALITE_TER", "ADR_CODPOST_TER", "DENOM_DEM", "SIREN_DEM", "SIRET_DEM", "APE_DEM", "CJ_DEM",
  "NATURE_PROJET_DECLAREE", "DESTINATION_PRINCIPALE", "SUPERFICIE_TERRAIN", "NB_LGT_TOT_CREES", "NB_LGT_COL_CREES", "NB_LGT_IND_CREES", "SURF_HAB_CREEE"];
const CHAMPS = ["NUM_DAU", "TYPE_DAU", "ETAT_DAU", "DATE_REELLE_AUTORISATION", "DATE_REELLE_DOC", "DATE_REELLE_DAACT", "DEP_CODE", "COMM",
  "ADR_NUM_TER", "ADR_LIBVOIE_TER", "ADR_LIEUDIT_TER", "ADR_LOCALITE_TER", "ADR_CODPOST_TER", "DENOM_DEM", "SIREN_DEM", "SIRET_DEM", "APE_DEM", "CJ_DEM",
  "NATURE_PROJET_DECLAREE", "DESTINATION_PRINCIPALE", "SURF_LOC_CREEE", "SURF_COM_CREEE", "SURF_PUB_CREEE", "SURF_HEB_CREEE", "SURF_BUR_CREEE",
  "SURF_IND_CREEE", "SURF_ENT_CREEE", "SURF_AGR_CREEE", "SUPERFICIE_TERRAIN"];
// Chantiers significatifs seulement : au moins 100 m² de locaux créés, autorisés ou commencés, sur les 12 derniers mois.
const SURFACE_MIN_M2 = 100;
const SURFACES = { COM: "commerce", PUB: "service_public", HEB: "hebergement", BUR: "bureaux", IND: "industrie", ENT: "entrepot", AGR: "agricole" };

export const DEPARTEMENTS = [
  ...Array.from({ length: 19 }, (_, i) => String(i + 1).padStart(2, "0")), "2A", "2B",
  ...Array.from({ length: 75 }, (_, i) => String(i + 21)), "971", "972", "973", "974", "976",
];

const txt = (v, max = 200) => { const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max); return s || null; };
const dateIso = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : null);
const nombre = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

/** Une ligne du fichier -> un chantier. Rien n'est gardé sans numéro de permis, SIREN du demandeur valide et état « autorisé » ou « commencé ». */
export function transformerPermis(l, famille = "locaux") {
  const num = txt(l?.NUM_DAU, 40);
  const siren = String(l?.SIREN_DEM ?? "").replace(/\s/g, "");
  const etat = Number(l?.ETAT_DAU);
  if (!num || !/^\d{9}$/.test(siren) || ![2, 5].includes(etat)) return null;
  const surfaces = {};
  for (const [k, nom] of Object.entries(SURFACES)) { const n = nombre(l?.[`SURF_${k}_CREEE`]); if (n && n > 0) surfaces[nom] = n; }
  const adresse = [txt(l?.ADR_NUM_TER, 10) && l.ADR_NUM_TER !== "0" ? txt(l.ADR_NUM_TER, 10) : null, txt(l?.ADR_LIBVOIE_TER, 120), txt(l?.ADR_LIEUDIT_TER, 80)].filter(Boolean).join(" ") || null;
  const logements = famille === "logements";
  const nbLgt = logements ? nombre(l?.NB_LGT_TOT_CREES) : null;
  if (logements && !(nbLgt >= 5)) return null;
  return {
    source_key: FAMILLES[famille].source_key,
    nb_logements: nbLgt, nb_logements_collectifs: logements ? nombre(l?.NB_LGT_COL_CREES) : null, nb_logements_individuels: logements ? nombre(l?.NB_LGT_IND_CREES) : null,
    surface_habitable_m2: logements ? nombre(l?.SURF_HAB_CREEE) : null,
    num_dau: num, type_dau: txt(l?.TYPE_DAU, 5), etat_dau: etat,
    date_autorisation: dateIso(l?.DATE_REELLE_AUTORISATION), date_ouverture: dateIso(l?.DATE_REELLE_DOC), date_achevement: dateIso(l?.DATE_REELLE_DAACT),
    departement: txt(l?.DEP_CODE, 3), commune_insee: txt(l?.COMM, 5), localite: txt(l?.ADR_LOCALITE_TER, 80), code_postal: txt(l?.ADR_CODPOST_TER, 10), adresse,
    demandeur_nom: txt(l?.DENOM_DEM, 160), demandeur_siren: siren, demandeur_siret: /^\d{14}$/.test(String(l?.SIRET_DEM ?? "")) ? String(l.SIRET_DEM) : null,
    demandeur_ape: txt(l?.APE_DEM, 8), demandeur_forme_juridique: nombre(l?.CJ_DEM),
    nature_projet: nombre(l?.NATURE_PROJET_DECLAREE), destination_principale: nombre(l?.DESTINATION_PRINCIPALE),
    surface_locaux_creee_m2: logements ? null : nombre(l?.SURF_LOC_CREEE), surfaces_creees: surfaces, superficie_terrain_m2: nombre(l?.SUPERFICIE_TERRAIN),
  };
}

async function sourceId(admin, key) {
  const { data, error } = await admin.from("official_data_sources").select("id").eq("source_key", key).maybeSingle();
  if (error || !data?.id) throw Object.assign(new Error("Source " + key + " absente."), { code: "SOURCE_MISSING" });
  return data.id;
}

export function dateDebutFenetre(maintenant, mois = 12) {
  const d = new Date(maintenant);
  d.setUTCMonth(d.getUTCMonth() - mois);
  return d.toISOString().slice(0, 10);
}

/** Avance la synchronisation pendant `budgetMs`, puis rend la main (à rappeler tant que `termine` est faux). */
export async function synchroniserChantiers(admin, { fetchImpl = fetch, budgetMs = 90000, mois = 12, recommencer = false, planifie = false, famille = "locaux", joursMin = 25, now = () => Date.now() } = {}) {
  const debut = now();
  const cfg = FAMILLES[famille];
  if (!cfg) throw new Error("famille_inconnue");
  const source_id = await sourceId(admin, cfg.source_key);
  let run = null;
  if (planifie) {
    const { data: enCours } = await admin.from("official_source_sync_runs").select("id").eq("source_id", source_id).eq("run_status", "running").limit(1).maybeSingle();
    if (!enCours) {
      const { data: src } = await admin.from("official_data_sources").select("last_successful_sync_at").eq("id", source_id).maybeSingle();
      const derniere = src?.last_successful_sync_at ? Date.parse(src.last_successful_sync_at) : 0;
      if (derniere && now() - derniere < joursMin * 86400000) return { termine: true, ignore: true, lignes_lues: 0, gardees: 0, retirees: 0 };
    }
  }
  if (recommencer) {
    await admin.from("official_source_sync_runs").update({ run_status: "cancelled", finished_at: new Date().toISOString() }).eq("source_id", source_id).eq("run_status", "running");
  } else {
    const { data } = await admin.from("official_source_sync_runs").select("id, records_seen, execution_metadata")
      .eq("source_id", source_id).eq("run_status", "running").order("started_at", { ascending: false }).limit(1).maybeSingle();
    run = data ?? null;
  }
  if (!run) {
    const { data, error } = await admin.from("official_source_sync_runs").insert({ source_id, execution_metadata: { dep: 0, page: 1, gardees: 0 } }).select("id, records_seen, execution_metadata").single();
    if (error) throw new Error("run_creation_echec");
    run = data;
  }
  let dep = Number(run.execution_metadata?.dep ?? 0);
  let page = Number(run.execution_metadata?.page ?? 1);
  let gardees = Number(run.execution_metadata?.gardees ?? 0);
  let vues = Number(run.records_seen ?? 0);
  const depuis = dateDebutFenetre(now(), mois);
  let termine = false;
  while (now() - debut < budgetMs) {
    if (dep >= DEPARTEMENTS.length) { termine = true; break; }
    const u = new URL(cfg.url);
    u.searchParams.set("pageSize", "100");
    u.searchParams.set("page", String(page));
    u.searchParams.set("columns", (famille === "logements" ? CHAMPS_LOGEMENTS : CHAMPS).join(","));
    u.searchParams.set("DEP_CODE", "eq:" + DEPARTEMENTS[dep]);
    u.searchParams.set("DATE_REELLE_AUTORISATION", "gte:" + depuis);
    u.searchParams.set("ETAT_DAU", "in:2,5");
    u.searchParams.set(cfg.seuil[0], "gte:" + cfg.seuil[1]);
    const rep = await fetchImpl(u, { signal: AbortSignal.timeout(30000), headers: { Accept: "application/json" } });
    if (!rep.ok) throw new Error("sdes_" + rep.status);
    const corps = await rep.json();
    const lignes = Array.isArray(corps?.data) ? corps.data : [];
    const lot = [...new Map(lignes.map((l) => transformerPermis(l, famille)).filter(Boolean).map((p) => [p.num_dau, p])).values()];
    if (lot.length) {
      const { error } = await admin.rpc("cheexpeer_chantiers_upsert_v2", { p_run: run.id, p_rows: lot });
      if (error) throw new Error("enregistrement_echec");
      gardees += lot.length;
    }
    vues += lignes.length;
    const total = Number(corps?.total ?? 0);
    if (lignes.length < 100 || page * 100 >= total) { dep++; page = 1; } else { page++; }
    await admin.from("official_source_sync_runs").update({ records_seen: vues, execution_metadata: { dep, page, gardees } }).eq("id", run.id);
  }
  let retirees = 0;
  if (termine) {
    const { data, error } = await admin.rpc("cheexpeer_chantiers_finish_v2", { p_run: run.id, p_source: cfg.source_key });
    if (error) throw new Error("fin_echec");
    retirees = Number(data ?? 0);
    const fin = new Date().toISOString();
    await admin.from("official_source_sync_runs").update({ run_status: "succeeded", finished_at: fin, records_seen: vues, execution_metadata: { gardees, retirees } }).eq("id", run.id);
    await admin.from("official_data_sources").update({ last_successful_sync_at: fin }).eq("id", source_id);
  }
  return { termine, lignes_lues: vues, gardees, retirees, departement: DEPARTEMENTS[Math.min(dep, DEPARTEMENTS.length - 1)] };
}

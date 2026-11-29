// Copie locale de la liste ADEME des entreprises RGE : passage par pages, reprise possible, rien n'est inventé.
import { fusionnerLignes } from "./ademe-rge-core.mjs";

const SOURCE_KEY = "ademe_rge";
const URL_LIGNES = "https://data.ademe.fr/data-fair/api/v1/datasets/liste-des-entreprises-rge-2/lines";
const CHAMPS = "siret,nom_entreprise,adresse,telephone,email,site_internet,code_postal,commune,latitude,longitude,domaine";

export function departementDepuisCodePostal(cp) {
  const c = String(cp ?? "").trim();
  if (!/^\d{5}$/.test(c)) return "";
  if (c.startsWith("97")) return c.slice(0, 3);
  if (c.startsWith("20")) return "";
  return c.slice(0, 2);
}

/** Une page de lignes ADEME (une ligne par qualification) -> une entrée par établissement, avec la liste de ses domaines. */
export function preparerLot(lignes) {
  const fusion = [...fusionnerLignes(lignes).values()];
  const domaines = new Map();
  const geo = new Map();
  for (const l of Array.isArray(lignes) ? lignes : []) {
    const siret = String(l?.siret ?? "").replace(/\s/g, "");
    if (!/^\d{14}$/.test(siret)) continue;
    const d = String(l?.domaine ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (d) (domaines.get(siret) ?? domaines.set(siret, new Set()).get(siret)).add(d);
    const lat = Number(l?.latitude), lon = Number(l?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0 && !geo.has(siret)) geo.set(siret, { latitude: lat, longitude: lon });
  }
  return fusion.map((e) => ({
    siret: e.siret, nom: e.nom || null, adresse: e.adresse || null, code_postal: e.code_postal || null, commune: e.commune || null,
    departement: departementDepuisCodePostal(e.code_postal) || null,
    telephone: e.telephone, email: e.email, site_web: e.site_web, fiche_qualitenr: e.fiche_qualitenr,
    latitude: geo.get(e.siret)?.latitude ?? null, longitude: geo.get(e.siret)?.longitude ?? null,
    domaines: [...(domaines.get(e.siret) ?? [])].sort(),
  }));
}

async function sourceId(admin) {
  const { data, error } = await admin.from("official_data_sources").select("id").eq("source_key", SOURCE_KEY).maybeSingle();
  if (error || !data?.id) throw Object.assign(new Error("Source ademe_rge absente."), { code: "SOURCE_MISSING" });
  return data.id;
}

/** Avance le passage de synchronisation pendant `budgetMs`, puis rend la main (à rappeler tant que `termine` est faux). */
export async function synchroniserRge(admin, { fetchImpl = fetch, budgetMs = 90000, taillePage = 2000, recommencer = false, planifie = false, joursMin = 25, now = () => Date.now() } = {}) {
  const debut = now();
  const source_id = await sourceId(admin);
  let run = null;
  if (planifie) {
    // Appel automatique : on ne repart que s'il y a une mise à jour en cours ou si la dernière date de plus de joursMin jours.
    const { data: enCours } = await admin.from("official_source_sync_runs").select("id").eq("source_id", source_id).eq("run_status", "running").limit(1).maybeSingle();
    if (!enCours) {
      const { data: src } = await admin.from("official_data_sources").select("last_successful_sync_at").eq("id", source_id).maybeSingle();
      const derniere = src?.last_successful_sync_at ? Date.parse(src.last_successful_sync_at) : 0;
      if (derniere && now() - derniere < joursMin * 86400000) return { termine: true, ignore: true, lignes_lues: 0, total: null, pages: 0, retirees: 0 };
    }
  }
  if (!recommencer) {
    const { data } = await admin.from("official_source_sync_runs").select("id, records_seen, execution_metadata")
      .eq("source_id", source_id).eq("run_status", "running").order("started_at", { ascending: false }).limit(1).maybeSingle();
    run = data ?? null;
  } else {
    await admin.from("official_source_sync_runs").update({ run_status: "cancelled", finished_at: new Date().toISOString() }).eq("source_id", source_id).eq("run_status", "running");
  }
  if (!run) {
    const { data, error } = await admin.from("official_source_sync_runs").insert({ source_id, execution_metadata: { after: null, pages: 0 } }).select("id, records_seen, execution_metadata").single();
    if (error) throw new Error("run_creation_echec");
    run = data;
  }
  let apres = run.execution_metadata?.after ?? null;
  let pages = Number(run.execution_metadata?.pages ?? 0);
  let vues = Number(run.records_seen ?? 0);
  let total = null, termine = false;
  while (now() - debut < budgetMs) {
    const u = new URL(URL_LIGNES);
    u.searchParams.set("size", String(taillePage));
    u.searchParams.set("select", CHAMPS);
    if (apres) u.searchParams.set("after", apres);
    const rep = await fetchImpl(u, { signal: AbortSignal.timeout(30000), headers: { Accept: "application/json" } });
    if (!rep.ok) throw new Error("ademe_" + rep.status);
    const page = await rep.json();
    total = page?.total ?? total;
    const lignes = Array.isArray(page?.results) ? page.results : [];
    if (lignes.length) {
      const lot = preparerLot(lignes);
      const { error } = await admin.rpc("cheexpeer_base_upsert_rge", { p_run: run.id, p_rows: lot });
      if (error) throw new Error("enregistrement_echec");
      vues += lignes.length; pages++;
    }
    const suite = page?.next ? new URL(page.next).searchParams.get("after") : null;
    if (!lignes.length || !suite) { termine = true; apres = null; break; }
    apres = suite;
    await admin.from("official_source_sync_runs").update({ records_seen: vues, execution_metadata: { after: apres, pages, total } }).eq("id", run.id);
  }
  let retirees = 0;
  if (termine) {
    const { data, error } = await admin.rpc("cheexpeer_base_finish_rge", { p_run: run.id });
    if (error) throw new Error("fin_echec");
    retirees = Number(data ?? 0);
    const fin = new Date().toISOString();
    await admin.from("official_source_sync_runs").update({ run_status: "succeeded", finished_at: fin, records_seen: vues, execution_metadata: { pages, total, retirees } }).eq("id", run.id);
    await admin.from("official_data_sources").update({ last_successful_sync_at: fin }).eq("id", source_id);
  } else {
    await admin.from("official_source_sync_runs").update({ records_seen: vues, execution_metadata: { after: apres, pages, total } }).eq("id", run.id);
  }
  return { termine, lignes_lues: vues, total, pages, retirees };
}

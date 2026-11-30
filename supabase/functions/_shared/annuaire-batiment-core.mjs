// Annuaire du bâtiment : copie locale des entreprises actives du BTP (NAF 41.20, 42, 43 ; les promoteurs 41.10 sont des maîtres d'ouvrage, pas des prestataires) depuis l'annuaire officiel (DINUM / Sirene).
// Passage par code d'activité puis par département, reprise possible, rien n'est inventé ; les entreprises non diffusibles sont écartées.
import { DEPARTEMENTS } from "./chantiers-prives-core.mjs";

const SOURCE_KEY = "dinum_annuaire_btp";
const URL_API = "https://recherche-entreprises.api.gouv.fr/search";
export const CODES_NAF = ["41.20A", "41.20B", "42.11Z", "42.12Z", "42.13A", "42.13B", "42.21Z", "42.22Z", "42.91Z", "42.99Z",
  "43.11Z", "43.12A", "43.12B", "43.13Z", "43.21A", "43.21B", "43.22A", "43.22B", "43.29A", "43.29B", "43.31Z", "43.32A", "43.32B", "43.32C", "43.33Z", "43.34Z", "43.39Z",
  "43.91A", "43.91B", "43.99A", "43.99B", "43.99C", "43.99D", "43.99E"];
const PAR_PAGE = 25;
// Seulement les entreprises déclarant au moins un salarié (la place disponible sur l'offre gratuite ne permet pas de tout charger).
const TRANCHES_SALARIES = ["01", "02", "03", "11", "12", "21", "22", "31", "32", "41", "42", "51", "52", "53"];
const SIMULTANES = 4;
const txt = (v, max = 200) => { const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max); return s || null; };
const nombre = (v) => { const n = Number(v); return Number.isFinite(n) && n !== 0 ? n : null; };

/** Un résultat de l'annuaire -> une entreprise. Écartée si SIREN invalide, non diffusible, hors codes du bâtiment ou sans salarié déclaré. */
export function transformerEntreprise(r) {
  const siren = String(r?.siren ?? "").replace(/\s/g, "");
  if (!/^\d{9}$/.test(siren)) return null;
  const nom = txt(r?.nom_complet ?? r?.nom_raison_sociale, 160);
  if (!nom || /NON[- ]DIFFUSIBLE/i.test(nom) || (r?.statut_diffusion != null && r.statut_diffusion !== "O")) return null;
  const naf = txt(r?.activite_principale ?? r?.siege?.activite_principale, 8);
  if (!naf || !CODES_NAF.includes(naf)) return null;
  if (!TRANCHES_SALARIES.includes(String(r?.tranche_effectif_salarie ?? ""))) return null;
  const s = r?.siege ?? {};
  const siret = String(s.siret ?? "").replace(/\s/g, "");
  const date = /^\d{4}-\d{2}-\d{2}/.test(String(r?.date_creation ?? "")) ? String(r.date_creation).slice(0, 10) : null;
  return {
    siren, siret_siege: /^\d{14}$/.test(siret) ? siret : null, nom, naf, forme_juridique: txt(r?.nature_juridique, 6),
    tranche_effectif: txt(r?.tranche_effectif_salarie, 4), categorie: txt(r?.categorie_entreprise, 8), date_creation: date,
    adresse: txt(s.adresse, 200), code_postal: txt(s.code_postal, 10), commune: txt(s.libelle_commune, 80), departement: txt(s.departement, 3),
    latitude: nombre(s.latitude), longitude: nombre(s.longitude),
  };
}

async function sourceId(admin) {
  const { data, error } = await admin.from("official_data_sources").select("id").eq("source_key", SOURCE_KEY).maybeSingle();
  if (error || !data?.id) throw Object.assign(new Error("Source " + SOURCE_KEY + " absente."), { code: "SOURCE_MISSING" });
  return data.id;
}

/** Avance pendant `budgetMs`, puis rend la main (à rappeler tant que `termine` est faux). */
export async function synchroniserAnnuaireBatiment(admin, { fetchImpl = fetch, budgetMs = 90000, recommencer = false, planifie = false, joursMin = 25, pauseMs = 140, departements = DEPARTEMENTS, now = () => Date.now(), attendre = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const debut = now();
  const source_id = await sourceId(admin);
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
    const { data, error } = await admin.from("official_source_sync_runs").insert({ source_id, execution_metadata: { c: 0, d: 0, page: 1, gardees: 0, tronques: 0 } }).select("id, records_seen, execution_metadata").single();
    if (error) throw new Error("run_creation_echec");
    run = data;
  }
  let c = Number(run.execution_metadata?.c ?? 0), d = Number(run.execution_metadata?.d ?? 0), page = Number(run.execution_metadata?.page ?? 1);
  let gardees = Number(run.execution_metadata?.gardees ?? 0), tronques = Number(run.execution_metadata?.tronques ?? 0), vues = Number(run.records_seen ?? 0);
  let termine = false, limite = false;
  while (now() - debut < budgetMs) {
    if (c >= CODES_NAF.length) { termine = true; break; }
    // Page 1 : on interroge plusieurs départements à la fois ; ensuite plusieurs pages d'un même département à la fois (limite du service : 7 appels par seconde).
    const taches = page === 1
      ? departements.slice(d, d + SIMULTANES).map((dep, i) => ({ idx: d + i, dep, pg: 1 }))
      : Array.from({ length: SIMULTANES }, (_, i) => ({ idx: d, dep: departements[d], pg: page + i })).filter((t) => t.pg * PAR_PAGE - PAR_PAGE < 10000);
    const reponses = await Promise.all(taches.map(async (t) => {
      const u = new URL(URL_API);
      u.searchParams.set("activite_principale", CODES_NAF[c]);
      u.searchParams.set("departement", t.dep);
      u.searchParams.set("etat_administratif", "A");
      u.searchParams.set("tranche_effectif_salarie", TRANCHES_SALARIES.join(","));
      u.searchParams.set("per_page", String(PAR_PAGE));
      u.searchParams.set("page", String(t.pg));
      const rep = await fetchImpl(u, { signal: AbortSignal.timeout(20000), headers: { Accept: "application/json", "User-Agent": "MajestiOS/1.0 (annuaire du bâtiment)" } });
      if (rep.status === 429) return { ...t, limite: true };
      if (!rep.ok) throw new Error("annuaire_" + rep.status);
      return { ...t, corps: await rep.json() };
    }));
    if (reponses.some((r) => r.limite)) { limite = true; break; }
    const termineeSur = ({ corps, pg }) => { const r = Array.isArray(corps?.results) ? corps.results : []; return r.length < PAR_PAGE || pg * PAR_PAGE >= Math.min(Number(corps?.total_results ?? 0), 10000); };
    for (const rep of reponses) {
      const resultats = Array.isArray(rep.corps?.results) ? rep.corps.results : [];
      const lot = [...new Map(resultats.map(transformerEntreprise).filter(Boolean).map((e) => [e.siren, e])).values()];
      if (lot.length) {
        const { error } = await admin.rpc("cheexpeer_btp_upsert", { p_run: run.id, p_rows: lot });
        if (error) throw new Error("enregistrement_echec");
        gardees += lot.length;
      }
      vues += resultats.length;
      // L'annuaire ne donne que les 10 000 premiers résultats d'une recherche : on le note si une combinaison les dépasse.
      if (rep.pg === 1 && Number(rep.corps?.total_results ?? 0) > 10000) tronques++;
    }
    let prochainD, prochainePage;
    if (page === 1) {
      // Premier département non terminé : on y reprend à la page 2 ; les suivants seront relus (l'enregistrement est idempotent).
      const encore = reponses.find((r) => !termineeSur(r));
      if (encore) { prochainD = encore.idx; prochainePage = 2; } else { prochainD = d + taches.length; prochainePage = 1; }
    } else if (taches.length && !termineeSur(reponses[reponses.length - 1])) { prochainD = d; prochainePage = page + taches.length; }
    else { prochainD = d + 1; prochainePage = 1; }
    d = prochainD; page = prochainePage;
    if (d >= departements.length) { d = 0; c++; }
    await admin.from("official_source_sync_runs").update({ records_seen: vues, execution_metadata: { c, d, page, gardees, tronques } }).eq("id", run.id);
    if (pauseMs) await attendre(pauseMs);
  }
  let retirees = 0;
  if (termine) {
    const { data, error } = await admin.rpc("cheexpeer_btp_finish", { p_run: run.id });
    if (error) throw new Error("fin_echec");
    retirees = Number(data ?? 0);
    const fin = new Date().toISOString();
    await admin.from("official_source_sync_runs").update({ run_status: "succeeded", finished_at: fin, records_seen: vues, execution_metadata: { gardees, retirees, tronques } }).eq("id", run.id);
    await admin.from("official_data_sources").update({ last_successful_sync_at: fin }).eq("id", source_id);
  }
  return { termine, limite, lignes_lues: vues, gardees, retirees, tronques, code: CODES_NAF[Math.min(c, CODES_NAF.length - 1)], departement: departements[Math.min(d, departements.length - 1)] };
}

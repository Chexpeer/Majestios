// Missions du CRM personnel : une mission = un fichier d'entreprises distinct (entreprises, file d'appels et compteurs séparés).
export const MAX_MISSIONS = 30;
export const NOM_MISSION_DEFAUT = "Ma première mission";
const CLE = "majestios-crm-mission-active";

/** Nom de mission valide (espaces nettoyés, 1 à 80 caractères) ou null. */
export const nomMissionValide = (n) => { const v = String(n ?? "").replace(/\s+/g, " ").trim(); return v.length >= 1 && v.length <= 80 ? v : null; };

/** La mission voulue si elle existe, sinon la plus ancienne. */
export const choisirMissionActive = (missions, voulue) => (missions || []).find((m) => m.id === voulue) || (missions || [])[0] || null;

export const lireMissionMemorisee = () => { try { return localStorage.getItem(CLE) || ""; } catch { return ""; } };
export const memoriserMission = (id) => { try { localStorage.setItem(CLE, String(id)); } catch { /* facultatif */ } };

export const messageErreurMission = (error) => (String(error?.message || "").includes("client_crm_missions_limit_reached")
  ? "Vous avez déjà " + MAX_MISSIONS + " missions : supprimez-en une pour en créer une autre."
  : String(error?.code) === "23505" ? "Vous avez déjà une mission de ce nom." : "Action momentanément indisponible. Réessayez.");

/** Charge les missions du membre ; en crée une première s'il n'en a aucune. Renvoie { missions, mission, error }. */
export async function chargerMissionActive(client) {
  const lu = await client.from("client_crm_missions").select("id,nom,created_at").order("created_at", { ascending: true });
  if (lu.error) return { error: lu.error };
  let missions = lu.data || [];
  if (!missions.length) {
    const cree = await client.from("client_crm_missions").insert({ nom: NOM_MISSION_DEFAUT }).select("id,nom,created_at").single();
    if (cree.error) return { error: cree.error };
    missions = [cree.data];
  }
  return { missions, mission: choisirMissionActive(missions, lireMissionMemorisee()) };
}

/** Sépare les entreprises à ajouter de celles déjà présentes dans la mission (par SIREN) ; supprime aussi les doublons de la liste. */
export function separerNouvelles(entrees, sirensExistants) {
  const deja = new Set(sirensExistants || []), vus = new Set(), nouvelles = [];
  let dejaLa = 0;
  for (const e of entrees || []) {
    if (!e || vus.has(e.siren)) continue;
    vus.add(e.siren);
    if (deja.has(e.siren)) dejaLa++; else nouvelles.push(e);
  }
  return { nouvelles, dejaLa };
}

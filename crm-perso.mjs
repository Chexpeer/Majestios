// CRM client (personnel) : règles pures. Le stockage est dans public.client_crm_companies (droits par membre).
export const MAX_ENTREPRISES_CRM = 200;
export const STATUTS = Object.freeze([
  ["a_contacter", "À contacter"], ["contacte", "Contacté"], ["en_discussion", "En discussion"], ["gagne", "Gagné"], ["perdu", "Perdu"]
]);
const clean = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export const statutLibelle = (s) => (STATUTS.find(([k]) => k === s) || [, "À contacter"])[1];

/** Ligne à enregistrer depuis une fiche BODACC (et son téléphone s'il a déjà été trouvé) ; null si le SIREN ou le nom manque. */
export function buildEntry({ siren, nom, commune, telephone, site_web } = {}) {
  const s = String(siren ?? "").replace(/\s/g, "");
  const n = clean(nom, 160);
  if (!/^\d{9}$/.test(s) || !n) return null;
  const site = /^https?:\/\//.test(String(site_web ?? "")) ? clean(site_web, 300) : null;
  return { siren: s, nom: n, commune: clean(commune, 80) || null, telephone: clean(telephone, 30) || null, site_web: site };
}

/** Relances : en retard, aujourd'hui, à venir, sans date. */
export function groupeRelance(relance_le, today = new Date()) {
  if (!relance_le) return "sans";
  const d = String(relance_le).slice(0, 10), t = today.toISOString().slice(0, 10);
  return d < t ? "retard" : d === t ? "aujourdhui" : "avenir";
}

/** Tri : relances en retard d'abord, puis aujourd'hui, à venir (par date), sans date. */
export function trierEntreprises(list, today = new Date()) {
  const rang = { retard: 0, aujourdhui: 1, avenir: 2, sans: 3 };
  return [...list].sort((a, b) => rang[groupeRelance(a.relance_le, today)] - rang[groupeRelance(b.relance_le, today)] || String(a.relance_le || "").localeCompare(String(b.relance_le || "")) || String(a.nom).localeCompare(String(b.nom), "fr"));
}

export const messageErreurCrm = (error) => (String(error?.message || "").includes("client_crm_limit_reached")
  ? "Votre CRM contient déjà " + MAX_ENTREPRISES_CRM + " entreprises : supprimez-en une pour en ajouter."
  : String(error?.code) === "23505" ? "Cette entreprise est déjà dans votre CRM." : "Action momentanément indisponible. Réessayez.");

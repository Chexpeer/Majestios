// CRM client (personnel) : règles pures. Le stockage est dans public.client_crm_companies (droits par membre).
export const MAX_ENTREPRISES_CRM = 200;
export const STATUTS = Object.freeze([
  ["a_contacter", "À contacter"], ["envoyer_mail", "Envoyer un mail"], ["contacte", "Contacté"], ["en_discussion", "En discussion"], ["gagne", "Gagné"], ["perdu", "Perdu"]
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

/** Filtre par statut (« tous » ou une clé de STATUTS) et par texte (nom, commune, SIREN, note). */
export function filtrerEntreprises(list, { statut = "tous", texte = "" } = {}) {
  const t = String(texte).trim().toLowerCase();
  return list.filter((r) => (statut === "tous" || r.statut === statut)
    && (!t || [r.nom, r.commune, r.siren, r.note].some((v) => String(v ?? "").toLowerCase().includes(t))));
}

/** Nombre d'entreprises par statut (toutes les clés présentes, même à zéro). */
export function compterParStatut(list) {
  const nb = Object.fromEntries(STATUTS.map(([k]) => [k, 0]));
  for (const r of list) if (r.statut in nb) nb[r.statut]++;
  return nb;
}

const cellule = (v) => {
  let s = String(v ?? "").replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = "'" + s; // un tableur ne doit jamais lire une formule
  return '"' + s.replace(/"/g, '""') + '"';
};

/** Export CSV (séparateur « ; », ouvert directement par Excel en français). */
export function exporterCsv(list) {
  const tete = ["Entreprise", "SIREN", "Commune", "Téléphone", "Site web", "Statut", "Relance", "Note"];
  const lignes = list.map((r) => [r.nom, r.siren, r.commune, r.telephone, r.site_web, statutLibelle(r.statut), r.relance_le, r.note].map(cellule).join(";"));
  return "﻿" + [tete.map(cellule).join(";"), ...lignes].join("\r\n") + "\r\n";
}

/** Nouvelle date de relance : aujourd'hui + n jours (date locale, format AAAA-MM-JJ). */
export function reporterRelance(jours = 7, today = new Date()) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Math.max(1, Math.floor(Number.isFinite(Number(jours)) ? Number(jours) : 7)));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

/** Relances à traiter : en retard ou prévues aujourd'hui. */
export function relancesATraiter(list, today = new Date()) {
  return list.filter((r) => ["retard", "aujourdhui"].includes(groupeRelance(r.relance_le, today)));
}

export const JOURS_SANS_NOUVELLES = 30;

/** Nombre de jours entiers depuis une date ISO ; null si la date est absente ou illisible. */
export function joursDepuis(iso, today = new Date()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((today.getTime() - t) / 86400000));
}

/** Texte de la dernière mise à jour d'une fiche, et indicateur « sans nouvelles » (30 jours ou plus, hors gagné/perdu). */
export function ancienneteFiche(row, today = new Date()) {
  const j = joursDepuis(row?.updated_at, today);
  if (j === null) return { texte: "", ancienne: false };
  const texte = "Dernière mise à jour : " + (j === 0 ? "aujourd’hui" : j === 1 ? "hier" : "il y a " + j + " jours");
  return { texte, ancienne: j >= JOURS_SANS_NOUVELLES && !["gagne", "perdu"].includes(row.statut) };
}

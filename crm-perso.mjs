// CRM client (personnel) : règles pures. Le stockage est dans public.client_crm_companies (droits par membre).
export const MAX_ENTREPRISES_CRM = 2000;
export const STATUTS = Object.freeze([
  ["a_contacter", "À contacter"], ["contacte", "Contacté"], ["rdv", "Rendez-vous"], ["en_discussion", "En discussion"], ["gagne", "Gagné"], ["perdu", "Perdu"]
]);
const clean = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** Anciens statuts retirés pour simplifier : ils sont rangés dans le statut le plus proche (sans toucher à la base). */
export const STATUTS_ANCIENS = Object.freeze({ envoyer_mail: "contacte", regle: "gagne" });
export const normaliserStatut = (s) => STATUTS_ANCIENS[s] || s;
export const statutLibelle = (s) => (STATUTS.find(([k]) => k === normaliserStatut(s)) || [, "À contacter"])[1];

/** Ligne à enregistrer depuis une fiche BODACC (et son téléphone s'il a déjà été trouvé) ; null si le SIREN ou le nom manque. */
export function buildEntry({ siren, nom, commune, telephone, site_web, responsable } = {}) {
  const s = String(siren ?? "").replace(/\s/g, "");
  const n = clean(nom, 160);
  if (!/^\d{9}$/.test(s) || !n) return null;
  const site = /^https?:\/\//.test(String(site_web ?? "")) ? clean(site_web, 300) : null;
  return { siren: s, nom: n, commune: clean(commune, 80) || null, telephone: clean(telephone, 30) || null, site_web: site, responsable: clean(responsable, 120) || null };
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
  ? "Cette mission contient déjà " + MAX_ENTREPRISES_CRM + " entreprises : supprimez-en une ou créez une autre mission."
  : String(error?.message || "").includes("client_crm_events_limit_reached") ? "Votre historique contient déjà 20 000 échanges : supprimez-en pour en ajouter."
  : String(error?.code) === "23505" ? "Cette entreprise est déjà dans votre CRM." : "Action momentanément indisponible. Réessayez.");

/** Filtre par statut (« tous » ou une clé de STATUTS) et par texte (nom, commune, SIREN, note). */
export function filtrerEntreprises(list, { statut = "tous", texte = "" } = {}) {
  const t = String(texte).trim().toLowerCase();
  return list.filter((r) => (statut === "tous" || normaliserStatut(r.statut) === statut)
    && (!t || [r.nom, r.commune, r.siren, r.note, r.responsable].some((v) => String(v ?? "").toLowerCase().includes(t))));
}

/** Nombre d'entreprises par statut (toutes les clés présentes, même à zéro). */
export function compterParStatut(list) {
  const nb = Object.fromEntries(STATUTS.map(([k]) => [k, 0]));
  for (const r of list) { const k = normaliserStatut(r.statut); if (k in nb) nb[k]++; }
  return nb;
}

const cellule = (v) => {
  let s = String(v ?? "").replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = "'" + s; // un tableur ne doit jamais lire une formule
  return '"' + s.replace(/"/g, '""') + '"';
};

/** Export CSV (séparateur « ; », ouvert directement par Excel en français). */
export function exporterCsv(list) {
  const tete = ["Entreprise", "SIREN", "Responsable", "Commune", "Téléphone", "Site web", "Statut", "Relance", "Note"];
  const lignes = list.map((r) => [r.nom, r.siren, r.responsable, r.commune, r.telephone, r.site_web, statutLibelle(r.statut), r.relance_le, r.note].map(cellule).join(";"));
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

/** Texte de la dernière mise à jour d'une fiche, et indicateur « sans nouvelles » (30 jours ou plus, hors gagné, réglé et perdu). */
export function ancienneteFiche(row, today = new Date()) {
  const j = joursDepuis(row?.updated_at, today);
  if (j === null) return { texte: "", ancienne: false };
  const texte = "Dernière mise à jour : " + (j === 0 ? "aujourd’hui" : j === 1 ? "hier" : "il y a " + j + " jours");
  return { texte, ancienne: j >= JOURS_SANS_NOUVELLES && !["gagne", "regle", "perdu"].includes(row.statut) };
}

export const TYPES_ECHANGE = Object.freeze([["appel", "Appel"], ["mail", "Mail"], ["rdv", "Rendez-vous"], ["note", "Note"]]);
export const typeEchangeLibelle = (k) => (TYPES_ECHANGE.find(([c]) => c === k) || [, "Note"])[1];

/** Ligne d'historique à enregistrer ; null si l'entreprise ou le type manque, ou s'il n'y a ni texte ni rendez-vous daté. */
export function buildEvent({ company_id, kind, body, happened_at } = {}) {
  if (!company_id || !TYPES_ECHANGE.some(([k]) => k === kind)) return null;
  const texte = clean(body, 1000) || null;
  const quand = happened_at ? new Date(happened_at) : null;
  if (happened_at && Number.isNaN(quand.getTime())) return null;
  if (!texte && !(kind === "rdv" && quand)) return null;
  return { company_id, kind, body: texte, ...(quand ? { happened_at: quand.toISOString() } : {}) };
}

const pad = (n) => String(n).padStart(2, "0");
const utc = (d) => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + "00Z";

/** Lien « Ajouter à Google Agenda » pour un rendez-vous daté (durée par défaut : 1 h). Aucun accès au compte Google : c'est la page de création d'événement. */
export function lienGoogleAgenda({ titre, debut, dureeMin = 60, details = "" } = {}) {
  const d = debut instanceof Date ? debut : new Date(debut);
  if (Number.isNaN(d.getTime())) return null;
  const fin = new Date(d.getTime() + Math.max(15, Number(dureeMin) || 60) * 60000);
  const q = new URLSearchParams({ action: "TEMPLATE", text: clean(titre, 200) || "Rendez-vous", dates: utc(d) + "/" + utc(fin), details: clean(details, 800) });
  return "https://calendar.google.com/calendar/render?" + q.toString();
}

/** Lien Google Agenda pour une relance (événement sur la journée entière). */
export function lienGoogleAgendaJour({ titre, jour, details = "" } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(jour || ""));
  if (!m) return null;
  const debut = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])), fin = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1));
  const j = (d) => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
  const q = new URLSearchParams({ action: "TEMPLATE", text: clean(titre, 200) || "Relance", dates: j(debut) + "/" + j(fin), details: clean(details, 800) });
  return "https://calendar.google.com/calendar/render?" + q.toString();
}

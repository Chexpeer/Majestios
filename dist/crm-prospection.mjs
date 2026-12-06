// Mode prospection téléphonique du CRM : file d'appels, résultats d'appel en un clic, compteurs. Logique pure (testée), sans accès réseau.
import { groupeRelance, reporterRelance, buildEvent } from "./crm-perso.mjs";

const STATUTS_APPELABLES = new Set(["a_contacter", "envoyer_mail", "contacte", "en_discussion"]);

/** Lien « appeler » : chiffres et « + » seulement, au moins 6 chiffres ; sinon null. */
export function lienAppel(tel) {
  const brut = String(tel ?? "").trim();
  const nettoye = (brut.startsWith("+") ? "+" : "") + brut.replace(/\D/g, "");
  return nettoye.replace(/\D/g, "").length >= 6 ? "tel:" + nettoye : null;
}

/** Résultats possibles d'un appel : libellé, statut après appel (null = inchangé), délai de relance en jours (null = pas de date, "saisie" = date choisie). */
export const RESULTATS = Object.freeze([
  { id: "pas_reponse", libelle: "Pas de réponse", statut: null, relance: 2, kind: "appel" },
  { id: "messagerie", libelle: "Messagerie", statut: null, relance: 3, kind: "appel" },
  { id: "barrage", libelle: "Barrage (secrétariat)", statut: null, relance: 7, kind: "appel" },
  { id: "rappeler", libelle: "À rappeler le…", statut: "contacte", relance: "saisie", kind: "appel" },
  { id: "interesse", libelle: "Intéressé", statut: "en_discussion", relance: 7, kind: "appel" },
  { id: "rdv", libelle: "Rendez-vous pris", statut: "rdv", relance: null, kind: "rdv" },
  { id: "pas_interesse", libelle: "Pas intéressé", statut: "perdu", relance: null, kind: "appel" }
]);

/** File d'appels : relances en retard ou du jour d'abord (les plus anciennes en premier), puis « À contacter » ; téléphone obligatoire ; ville facultative. */
export function fileAppels(rows, { commune = "", today = new Date() } = {}) {
  const v = String(commune).trim().toLowerCase();
  const ok = (r) => STATUTS_APPELABLES.has(r.statut) && lienAppel(r.telephone) && (!v || String(r.commune || "").toLowerCase() === v);
  const liste = rows.filter(ok);
  const dues = liste.filter((r) => ["retard", "aujourdhui"].includes(groupeRelance(r.relance_le, today))).sort((a, b) => String(a.relance_le).localeCompare(String(b.relance_le)) || a.nom.localeCompare(b.nom, "fr"));
  const neuves = liste.filter((r) => r.statut === "a_contacter" && groupeRelance(r.relance_le, today) === "sans").sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return [...dues, ...neuves];
}

/** Villes présentes dans la file (pour le filtre). */
export const villesDeLaFile = (rows) => [...new Set(rows.filter((r) => r.commune && lienAppel(r.telephone)).map((r) => String(r.commune).trim()))].sort((a, b) => a.localeCompare(b, "fr"));

/** Applique un résultat d'appel : renvoie { maj } (colonnes à modifier) et { event } (ligne d'historique), ou { erreur }. */
export function appliquerResultat(row, resultatId, { note = "", dateRappel = "", dateRdv = "", today = new Date() } = {}) {
  const res = RESULTATS.find((r) => r.id === resultatId);
  if (!res) return { erreur: "Résultat inconnu." };
  let relance = null;
  if (res.relance === "saisie") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateRappel))) return { erreur: "Choisissez la date du rappel." };
    relance = dateRappel;
  } else if (typeof res.relance === "number") relance = reporterRelance(res.relance, today);
  const texte = [(dateRappel ? res.libelle.replace("…", " " + dateRappel.split("-").reverse().join("/")) : res.libelle.replace("…", "")).trim(), String(note).trim()].filter(Boolean).join(" — ");
  const event = buildEvent({ company_id: row.id, kind: res.kind, body: texte, happened_at: res.kind === "rdv" && dateRdv ? dateRdv : undefined });
  if (!event) return { erreur: "Date du rendez-vous illisible." };
  // Un statut déjà plus avancé (rdv, gagné…) n'est jamais rétrogradé par un appel sans suite.
  const maj = { relance_le: relance };
  if (res.statut && !(res.statut === "contacte" && ["rdv", "en_discussion"].includes(row.statut)) && !(res.statut === "en_discussion" && row.statut === "rdv")) maj.statut = res.statut;
  return { maj, event };
}

/** Compte les appels d'une liste d'échanges du jour. */
export const compterAppels = (events) => (events || []).filter((e) => e.kind === "appel" || e.kind === "rdv").length;

/** Début du jour local en ISO (pour compter « aujourd'hui »). */
export const debutDuJour = (today = new Date()) => new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();

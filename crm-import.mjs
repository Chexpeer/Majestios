// Import d'un fichier CSV dans le CRM du client : règles pures (lecture, vérification, doublons). Rien n'est deviné : une ligne sans SIREN valide est ignorée et signalée.
import { STATUTS, STATUTS_ANCIENS, buildEntry, MAX_ENTREPRISES_CRM } from "./crm-perso.mjs";

export const TAILLE_MAX_FICHIER = 25 * 1024 * 1024;

/** Un classeur Excel (.xlsx) est une archive zip : on le reconnaît à son en-tête « PK » et on demande de l'enregistrer en CSV. */
export const estClasseur = (texte) => String(texte ?? "").startsWith("PK");
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Lit un texte CSV (séparateur « ; », « , » ou tabulation, guillemets, BOM) et renvoie les lignes de cellules. */
export function parseCsv(texte) {
  let t = String(texte ?? "").replace(/^﻿/, "");
  const premiere = t.split(/\r?\n/, 1)[0] || "";
  const sep = [";", "\t", ","].map((c) => [c, premiere.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const lignes = []; let ligne = [], cell = "", entre = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entre) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else entre = false; } else cell += c; }
    else if (c === '"') entre = true;
    else if (c === sep) { ligne.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; ligne.push(cell); cell = ""; if (ligne.some((x) => x.trim() !== "")) lignes.push(ligne); ligne = []; }
    else cell += c;
  }
  ligne.push(cell); if (ligne.some((x) => x.trim() !== "")) lignes.push(ligne);
  return lignes;
}

const COLONNES = {
  nom: ["entreprise", "nom", "nom de l entreprise", "nom entreprise", "nom societe", "nom de la societe", "nom commercial", "raison sociale", "societe", "denomination", "denomination sociale", "company", "company name", "etablissement"],
  siren: ["siren", "n siren", "numero siren", "no siren", "code siren", "siren siret", "siret", "n siret", "numero siret", "no siret", "code siret"],
  responsable: ["responsable", "contact", "interlocuteur", "dirigeant", "gerant", "nom du responsable", "nom du contact"],
  commune: ["commune", "ville"],
  telephone: ["telephone", "tel", "tel fixe", "mobile"],
  site_web: ["site web", "site", "site internet", "url"],
  statut: ["statut", "etat"],
  relance_le: ["relance", "date de relance", "a relancer le"],
  note: ["note", "notes", "commentaire", "commentaires"]
};

const protege = (v) => String(v ?? "").replace(/^'(?=[=+\-@])/, "").trim();

function statutDe(valeur) {
  const n = norm(valeur);
  if (!n) return "a_contacter";
  const trouve = STATUTS.find(([k, l]) => norm(k) === n || norm(l) === n);
  if (trouve) return trouve[0];
  const ancienne = { "envoyer un mail": "envoyer_mail", "envoyer mail": "envoyer_mail", "envoyer_mail": "envoyer_mail", regle: "regle" }[n];
  return ancienne ? STATUTS_ANCIENS[ancienne] : null;
}

function dateDe(valeur) {
  const v = String(valeur ?? "").trim();
  if (!v) return { ok: true, valeur: null };
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v), j, mo, a;
  if (m) { a = +m[1]; mo = +m[2]; j = +m[3]; }
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v))) { j = +m[1]; mo = +m[2]; a = +m[3]; }
  else return { ok: false };
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return { ok: false };
  return { ok: true, valeur: d.toISOString().slice(0, 10) };
}

/**
 * Prépare l'import : { entrees, ignorees: [{ligne, raison}], dejaPresentes, horsLimite, colonnesReconnues }.
 * existants : ensemble des SIREN déjà dans le CRM du membre ; places : nombre d'entreprises encore ajoutables.
 */
export function preparerImport(texte, { existants = new Set(), places = MAX_ENTREPRISES_CRM, colonnes = {} } = {}) {
  if (estClasseur(texte)) return { entrees: [], ignorees: [], dejaPresentes: 0, horsLimite: 0, colonnesReconnues: [], erreur: "Ce fichier est un classeur Excel. Dans Excel : Fichier > Enregistrer sous > « CSV UTF-8 », puis importez le fichier obtenu." };
  const lignes = parseCsv(texte);
  const res = { entrees: [], ignorees: [], dejaPresentes: 0, horsLimite: 0, colonnesReconnues: [], entetes: [], index: {} };
  if (lignes.length < 2) { res.erreur = "Le fichier est vide ou n’a pas de ligne d’en-tête."; return res; }
  const entetes = lignes[0].map(norm), index = {};
  res.entetes = lignes[0].map((h) => String(h).trim());
  for (const [champ, noms] of Object.entries(COLONNES)) {
    const choisi = Number.isInteger(colonnes[champ]) && colonnes[champ] >= 0 && colonnes[champ] < entetes.length ? colonnes[champ] : -1;
    const i = choisi >= 0 ? choisi : entetes.findIndex((h) => noms.includes(h));
    if (i >= 0) { index[champ] = i; res.colonnesReconnues.push(champ); }
  }
  res.index = { ...index };
  if (colonnes.siren === -2 && index.nom !== undefined) {
    delete index.siren; res.index = { ...index };
    const vus = new Set();
    lignes.slice(1).forEach((cells, k) => {
      const n = k + 2, val = (c) => (index[c] === undefined ? "" : protege(cells[index[c]]));
      const nom = val("nom").replace(/\s+/g, " ").trim().slice(0, 160);
      const statut = statutDe(val("statut")), relance = dateDe(val("relance_le"));
      if (!nom) return res.ignorees.push({ ligne: n, raison: "nom manquant" });
      if (statut === null) return res.ignorees.push({ ligne: n, raison: "statut inconnu : « " + val("statut") + " »" });
      if (!relance.ok) return res.ignorees.push({ ligne: n, raison: "date de relance illisible : « " + val("relance_le") + " »" });
      const cle = norm(nom) + "|" + norm(val("commune"));
      if (vus.has(cle)) { res.dejaPresentes++; return; }
      if (res.entrees.length >= places) { res.horsLimite++; return; }
      vus.add(cle);
      res.entrees.push({ ligne: n, nom, commune: val("commune"), responsable: val("responsable").slice(0, 120) || null, telephone: val("telephone"), site_web: val("site_web"), statut, relance_le: relance.valeur, note: val("note").slice(0, 2000) || null });
    });
    res.sansSiren = true;
    return res;
  }
  if (index.nom === undefined || index.siren === undefined) { res.erreur = "Colonnes introuvables : indiquez ci-dessous quelle colonne contient le nom de l’entreprise et laquelle contient le SIREN."; res.colonnesAChoisir = true; return res; }
  const dejaVus = new Set(existants);
  lignes.slice(1).forEach((cells, k) => {
    const n = k + 2, val = (c) => (index[c] === undefined ? "" : protege(cells[index[c]]));
    const sirenBrut = val("siren").replace(/[\s.]/g, "");
    const siren = /^\d{14}$/.test(sirenBrut) ? sirenBrut.slice(0, 9) : sirenBrut;
    const statut = statutDe(val("statut")), relance = dateDe(val("relance_le"));
    const base = buildEntry({ siren, nom: val("nom"), commune: val("commune"), telephone: val("telephone"), site_web: val("site_web"), responsable: val("responsable") });
    if (!base) return res.ignorees.push({ ligne: n, raison: !/^\d{9}$/.test(siren) ? "SIREN absent ou invalide (9 chiffres attendus)" : "nom manquant" });
    if (statut === null) return res.ignorees.push({ ligne: n, raison: "statut inconnu : « " + val("statut") + " »" });
    if (!relance.ok) return res.ignorees.push({ ligne: n, raison: "date de relance illisible : « " + val("relance_le") + " »" });
    if (dejaVus.has(base.siren)) { res.dejaPresentes++; return; }
    if (res.entrees.length >= places) { res.horsLimite++; return; }
    dejaVus.add(base.siren);
    res.entrees.push({ ...base, statut, relance_le: relance.valeur, note: val("note").slice(0, 2000) || null });
  });
  return res;
}

const MOTS_VIDES = new Set(["sarl", "sas", "sasu", "eurl", "sa", "sci", "snc", "scop", "ets", "etablissements", "entreprise", "societe", "et", "de", "du", "des", "la", "le", "les", "l", "d", "en", "au", "aux", "a", "group", "groupe"]);
const mots = (t) => norm(t).split(" ").filter((m) => m && !MOTS_VIDES.has(m));

/**
 * Choisit, parmi les réponses de l'annuaire officiel (recherche-entreprises.api.gouv.fr), l'unique entreprise en activité
 * dont le nom contient tous les mots significatifs du nom saisi (et dont la commune correspond si elle est donnée).
 * Plusieurs possibilités ou aucune : on ne choisit pas (rien n'est deviné).
 */
export function choisirCorrespondance({ nom, commune }, resultats) {
  const voulus = mots(nom);
  if (!voulus.length) return { raison: "nom trop court pour une recherche sûre" };
  const ville = norm(commune);
  const bons = (Array.isArray(resultats) ? resultats : []).filter((r) => {
    if (!r || !/^\d{9}$/.test(String(r.siren || ""))) return false;
    if (r.etat_administratif && r.etat_administratif !== "A") return false;
    const officiel = new Set(mots([r.nom_complet, r.nom_raison_sociale, r.siege?.nom_commercial].filter(Boolean).join(" ")));
    if (!voulus.every((m) => officiel.has(m))) return false;
    if (ville) { const c = norm(r.siege?.libelle_commune); if (!(c === ville || c.startsWith(ville + " ") || ville.startsWith(c + " "))) return false; }
    return true;
  });
  if (bons.length === 1) return { siren: String(bons[0].siren), nomOfficiel: String(bons[0].nom_complet || bons[0].nom_raison_sociale || ""), communeOfficielle: String(bons[0].siege?.libelle_commune || "") };
  return { raison: bons.length ? bons.length + " entreprises possibles, aucune n’est choisie pour ne pas risquer d’erreur" : "aucune correspondance sûre dans l’annuaire officiel" };
}

/** Adresse de recherche de l'annuaire officiel pour un nom (et une commune). */
export const urlRecherche = (nom, commune) => "https://recherche-entreprises.api.gouv.fr/search?per_page=5&q=" + encodeURIComponent([nom, commune].filter(Boolean).join(" ").slice(0, 200));

/** Transforme un candidat apparié en ligne à enregistrer. */
export function entreeApparieeDe(candidat, siren) {
  const base = buildEntry({ siren, nom: candidat.nom, commune: candidat.commune, telephone: candidat.telephone, site_web: candidat.site_web, responsable: candidat.responsable });
  return base && { ...base, statut: candidat.statut, relance_le: candidat.relance_le, note: candidat.note };
}

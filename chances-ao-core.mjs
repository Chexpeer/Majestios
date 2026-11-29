// Accompagnement aux appels d'offres : note d'adéquation d'une entreprise avec un appel d'offres OUVERT (BOAMP) et liste des pièces à préparer.
// Logique pure (sans page ni réseau) : testée dans tests/chances-ao.test.mjs. La note classe, elle ne prédit pas le résultat.
import { METIERS_CHANTIER, regionDe } from "./cheexpeer-command.mjs";

const critere = (cle, libelle, points, max, etat, detail) => ({ cle, libelle, points, max, etat, detail });
const texte = (v) => (v == null ? "" : Array.isArray(v) ? v.map(texte).join(" ") : typeof v === "object" ? Object.values(v).map(texte).join(" ") : String(v));

export function joursRestants(avis, now = new Date()) {
  const t = Date.parse(avis?.datelimitereponse ?? "");
  if (!Number.isFinite(t)) return null;
  return Math.ceil((t - new Date(now).getTime()) / 86400000);
}

const pad = (d) => (/^\d$/.test(d) ? "0" + d : d);
// Départements de l'avis (liste, parfois sans zéro initial : « 1 » pour 01).
export function departementsAvis(avis) {
  const brut = avis?.code_departement_prestation || avis?.code_departement || [];
  const liste = Array.isArray(brut) ? brut : String(brut).replace(/[\[\]"\s]/g, "").split(",");
  return liste.map((d) => pad(String(d).trim().toUpperCase())).filter(Boolean);
}
// Département retenu : le vôtre s'il figure dans l'avis, sinon un de votre région (si fournie), sinon le premier.
export function departementAvis(avis, monDep, memeRegion) {
  const l = departementsAvis(avis);
  if (monDep && l.includes(monDep)) return monDep;
  return (memeRegion && l.find(memeRegion)) || l[0] || "";
}

// Note /20 : métier (5), proximité (5/3/1), délai pour répondre (3). Les critères non évaluables sont exclus du calcul.
export function noteAppelOffres(avis, entreprise, now = new Date()) {
  const criteres = [];
  const mots = (entreprise?.mots ?? METIERS_CHANTIER[entreprise?.naf]?.mots ?? []).filter(Boolean);
  const objet = (texte(avis?.objet) + " " + texte(avis?.descripteur_libelle)).toLowerCase();
  const trouve = mots.find((m) => objet.includes(String(m).toLowerCase()));
  criteres.push(trouve
    ? critere("metier", "Métier", 5, 5, "confirmé", `L'avis parle de « ${trouve} »`)
    : critere("metier", "Métier", 2, 5, "en partie", "Avis trouvé par recherche large : le lien avec votre métier est à confirmer dans le dossier"));

  const monDep = entreprise?.departement, rg = regionDe(monDep);
  const dep = departementAvis(avis, monDep, rg ? (d) => regionDe(d) === rg : null);
  const memeDep = Boolean(monDep) && dep === monDep;
  const memeRegion = !memeDep && Boolean(regionDe(monDep)) && regionDe(monDep) === regionDe(dep);
  criteres.push(memeDep
    ? critere("proximite", "Proximité", 5, 5, "confirmé", `Chantier dans votre département (${monDep})`)
    : memeRegion
      ? critere("proximite", "Proximité", 3, 5, "en partie", `Chantier dans votre région (département ${dep})`)
      : critere("proximite", "Proximité", 1, 5, "en partie", `Chantier hors de votre région (département ${dep || "inconnu"})`));

  const j = joursRestants(avis, now);
  if (j === null) criteres.push(critere("delai", "Temps pour répondre", 0, 3, "non évalué", "Date limite non renseignée : à vérifier dans l'avis"));
  else if (j >= 21) criteres.push(critere("delai", "Temps pour répondre", 3, 3, "confirmé", `${j} jours : le temps de monter un dossier sérieux`));
  else if (j >= 10) criteres.push(critere("delai", "Temps pour répondre", 2, 3, "en partie", `${j} jours : il faut s'y mettre rapidement`));
  else if (j >= 0) criteres.push(critere("delai", "Temps pour répondre", 1, 3, "en partie", `${j} jour(s) seulement : délai très court`));
  else criteres.push(critere("delai", "Temps pour répondre", 0, 3, "contradictoire", "La date limite est dépassée"));

  const ok = criteres.filter((c) => c.etat !== "non évalué");
  const max = ok.reduce((s, c) => s + c.max, 0), pts = ok.reduce((s, c) => s + c.points, 0);
  return { note: max ? Math.round((pts / max) * 200) / 10 : 0, criteres };
}

// Appels d'offres ouverts, dédoublonnés, triés par note puis par date limite la plus proche.
export function classerAppels(avisListe, entreprise, now = new Date()) {
  const vus = new Set();
  return (avisListe ?? [])
    .filter((a) => a && (a.idweb || a.id) && !vus.has(a.idweb || a.id) && vus.add(a.idweb || a.id))
    .filter((a) => { const j = joursRestants(a, now); return j === null || j >= 0; })
    .map((a) => ({ avis: a, score: noteAppelOffres(a, entreprise, now), jours: joursRestants(a, now) }))
    .sort((x, y) => y.score.note - x.score.note || (x.jours ?? 9999) - (y.jours ?? 9999));
}

// Pièces habituellement demandées à une entreprise candidate. Le règlement de consultation de l'avis fait toujours foi.
export function piecesAPreparer(avis) {
  const type = String(avis?.type_marche ?? "").toUpperCase();
  const pieces = [
    { id: "candidature", label: "Candidature : formulaire DC1 et DC2, ou DUME", aide: "Lettre de candidature et déclaration du candidat ; le DUME les remplace si l'acheteur l'accepte." },
    { id: "kbis", label: "Extrait Kbis récent", aide: "Moins de 3 mois en général." },
    { id: "attestations", label: "Attestations fiscales et sociales à jour", aide: "Attestation de vigilance URSSAF et attestation de régularité fiscale." },
    { id: "ca", label: "Chiffre d'affaires des 3 derniers exercices", aide: "Global et sur le domaine du marché." },
    { id: "references", label: "Références comparables avec attestations de bonne exécution", aide: "Des chantiers récents, de nature et de taille proches." },
    { id: "moyens", label: "Moyens humains et matériels", aide: "Effectifs, encadrement, matériel disponible pour ce chantier." },
    { id: "memoire", label: "Mémoire technique", aide: "Méthode, planning, moyens affectés, gestion des risques : souvent le critère le plus pondéré." },
    { id: "prix", label: "Offre de prix : acte d'engagement et prix détaillés", aide: "À chiffrer à partir du dossier de consultation (DPGF, BPU ou DQE)." }
  ];
  if (type === "TRAVAUX" || type === "") pieces.splice(4, 0,
    { id: "assurances", label: "Attestations d'assurance (responsabilité civile et décennale)", aide: "En cours de validité, avec les activités couvertes." },
    { id: "qualifications", label: "Qualifications ou certifications demandées", aide: "Par exemple Qualibat, RGE, Qualifelec, selon l'avis." });
  return pieces;
}

// Métier saisi librement (mots, ou code NAF/APE) → { naf, metier, mots } ou { erreur }.
const norm = (t) => String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
export function resoudreMetier(texteSaisi) {
  const brut = String(texteSaisi ?? "").trim(), t = norm(brut);
  if (t.length < 3) return { erreur: "Écrivez votre métier (3 lettres au moins) ou votre numéro SIREN." };
  const code = brut.toUpperCase().replace(/[\s.]/g, "").match(/^(\d{2})(\d{2})([A-Z])$/);
  if (code) {
    const naf = `${code[1]}.${code[2]}${code[3]}`;
    return METIERS_CHANTIER[naf] ? { naf, metier: METIERS_CHANTIER[naf].nom, mots: undefined } : { erreur: `Le code ${naf} n'est pas encore reconnu : écrivez votre métier avec vos mots.` };
  }
  const hit = Object.entries(METIERS_CHANTIER).find(([, m]) => norm(m.nom) === t || m.mots.some((w) => norm(w) === t) || norm(m.nom).includes(t));
  if (hit) return { naf: hit[0], metier: hit[1].nom, mots: undefined };
  const mots = [...new Set(brut.split(/[\s,;]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 40)))].slice(0, 3);
  return mots.length ? { naf: null, metier: brut.slice(0, 60), mots } : { naf: null, metier: brut.slice(0, 60), mots: [brut.slice(0, 40)] };
}

// ───────── Exigences de l'avis et dossier du candidat ─────────
// Le texte des exigences (qualifications, capacité économique, références…) est lu dans le champ « donnees » de l'avis BOAMP.
// Rien n'est deviné : chaque exigence citée est accompagnée de la phrase de l'avis, et ce qui renvoie au règlement de consultation est signalé comme à vérifier.
const collecter = (o, acc = [], dansCapacite = false) => {
  if (typeof o === "string") { if (dansCapacite && o.trim()) acc.push(o.trim()); return acc; }
  if (Array.isArray(o)) { o.forEach((x) => collecter(x, acc, dansCapacite)); return acc; }
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) collecter(v, acc, dansCapacite || /capacite|SelectionCriteria|TendererQualification|SpecificTendererRequirement/i.test(k));
  return acc;
};
export function textesExigences(avis) {
  let d = avis?.donnees;
  if (typeof d === "string") { try { d = JSON.parse(d); } catch { return []; } }
  return [...new Set(collecter(d))];
}
const phrases = (t) => t.split(/(?<=[.;:!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
// Certifications, normes et agréments courants du bâtiment et des travaux. Chaque entreprise peut en ajouter d'autres (champ libre).
export const CATALOGUE_QUALIFS = Object.freeze([
  { cle: "rge", label: "RGE", exigence: "Qualification RGE", re: /\bRGE\b|reconnu garant/i, mots: ["rge"] },
  { cle: "qualibat", label: "Qualibat", exigence: "Qualibat (ou équivalent)", re: /qualibat/i, mots: ["qualibat"] },
  { cle: "qualifelec", label: "Qualifelec", exigence: "Qualifelec (ou équivalent)", re: /qualifelec|qualiefelec/i, mots: ["qualifelec", "qualiefelec"] },
  { cle: "qualipv", label: "QualiPV / Qualit'EnR / QualiPAC", exigence: "QualiPV / Qualit'EnR / QualiPAC", re: /qualipv|qualit['’ ]?enr|qualipac|qualibois|qualiforage/i, mots: ["qualipv", "qualitenr", "qualipac", "qualibois", "qualiforage"] },
  { cle: "iso9001", label: "ISO 9001 (qualité)", exigence: "Certification ISO 9001", re: /iso\s?9001/i, mots: ["iso9001"] },
  { cle: "iso14001", label: "ISO 14001 (environnement)", exigence: "Certification ISO 14001", re: /iso\s?14001/i, mots: ["iso14001"] },
  { cle: "iso45001", label: "ISO 45001 (santé et sécurité)", exigence: "Certification ISO 45001", re: /iso\s?45001/i, mots: ["iso45001"] },
  { cle: "mase", label: "MASE (sécurité)", exigence: "Certification MASE", re: /\bMASE\b/, mots: ["mase"] },
  { cle: "amiante", label: "Amiante (SS3 / SS4)", exigence: "Certification ou agrément amiante (SS3, SS4)", re: /amiante|\bSS\s?[34]\b/i, mots: ["amiante", "ss3", "ss4"] },
  { cle: "caces", label: "CACES", exigence: "CACES", re: /\bcaces\b/i, mots: ["caces"] },
  { cle: "habilitation", label: "Habilitations électriques", exigence: "Habilitations électriques", re: /habilitations?\s+[ée]lectriques?|NF C\s?18-510/i, mots: ["habilitationelectrique", "habilitationselectriques", "nfc18510"] },
  { cle: "qualiopi", label: "Qualiopi (formation)", exigence: "Certification Qualiopi", re: /qualiopi/i, mots: ["qualiopi"] },
  { cle: "opqibi", label: "OPQIBI / OPQTECC (ingénierie)", exigence: "OPQIBI / OPQTECC", re: /opqibi|opqtecc/i, mots: ["opqibi", "opqtecc"] },
  { cle: "fntp", label: "Qualification FNTP (travaux publics)", exigence: "Qualification FNTP", re: /\bFNTP\b|qualif'?\s?tp/i, mots: ["fntp", "qualiftp"] }
]);
const normMot = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const REGLES = [
  ...CATALOGUE_QUALIFS.map(({ cle, exigence, re }) => ({ cle, label: exigence, re })),
  { cle: "qualification", label: "Qualification professionnelle", re: /qualification|certificat[s]? de qualif|certification|norme/i },
  { cle: "ca", label: "Chiffre d'affaires", re: /chiffre d['’]affaires/i },
  { cle: "references", label: "Références de travaux comparables", re: /r[ée]f[ée]rences?|liste des travaux/i },
  { cle: "assurance", label: "Assurance (responsabilité civile / décennale)", re: /assurance|d[ée]cennale|responsabilit[ée] civile/i },
  { cle: "diplome", label: "Diplôme ou habilitation", re: /dipl[ôo]me|habilitation|carte professionnelle/i }
];
const RENVOI = /^\s*(cf\.?\s*(rc|r[èe]glement)|renvoi|voir le r[èe]glement|se reporter|conform[ée]ment au r[èe]glement)/i;
const montantMin = (phrase) => {
  if (!/minimum|au moins|sup[ée]rieur|[ée]gal|exig/i.test(phrase)) return null;
  const m = phrase.match(/(\d{1,3}(?:[\s  .]\d{3})+|\d+)(?:[,.]\d+)?\s*(k€|k\s?euros|€|euros?)/i);
  if (!m) return null;
  let n = Number(m[1].replace(/[\s  .]/g, ""));
  if (/^k/i.test(m[2])) n *= 1000;
  return Number.isFinite(n) && n > 0 ? n : null;
};
export function exigencesAvis(avis) {
  const textes = textesExigences(avis), exigences = [], vus = new Set();
  let renvoi = false;
  for (const t of textes) {
    if (RENVOI.test(t) && t.length < 80) { renvoi = true; continue; }
    for (const p of phrases(t)) {
      for (const iso of p.matchAll(/\bISO\s?(\d{4,5})\b/gi)) {
        const n = iso[1], cle = `iso${n}`;
        if (!vus.has(cle) && !CATALOGUE_QUALIFS.some((c) => c.cle === cle)) { vus.add(cle); exigences.push({ cle, label: `Certification ISO ${n}`, extrait: p.slice(0, 280), seuil: null, iso: n }); }
      }
      for (const r of REGLES) {
        if (r.cle === "ca" && r.re.test(p) && vus.has("ca")) { const e = exigences.find((x) => x.cle === "ca"); const mm = montantMin(p); if (e && !e.seuil && mm) { e.seuil = mm; e.extrait = p.slice(0, 280); } continue; }
        if (r.re.test(p) && !vus.has(r.cle)) { vus.add(r.cle); exigences.push({ cle: r.cle, label: r.label, extrait: p.slice(0, 280), seuil: r.cle === "ca" ? montantMin(p) : null }); }
      }
    }
  }
  // Qualification générique inutile si une qualification précise est déjà citée.
  const precis = exigences.some((e) => CATALOGUE_QUALIFS.some((c) => c.cle === e.cle) || e.iso);
  const liste = precis ? exigences.filter((e) => e.cle !== "qualification") : exigences;
  return { exigences: liste, renvoiReglement: renvoi || !liste.length, nbTextes: textes.length };
}

// profil : { qualifs: {rge,qualibat,qualifelec,qualipv: "verifie"|"declare"|undefined}, ca: {montant, source}|null, references: nombre, decennale: "oui"|"non"|"" }
export function evaluerDossier(avis, profil = {}) {
  const { exigences, renvoiReglement } = exigencesAvis(avis);
  const lignes = exigences.map((e) => {
    const base = { cle: e.cle, label: e.label, extrait: e.extrait };
    const q = profil.qualifs || {};
    const cat = CATALOGUE_QUALIFS.find((c) => c.cle === e.cle);
    if (cat || e.iso) {
      if (q[e.cle] === "verifie") return { ...base, statut: "ok", detail: "Vérifié : certificat actif dans la liste officielle ADEME des entreprises RGE" };
      if (q[e.cle]) return { ...base, statut: "ok", detail: "Vous l'avez déclaré (non vérifiable automatiquement)" };
      const mots = cat ? cat.mots : [`iso${e.iso}`];
      const propre = (profil.autres || []).find((t) => { const n = normMot(t); return n.length >= 3 && (mots.some((m) => n.includes(m)) || normMot(e.extrait).includes(n)); });
      if (propre) return { ...base, statut: "ok", detail: `Vous l'avez déclaré (« ${propre} »), non vérifiable automatiquement` };
      return { ...base, statut: "manquant", detail: cat?.cle === "rge" ? "Vous n'avez pas de qualification RGE" : "Vous n'avez pas déclaré cette certification : l'avis accepte parfois un équivalent, à lire dans le règlement" };
    }
    if (e.cle === "qualification") {
      const noms = Object.entries(q).filter(([, v]) => v).map(([k]) => CATALOGUE_QUALIFS.find((c) => c.cle === k)?.label).filter(Boolean).concat(profil.autres || []);
      return { ...base, statut: "vérifier", detail: noms.length ? `Une qualification ou une norme est demandée sans préciser laquelle. Vous avez indiqué : ${noms.join(", ")}. À comparer avec le règlement.` : "Une qualification ou une norme est demandée sans préciser laquelle, et vous n'en avez indiqué aucune : à lire dans le règlement." };
    }
    if (e.cle === "ca") {
      const ca = profil.ca?.montant;
      if (!(ca > 0)) return { ...base, statut: "vérifier", detail: "Vous n'avez pas indiqué votre chiffre d'affaires" };
      const src = profil.ca.source === "annuaire" ? "annuaire des entreprises" : "déclaré";
      const eur = `${Math.round(ca).toLocaleString("fr-FR")} €`.replace(/[  ]/g, " ");
      if (e.seuil) return ca >= e.seuil ? { ...base, statut: "ok", detail: `${eur} (${src}) pour un minimum cité de ${e.seuil.toLocaleString("fr-FR").replace(/[  ]/g, " ")} €` } : { ...base, statut: "manquant", detail: `${eur} (${src}) : sous le minimum cité de ${e.seuil.toLocaleString("fr-FR").replace(/[  ]/g, " ")} €` };
      return { ...base, statut: "ok", detail: `${eur} (${src}) : l'avis demande de le déclarer, sans montant minimum lisible` };
    }
    if (e.cle === "references") {
      const n = Number(profil.references);
      return n >= 1 ? { ...base, statut: "ok", detail: `Vous avez indiqué ${n >= 3 ? "3 références comparables ou plus" : "1 à 2 références comparables"}` } : { ...base, statut: "manquant", detail: "Vous n'avez indiqué aucune référence comparable" };
    }
    if (e.cle === "assurance") {
      return profil.decennale === "oui" ? { ...base, statut: "ok", detail: "Vous avez une assurance décennale (déclaré)" } : profil.decennale === "non" ? { ...base, statut: "manquant", detail: "Vous n'avez pas d'assurance décennale" } : { ...base, statut: "vérifier", detail: "Assurance non renseignée" };
    }
    return { ...base, statut: "vérifier", detail: "Nous ne pouvons pas le vérifier : à confirmer vous-même" };
  });
  if (renvoiReglement) lignes.push({ cle: "reglement", label: "Détail des exigences", extrait: "", statut: "vérifier", detail: exigences.length ? "L'avis renvoie en partie au règlement de consultation, publié sur la plateforme de l'acheteur" : "L'avis ne détaille pas ses exigences : elles sont dans le règlement de consultation, publié sur la plateforme de l'acheteur" });
  const manquants = lignes.filter((l) => l.statut === "manquant"), aVerifier = lignes.filter((l) => l.statut === "vérifier");
  const verdict = manquants.length
    ? { niveau: "manque", texte: `Il vous manque : ${manquants.map((l) => l.label.toLowerCase()).join(", ")}.` }
    : aVerifier.length
      ? { niveau: "verifier", texte: `Rien ne vous bloque dans ce que l'avis annonce. ${aVerifier.length} point(s) à confirmer dans le règlement de consultation.` }
      : { niveau: "ok", texte: "Vous remplissez toutes les exigences lisibles dans l'avis." };
  return { lignes, verdict };
}

// ───────── Suivi d'un appel d'offres (table public.tender_follows, droits par membre) ─────────
export const STATUTS_SUIVI = Object.freeze({ suivi: "Suivi", en_preparation: "Dossier en préparation", depose: "Dossier déposé", abandonne: "Abandonné" });
const reduire = (t, n) => String(t ?? "").trim().slice(0, n);
/** Ligne à enregistrer pour suivre un avis : repères de l'avis + verdict et lignes du dossier au moment du suivi. */
export function ligneSuivi(avis, dossier, monDep) {
  const ref = reduire(avis?.idweb || avis?.id, 40);
  if (ref.length < 3) return null;
  const t = Date.parse(avis?.datelimitereponse ?? "");
  return {
    source: "BOAMP", reference: ref,
    title: reduire(avis?.objet, 400) || "Appel d'offres sans objet renseigné",
    buyer: reduire(avis?.nomacheteur, 200) || null,
    department: reduire(departementAvis(avis, monDep), 3) || null,
    deadline: Number.isFinite(t) ? new Date(t).toISOString() : null,
    official_url: /^https:\/\//.test(avis?.url_avis || "") ? reduire(avis.url_avis, 500) : null,
    verdict: {
      niveau: dossier?.verdict?.niveau || "verifier", texte: reduire(dossier?.verdict?.texte, 300),
      type_marche: reduire(Array.isArray(avis?.type_marche) ? avis.type_marche[0] : avis?.type_marche, 20),
      lignes: (dossier?.lignes || []).slice(0, 12).map((l) => ({ label: reduire(l.label, 80), statut: l.statut, detail: reduire(l.detail, 200) }))
    },
    pieces: {}
  };
}

// ───────── Fiche entreprise du candidat (public.candidate_profiles) ─────────
/** Autres certifications saisies à la main : 8 au plus, 60 caractères chacune. */
export const nettoyerAutres = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? "").split(/[,;\n]+/)).map((t) => String(t).trim().slice(0, 60)).filter((t) => t.length >= 3))].slice(0, 8);
/** Ligne de fiche à enregistrer : seules les qualifications DÉCLARÉES sont gardées (jamais une vérification périmée). */
export function ligneFiche(ent, profil) {
  const qualifs = {};
  for (const [k, v] of Object.entries(profil?.qualifs || {})) if ((v === "declare" || v === "verifie") && CATALOGUE_QUALIFS.some((c) => c.cle === k)) qualifs[k] = true;
  const autres = nettoyerAutres(profil?.autres);
  if (autres.length) qualifs.autres = autres;
  const montant = Number(profil?.ca?.montant);
  const siren = String(ent?.siren || "").replace(/\s/g, "");
  return {
    siren: /^\d{9}$/.test(siren) ? siren : null,
    company_name: ent?.siren ? reduire(ent.nom, 200) || null : null,
    department: reduire(ent?.departement, 3) || null,
    trade: reduire(ent?.metier, 80) || null,
    qualifs,
    revenue: Number.isFinite(montant) && montant > 0 ? Math.round(montant) : null,
    references_level: [0, 2, 3].includes(Number(profil?.references)) ? Number(profil.references) : 0,
    decennale: profil?.decennale === "oui" || profil?.decennale === "non" ? profil.decennale : null
  };
}
/** Valeurs de départ du questionnaire à partir d'une fiche enregistrée. */
export function depuisFiche(f) {
  if (!f) return null;
  return {
    qualifs: Object.fromEntries(Object.entries(f.qualifs || {}).filter(([k, v]) => v === true && CATALOGUE_QUALIFS.some((c) => c.cle === k)).map(([k]) => [k, "declare"])),
    autres: nettoyerAutres(f.qualifs?.autres),
    ca: f.revenue > 0 ? { montant: Number(f.revenue), source: "declare" } : null,
    references: Number(f.references_level) || 0,
    decennale: f.decennale || "",
    siren: f.siren || "", departement: f.department || "", metier: f.trade || ""
  };
}

/** Trame de dossier de candidature, préremplie avec ce que l'on sait (fiche, exigences de l'avis). Rien n'est inventé : ce qui manque est marqué « à compléter ». */
export function dossierCandidature(suivi, profil, aujourdhui = new Date()) {
  const v = suivi?.verdict || {}, p = profil || {};
  const dep = (n) => (n === undefined || n === null || n === "" ? "à compléter" : String(n));
  const date = (d) => { const x = new Date(d); return Number.isNaN(x.getTime()) ? "non renseignée" : x.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); };
  const noms = Object.entries(p.qualifs || {}).filter(([, val]) => val).map(([k]) => CATALOGUE_QUALIFS.find((c) => c.cle === k)?.label).filter(Boolean).concat(p.autres || []);
  const L = [];
  L.push(`DOSSIER DE CANDIDATURE — trame préparée le ${date(aujourdhui)}`, "", `Appel d'offres : ${suivi?.title || "à compléter"}`, `Acheteur : ${suivi?.buyer || "à compléter"}`, `Date limite de réponse : ${suivi?.deadline ? date(suivi.deadline) : "à vérifier sur l'avis"}`, `Avis officiel : ${suivi?.official_url || "non renseigné"}`, "");
  L.push("1. IDENTITÉ DE L'ENTREPRISE (depuis votre fiche entreprise)", `- Raison sociale : ${p.nom || "à compléter"}`, `- SIREN : ${p.siren || "à compléter"}`, `- Métier : ${p.metier || "à compléter"}`, `- Département : ${dep(p.departement)}`, `- Chiffre d'affaires du dernier exercice : ${p.ca?.montant ? Math.round(p.ca.montant).toLocaleString("fr-FR") + " € (" + (p.ca.source === "annuaire" ? "publié, annuaire des entreprises" : "déclaré") + ")" : "à compléter"}`, `- Certifications, normes et agréments déclarés : ${noms.length ? noms.join(", ") : "aucun déclaré"}`, `- Assurance décennale : ${p.decennale === "oui" ? "à jour (à justifier par l'attestation)" : p.decennale === "non" ? "non" : "à compléter"}`, `- Chantiers comparables : ${p.references === 3 ? "3 ou plus" : p.references === 2 ? "1 à 2" : p.references === 0 ? "aucun indiqué" : "à compléter"}`, "");
  L.push("2. CE QUE L'AVIS EXIGE ET OÙ VOUS EN ÊTES");
  const marque = { ok: "[OK]", manquant: "[MANQUE]", "vérifier": "[À VÉRIFIER]" };
  if (Array.isArray(v.lignes) && v.lignes.length) for (const l of v.lignes) L.push(`- ${marque[l.statut] || "[À VÉRIFIER]"} ${l.label} — ${l.detail}`);
  else L.push("- Exigences non lues dans l'avis : voir le règlement de la consultation.");
  L.push("", "3. PIÈCES À JOINDRE");
  for (const pc of piecesAPreparer({ type_marche: v.type_marche })) L.push(`- [${suivi?.pieces?.[pc.id] ? "x" : " "}] ${pc.label} — ${pc.aide}`);
  L.push("", "4. PLAN DU MÉMOIRE TECHNIQUE (à rédiger, une page par rubrique suffit souvent)");
  for (const [t, a] of [["Présentation de l'entreprise", "Histoire, effectif, métiers, zone d'intervention."], ["Compréhension du besoin", `Reformulez en vos mots : « ${suivi?.title || "objet du marché"} ».`], ["Moyens humains", "Qui intervient, avec quelles qualifications et habilitations."], ["Moyens matériels", "Véhicules, outillage, engins utiles à ce chantier."], ["Méthode et planning", "Étapes, durée, gestion des aléas."], ["Qualité, sécurité, environnement", "Vos certifications et vos pratiques de chantier."], ["Références comparables", "Chantiers similaires : lieu, année, montant, client."], ["Sous-traitance", "Prévue ou non, et pour quelles parties."]]) L.push(`- ${t} : ${a}`);
  L.push("", "Rappel : cette trame ne remplace pas la lecture du règlement de la consultation. Les informations marquées « à compléter » ou « à vérifier » ne sont pas connues de MajestiOS.");
  return L.join("\n");
}

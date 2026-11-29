// Liste officielle des entreprises RGE de l'ADEME (data.ademe.fr, jeu « liste-des-entreprises-rge-2 », API data-fair).
// Première source de coordonnées (téléphone, e-mail, site web) pour les missions Cheexpeer : Google Maps et la lecture des sites
// ne servent qu'à compléter ce qui manque. Chaque information garde sa provenance : « ADEME (RGE) ».
// Lecture seule, aucune donnée n'est envoyée à l'ADEME en dehors d'un numéro SIRET ou SIREN public.
export const SOURCE_ADEME = "ADEME (RGE)";
export const SOURCE_ADEME_LONGUE = "ADEME (liste des entreprises RGE)";
const BASE = "https://data.ademe.fr/data-fair/api/v1/datasets/liste-des-entreprises-rge-2/lines";
const SIREN = /^\d{9}$/, SIRET = /^\d{14}$/;
const clean = (v, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const EMAIL_BAD = /\.(png|jpe?g|gif|svg|webp|css|js)$|^(sentry|example|votre|nom|email|prenom)@|@(sentry|example|wixpress|domain)\./i;
const BAD_HOST = /^(localhost|.*\.local|.*\.internal)$|^\d{1,3}(\.\d{1,3}){3}$|^\[/i;

// Noms de colonnes : confirmés le 29/11/2026 par un appel réel à l'API (telephone, email, site_internet, siret, nom_entreprise, code_postal, commune) ; les variantes sont tolérées.
const CHAMPS = {
  siret: ["siret", "SIRET"],
  nom: ["nom_entreprise", "nom", "raison_sociale"],
  telephone: ["telephone", "tel", "numero_telephone"],
  email: ["email", "courriel", "mail"],
  site: ["site_internet", "site_web", "siteweb", "site"],
  adresse: ["adresse", "adresse_postale"],
  cp: ["code_postal", "cp"],
  commune: ["commune", "ville"],
};
const lire = (ligne, cles) => { for (const c of cles) { const v = clean(ligne?.[c]); if (v) return v; } return ""; };

export function nettoyerTelephone(v) {
  const t = clean(v, 30).replace(/[^\d+]/g, "");
  return /^(?:\+33|0033|0)[1-9]\d{8}$/.test(t) ? clean(v, 30) : null;
}
export function nettoyerEmail(v) {
  const e = clean(v, 120).toLowerCase();
  return EMAIL.test(e) && !EMAIL_BAD.test(e) ? e : null;
}
/** Le champ « site internet » de l'ADEME contient souvent un lien vers la fiche de l'annuaire Qualit'EnR, pas le site de l'entreprise. */
export function classerSite(v) {
  const brut = clean(v, 300);
  if (!brut) return { site_web: null, fiche_qualitenr: null };
  try {
    const u = new URL(/^https?:\/\//i.test(brut) ? brut : "https://" + brut);
    if (!/^https?:$/.test(u.protocol) || BAD_HOST.test(u.hostname) || u.username || u.password) return { site_web: null, fiche_qualitenr: null };
    if (/(^|\.)qualit-enr\.org$/i.test(u.hostname)) return { site_web: null, fiche_qualitenr: u.href.slice(0, 300) };
    return { site_web: u.href.slice(0, 300), fiche_qualitenr: null };
  } catch { return { site_web: null, fiche_qualitenr: null }; }
}

/** Regroupe les lignes d'un même établissement (une ligne par qualification) : première valeur non vide de chaque champ. */
export function fusionnerLignes(lignes) {
  const par = new Map();
  for (const l of Array.isArray(lignes) ? lignes : []) {
    const siret = lire(l, CHAMPS.siret).replace(/\s/g, "");
    if (!SIRET.test(siret)) continue;
    const cur = par.get(siret) ?? { siret, nom: "", adresse: "", telephone: null, email: null, site_web: null, fiche_qualitenr: null, code_postal: "", commune: "" };
    cur.nom ||= lire(l, CHAMPS.nom);
    cur.adresse ||= lire(l, CHAMPS.adresse);
    cur.telephone ||= nettoyerTelephone(lire(l, CHAMPS.telephone));
    cur.email ||= nettoyerEmail(lire(l, CHAMPS.email));
    const s = classerSite(lire(l, CHAMPS.site));
    cur.site_web ||= s.site_web; cur.fiche_qualitenr ||= s.fiche_qualitenr;
    cur.code_postal ||= lire(l, CHAMPS.cp); cur.commune ||= lire(l, CHAMPS.commune);
    par.set(siret, cur);
  }
  return par;
}


const COLS_BASE = "siret,nom,adresse,code_postal,commune,telephone,email,site_web,fiche_qualitenr";
const depuisBase = (r) => ({ siret: r.siret, nom: r.nom ?? "", adresse: r.adresse ?? "", telephone: r.telephone ?? null, email: r.email ?? null, site_web: r.site_web ?? null, fiche_qualitenr: r.fiche_qualitenr ?? null, code_postal: r.code_postal ?? "", commune: r.commune ?? "" });
/** La copie locale (table company_rge_contacts) est-elle vide ? Alors on interroge l'ADEME en direct. */
async function baseVide(admin) {
  const { count, error } = await admin.from("company_rge_contacts").select("siret", { count: "exact", head: true });
  return !!error || !count;
}

const SELECT = "siret,nom_entreprise,adresse,telephone,email,site_internet,code_postal,commune";
async function interroger(qs, size, fetchImpl) {
  const url = new URL(BASE); url.searchParams.set("qs", qs); url.searchParams.set("size", String(size)); url.searchParams.set("select", SELECT);
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(12000), headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("ademe_" + res.status);
  const j = await res.json();
  return Array.isArray(j?.results) ? j.results : [];
}

/**
 * Coordonnées ADEME d'une entreprise à partir de son SIREN (tous ses établissements RGE). Choix de l'établissement :
 * SIRET demandé, sinon code postal identique, sinon siège connu, sinon le premier.
 * Retourne null si l'entreprise n'est pas dans la liste RGE ; lève une erreur si l'ADEME ne répond pas.
 */
export async function lireRgeParSiren(siren, { fetchImpl = fetch, siret = null, codePostal = null, siretSiege = null, admin = null } = {}) {
  const s = String(siren ?? "").replace(/\s/g, "");
  if (!SIREN.test(s)) return null;
  let par = null;
  if (admin?.from) {
    // Copie locale d'abord (instantanée) ; l'ADEME en direct seulement si la copie est absente ou illisible.
    const { data, error } = await admin.from("company_rge_contacts").select(COLS_BASE).eq("siren", s).limit(200);
    if (!error && (data?.length || !(await baseVide(admin)))) {
      par = new Map((data ?? []).map((r) => [r.siret, depuisBase(r)]));
      if (!par.size) return null;
    }
  }
  if (!par) par = fusionnerLignes(await interroger(`siret:${s}*`, 200, fetchImpl));
  if (!par.size) return null;
  const tous = [...par.values()];
  const choisi = (siret && par.get(siret)) || (codePostal && tous.find((x) => x.code_postal === clean(codePostal, 10))) || (siretSiege && par.get(siretSiege)) || tous[0];
  return { ...choisi, source: SOURCE_ADEME, etablissements_rge: tous.length };
}

/** Lot de SIRET (prospects) : une requête par paquet de 20, avec un budget de temps global. Retourne une Map siret → coordonnées. */
export async function lireRgeParSirets(sirets, { fetchImpl = fetch, budgetMs = 20000, pauseMs = 100, admin = null } = {}) {
  const liste = [...new Set((sirets || []).map((x) => String(x ?? "")).filter((x) => SIRET.test(x)))];
  const resultat = new Map(); let erreurs = 0; const debut = Date.now();
  if (admin?.from && liste.length) {
    // Copie locale d'abord : une seule requête pour tout le lot.
    const { data, error } = await admin.from("company_rge_contacts").select(COLS_BASE).in("siret", liste);
    if (!error && (data?.length || !(await baseVide(admin)))) {
      for (const r of data ?? []) resultat.set(r.siret, { ...depuisBase(r), source: SOURCE_ADEME });
      return { coordonnees: resultat, erreurs: 0, interroges: liste.length, depuis: "base locale" };
    }
  }
  for (let i = 0; i < liste.length; i += 20) {
    if (Date.now() - debut > budgetMs) { erreurs++; break; }
    const paquet = liste.slice(i, i + 20);
    try {
      const par = fusionnerLignes(await interroger(`siret:(${paquet.join(" OR ")})`, 1000, fetchImpl));
      for (const [k, v] of par) if (paquet.includes(k)) resultat.set(k, { ...v, source: SOURCE_ADEME });
    } catch { erreurs++; }
    if (pauseMs > 0 && i + 20 < liste.length) await new Promise((r) => setTimeout(r, pauseMs));
  }
  return { coordonnees: resultat, erreurs, interroges: liste.length };
}

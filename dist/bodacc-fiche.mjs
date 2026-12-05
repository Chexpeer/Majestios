// Fiche lisible d'une annonce BODACC : texte clair à la place du JSON brut, identité de l'entreprise, liens utiles.
// Module pur, sans accès réseau. Rien n'est déduit : une information absente de l'annonce n'est pas affichée.

const parse = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "object") return v;
  try { return JSON.parse(v); } catch { return String(v); }
};
const texte = (v) => (typeof v === "string" ? v.trim() : "");
const dateFr = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return "";
  const mois = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][Number(m[2]) - 1];
  return mois ? (m[3] === "01" ? "1er" : String(Number(m[3]))) + " " + mois + " " + m[1] : "";
};
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const point = (s) => (/[.!?]$/.test(s) ? s : s + ".");

const DATES = [["dateImmatriculation", "Immatriculation le"], ["dateCommencementActivite", "Début d’activité le"], ["dateEffet", "Effet le"], ["dateJugement", "Jugement du"], ["dateCessation", "Cessation le"]];

/** Phrase(s) claire(s) décrivant l'événement publié ; chaîne vide si l'annonce ne donne rien d'exploitable. */
export function extraitLisible(record = {}) {
  const phrases = [];
  const ajoute = (s) => { const t = texte(s); if (t && !phrases.includes(point(cap(t)))) phrases.push(point(cap(t))); };
  for (const brut of [record.acte, record.jugement, record.modificationsgenerales]) {
    const o = parse(brut);
    if (o == null) continue;
    if (typeof o === "string") { ajoute(o); continue; }
    ajoute(o.descriptif);
    ajoute(o.creation?.categorieCreation);
    ajoute(o.immatriculation?.categorieImmatriculation);
    ajoute(o.nature); ajoute(o.famille); ajoute(o.complementJugement);
    for (const [cle, libelle] of DATES) { const d = dateFr(o[cle]); if (d) ajoute(libelle + " " + d); }
  }
  return phrases.join(" ");
}

const premier = (v) => (Array.isArray(v) ? v[0] : v);
const adresseTexte = (a) => {
  if (!a || typeof a !== "object") return "";
  const rue = [a.numeroVoie, a.typeVoie, a.nomVoie].map(texte).filter(Boolean).join(" ");
  const ville = [a.codePostal, a.ville].map(texte).filter(Boolean).join(" ");
  return [rue, ville].filter(Boolean).join(", ");
};

/** Identité publiée dans l'annonce : forme juridique, capital, dirigeants, adresse. Champs absents : chaîne vide. */
export function identite(record = {}) {
  const lp = parse(record.listepersonnes);
  const p = premier(lp && typeof lp === "object" ? lp.personne : null) || {};
  const le = parse(record.listeetablissements);
  const e = premier(le && typeof le === "object" ? le.etablissement : null) || {};
  const montant = Number(p.capital?.montantCapital);
  const capital = Number.isFinite(montant) && montant > 0 ? new Intl.NumberFormat("fr-FR").format(montant) + (p.capital?.devise === "EUR" || !p.capital?.devise ? " €" : " " + p.capital.devise) : "";
  const personnePhysique = [p.prenom, p.nom].map(texte).filter(Boolean).join(" ");
  const dirigeants = texte(p.administration)
    .replace(/\s*nom d['’]usage\s*:\s*[^.]*(\.|$)/gi, ".")
    .replace(/\.\s*\./g, ".").trim()
    .replace(/\.$/, "");
  return {
    forme: texte(p.formeJuridique),
    capital,
    dirigeants: dirigeants || personnePhysique,
    adresse: adresseTexte(p.adresseSiegeSocial) || adresseTexte(e.adresse) || adresseTexte(p.adresse)
  };
}

/** Numéro SIREN (9 chiffres) tiré du champ « registre » de l'annonce ; chaîne vide s'il est absent. */
export function sirenOf(record = {}) {
  const r = Array.isArray(record.registre) ? record.registre : [record.registre];
  for (const v of r) { const d = String(v ?? "").replace(/\D/g, ""); if (d.length === 9) return d; }
  return "";
}

export const ficheOfficielleUrl = (siren) => (/^\d{9}$/.test(siren) ? "https://annuaire-entreprises.data.gouv.fr/entreprise/" + siren : "");
export const rechercheWebUrl = (nom, ville) => {
  if (!texte(nom)) return "";
  const q = [nom, ville, "téléphone"].map(texte).filter(Boolean).join(" ");
  return q ? "https://www.google.com/search?q=" + encodeURIComponent(q) : "";
};

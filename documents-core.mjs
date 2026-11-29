// Coffre « Mes documents » : règles pures (sans réseau), testées à part.
export const TYPES_PIECES = Object.freeze([
  { cle: "kbis", label: "Extrait Kbis", aide: "De moins de 3 mois pour la plupart des acheteurs." },
  { cle: "urssaf", label: "Attestation de vigilance URSSAF", aide: "Valable 6 mois : à renouveler régulièrement." },
  { cle: "fiscale", label: "Attestation de régularité fiscale", aide: "À télécharger sur votre espace professionnel des impôts." },
  { cle: "decennale", label: "Assurance décennale", aide: "Attestation de l'année en cours." },
  { cle: "rc_pro", label: "Assurance responsabilité civile professionnelle", aide: "Attestation de l'année en cours." },
  { cle: "qualification", label: "Certificat ou qualification", aide: "RGE, Qualibat, Qualifelec, ISO, MASE…" },
  { cle: "bilan", label: "Bilan ou chiffre d'affaires", aide: "Les trois derniers exercices si possible." },
  { cle: "references", label: "Références de chantiers", aide: "Attestations de bonne exécution, fiches chantier." },
  { cle: "autre", label: "Autre pièce", aide: "Tout autre document utile au dossier." },
]);
export const PIECES_ATTENDUES = Object.freeze(["kbis", "urssaf", "fiscale", "decennale"]);
export const STATUTS_DOSSIER = Object.freeze({
  brouillon: "En préparation",
  soumis: "Envoyé à MajestiOS",
  a_completer: "À compléter",
  complet: "Dossier complet",
  clos: "Clôturé",
});
export const TAILLE_MAX = 10 * 1024 * 1024;
export const FORMATS = Object.freeze(["application/pdf", "image/jpeg", "image/png"]);

export const libelleType = (cle) => TYPES_PIECES.find((t) => t.cle === cle)?.label || "Autre pièce";

export function validerFichier(f) {
  if (!f || typeof f !== "object") return "Choisissez un fichier.";
  if (!FORMATS.includes(f.type)) return "Formats acceptés : PDF, JPEG ou PNG.";
  if (!(f.size > 0)) return "Ce fichier est vide.";
  if (f.size > TAILLE_MAX) return "Le fichier dépasse 10 Mo.";
  return null;
}

// Nom de fichier sûr pour le stockage : ni accents, ni espaces, ni séparateurs de dossier.
export function nomSur(nom) {
  const base = String(nom ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+/, "");
  const coupe = base.slice(-80);
  return coupe || "document";
}
export const cheminStockage = (userId, docId, nom) => `${userId}/${docId}-${nomSur(nom)}`;

// 'perime' | 'bientot' (30 jours ou moins) | 'valide' | 'inconnue'
export function statutValidite(validUntil, aujourdhui = new Date()) {
  if (!validUntil) return "inconnue";
  const fin = Date.parse(`${validUntil}T23:59:59Z`);
  if (!Number.isFinite(fin)) return "inconnue";
  const reste = fin - new Date(aujourdhui).getTime();
  if (reste < 0) return "perime";
  return reste <= 30 * 864e5 ? "bientot" : "valide";
}

// Pièces attendues absentes (ou périmées) parmi les documents joints. La décennale est remplacée à égalité par la RC pro.
export function piecesManquantes(documents, aujourdhui = new Date()) {
  const utiles = (documents || []).filter((d) => statutValidite(d.valid_until, aujourdhui) !== "perime");
  const a = new Set(utiles.map((d) => d.kind));
  return PIECES_ATTENDUES.filter((k) => !(a.has(k) || (k === "decennale" && a.has("rc_pro"))));
}
export const piecesPerimees = (documents, aujourdhui = new Date()) => (documents || []).filter((d) => statutValidite(d.valid_until, aujourdhui) === "perime");

export const tailleLisible = (o) => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1048576).toFixed(1).replace(".", ",")} Mo`);

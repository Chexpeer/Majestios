// Page « Intelligence économique » : règles pures (période, requête BODACC agrégée, regroupement des familles, lignes visibles selon le profil).
export const BODACC_RECORDS = "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records";
export const JOURS = 90;
export const LIGNES_VISITEUR = 3;
export const LIGNES_MEMBRE = 10;
export const FAMILLES = Object.freeze([
  ["Créations d’entreprises", ["Créations", "Immatriculations"], "nouvelles sociétés : des clients ou partenaires à contacter en premier"],
  ["Ventes et cessions", ["Ventes et cessions"], "entreprises qui changent de propriétaire : un nouveau décideur à rencontrer"],
  ["Modifications", ["Modifications diverses"], "changement de dirigeant, d’adresse ou d’activité : une bonne raison de reprendre contact"],
  ["Procédures collectives", ["Procédures collectives", "Procédures de conciliation", "Procédures de rétablissement professionnel"], "entreprises en difficulté : prudence sur les paiements, mais aussi des marchés ou des clients à reprendre"],
  ["Radiations", ["Radiations"], "entreprises qui disparaissent : des clients à remplacer"]
]);
const DEP_CODE = /^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$/;

export const depuisJour = (today = new Date(), jours = JOURS) => new Date(today.getTime() - jours * 86400000).toISOString().slice(0, 10);
export const departementValide = (code) => DEP_CODE.test(String(code ?? "").toUpperCase());
export const lignesVisibles = (membre) => (membre ? LIGNES_MEMBRE : LIGNES_VISITEUR);

/** Adresse de l'API BODACC : nombre d'annonces par famille, pour un département (nom officiel) depuis une date. */
export function bodaccStatsUrl(nomDepartement, depuis) {
  const nom = String(nomDepartement ?? "").replace(/"/g, "").trim();
  if (!nom || !/^\d{4}-\d{2}-\d{2}$/.test(String(depuis))) return "";
  const u = new URL(BODACC_RECORDS);
  u.searchParams.set("select", "familleavis_lib, count(*) as n");
  u.searchParams.set("where", 'departement_nom_officiel = "' + nom + '" AND dateparution >= date\'' + depuis + "'");
  u.searchParams.set("group_by", "familleavis_lib");
  u.searchParams.set("limit", "30");
  return u.toString();
}

/** Réponse BODACC → nombre d'annonces par famille regroupée (toujours les cinq, même à zéro). */
export function regrouperBodacc(payload) {
  const par = new Map((Array.isArray(payload?.results) ? payload.results : []).map((r) => [r.familleavis_lib, Number(r.n) || 0]));
  return FAMILLES.map(([libelle, familles, aide]) => ({ libelle, aide, total: familles.reduce((s, f) => s + (par.get(f) || 0), 0) }));
}

/** Titulaires (top_awarded_winners) → lignes affichables, sans rien inventer. */
export function lignesTitulaires(rows, max) {
  return (Array.isArray(rows) ? rows : []).slice(0, max).map((r) => ({
    nom: String(r.winner_name ?? "").trim(),
    commune: String(r.winner_commune ?? "").trim(),
    marches: Number(r.contracts) || 0,
    median: r.median_amount === null || r.median_amount === undefined ? null : Number(r.median_amount)
  })).filter((l) => l.nom);
}

// Chantiers privés (permis de construire autorisés) : libellés et aides, sans effet de bord.
export const DESTINATIONS = Object.freeze({ 1: "Habitation", 2: "Hébergement hôtelier", 3: "Bureaux", 4: "Commerce", 5: "Artisanat", 6: "Industrie", 7: "Exploitation agricole ou forestière", 8: "Entrepôt", 9: "Service public ou d'intérêt collectif" });
export const NATURES = Object.freeze({ 1: "Construction neuve", 2: "Travaux sur bâtiment existant", 3: "Travaux sur bâtiment existant" });
export const destinationLibelle = (c) => DESTINATIONS[Number(c)] ?? "Destination non précisée";
export const DEP_RE = /^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$/;

/** Paramètres de la lecture des chantiers, à partir du formulaire (valeurs invalides ignorées). */
export function chantiersRequest({ departement, destination, surfaceMin, famille } = {}) {
  const dep = String(departement ?? "").trim().toUpperCase();
  const dest = Number(destination);
  const surf = Number(surfaceMin);
  return {
    p_departement: DEP_RE.test(dep) ? dep : null,
    p_destination: Number.isInteger(dest) && dest >= 1 && dest <= 9 ? dest : null,
    p_surface_min: Number.isFinite(surf) && surf >= 100 ? Math.min(surf, 100000) : 100,
    p_mois: 12, p_limit: 30,
    p_famille: famille === "logements" || famille === "locaux" ? famille : null
  };
}

/** Résumé lisible d'un permis. */
export function resumePermis(p) {
  if (p?.famille === "logements") {
    const n = Number(p.nb_logements) || 0, hab = p.surface_habitable_m2 == null ? null : `${Math.round(Number(p.surface_habitable_m2)).toLocaleString("fr-FR")} m² habitables`;
    return [`Logements neufs : ${n.toLocaleString("fr-FR")} logement${n > 1 ? "s" : ""}`, hab].filter(Boolean).join(" · ");
  }
  const nature = NATURES[Number(p?.nature_projet)] ?? null;
  const surf = p?.surface_locaux_creee_m2 == null ? null : `${Math.round(Number(p.surface_locaux_creee_m2)).toLocaleString("fr-FR")} m²`;
  return [destinationLibelle(p?.destination_principale), nature, surf].filter(Boolean).join(" · ");
}

export const NOTE_MAX = Object.freeze({ taille: 10, avancement: 3, fraicheur: 4, nature: 2, demandeur: 1 });
const NOTE_NOMS = Object.freeze({ taille: "taille", avancement: "avancement", fraicheur: "fraîcheur", nature: "nature", demandeur: "demandeur identifié" });
/** Détail lisible de la note /20 (calculée par la base à partir des données officielles du permis). */
export function noteDetailTexte(d) {
  if (!d || typeof d !== "object") return null;
  return Object.keys(NOTE_MAX).map((k) => `${NOTE_NOMS[k]} ${Math.max(0, Math.min(NOTE_MAX[k], Number(d[k]) || 0))}/${NOTE_MAX[k]}`).join(" · ");
}

// « Trouver le téléphone » : coordonnées d'une entreprise pour un membre connecté.
// Recherche directe sur Google Maps (décision du propriétaire du 05/12/2026 : pas de liste ADEME).
// Une seule recherche payante par entreprise (mémoire), et un nombre limité de recherches par membre et par jour.
import { chercherLieu, validateFichesInput } from "./mission-fiches-core.mjs";

export const LIMITE_JOUR = 10;
export const VALIDITE_VIDE_JOURS = 30; // une fiche où rien n'a été trouvé peut être cherchée de nouveau après 30 jours
const JOUR = 86400000;

export function validateContactInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Entreprise invalide." };
  const checked = validateFichesInput({ entreprises: [{ siren: input.siren, nom: input.nom, commune: input.commune, code_postal: input.code_postal }] });
  return checked.ok ? { ok: true, value: checked.value.entreprises[0] } : checked;
}

/** Ce qu'on montre au membre : uniquement des informations trouvées, chacune avec sa source. */
export function simplifierFiche(f = {}) {
  return {
    siren: f.siren ?? null,
    nom: f.nom ?? null,
    adresse: f.adresse ?? null,
    telephone: f.telephone ?? null, telephone_source: f.telephone_source ?? null,
    emails: Array.isArray(f.emails) ? f.emails.slice(0, 3) : [], email_source: f.email_source ?? null,
    site_web: f.site_web ?? null,
    lien_google_maps: f.google?.lien_google_maps ?? null,
    confiance: f.google?.statut && f.google?.telephone ? f.google.statut : null,
    sources: Array.isArray(f.sources) ? f.sources : []
  };
}
const vide = (s) => !s.telephone && !s.emails.length && !s.site_web && !s.lien_google_maps;

/**
 * Retourne { ok:true, coordonnees, memoire } ou { ok:false, error }.
 * `etat`/`stocker` sont les deux fonctions de la base ; `chercher` est la recherche réelle (remplaçable pour les tests).
 */
export async function trouverCoordonnees({ input, userId, etat, stocker, chercher, maintenant = new Date() }) {
  const checked = validateContactInput(input);
  if (!checked.ok) return { ok: false, error: "INVALID_INPUT" };
  const e = checked.value;
  const state = (await etat(userId, e.siren)) || {};
  if (state.cached) {
    const cached = simplifierFiche(state.cached);
    const age = state.collected_on ? (maintenant - new Date(state.collected_on)) / JOUR : 0;
    if (!vide(cached) || age < VALIDITE_VIDE_JOURS) return { ok: true, coordonnees: cached, memoire: true };
  }
  if (Number(state.used_today ?? 0) >= LIMITE_JOUR) return { ok: false, error: "DAILY_LIMIT", limite: LIMITE_JOUR };
  const resultat = await chercher(e);
  const fiche = resultat?.fiches?.[0];
  if (!fiche) return { ok: false, error: "LOOKUP_FAILED" };
  const coordonnees = simplifierFiche(fiche);
  await stocker(userId, e.siren, coordonnees);
  return { ok: true, coordonnees, memoire: false };
}

/** Recherche réelle : Google Maps seulement. Une erreur Google n'est jamais mise en mémoire. */
export const chercherReel = ({ googleKey, fetchImpl = fetch }) => async (e) => {
  if (!googleKey) return { fiches: [] };
  const g = await chercherLieu(e, googleKey, fetchImpl);
  if (String(g.statut).startsWith("erreur")) return { fiches: [] };
  const trouve = !!(g.telephone || g.site_web || g.lien_google_maps);
  return { fiches: [{ siren: e.siren, nom: e.nom, telephone: g.telephone ?? null, telephone_source: g.telephone ? "Google Maps" : null, emails: [], site_web: g.site_web ?? null, google: g, sources: trouve ? ["Google Maps"] : [] }] };
};

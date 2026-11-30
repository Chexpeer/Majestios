// Vitrine publique des chantiers privés (permis de construire, SDES) : requêtes et libellés, sans effet de bord.
export const DESTINATIONS = Object.freeze({ 2: "Hébergement hôtelier", 3: "Bureaux", 4: "Commerce", 5: "Artisanat", 6: "Industrie", 7: "Exploitation agricole", 8: "Entrepôt", 9: "Service public ou d'intérêt collectif" });
const DEP = /^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$/;
export function buildRequest({ departement, destination, page = 0 } = {}) {
  const dep = String(departement ?? "").trim().toUpperCase(), dest = Number(destination), p = Number(page);
  return {
    p_department: DEP.test(dep) ? dep : null,
    p_destination: Number.isInteger(dest) && DESTINATIONS[dest] ? dest : null,
    p_offset: Number.isInteger(p) && p > 0 ? Math.min(p, 20) * 10 : 0
  };
}
export const natureLabel = (n) => (Number(n) === 1 ? "Construction neuve" : Number(n) > 1 ? "Travaux sur bâtiment existant" : null);
export function normalize(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && r.demandeur_nom).map((r) => ({
    nom: String(r.demandeur_nom).slice(0, 160),
    lieu: [r.localite, r.departement ? `(${r.departement})` : null].filter(Boolean).join(" "),
    type: DESTINATIONS[Number(r.destination_principale)] ?? "Bâtiment d'activité",
    nature: natureLabel(r.nature_projet),
    surface: r.surface_m2 != null ? `${Number(r.surface_m2).toLocaleString("fr-FR")} m²` : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date_autorisation ?? "")) ? String(r.date_autorisation).split("-").reverse().join("/") : null
  }));
}
export function metaText(rows) {
  const m = Array.isArray(rows) ? rows[0] : null;
  if (!m || !Number(m.total)) return "Chantiers autorisés sur les 12 derniers mois, au moins 500 m².";
  const d = m.derniere_synchro ? new Date(m.derniere_synchro).toLocaleDateString("fr-FR") : null;
  return `${Number(m.total).toLocaleString("fr-FR")} chantiers privés autorisés sur 12 mois (500 m² et plus)${d ? ` · base mise à jour le ${d}` : ""} · source : SDES, ministère de la Transition écologique.`;
}

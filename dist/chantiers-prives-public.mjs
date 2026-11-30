// Vitrine publique des chantiers privés (permis de construire, SDES) : requêtes et libellés, sans effet de bord.
export const DESTINATIONS = Object.freeze({ 2: "Hébergement hôtelier", 3: "Bureaux", 4: "Commerce", 5: "Artisanat", 6: "Industrie", 7: "Exploitation agricole", 8: "Entrepôt", 9: "Service public ou d'intérêt collectif" });
const DEP = /^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$/;
export function buildRequest({ departement, destination, page = 0, famille } = {}) {
  const dep = String(departement ?? "").trim().toUpperCase(), dest = Number(destination), p = Number(page);
  return {
    p_department: DEP.test(dep) ? dep : null,
    p_destination: Number.isInteger(dest) && DESTINATIONS[dest] ? dest : null,
    p_offset: Number.isInteger(p) && p > 0 ? Math.min(p, 20) * 10 : 0,
    p_famille: famille === "logements" || famille === "locaux" ? famille : null
  };
}
export const NOTE_MAX = Object.freeze({ taille: 10, avancement: 3, fraicheur: 4, nature: 2, demandeur: 1 });
const NOTE_NOMS = Object.freeze({ taille: "taille", avancement: "avancement", fraicheur: "fraîcheur", nature: "nature", demandeur: "demandeur identifié" });
/** Détail lisible de la note /20 (calculée par la base à partir des données officielles du permis). */
export function noteDetailTexte(d) {
  if (!d || typeof d !== "object") return null;
  return Object.keys(NOTE_MAX).map((k) => `${NOTE_NOMS[k]} ${Math.max(0, Math.min(NOTE_MAX[k], Number(d[k]) || 0))}/${NOTE_MAX[k]}`).join(" · ");
}
export const natureLabel = (n) => (Number(n) === 1 ? "Construction neuve" : Number(n) > 1 ? "Travaux sur bâtiment existant" : null);
export function normalize(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && r.demandeur_nom).map((r) => ({
    nom: String(r.demandeur_nom).slice(0, 160),
    lieu: [r.localite, r.departement ? `(${r.departement})` : null].filter(Boolean).join(" "),
    type: r.famille === "logements" ? `Logements neufs${Number(r.nb_logements) ? ` : ${Number(r.nb_logements).toLocaleString("fr-FR")} logements` : ""}` : (DESTINATIONS[Number(r.destination_principale)] ?? "Bâtiment d'activité"),
    nature: natureLabel(r.nature_projet),
    surface: r.surface_m2 != null ? `${Number(r.surface_m2).toLocaleString("fr-FR")} m²${r.famille === "logements" ? " habitables" : ""}` : null,
    note: Number.isFinite(Number(r.note)) ? Math.max(0, Math.min(20, Math.round(Number(r.note)))) : null,
    noteDetail: noteDetailTexte(r.note_detail),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date_autorisation ?? "")) ? String(r.date_autorisation).split("-").reverse().join("/") : null
  }));
}
export function metaText(rows) {
  const m = Array.isArray(rows) ? rows[0] : null;
  if (!m || !Number(m.total)) return "Chantiers autorisés sur les 12 derniers mois, au moins 500 m².";
  const d = m.derniere_synchro ? new Date(m.derniere_synchro).toLocaleDateString("fr-FR") : null;
  const lg = Number(m.total_logements) > 0 ? ` et ${Number(m.total_logements).toLocaleString("fr-FR")} programmes de logements neufs (5 logements et plus)` : "";
  return `${Number(m.total).toLocaleString("fr-FR")} chantiers privés autorisés sur 12 mois (500 m² et plus)${lg}${d ? ` · base mise à jour le ${d}` : ""} · source : SDES, ministère de la Transition écologique.`;
}

const nettoyer = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Brouillon de prise de contact : uniquement les faits du permis et ce que l'entreprise saisit. Aucune promesse inventée. */
export function buildContactMessage({ chantier, entreprise, metier, references, contact } = {}) {
  const c = chantier || {}, e = nettoyer(entreprise, 120), m = nettoyer(metier, 80);
  if (!e || !m) return null;
  const refs = String(references ?? "").split(/\n+/).map((l) => nettoyer(l, 160)).filter(Boolean).slice(0, 5);
  const projet = [c.type, c.surface].filter(Boolean).join(", ");
  const lieu = c.lieu ? ` à ${c.lieu}` : "";
  const lignes = [
    `Bonjour,`,
    ``,
    `Je me permets de vous contacter au sujet du projet ${projet ? `(${projet}) ` : ""}pour lequel un permis de construire a été autorisé${c.date ? ` le ${c.date}` : ""}${lieu}.`,
    ``,
    `${e} est spécialisée en ${m}. Nous serions heureux de vous présenter notre savoir-faire et de répondre à vos besoins sur ce chantier.`,
  ];
  if (refs.length) lignes.push(``, `Quelques références :`, ...refs.map((r) => `- ${r}`));
  lignes.push(``, `Je reste à votre disposition pour échanger quand cela vous convient.`, ``, `Cordialement,`, e);
  const co = nettoyer(contact, 160);
  if (co) lignes.push(co);
  return lignes.join("\n");
}

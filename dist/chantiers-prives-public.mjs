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
const FORMES = Object.freeze({ 1000: "Entrepreneur individuel", 5202: "Société en nom collectif", 5306: "Société en commandite simple", 5370: "Société en commandite par actions", 5410: "SARL unipersonnelle", 5422: "SARL", 5498: "EURL", 5499: "Société à responsabilité limitée", 5505: "SA à conseil d'administration", 5510: "SA à conseil d'administration", 5599: "Société anonyme", 5710: "SAS", 5720: "SASU", 6540: "Société civile immobilière", 6532: "Société civile", 6599: "Société civile", 9220: "Association", 7210: "Commune", 7220: "Département" });
const USAGES = Object.freeze({ bureaux: "Bureaux", commerce: "Commerce", industrie: "Industrie", artisanat: "Artisanat", entrepot: "Entrepôt", hebergement_hotelier: "Hébergement hôtelier", exploitation_agricole: "Exploitation agricole", service_public: "Service public" });
const NAF_LIBELLES = Object.freeze({"41.10A": "Promotion immobilière de logements", "41.10B": "Promotion immobilière de bureaux", "41.10C": "Promotion immobilière d'autres bâtiments", "41.10D": "Supports juridiques de programmes", "41.20A": "Construction de maisons individuelles", "41.20B": "Construction d'autres bâtiments", "42.11Z": "Construction de routes et autoroutes", "42.12Z": "Construction de voies ferrées", "42.13A": "Construction d'ouvrages d'art", "42.13B": "Construction et entretien de tunnels", "42.21Z": "Construction de réseaux pour fluides", "42.22Z": "Construction de réseaux électriques et de télécommunications", "42.91Z": "Construction d'ouvrages maritimes et fluviaux", "42.99Z": "Construction d'autres ouvrages de génie civil", "43.11Z": "Travaux de démolition", "43.12A": "Travaux de terrassement courants et travaux préparatoires", "43.12B": "Travaux de terrassement spécialisés ou de grande masse", "43.13Z": "Forages et sondages", "43.21A": "Travaux d'installation électrique dans tous locaux", "43.21B": "Travaux d'installation électrique sur la voie publique", "43.22A": "Travaux d'installation d'eau et de gaz en tous locaux", "43.22B": "Travaux d'installation d'équipements thermiques et de climatisation", "43.29A": "Travaux d'isolation", "43.29B": "Autres travaux d'installation n.c.a.", "43.31Z": "Travaux de plâtrerie", "43.32A": "Travaux de menuiserie bois et PVC", "43.32B": "Travaux de menuiserie métallique et serrurerie", "43.32C": "Agencement de lieux de vente", "43.33Z": "Travaux de revêtement des sols et des murs", "43.34Z": "Travaux de peinture et vitrerie", "43.39Z": "Autres travaux de finition", "43.91A": "Travaux de charpente", "43.91B": "Travaux de couverture par éléments", "43.99A": "Travaux d'étanchéification", "43.99B": "Travaux de montage de structures métalliques", "43.99C": "Travaux de maçonnerie générale et gros œuvre de bâtiment", "43.99D": "Autres travaux spécialisés de construction", "43.99E": "Location avec opérateur de matériel de construction", "68.10Z": "Activités des marchands de biens immobiliers", "68.20A": "Location de logements", "68.20B": "Location de terrains et d'autres biens immobiliers", "64.20Z": "Activités des sociétés holding", "70.10Z": "Activités des sièges sociaux", "46.73A": "Commerce de gros de bois et de matériaux de construction", "46.73B": "Commerce de gros d'appareils sanitaires et de produits de décoration", "52.10B": "Entreposage et stockage non frigorifique"});
export const nafLibelle = (code) => NAF_LIBELLES[String(code ?? "")] ?? null;
const fr = (n) => Number(n).toLocaleString("fr-FR");
const jour = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d ?? "")) ? String(d).split("-").reverse().join("/") : null);
/** Lignes « libellé : valeur » de la fiche détaillée, uniquement à partir de données officielles du permis. */
export function ficheDetail(r) {
  const l = [];
  const adr = [r?.adresse, [r?.code_postal, r?.localite].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  if (r?.adresse && adr) l.push(["Adresse du chantier", adr]);
  const usages = r?.surfaces_creees && typeof r.surfaces_creees === "object" ? Object.entries(r.surfaces_creees).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${USAGES[k] ?? k.replace(/_/g, " ")} ${fr(Math.round(v))} m²`) : [];
  if (usages.length) l.push(["Surfaces créées", usages.join(" · ")]);
  if (Number(r?.superficie_terrain_m2) > 0) l.push(["Terrain", `${fr(Math.round(r.superficie_terrain_m2))} m²`]);
  if (jour(r?.date_ouverture)) l.push(["Début des travaux déclaré", jour(r.date_ouverture)]);
  if (jour(r?.date_achevement)) l.push(["Fin des travaux déclarée", jour(r.date_achevement)]);
  const forme = FORMES[Number(r?.demandeur_forme_juridique)];
  if (forme) l.push(["Forme juridique", forme]);
  if (/^[0-9]{2}\.[0-9]{2}[A-Z]$/.test(String(r?.demandeur_ape ?? ""))) l.push(["Activité du demandeur", nafLibelle(r.demandeur_ape) ? `${nafLibelle(r.demandeur_ape)} (${r.demandeur_ape})` : `code APE ${r.demandeur_ape}`]);
  return l;
}
export const sirenLien = (r) => (/^[0-9]{9}$/.test(String(r?.demandeur_siren ?? "")) ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${r.demandeur_siren}` : null);
export const METIERS = Object.freeze({ "41.20": "construction de bâtiments", "43.99": "maçonnerie et autres travaux spécialisés", "43.22": "plomberie, chauffage, climatisation", "43.21": "électricité", "43.32": "menuiserie", "43.34": "peinture et vitrerie", "43.91": "charpente et couverture", "43.12": "terrassement", "43.31": "plâtrerie", "43.33": "revêtement des sols et murs", "43.29": "isolation et autres installations", "43.39": "autres finitions", "43.11": "démolition", "43.13": "forages et sondages" });
/** Phrase chiffrée (source Sirene) : entreprises du bâtiment du département, ou null si rien de fiable. */
export function entreprisesLocales(rows, departement, metier) {
  const l = (Array.isArray(rows) ? rows : []).filter((r) => r && Number.isFinite(Number(r.nombre)) && Number(r.nombre) > 0);
  if (metier && METIERS[metier]) {
    const n = Number(l.find((r) => r.groupe === metier)?.nombre ?? 0);
    return n && departement ? `${fr(n)} entreprises en ${METIERS[metier]} déclarant au moins un salarié (département ${departement}). Source : Sirene.` : null;
  }
  const total = l.reduce((t, r) => t + Number(r.nombre), 0);
  if (!total || !departement) return null;
  const top = l.filter((r) => METIERS[r.groupe]).slice(0, 4).map((r) => `${fr(Number(r.nombre))} en ${METIERS[r.groupe]}`);
  return `${fr(total)} entreprises du bâtiment déclarant au moins un salarié (département ${departement})${top.length ? ` : ${top.join(", ")}` : ""}. Source : Sirene.`;
}
export function normalize(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && r.demandeur_nom).map((r) => ({
    nom: String(r.demandeur_nom).slice(0, 160),
    lieu: [r.localite, r.departement ? `(${r.departement})` : null].filter(Boolean).join(" "),
    type: r.famille === "logements" ? `Logements neufs${Number(r.nb_logements) ? ` : ${Number(r.nb_logements).toLocaleString("fr-FR")} logements` : ""}` : (DESTINATIONS[Number(r.destination_principale)] ?? "Bâtiment d'activité"),
    nature: natureLabel(r.nature_projet),
    surface: r.surface_m2 != null ? `${Number(r.surface_m2).toLocaleString("fr-FR")} m²${r.famille === "logements" ? " habitables" : ""}` : null,
    note: Number.isFinite(Number(r.note)) ? Math.max(0, Math.min(20, Math.round(Number(r.note)))) : null,
    noteDetail: noteDetailTexte(r.note_detail),
    detail: ficheDetail(r),
    siren: sirenLien(r),
    dep: r.departement ? String(r.departement) : null,
    adresse: r.adresse ? [r.adresse, [r.code_postal, r.localite].filter(Boolean).join(" ")].filter(Boolean).join(", ") : null,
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
  const lieu = c.adresse ? ` situé ${c.adresse}` : c.lieu ? ` à ${c.lieu}` : "";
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

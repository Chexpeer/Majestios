// « Mes veilles » : règles pures (recherche enregistrée, libellé, lien de relance). Le stockage est dans public.saved_searches (droits par membre).
export const MAX_VEILLES = 5;
const clean = (v) => String(v ?? "").trim();
const DEP = /^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$/;

/** Recherche à enregistrer à partir des paramètres de la page de résultats ; null si la catégorie est absente ou invalide. */
export function buildSavedSearch(params, labels = {}) {
  const get = (k) => (typeof params?.get === "function" ? params.get(k) : params?.[k]);
  const category = clean(get("categorie")).toLowerCase();
  if (!/^[a-z0-9-]{1,60}$/.test(category) || category === "all") return null;
  const market = ["public", "private"].includes(clean(get("marche"))) ? clean(get("marche")) : null;
  const dep = clean(get("departement")).toUpperCase();
  const department = DEP.test(dep) ? dep : null;
  const q = clean(get("q")).slice(0, 80);
  const query = q.length >= 3 ? q : null;
  const parts = [clean(labels.categorie) || category];
  if (department) parts.push(clean(labels.departement) || "dép. " + department);
  if (query) parts.push("« " + query + " »");
  return { label: parts.join(" · ").slice(0, 160), category, market, department, query };
}

/** Adresse de la page de résultats pour relancer une veille. */
export function veilleUrl(v) {
  const p = new URLSearchParams();
  p.set("categorie", v.category);
  if (v.market) p.set("marche", v.market);
  if (v.department) p.set("departement", v.department);
  if (v.query) p.set("q", v.query);
  return "resultats-recherche.html?" + p.toString();
}

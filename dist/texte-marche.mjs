// Affichage des marchés publics : répare les caractères perdus à la source (« ?uvre », « ? ») et met en forme la liste des attributaires.
export function reparerTitre(texte) {
  return String(texte ?? "").replace(/\?(?=uvre)/gi, (m, i, s) => (s.charAt(i + 1) === "U" ? "Œ" : "œ")).replace(/\s\?\s/g, " – ").trim();
}
export function attributaires(winners) {
  const noms = [...new Set(String(winners ?? "").split(" · ").map((n) => n.trim()).filter(Boolean))];
  if (!noms.length) return "attributaire non publié";
  if (noms.length === 1) return noms[0];
  return noms.slice(0, -1).join(", ") + " et " + noms.at(-1);
}

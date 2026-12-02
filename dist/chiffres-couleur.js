import { surligner } from "./chiffres-couleur.mjs";
const zones = ["#chantiers-liste", "#chantiers-meta", "#annuaire-liste", "#annuaire-meta", "#annonces-liste", "#marches-meta", "#marches-statut"].map((s) => document.querySelector(s)).filter(Boolean);
let enCours = false;
const observer = new MutationObserver(() => {
  if (enCours) return; enCours = true;
  queueMicrotask(() => { try { for (const z of zones) surligner(z); } finally { enCours = false; } });
});
for (const z of zones) { surligner(z); observer.observe(z, { childList: true, subtree: true, characterData: true }); }

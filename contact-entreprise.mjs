// Bouton « Trouver le téléphone » des fiches BODACC : réservé aux membres connectés, résultat gardé en mémoire côté serveur.
import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { sessionToken } from "./visiteur-limite.mjs";

export const MESSAGES = Object.freeze({
  AUTH: "Créez votre espace personnel (gratuit) ou connectez-vous pour trouver le téléphone.",
  DAILY_LIMIT: "Vous avez atteint votre limite de recherches pour aujourd’hui. Réessayez demain.",
  ECHEC: "La recherche n’a pas pu aboutir pour le moment. Réessayez plus tard.",
  RIEN: "Aucune coordonnée publique trouvée pour cette entreprise (rien n’est inventé)."
});

/** Lignes à afficher (texte brut) pour une réponse du serveur ; vide si rien n'a été trouvé. */
export function lignesCoordonnees(c = {}) {
  const lignes = [];
  if (c.telephone) lignes.push({ label: "Téléphone", value: c.telephone, source: c.telephone_source });
  for (const m of c.emails || []) lignes.push({ label: "E-mail", value: m, source: c.email_source });
  if (c.site_web) lignes.push({ label: "Site web", value: c.site_web, href: c.site_web });
  if (c.lien_google_maps) lignes.push({ label: "Fiche Google Maps", value: "Voir la fiche", href: c.lien_google_maps });
  return lignes;
}

export function messageErreur(code) { return MESSAGES[code] || MESSAGES.ECHEC; }

export async function demanderCoordonnees({ siren, nom, commune, code_postal }, { fetchImpl = fetch, tokenFn = sessionToken } = {}) {
  const token = await tokenFn();
  if (!token) return { ok: false, error: "AUTH" };
  try {
    const res = await fetchImpl(`${ANNONCES_SUPABASE.url}/functions/v1/find-company-contact`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: ANNONCES_SUPABASE.publishableKey, authorization: "Bearer " + token },
      body: JSON.stringify({ siren, nom, commune, code_postal })
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.ok ? data : { ok: false, error: data.error || "ECHEC" };
  } catch { return { ok: false, error: "ECHEC" }; }
}

/** Branche le bouton de chaque fiche (délégation d'événement). */
export function brancher(container) {
  container.addEventListener("click", async (event) => {
    const btn = event.target.closest?.("button[data-contact-siren]");
    if (!btn || btn.disabled) return;
    const zone = btn.parentElement.querySelector(".bodacc-contact-resultat");
    btn.disabled = true; zone.textContent = "Recherche en cours…";
    const r = await demanderCoordonnees({ siren: btn.dataset.contactSiren, nom: btn.dataset.contactNom, commune: btn.dataset.contactCommune, code_postal: btn.dataset.contactCp });
    zone.replaceChildren();
    if (!r.ok) { zone.textContent = messageErreur(r.error); btn.disabled = r.error === "AUTH" ? false : r.error === "DAILY_LIMIT"; return; }
    const lignes = lignesCoordonnees(r.coordonnees);
    if (!lignes.length) { zone.textContent = MESSAGES.RIEN; return; }
    btn.hidden = true;
    if (r.coordonnees.telephone) zone.dataset.telephone = r.coordonnees.telephone;
    if (r.coordonnees.site_web) zone.dataset.site = r.coordonnees.site_web;
    for (const l of lignes) {
      const p = document.createElement("p");
      const b = document.createElement("strong"); b.textContent = l.label + " : ";
      p.append(b);
      if (l.href && /^https?:\/\//.test(l.href)) { const a = document.createElement("a"); a.href = l.href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = l.value; p.append(a); }
      else p.append(document.createTextNode(l.value));
      if (l.source) p.append(document.createTextNode(" (" + l.source + ")"));
      zone.append(p);
    }
    const note = document.createElement("p"); note.className = "small-note";
    note.textContent = "À vérifier avant tout contact. Sources indiquées entre parenthèses.";
    zone.append(note);
  });
}

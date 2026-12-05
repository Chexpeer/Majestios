// Page « Intelligence économique » : pour un département, qui gagne les marchés publics et ce qui bouge chez les entreprises.
import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { sessionToken, rpcHeaders } from "./visiteur-limite.mjs";
import { formatAmount, formatDateFr } from "./marches-attribues.mjs";
import { JOURS, depuisJour, departementValide, lignesVisibles, bodaccStatsUrl, regrouperBodacc, lignesTitulaires } from "./intelligence-eco.mjs";

const host = document.querySelector("#intelligence-eco");
if (host) {
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const select = host.querySelector("#ie-departement");
  const sortie = host.querySelector("#ie-resultat");
  const departements = (window.MAJESTIOS_CATALOG?.searchDepartments || []).filter((d) => departementValide(d.value));
  for (const d of departements) { const o = el("option", "", d.value + " · " + d.label); o.value = d.value; select.append(o); }
  const rpc = async (name, body) => {
    const r = await fetch(ANNONCES_SUPABASE.url + "/rest/v1/rpc/" + name, { method: "POST", headers: rpcHeaders(await sessionToken()), body: JSON.stringify(body) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  };
  let courant = 0;
  const afficher = async () => {
    const code = select.value;
    sortie.replaceChildren();
    if (!departementValide(code)) { sortie.append(el("p", "ie-invite", "Choisissez un département pour voir ce qui s’y passe.")); return; }
    const mon = ++courant;
    const membre = !!(await sessionToken());
    const nom = departements.find((d) => d.value === code)?.label || "";
    sortie.append(el("p", "ie-invite", "Chargement…"));
    const depuis = depuisJour();
    const [titulaires, bodacc] = await Promise.allSettled([
      rpc("top_awarded_winners", { p_department: code, p_months: 6, p_min_contracts: 2, p_limit: 10, p_offset: 0 }),
      fetch(bodaccStatsUrl(nom, depuis), { headers: { Accept: "application/json" } }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    ]);
    if (mon !== courant) return;
    sortie.replaceChildren();

    const colA = el("section", "ie-carte"); colA.append(el("h3", "", "1. Qui gagne les marchés publics ici ?"));
    if (titulaires.status === "fulfilled") {
      const lignes = lignesTitulaires(titulaires.value, lignesVisibles(membre));
      if (!lignes.length) colA.append(el("p", "", "Aucune entreprise de ce département n’a remporté au moins 2 marchés sur les 6 derniers mois."));
      else {
        const ol = el("ol", "ie-liste");
        for (const l of lignes) ol.append(el("li", "", l.nom + (l.commune ? " (" + l.commune + ")" : "") + " : " + l.marches + " marchés remportés" + (l.median !== null ? ", d’un montant habituel de " + formatAmount(l.median) : "")));
        colA.append(ol);
        colA.append(el("p", "ie-aide", "À quoi ça sert : ce sont les concurrents à connaître dans votre département, ou des entreprises avec lesquelles vous associer ou sous-traiter."));
      }
      colA.append(el("p", "ie-source", "Source : marchés publics attribués, 6 derniers mois, entreprises titulaires d’au moins 2 marchés."));
    } else colA.append(el("p", "", "Les marchés attribués sont momentanément inaccessibles."));

    const colB = el("section", "ie-carte"); colB.append(el("h3", "", "2. Quelles entreprises bougent ici ?"), el("p", "ie-aide", "Nombre d’annonces légales publiées ces " + JOURS + " derniers jours :"));
    if (bodacc.status === "fulfilled") {
      const ul = el("ul", "ie-liste");
      for (const f of regrouperBodacc(bodacc.value)) { const li = el("li", ""); li.append(el("strong", "", f.libelle + " : " + f.total), document.createTextNode(" — " + f.aide)); ul.append(li); }
      colB.append(ul, el("p", "ie-source", "Source : BODACC / DILA, annonces publiées depuis le " + formatDateFr(depuis) + " (" + JOURS + " jours)."));
    } else colB.append(el("p", "", "Le BODACC est momentanément inaccessible."));

    const grille = el("div", "ie-grille"); grille.append(colA, colB); sortie.append(grille);
    const fin = el("p", "ie-fin");
    if (membre) { fin.append(document.createTextNode("Détail complet : ")); const a = el("a", "", "marchés attribués"); a.href = "marches-attribues.html"; const b = el("a", "", "veille des entreprises"); b.href = "bodacc-veille-entreprises.html"; const c = el("a", "", "mon CRM"); c.href = "suivi-commercial.html"; fin.append(a, document.createTextNode(" · "), b, document.createTextNode(" · "), c); }
    else { fin.append(document.createTextNode("Aperçu limité à " + lignesVisibles(false) + " lignes. Avec votre espace personnel gratuit : jusqu’à " + lignesVisibles(true) + " lignes, votre CRM et vos veilles. ")); const a = el("a", "", "Créer mon espace personnel →"); a.href = "espace-membre.html#creation"; fin.append(a); }
    sortie.append(fin);
  };
  select.addEventListener("change", afficher);
  afficher();
}

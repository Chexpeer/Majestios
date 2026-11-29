// « Mes appels d'offres suivis » : visible seulement pour un membre connecté. Statut du dossier et pièces prêtes, enregistrés pour ce membre.
import { piecesAPreparer, STATUTS_SUIVI, dossierCandidature, depuisFiche } from "./chances-ao-core.mjs";
import { sessionMembre, listerSuivis, majSuivi, supprimerSuivi, lireFiche } from "./suivi-ao.mjs";

const root = document.querySelector("#suivi-ao");
if (root) {
  const out = root.querySelector("[data-suivi-out]"), status = root.querySelector("[data-suivi-status]");
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const say = (msg) => { status.textContent = msg; status.hidden = !msg; };
  const dateFr = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); };
  const ICONE = { ok: "✔", manquant: "✖", "vérifier": "?" };

  const carte = (s) => {
    const li = el("li", "ao-carte"), pieces = { ...(s.pieces || {}) };
    li.append(el("span", "ao-objet", s.title), el("p", "ao-meta", `${s.buyer || "Acheteur non renseigné"} · département ${s.department || "?"} · réponse avant le ${s.deadline ? dateFr(s.deadline) : "—"}`));
    const v = s.verdict || {};
    if (v.texte) li.append(el("p", `ao-verdict ao-verdict-${v.niveau || "verifier"}`, v.texte + " (au moment où vous l'avez suivi)"));
    const sel = el("select"); sel.setAttribute("aria-label", "Avancement du dossier");
    for (const [k, t] of Object.entries(STATUTS_SUIVI)) { const o = el("option", "", t); o.value = k; if (k === s.status) o.selected = true; sel.append(o); }
    sel.addEventListener("change", async () => { try { await majSuivi(s.id, { status: sel.value }); } catch { say("Le changement n'a pas pu être enregistré."); } });
    const lab = el("label", "ao-statut"); lab.append(el("span", "", "Avancement : "), sel); li.append(lab);
    if (Array.isArray(v.lignes) && v.lignes.length) {
      const d = el("details", "ao-detail"); d.append(el("summary", "", "Exigences de l'avis"));
      const u = el("ul", "ao-exig");
      for (const l of v.lignes) { const i = el("li", "ao-ligne"); i.append(el("strong", "", `${ICONE[l.statut] || "?"} ${l.label}`), el("small", "", l.detail)); u.append(i); }
      d.append(u); li.append(d);
    }
    const dp = el("details", "ao-detail"); dp.open = true; dp.append(el("summary", "", "Pièces du dossier"));
    const ul = el("ul", "ao-pieces");
    for (const p of piecesAPreparer({ type_marche: v.type_marche })) {
      const item = el("li"), l = el("label"), cb = el("input"); cb.type = "checkbox"; cb.checked = Boolean(pieces[p.id]);
      cb.addEventListener("change", async () => { pieces[p.id] = cb.checked; try { await majSuivi(s.id, { pieces }); } catch { cb.checked = !cb.checked; pieces[p.id] = cb.checked; say("La case n'a pas pu être enregistrée."); } });
      l.append(cb, el("span", "", p.label)); item.append(l, el("small", "", p.aide)); ul.append(item);
    }
    dp.append(ul); li.append(dp);
    const actions = el("p", "ao-actions");
    if (/^https:\/\//.test(s.official_url || "")) { const a = el("a", "ao-lien", "Voir l'avis officiel"); a.href = s.official_url; a.target = "_blank"; a.rel = "noopener noreferrer"; actions.append(a); }
    const dos = el("button", "ao-lien", "Préparer mon dossier"); dos.type = "button";
    dos.addEventListener("click", async () => {
      let profil = null; try { profil = depuisFiche(await lireFiche()); } catch { /* sans fiche : la trame signale ce qui manque */ }
      const texte = dossierCandidature({ ...s, pieces }, profil);
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([texte], { type: "text/plain;charset=utf-8" })); a.download = "dossier-candidature.txt"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      say(profil ? "Trame téléchargée, préremplie avec votre fiche entreprise." : "Trame téléchargée. Sans fiche entreprise, les informations sont à compléter.");
    });
    actions.append(dos);
    const del = el("button", "ao-retirer", "Ne plus suivre"); del.type = "button";
    del.addEventListener("click", async () => { del.disabled = true; try { await supprimerSuivi(s.id); li.remove(); if (!out.querySelector("li")) say("Vous ne suivez aucun appel d'offres pour le moment."); } catch { del.disabled = false; say("Le retrait n'a pas pu être enregistré."); } });
    actions.append(del); li.append(actions);
    return li;
  };

  const charger = async () => {
    if (!(await sessionMembre())) { root.hidden = true; return; }
    root.hidden = false; say("Chargement…");
    try {
      const liste = await listerSuivis();
      out.replaceChildren(); const ul = el("ul", "ao-liste"); liste.forEach((s) => ul.append(carte(s))); out.append(ul);
      say(liste.length ? "" : "Vous ne suivez aucun appel d'offres pour le moment. Utilisez « Suivre cet appel d'offres » dans les résultats ci-dessus.");
    } catch { say("Votre suivi n'a pas pu être chargé pour le moment."); }
  };
  document.addEventListener("mj-suivi-change", charger);
  charger();
}

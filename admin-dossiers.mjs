// Poste de commandement : dossiers reçus des clients (pièces jointes, décision). Réservé à l'administrateur interne (contrôlé côté base).
import { STATUTS_DOSSIER, libelleType, statutValidite, tailleLisible } from "./documents-core.mjs";
import { adminListerDossiers, adminPieces, adminDecider, lienDocument } from "./documents-dossier.mjs";

const root = document.querySelector("#cx-dossiers"), workspace = document.querySelector("#workspace");
if (root && workspace) {
  const out = root.querySelector("[data-dossiers-out]"), status = root.querySelector("[data-dossiers-status]");
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const say = (m) => { status.textContent = m; status.hidden = !m; };
  const dateFr = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); };
  const VALID = { perime: "périmée", bientot: "expire bientôt", valide: "valide", inconnue: "validité non indiquée" };

  const carte = (t) => {
    const box = el("article", "cx-note-detail");
    box.append(el("h3", "", t.title), el("p", "cx-meta", `${t.company_name || "Entreprise non renseignée"} · ${t.client_email || "—"} · ${STATUTS_DOSSIER[t.status] || t.status}${t.submitted_at ? ` · reçu le ${dateFr(t.submitted_at)}` : ""}`));
    if (t.message) box.append(el("p", "", `Message du client : ${t.message}`));
    const pieces = el("ul", "cx-alerte-liste"); box.append(pieces);
    adminPieces(t.document_ids).then((docs) => {
      for (const d of docs) {
        const li = el("li", "", `${libelleType(d.kind)}${d.label ? ` · ${d.label}` : ""} — ${d.file_name} (${tailleLisible(d.size_bytes)}) · ${VALID[statutValidite(d.valid_until)]} `);
        const b = el("button", "cx-secondary", "Ouvrir"); b.type = "button";
        b.addEventListener("click", async () => { b.disabled = true; try { const a = document.createElement("a"); a.href = await lienDocument(d.file_path); a.target = "_blank"; a.rel = "noopener noreferrer"; document.body.append(a); a.click(); a.remove(); } catch { say("La pièce n'a pas pu être ouverte."); } b.disabled = false; });
        li.append(b); pieces.append(li);
      }
      if (!docs.length) pieces.append(el("li", "", "Aucune pièce jointe."));
    }).catch(() => pieces.append(el("li", "", "Les pièces n'ont pas pu être chargées.")));
    const note = el("textarea"); note.rows = 2; note.maxLength = 2000; note.value = t.admin_note || ""; note.placeholder = "Message pour le client (ex. pièce manquante à ajouter)"; note.setAttribute("aria-label", "Message pour le client");
    box.append(note);
    const actions = el("div", "cx-actions");
    for (const [statut, texte] of [["complet", "Dossier complet"], ["a_completer", "À compléter"], ["clos", "Clôturer"]]) {
      const b = el("button", statut === "complet" ? "cx-primary" : "cx-secondary", texte); b.type = "button";
      b.addEventListener("click", async () => {
        if (statut === "a_completer" && !note.value.trim()) { say("Indiquez au client ce qu'il doit compléter."); return; }
        b.disabled = true;
        try { await adminDecider(t.id, statut, note.value); say("Décision enregistrée : le client la voit dans son espace."); await charger(); }
        catch { b.disabled = false; say("La décision n'a pas pu être enregistrée."); }
      });
      actions.append(b);
    }
    box.append(actions);
    return box;
  };
  async function charger() {
    try {
      const liste = await adminListerDossiers();
      out.replaceChildren(...liste.map(carte));
      if (!liste.length) say("Aucun dossier reçu pour le moment.");
      else if (status.textContent.startsWith("Aucun")) say("");
    } catch { say("Les dossiers n'ont pas pu être chargés."); }
  }
  let lance = false;
  const demarrer = () => { if (!workspace.hidden && !lance) { lance = true; root.hidden = false; charger(); } };
  new MutationObserver(demarrer).observe(workspace, { attributes: true, attributeFilter: ["hidden"] });
  demarrer();
}

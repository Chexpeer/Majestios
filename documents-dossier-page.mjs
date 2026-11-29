// Espace client : « Mes documents » (coffre privé) et « Mes dossiers à soumettre ». Visible seulement pour un membre connecté.
import { TYPES_PIECES, STATUTS_DOSSIER, libelleType, validerFichier, statutValidite, piecesManquantes, piecesPerimees, tailleLisible } from "./documents-core.mjs";
import { sessionMembre, listerDocuments, deposerDocument, supprimerDocument, majDocument, lienDocument, listerDossiers, creerDossier, majDossier, soumettreDossier, supprimerDossier } from "./documents-dossier.mjs";

const docsRoot = document.querySelector("#mes-documents"), dosRoot = document.querySelector("#mes-dossiers");
if (docsRoot && dosRoot) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const dateFr = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); };
  const sd = docsRoot.querySelector("[data-docs-status]"), so = docsRoot.querySelector("[data-docs-out]"), form = docsRoot.querySelector("form");
  const dd = dosRoot.querySelector("[data-dos-status]"), dout = dosRoot.querySelector("[data-dos-out]"), dform = dosRoot.querySelector("form");
  const say = (n, msg) => { n.textContent = msg; n.hidden = !msg; };
  const BADGE = { perime: ["Périmée", "ao-verdict-manque"], bientot: ["Expire bientôt", "ao-verdict-verifier"], valide: ["Valide", "ao-verdict-ok"], inconnue: ["Validité non indiquée", "ao-verdict-verifier"] };
  let userId = null, docs = [], dossiers = [];

  const sel = form.elements.kind;
  for (const t of TYPES_PIECES) { const o = el("option", "", t.label); o.value = t.cle; sel.append(o); }
  const aide = docsRoot.querySelector("[data-docs-aide]");
  const majAide = () => { aide.textContent = TYPES_PIECES.find((t) => t.cle === sel.value)?.aide || ""; };
  sel.addEventListener("change", majAide); majAide();

  const ouvrir = async (d, btn) => {
    btn.disabled = true;
    try { const url = await lienDocument(d.file_path); const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; document.body.append(a); a.click(); a.remove(); }
    catch { say(sd, "Le document n'a pas pu être ouvert."); }
    btn.disabled = false;
  };

  const rendreDocs = () => {
    so.replaceChildren();
    if (!docs.length) { say(sd, "Aucun document pour le moment. Déposez votre Kbis, vos attestations et vos assurances."); return; }
    say(sd, "");
    const ul = el("ul", "ao-liste");
    for (const d of docs) {
      const li = el("li", "ao-carte"), v = BADGE[statutValidite(d.valid_until)];
      li.append(el("span", "ao-objet", libelleType(d.kind) + (d.label ? ` · ${d.label}` : "")));
      li.append(el("p", "ao-meta", `${d.file_name} · ${tailleLisible(d.size_bytes)} · déposé le ${dateFr(d.created_at)}${d.valid_until ? ` · valable jusqu'au ${dateFr(d.valid_until)}` : ""}`));
      li.append(el("p", `ao-verdict ${v[1]}`, v[0]));
      const actions = el("p", "ao-actions");
      const o = el("button", "ao-lien", "Ouvrir"); o.type = "button"; o.addEventListener("click", () => ouvrir(d, o));
      const del = el("button", "ao-retirer", "Supprimer"); del.type = "button";
      del.addEventListener("click", async () => {
        del.disabled = true;
        try { await supprimerDocument(d); docs = docs.filter((x) => x.id !== d.id); rendreDocs(); rendreDossiers(); }
        catch (e) { del.disabled = false; say(sd, e.message === "soumis" ? "Ce document fait partie d'un dossier déjà envoyé : il ne peut pas être supprimé." : "La suppression n'a pas pu être enregistrée."); }
      });
      actions.append(o, del); li.append(actions); ul.append(li);
    }
    so.append(ul);
  };

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = form.elements.fichier.files[0], err = validerFichier(f);
    if (err) { say(sd, err); return; }
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true; say(sd, "Dépôt en cours…");
    try {
      const d = await deposerDocument(f, { kind: sel.value, label: form.elements.label.value.trim().slice(0, 120), valid_until: form.elements.valid_until.value }, userId);
      docs = [d, ...docs]; form.reset(); majAide(); rendreDocs(); rendreDossiers(); say(sd, "Document déposé.");
    } catch (e) { say(sd, e.message === "limite" ? "Vous avez atteint la limite de 40 documents." : "Le document n'a pas pu être déposé."); }
    btn.disabled = false;
  });

  const carteDossier = (t) => {
    const li = el("li", "ao-carte"), ouvert = t.status === "brouillon" || t.status === "a_completer";
    li.append(el("span", "ao-objet", t.title), el("p", "ao-meta", `${STATUTS_DOSSIER[t.status] || t.status}${t.submitted_at ? ` · envoyé le ${dateFr(t.submitted_at)}` : ""}`));
    if (t.admin_note) li.append(el("p", `ao-verdict ${t.status === "a_completer" ? "ao-verdict-verifier" : "ao-verdict-ok"}`, `Message de MajestiOS : ${t.admin_note}`));
    const choisis = new Set(t.document_ids || []), joints = docs.filter((d) => choisis.has(d.id));
    if (ouvert) {
      if (!docs.length) li.append(el("p", "ao-meta", "Déposez d'abord des documents dans « Mes documents » ci-dessus, puis joignez-les ici."));
      const ul = el("ul", "ao-pieces");
      for (const d of docs) {
        const item = el("li"), l = el("label"), cb = el("input"); cb.type = "checkbox"; cb.checked = choisis.has(d.id);
        cb.addEventListener("change", async () => {
          cb.checked ? choisis.add(d.id) : choisis.delete(d.id);
          try { await majDossier(t.id, { document_ids: [...choisis] }); t.document_ids = [...choisis]; rendreDossiers(); }
          catch { cb.checked ? choisis.delete(d.id) : choisis.add(d.id); cb.checked = !cb.checked; say(dd, "Le changement n'a pas pu être enregistré."); }
        });
        l.append(cb, el("span", "", `${libelleType(d.kind)}${d.label ? ` · ${d.label}` : ""} — ${d.file_name}`)); item.append(l); ul.append(item);
      }
      li.append(ul);
    } else if (joints.length) li.append(el("p", "ao-meta", `${joints.length} pièce(s) jointe(s) : ${joints.map((d) => libelleType(d.kind)).join(", ")}.`));
    if (ouvert) {
      const manque = piecesManquantes(joints), perimees = piecesPerimees(joints);
      if (manque.length) li.append(el("p", "ao-verdict ao-verdict-verifier", `Pièces habituellement demandées et pas encore jointes : ${manque.map(libelleType).join(", ")}.`));
      if (perimees.length) li.append(el("p", "ao-verdict ao-verdict-manque", `Pièce(s) périmée(s) jointe(s) : ${perimees.map((d) => libelleType(d.kind)).join(", ")}.`));
      const msg = el("textarea"); msg.rows = 2; msg.maxLength = 2000; msg.value = t.message || ""; msg.placeholder = "Un mot pour MajestiOS (facultatif) : ce que vous attendez, une date limite…"; msg.setAttribute("aria-label", "Message pour MajestiOS");
      msg.addEventListener("change", async () => { try { await majDossier(t.id, { message: msg.value.trim() || null }); t.message = msg.value.trim() || null; } catch { say(dd, "Le message n'a pas pu être enregistré."); } });
      li.append(msg);
    } else if (t.message) li.append(el("p", "ao-meta", `Votre message : ${t.message}`));
    const actions = el("p", "ao-actions");
    if (ouvert) {
      const go = el("button", "ao-lien", t.status === "a_completer" ? "Renvoyer à MajestiOS" : "Soumettre à MajestiOS"); go.type = "button"; go.disabled = !choisis.size;
      go.addEventListener("click", async () => {
        go.disabled = true;
        try { await majDossier(t.id, { message: t.message ?? null }); await soumettreDossier(t.id); dossiers = await listerDossiers(); rendreDossiers(); say(dd, "Dossier envoyé à MajestiOS. Vous serez informé ici de la suite."); }
        catch { go.disabled = false; say(dd, "Le dossier n'a pas pu être envoyé."); }
      });
      actions.append(go);
    }
    if (t.status === "brouillon") {
      const del = el("button", "ao-retirer", "Supprimer ce dossier"); del.type = "button";
      del.addEventListener("click", async () => { del.disabled = true; try { await supprimerDossier(t.id); dossiers = dossiers.filter((x) => x.id !== t.id); rendreDossiers(); } catch { del.disabled = false; say(dd, "La suppression n'a pas pu être enregistrée."); } });
      actions.append(del);
    }
    li.append(actions);
    return li;
  };
  function rendreDossiers() {
    dout.replaceChildren();
    if (!dossiers.length) { say(dd, "Aucun dossier pour le moment. Donnez un nom à votre dossier ci-dessus pour le constituer."); return; }
    const msg = dd.hidden ? "" : dd.textContent; say(dd, /envoy|enregistr|supprim/.test(msg) ? msg : "");
    const ul = el("ul", "ao-liste"); dossiers.forEach((t) => ul.append(carteDossier(t))); dout.append(ul);
  }
  dform.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const title = dform.elements.title.value.trim().slice(0, 300);
    if (!title) { say(dd, "Donnez un nom à votre dossier."); return; }
    try { const t = await creerDossier({ title }); dossiers = [t, ...dossiers]; dform.reset(); rendreDossiers(); }
    catch { say(dd, "Le dossier n'a pas pu être créé."); }
  });

  (async () => {
    const s = await sessionMembre();
    if (!s) { docsRoot.hidden = true; dosRoot.hidden = true; return; }
    userId = s.user?.id; docsRoot.hidden = false; dosRoot.hidden = false; say(sd, "Chargement…");
    try { [docs, dossiers] = await Promise.all([listerDocuments(), listerDossiers()]); rendreDocs(); rendreDossiers(); }
    catch { say(sd, "Vos documents n'ont pas pu être chargés pour le moment."); }
  })();
}

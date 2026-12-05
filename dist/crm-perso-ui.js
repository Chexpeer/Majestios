// Page « CRM » du client : aperçu pour les visiteurs, liste complète pour les titulaires d'un espace.
import { sharedClient, sessionToken } from "./visiteur-limite.mjs";
import { STATUTS, statutLibelle, groupeRelance, trierEntreprises, messageErreurCrm } from "./crm-perso.mjs";

const host = document.querySelector("#crm-perso");
if (host) {
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const GROUPES = { retard: "En retard", aujourdhui: "Aujourd’hui", avenir: "À venir", sans: "Sans date de relance" };
  const apercu = () => {
    host.replaceChildren(
      el("h2", "", "Ce que débloque votre CRM"),
      el("p", "", "Les rubriques de MajestiOS montrent un échantillon des résultats. Avec votre espace personnel gratuit, vous accédez à plus de fonctions :"),
      (() => { const ul = el("ul", "crm-liste-fonctions"); for (const t of ["Résultats plus complets sur chaque rubrique", "« Trouver le téléphone » sur les fiches d’entreprises", "Vos veilles enregistrées, relancées en un clic", "Votre CRM : entreprises suivies, statut, date de relance et notes"]) ul.append(el("li", "", t)); return ul; })(),
      (() => { const a = el("a", "button-primary", "Créer mon espace personnel (gratuit)"); a.href = "espace-membre.html#creation"; return a; })()
    );
  };
  const carte = (client, row, rafraichir) => {
    const c = el("article", "crm-carte crm-" + groupeRelance(row.relance_le));
    const tete = el("div", "crm-tete");
    tete.append(el("h3", "", row.nom), el("span", "crm-sous", [row.commune, "SIREN " + row.siren].filter(Boolean).join(" · ")));
    const lignes = el("p", "crm-contact");
    if (row.telephone) lignes.append(document.createTextNode("Téléphone : " + row.telephone + " "));
    if (row.site_web) { const a = el("a", "", "Site web ↗"); a.href = row.site_web; a.target = "_blank"; a.rel = "noopener noreferrer"; lignes.append(a); }
    const form = el("div", "crm-champs");
    const sel = el("select"); sel.setAttribute("aria-label", "Statut de " + row.nom);
    for (const [k, l] of STATUTS) { const o = el("option", "", l); o.value = k; if (k === row.statut) o.selected = true; sel.append(o); }
    const date = el("input"); date.type = "date"; date.value = row.relance_le || ""; date.setAttribute("aria-label", "Date de relance de " + row.nom);
    const note = el("textarea"); note.rows = 2; note.maxLength = 2000; note.placeholder = "Note (échange, enseignement…)"; note.value = row.note || ""; note.setAttribute("aria-label", "Note sur " + row.nom);
    const etat = el("span", "crm-etat", ""); etat.setAttribute("role", "status");
    const sauver = async () => {
      etat.textContent = "Enregistrement…";
      const { error } = await client.from("client_crm_companies").update({ statut: sel.value, relance_le: date.value || null, note: note.value.trim() || null }).eq("id", row.id);
      etat.textContent = error ? messageErreurCrm(error) : "Enregistré";
      if (!error && (sel.value !== row.statut || (date.value || null) !== (row.relance_le || null))) { row.statut = sel.value; row.relance_le = date.value || null; rafraichir(); }
    };
    sel.addEventListener("change", sauver); date.addEventListener("change", sauver); note.addEventListener("blur", () => { if ((note.value.trim() || null) !== (row.note || null)) { row.note = note.value.trim() || null; sauver(); } });
    const sup = el("button", "button-secondary button-compact", "Retirer de mon CRM"); sup.type = "button";
    sup.addEventListener("click", async () => { sup.disabled = true; const { error } = await client.from("client_crm_companies").delete().eq("id", row.id); if (error) { etat.textContent = messageErreurCrm(error); sup.disabled = false; } else { c.remove(); rafraichir(row); } });
    form.append(sel, date, note, sup, etat);
    c.append(tete, lignes, form);
    return c;
  };
  const rendre = async () => {
    const token = await sessionToken();
    if (!token) { apercu(); return; }
    const client = await sharedClient();
    if (!client) { apercu(); return; }
    const { data, error } = await client.from("client_crm_companies").select("id,siren,nom,commune,telephone,site_web,statut,relance_le,note");
    host.replaceChildren(el("h2", "", "Mon CRM"));
    if (error) { host.append(el("p", "", "Votre CRM est momentanément indisponible.")); return; }
    let rows = data || [];
    if (!rows.length) {
      const p = el("p", "", "Votre CRM est vide. Depuis une fiche d’entreprise, cliquez sur « Ajouter à mon CRM » pour la suivre ici. ");
      const a = el("a", "", "Ouvrir la veille des entreprises →"); a.href = "bodacc-veille-entreprises.html"; p.append(a); host.append(p); return;
    }
    const compteurs = el("p", "crm-compteurs");
    const liste = el("div", "crm-groupes");
    const dessiner = () => {
      liste.replaceChildren();
      const tri = trierEntreprises(rows);
      const nb = { retard: 0, aujourdhui: 0, avenir: 0, sans: 0 };
      for (const r of tri) nb[groupeRelance(r.relance_le)]++;
      compteurs.textContent = rows.length + " entreprise(s) · " + ["retard", "aujourdhui", "avenir"].map((g) => nb[g] + " " + GROUPES[g].toLowerCase()).join(" · ");
      for (const g of ["retard", "aujourdhui", "avenir", "sans"]) {
        const du = tri.filter((r) => groupeRelance(r.relance_le) === g); if (!du.length) continue;
        const sec = el("section", "crm-groupe"); sec.append(el("h3", "crm-groupe-titre", GROUPES[g] + " (" + du.length + ")"));
        for (const r of du) sec.append(carte(client, r, (supprime) => { if (supprime) rows = rows.filter((x) => x !== supprime); dessiner(); }));
        liste.append(sec);
      }
    };
    host.append(compteurs, liste); dessiner();
  };
  rendre();
}

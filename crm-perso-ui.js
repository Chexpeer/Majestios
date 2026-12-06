// Page « CRM » du client : aperçu pour les visiteurs, liste complète pour les titulaires d'un espace.
import { sharedClient, sessionToken } from "./visiteur-limite.mjs";
import { demanderCoordonnees, messageErreur } from "./contact-entreprise.mjs";
import { STATUTS, statutLibelle, groupeRelance, trierEntreprises, messageErreurCrm, buildEntry, ancienneteFiche, reporterRelance, relancesATraiter, filtrerEntreprises, compterParStatut, exporterCsv, MAX_ENTREPRISES_CRM } from "./crm-perso.mjs";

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
    const trouve = el("p", "crm-trouve"); trouve.setAttribute("role", "status");
    const cherche = el("button", "button-secondary button-compact crm-cherche", "Trouver le téléphone"); cherche.type = "button"; cherche.hidden = !!row.telephone;
    cherche.addEventListener("click", async () => {
      cherche.disabled = true; trouve.textContent = "Recherche en cours…";
      const r = await demanderCoordonnees({ siren: row.siren, nom: row.nom, commune: row.commune || "" });
      if (!r.ok) { trouve.textContent = messageErreur(r.error); cherche.disabled = r.error === "DAILY_LIMIT"; return; }
      const tel = String(r.coordonnees?.telephone || "").replace(/\s+/g, " ").trim().slice(0, 30);
      const site = !row.site_web && /^https?:\/\//.test(String(r.coordonnees?.site_web || "")) ? String(r.coordonnees.site_web).slice(0, 300) : null;
      if (!tel && !site) { trouve.textContent = "Aucune coordonnée publique trouvée pour cette entreprise (rien n’est inventé)."; return; }
      const maj = {}; if (tel) maj.telephone = tel; if (site) maj.site_web = site;
      const { error } = await client.from("client_crm_companies").update(maj).eq("id", row.id);
      if (error) { trouve.textContent = messageErreurCrm(error); cherche.disabled = false; return; }
      Object.assign(row, maj); row.updated_at = new Date().toISOString(); majAge();
      cherche.hidden = true; trouve.textContent = "Enregistré dans votre CRM : " + [tel && "téléphone " + tel, site && "site web"].filter(Boolean).join(", ") + ". À vérifier avant tout contact.";
      if (tel) lignes.prepend(document.createTextNode("Téléphone : " + tel + " "));
    });
    const form = el("div", "crm-champs");
    const sel = el("select"); sel.setAttribute("aria-label", "Statut de " + row.nom);
    for (const [k, l] of STATUTS) { const o = el("option", "", l); o.value = k; if (k === row.statut) o.selected = true; sel.append(o); }
    const date = el("input"); date.type = "date"; date.value = row.relance_le || ""; date.setAttribute("aria-label", "Date de relance de " + row.nom);
    const note = el("textarea"); note.rows = 2; note.maxLength = 2000; note.placeholder = "Note (échange, enseignement…)"; note.value = row.note || ""; note.setAttribute("aria-label", "Note sur " + row.nom);
    const etat = el("span", "crm-etat", ""); etat.setAttribute("role", "status");
    const age = el("p", "crm-age");
    const majAge = () => { const a = ancienneteFiche(row); age.textContent = a.texte + (a.ancienne ? " — sans nouvelles depuis plus de 30 jours : pensez à relancer." : ""); age.classList.toggle("crm-age-ancienne", a.ancienne); age.hidden = !a.texte; };
    majAge();
    const sauver = async () => {
      etat.textContent = "Enregistrement…";
      const { error } = await client.from("client_crm_companies").update({ statut: sel.value, relance_le: date.value || null, note: note.value.trim() || null }).eq("id", row.id);
      etat.textContent = error ? messageErreurCrm(error) : "Enregistré";
      if (!error) { row.updated_at = new Date().toISOString(); majAge(); }
      if (!error && (sel.value !== row.statut || (date.value || null) !== (row.relance_le || null))) { row.statut = sel.value; row.relance_le = date.value || null; rafraichir(); }
    };
    sel.addEventListener("change", sauver); date.addEventListener("change", sauver); note.addEventListener("blur", () => { if ((note.value.trim() || null) !== (row.note || null)) { row.note = note.value.trim() || null; sauver(); } });
    const sup = el("button", "button-secondary button-compact", "Retirer de mon CRM"); sup.type = "button";
    sup.addEventListener("click", async () => { sup.disabled = true; const { error } = await client.from("client_crm_companies").delete().eq("id", row.id); if (error) { etat.textContent = messageErreurCrm(error); sup.disabled = false; } else { c.remove(); rafraichir(row); } });
    const report = el("button", "button-secondary button-compact crm-report", "Reporter de 7 jours"); report.type = "button";
    report.addEventListener("click", () => { date.value = reporterRelance(7); sauver(); });
    form.append(sel, date, note, report, sup, etat);
    c.append(tete, lignes, cherche, trouve, age, form);
    return c;
  };
  const rendre = async () => {
    const token = await sessionToken();
    if (!token) { apercu(); return; }
    const client = await sharedClient();
    if (!client) { apercu(); return; }
    const { data, error } = await client.from("client_crm_companies").select("id,siren,nom,commune,telephone,site_web,statut,relance_le,note,updated_at");
    host.replaceChildren(el("h2", "", "Mon CRM"));
    if (error) { host.append(el("p", "", "Votre CRM est momentanément indisponible.")); return; }
    let rows = data || [];
    const vide = el("p", "crm-vide", "Votre CRM est vide. Ajoutez une entreprise ci-dessous, ou depuis une fiche d’entreprise avec « Ajouter à mon CRM ». ");
    { const a = el("a", "", "Ouvrir la veille des entreprises →"); a.href = "bodacc-veille-entreprises.html"; vide.append(a); }
    const alerte = el("p", "crm-alerte"); alerte.setAttribute("role", "status");
    const compteurs = el("p", "crm-compteurs");
    const liste = el("div", "crm-groupes");
    const barre = el("div", "crm-barre");
    const recherche = el("input"); recherche.type = "search"; recherche.placeholder = "Rechercher (nom, ville, SIREN, note)"; recherche.setAttribute("aria-label", "Rechercher dans mon CRM");
    const filtre = el("select"); filtre.setAttribute("aria-label", "Filtrer par statut");
    const exporter = el("button", "button-secondary button-compact", "Exporter vers Excel"); exporter.type = "button";
    barre.append(recherche, filtre, exporter);
    const dessiner = () => {
      liste.replaceChildren();
      const aTraiter = relancesATraiter(rows).length;
      alerte.hidden = aTraiter === 0;
      alerte.textContent = aTraiter ? (aTraiter === 1 ? "1 relance à faire aujourd’hui ou en retard." : aTraiter + " relances à faire aujourd’hui ou en retard.") + " Contactez l’entreprise, puis reportez la date ou changez le statut." : "";
      vide.hidden = rows.length > 0; barre.hidden = rows.length === 0; compteurs.hidden = rows.length === 0;
      const courant = filtre.value || "tous";
      const nbStatut = compterParStatut(rows);
      filtre.replaceChildren();
      for (const [k, l] of [["tous", "Tous les statuts (" + rows.length + ")"], ...STATUTS.map(([k, l]) => [k, l + " (" + nbStatut[k] + ")"])]) { const o = el("option", "", l); o.value = k; if (k === courant) o.selected = true; filtre.append(o); }
      const visibles = filtrerEntreprises(rows, { statut: filtre.value, texte: recherche.value });
      const tri = trierEntreprises(visibles);
      const nb = { retard: 0, aujourdhui: 0, avenir: 0, sans: 0 };
      for (const r of tri) nb[groupeRelance(r.relance_le)]++;
      compteurs.textContent = visibles.length + " entreprise(s) affichée(s) sur " + rows.length + " · " + ["retard", "aujourdhui", "avenir"].map((g) => nb[g] + " " + GROUPES[g].toLowerCase()).join(" · ");
      for (const g of ["retard", "aujourdhui", "avenir", "sans"]) {
        const du = tri.filter((r) => groupeRelance(r.relance_le) === g); if (!du.length) continue;
        const sec = el("section", "crm-groupe"); sec.append(el("h3", "crm-groupe-titre", GROUPES[g] + " (" + du.length + ")"));
        for (const r of du) sec.append(carte(client, r, (supprime) => { if (supprime) rows = rows.filter((x) => x !== supprime); dessiner(); }));
        liste.append(sec);
      }
    };
    recherche.addEventListener("input", dessiner); filtre.addEventListener("change", dessiner);
    exporter.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([exporterCsv(trierEntreprises(rows))], { type: "text/csv;charset=utf-8" }));
      const a = el("a"); a.href = url; a.download = "mon-crm-majestios.csv"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    // Ajout à la main : seulement ce que le membre saisit (nom, SIREN à 9 chiffres, ville), rien n'est deviné.
    const ajout = el("details", "crm-ajout-main"); ajout.append(el("summary", "", "Ajouter une entreprise à la main"));
    const nomIn = el("input"); nomIn.placeholder = "Nom de l’entreprise"; nomIn.maxLength = 160; nomIn.setAttribute("aria-label", "Nom de l’entreprise");
    const sirenIn = el("input"); sirenIn.placeholder = "SIREN (9 chiffres)"; sirenIn.inputMode = "numeric"; sirenIn.maxLength = 11; sirenIn.setAttribute("aria-label", "SIREN");
    const communeIn = el("input"); communeIn.placeholder = "Ville (facultatif)"; communeIn.maxLength = 80; communeIn.setAttribute("aria-label", "Ville");
    const ok = el("button", "button-primary", "Ajouter"); ok.type = "button";
    const retour = el("span", "crm-etat", ""); retour.setAttribute("role", "status");
    ok.addEventListener("click", async () => {
      const entry = buildEntry({ siren: sirenIn.value, nom: nomIn.value, commune: communeIn.value });
      if (!entry) { retour.textContent = "Indiquez le nom et un SIREN de 9 chiffres (il figure sur les documents de l’entreprise)."; return; }
      if (rows.length >= MAX_ENTREPRISES_CRM) { retour.textContent = messageErreurCrm({ message: "client_crm_limit_reached" }); return; }
      ok.disabled = true; retour.textContent = "Ajout en cours…";
      const { data: ligne, error } = await client.from("client_crm_companies").insert(entry).select("id,siren,nom,commune,telephone,site_web,statut,relance_le,note,updated_at").single();
      ok.disabled = false;
      if (error) { retour.textContent = messageErreurCrm(error); return; }
      rows = [...rows, ligne]; nomIn.value = sirenIn.value = communeIn.value = ""; retour.textContent = "Ajoutée à votre CRM."; dessiner();
    });
    const champs = el("div", "crm-champs"); champs.append(nomIn, sirenIn, communeIn, ok, retour); ajout.append(champs);
    host.append(alerte, ajout, vide, barre, compteurs, liste); dessiner();
  };
  rendre();
}

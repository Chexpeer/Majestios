// Page « CRM » du client : aperçu pour les visiteurs, liste complète pour les titulaires d'un espace.
import { sharedClient, sessionToken } from "./visiteur-limite.mjs";
import { demanderCoordonnees, messageErreur } from "./contact-entreprise.mjs";
import { preparerImport, TAILLE_MAX_FICHIER, choisirCorrespondance, urlRecherche, entreeApparieeDe } from "./crm-import.mjs";
import { monterProspection } from "./crm-prospection-ui.mjs";
import { chargerMissionActive, memoriserMission, nomMissionValide, messageErreurMission } from "./crm-missions.mjs";
import { STATUTS, normaliserStatut, statutLibelle, groupeRelance, trierEntreprises, messageErreurCrm, buildEntry, buildEvent, TYPES_ECHANGE, typeEchangeLibelle, lienGoogleAgenda, lienGoogleAgendaJour, ancienneteFiche, reporterRelance, relancesATraiter, filtrerEntreprises, compterParStatut, exporterCsv, MAX_ENTREPRISES_CRM } from "./crm-perso.mjs";

const host = document.querySelector("#crm-perso");
if (host) {
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const ouverts = new Set(); // historiques laissés ouverts quand la liste se redessine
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
    const resp = el("input", "crm-responsable"); resp.maxLength = 120; resp.placeholder = "Nom du responsable"; resp.value = row.responsable || ""; resp.setAttribute("aria-label", "Nom du responsable de " + row.nom);
    resp.addEventListener("blur", async () => {
      const v = resp.value.trim().slice(0, 120) || null; if (v === (row.responsable || null)) return;
      etat.textContent = "Enregistrement…";
      const { error } = await client.from("client_crm_companies").update({ responsable: v }).eq("id", row.id);
      etat.textContent = error ? messageErreurCrm(error) : "Enregistré"; if (!error) { row.responsable = v; row.updated_at = new Date().toISOString(); majAge(); }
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
    const agenda = el("a", "crm-agenda", "Ajouter la relance à Google Agenda ↗"); agenda.target = "_blank"; agenda.rel = "noopener noreferrer";
    const majAgenda = () => { const l = lienGoogleAgendaJour({ titre: "Relancer " + row.nom, jour: date.value, details: "CRM MajestiOS · SIREN " + row.siren + (row.telephone ? " · Tél. " + row.telephone : "") }); agenda.hidden = !l; if (l) agenda.href = l; };
    date.addEventListener("change", majAgenda); majAgenda();
    form.append(resp, sel, date, note, report, sup, etat);

    // Historique des échanges : chargé à l'ouverture, ajout et suppression par le membre.
    const histo = el("details", "crm-histo"); histo.append(el("summary", "", "Historique des échanges"));
    const histoListe = el("div", "crm-histo-liste");
    const typeSel = el("select"); typeSel.setAttribute("aria-label", "Type d’échange");
    for (const [k, l] of TYPES_ECHANGE) { const o = el("option", "", l); o.value = k; typeSel.append(o); }
    const quand = el("input"); quand.type = "datetime-local"; quand.setAttribute("aria-label", "Date et heure du rendez-vous"); quand.hidden = true;
    const texte = el("textarea"); texte.rows = 2; texte.maxLength = 1000; texte.placeholder = "Ce qui s’est dit ou ce qui est prévu"; texte.setAttribute("aria-label", "Texte de l’échange");
    const ajouter = el("button", "button-secondary button-compact", "Ajouter à l’historique"); ajouter.type = "button";
    const histoEtat = el("span", "crm-etat", ""); histoEtat.setAttribute("role", "status");
    typeSel.addEventListener("change", () => { quand.hidden = typeSel.value !== "rdv"; });
    const formater = (iso) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
    const ligneHisto = (ev) => {
      const li = el("div", "crm-histo-ligne");
      li.append(el("strong", "", typeEchangeLibelle(ev.kind) + " · " + formater(ev.happened_at)));
      if (ev.body) li.append(el("span", "", " — " + ev.body));
      if (ev.kind === "rdv" && Date.parse(ev.happened_at) > Date.now()) {
        const l = lienGoogleAgenda({ titre: "RDV " + row.nom, debut: ev.happened_at, details: (ev.body || "") + " · CRM MajestiOS · SIREN " + row.siren + (row.telephone ? " · Tél. " + row.telephone : "") });
        if (l) { const a = el("a", "crm-agenda", " Ajouter à Google Agenda ↗"); a.href = l; a.target = "_blank"; a.rel = "noopener noreferrer"; li.append(a); }
      }
      const x = el("button", "crm-histo-x", "Supprimer"); x.type = "button";
      x.addEventListener("click", async () => { x.disabled = true; const { error } = await client.from("client_crm_events").delete().eq("id", ev.id); if (error) { histoEtat.textContent = messageErreurCrm(error); x.disabled = false; } else li.remove(); });
      li.append(x);
      return li;
    };
    let charge = false;
    histo.addEventListener("toggle", async () => {
      if (histo.open) ouverts.add(row.id); else ouverts.delete(row.id);
      if (!histo.open || charge) return;
      charge = true; histoListe.textContent = "Chargement…";
      const { data: evs, error } = await client.from("client_crm_events").select("id,kind,body,happened_at").eq("company_id", row.id).order("happened_at", { ascending: false });
      histoListe.replaceChildren();
      if (error) { histoListe.textContent = "Historique momentanément indisponible."; charge = false; return; }
      if (!(evs || []).length) histoListe.append(el("p", "crm-histo-vide", "Aucun échange noté pour l’instant."));
      for (const ev of evs || []) histoListe.append(ligneHisto(ev));
    });
    ajouter.addEventListener("click", async () => {
      const entry = buildEvent({ company_id: row.id, kind: typeSel.value, body: texte.value, happened_at: typeSel.value === "rdv" && quand.value ? quand.value : undefined });
      if (!entry) { histoEtat.textContent = typeSel.value === "rdv" ? "Indiquez la date du rendez-vous ou un texte." : "Écrivez quelques mots."; return; }
      ajouter.disabled = true; histoEtat.textContent = "Enregistrement…";
      const { data: ev, error } = await client.from("client_crm_events").insert(entry).select("id,kind,body,happened_at").single();
      ajouter.disabled = false;
      if (error) { histoEtat.textContent = messageErreurCrm(error); return; }
      histoListe.querySelector(".crm-histo-vide")?.remove(); histoListe.prepend(ligneHisto(ev));
      texte.value = ""; quand.value = ""; histoEtat.textContent = "Ajouté.";
      row.updated_at = new Date().toISOString(); majAge();
      if (ev.kind === "rdv" && sel.value !== "rdv") { sel.value = "rdv"; sauver(); }
    });
    histo.append(histoListe, el("div", "crm-champs crm-histo-form")); histo.lastChild.append(typeSel, quand, texte, ajouter, histoEtat);
    // Fiche simple : l'essentiel visible, le reste derrière « Plus d'options ».
    const plus = el("details", "crm-plus"); plus.append(el("summary", "", "Plus d’options"));
    const outils = el("div", "crm-champs"); outils.append(report, cherche, sup);
    plus.append(outils, trouve, agenda, histo);
    form.replaceChildren(resp, sel, date, note, etat);
    c.append(tete, lignes, age, form, plus);
    if (ouverts.has(row.id)) { histo.open = true; plus.open = true; }
    return c;
  };
  const rendre = async () => {
    const token = await sessionToken();
    if (!token) { apercu(); return; }
    const client = await sharedClient();
    if (!client) { apercu(); return; }
    const charge = await chargerMissionActive(client);
    if (charge.error) { host.replaceChildren(el("h2", "", "Mon CRM"), el("p", "", "Votre CRM est momentanément indisponible.")); return; }
    const { missions, mission } = charge;
    const { data, error } = await client.from("client_crm_companies").select("id,siren,nom,commune,responsable,telephone,site_web,statut,relance_le,note,updated_at").eq("mission_id", mission.id);
    host.replaceChildren(el("h2", "", "Mon CRM · " + mission.nom));
    if (error) { host.append(el("p", "", "Votre CRM est momentanément indisponible.")); return; }
    let rows = (data || []).map((r) => ({ ...r, statut: normaliserStatut(r.statut) }));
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
      const a = el("a"); a.href = url; a.download = "mission-" + mission.nom.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) + ".csv"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    // Ajout à la main : seulement ce que le membre saisit (nom, SIREN à 9 chiffres, ville), rien n'est deviné.
    const ajout = el("details", "crm-ajout-main"); ajout.append(el("summary", "", "Ajouter une entreprise à la main"));
    const nomIn = el("input"); nomIn.placeholder = "Nom de l’entreprise"; nomIn.maxLength = 160; nomIn.setAttribute("aria-label", "Nom de l’entreprise");
    const sirenIn = el("input"); sirenIn.placeholder = "SIREN (9 chiffres)"; sirenIn.inputMode = "numeric"; sirenIn.maxLength = 11; sirenIn.setAttribute("aria-label", "SIREN");
    const communeIn = el("input"); communeIn.placeholder = "Ville (facultatif)"; communeIn.maxLength = 80; communeIn.setAttribute("aria-label", "Ville");
    const respIn = el("input"); respIn.placeholder = "Responsable (facultatif)"; respIn.maxLength = 120; respIn.setAttribute("aria-label", "Nom du responsable");
    const ok = el("button", "button-primary", "Ajouter"); ok.type = "button";
    const retour = el("span", "crm-etat", ""); retour.setAttribute("role", "status");
    ok.addEventListener("click", async () => {
      const entry = buildEntry({ siren: sirenIn.value, nom: nomIn.value, commune: communeIn.value, responsable: respIn.value });
      if (!entry) { retour.textContent = "Indiquez le nom et un SIREN de 9 chiffres (il figure sur les documents de l’entreprise)."; return; }
      if (rows.length >= MAX_ENTREPRISES_CRM) { retour.textContent = messageErreurCrm({ message: "client_crm_limit_reached" }); return; }
      ok.disabled = true; retour.textContent = "Ajout en cours…";
      const { data: ligne, error } = await client.from("client_crm_companies").insert({ ...entry, mission_id: mission.id }).select("id,siren,nom,commune,responsable,telephone,site_web,statut,relance_le,note,updated_at").single();
      ok.disabled = false;
      if (error) { retour.textContent = messageErreurCrm(error); return; }
      rows = [...rows, ligne]; nomIn.value = sirenIn.value = communeIn.value = respIn.value = ""; retour.textContent = "Ajoutée à votre CRM."; dessiner();
    });
    const champs = el("div", "crm-champs"); champs.append(nomIn, sirenIn, communeIn, respIn, ok, retour); ajout.append(champs);
    // Import d'un fichier CSV : aperçu d'abord, enregistrement seulement après clic.
    const imp = el("details", "crm-ajout-main crm-import"); imp.append(el("summary", "", "Importer un fichier (CSV, Excel enregistré en CSV)"));
    imp.append(el("p", "crm-import-aide", "Première ligne : les titres de colonnes. Obligatoires : « Entreprise » et « SIREN » (9 chiffres). Facultatives : Ville, Téléphone, Site web, Statut, Relance (JJ/MM/AAAA), Note. Le fichier produit par « Exporter vers Excel » se réimporte tel quel. Les entreprises déjà présentes sont ignorées."));
    const fichier = el("input"); fichier.type = "file"; fichier.accept = ".csv,.txt,text/csv"; fichier.setAttribute("aria-label", "Choisir un fichier CSV");
    const apercuImp = el("div", "crm-import-apercu"); apercuImp.setAttribute("role", "status");
    const lancer = el("button", "button-primary", "Importer"); lancer.type = "button"; lancer.hidden = true;
    let pret = [], texteFichier = "", choix = {};
    let jeton = 0;
    const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
    // Fichier sans SIREN : recherche dans l'annuaire officiel (une requête à la fois), correspondance unique et sûre seulement.
    const chercherSirens = async (r) => {
      const mon = ++jeton, total = r.entrees.length, trouves = [], refus = [], vus = new Set(rows.map((x) => x.siren));
      let deja = r.dejaPresentes;
      for (let i = 0; i < total; i++) {
        if (mon !== jeton) return;
        apercuImp.textContent = "Recherche des SIREN dans l’annuaire officiel : " + i + " / " + total + "…";
        const c = r.entrees[i];
        try {
          let rep = await fetch(urlRecherche(c.nom, c.commune), { headers: { Accept: "application/json" } });
          if (rep.status === 429) { await attendre(1500); rep = await fetch(urlRecherche(c.nom, c.commune), { headers: { Accept: "application/json" } }); }
          if (!rep.ok) throw new Error("HTTP " + rep.status);
          const m = choisirCorrespondance(c, (await rep.json()).results);
          if (!m.siren) refus.push({ ligne: c.ligne, nom: c.nom, raison: m.raison });
          else if (vus.has(m.siren)) deja++;
          else { const e = entreeApparieeDe(c, m.siren); if (e) { vus.add(m.siren); trouves.push({ e, c, m }); } else refus.push({ ligne: c.ligne, nom: c.nom, raison: "ligne inutilisable" }); }
        } catch { refus.push({ ligne: c.ligne, nom: c.nom, raison: "annuaire officiel momentanément inaccessible" }); }
        await attendre(170);
      }
      if (mon !== jeton) return;
      pret = trouves.map((t) => t.e);
      apercuImp.replaceChildren(el("p", "", pret.length + " entreprise(s) retrouvée(s) avec certitude" + (deja ? " · " + deja + " déjà dans votre CRM (ignorée(s))" : "") + (refus.length ? " · " + refus.length + " non retrouvée(s)" : "") + ". Vérifiez que le nom officiel correspond bien :"));
      const ul = el("ul", "crm-import-trouves");
      for (const t of trouves.slice(0, 12)) ul.append(el("li", "", "« " + t.c.nom + " » → " + t.m.nomOfficiel + " · SIREN " + t.m.siren + (t.m.communeOfficielle ? " · " + t.m.communeOfficielle : "")));
      if (trouves.length > 12) ul.append(el("li", "", "… et " + (trouves.length - 12) + " autre(s)."));
      apercuImp.append(ul);
      if (refus.length) { const ur = el("ul", "crm-import-refus"); for (const x of refus.slice(0, 8)) ur.append(el("li", "", "« " + x.nom + " » (ligne " + x.ligne + ") : " + x.raison)); if (refus.length > 8) ur.append(el("li", "", "… et " + (refus.length - 8) + " autre(s).")); apercuImp.append(ur); apercuImp.append(el("p", "crm-import-aide", "Pour celles-ci, ajoutez le SIREN dans votre fichier (Pappers, Infogreffe, societe.com) puis réimportez-le.")); }
      source.textContent = "Source : annuaire officiel des entreprises (recherche-entreprises.api.gouv.fr, données publiques).";
      lancer.hidden = pret.length === 0;
    };
    const source = el("p", "crm-import-aide");
    const analyser = () => {
      jeton++; source.textContent = "";
      apercuImp.replaceChildren(); lancer.hidden = true; pret = [];
      const r = preparerImport(texteFichier, { existants: new Set(rows.map((x) => x.siren)), places: Math.max(0, MAX_ENTREPRISES_CRM - rows.length), colonnes: choix });
      if (r.erreur) {
        apercuImp.append(el("p", "", r.erreur));
        if (r.colonnesAChoisir && r.entetes.length) {
          apercuImp.append(el("p", "crm-import-titres", "Colonnes trouvées dans votre fichier : " + r.entetes.map((h) => "« " + h + " »").join(", ") + "."));
          const grille = el("div", "crm-champs");
          for (const [champ, libelle] of [["nom", "Nom de l’entreprise"], ["siren", "SIREN (9 chiffres)"]]) {
            const sel = el("select"); sel.setAttribute("aria-label", "Colonne : " + libelle);
            const vide0 = el("option", "", "— " + libelle + " : choisir —"); vide0.value = "-1"; sel.append(vide0);
            if (champ === "siren") { const o2 = el("option", "", "Mon fichier n’a pas de SIREN : le chercher pour moi"); o2.value = "-2"; if (choix.siren === -2) o2.selected = true; sel.append(o2); }
            r.entetes.forEach((h, i) => { const o = el("option", "", h || "(colonne " + (i + 1) + ")"); o.value = String(i); if (r.index[champ] === i || choix[champ] === i) o.selected = true; sel.append(o); });
            sel.addEventListener("change", () => { choix[champ] = Number(sel.value); });
            grille.append(sel);
          }
          const go = el("button", "button-secondary button-compact", "Valider les colonnes"); go.type = "button"; go.addEventListener("click", analyser);
          grille.append(go); apercuImp.append(grille);
          apercuImp.append(el("p", "crm-import-aide", "Pas de colonne SIREN dans votre fichier ? Le CRM identifie chaque entreprise par son SIREN : il faut d’abord l’ajouter au fichier (il figure sur Pappers, Infogreffe ou societe.com)."));
        }
        return;
      }
      if (r.sansSiren) { chercherSirens(r); return; }
      pret = r.entrees;
      apercuImp.append(el("p", "", pret.length + " entreprise(s) prête(s) à importer" + (r.dejaPresentes ? " · " + r.dejaPresentes + " déjà dans votre CRM (ignorée(s))" : "") + (r.horsLimite ? " · " + r.horsLimite + " au-delà de la limite de " + MAX_ENTREPRISES_CRM + " (ignorée(s))" : "") + (r.ignorees.length ? " · " + r.ignorees.length + " ligne(s) refusée(s)" : "") + "."));
      if (r.ignorees.length) { const ul = el("ul", "crm-import-refus"); for (const x of r.ignorees.slice(0, 8)) ul.append(el("li", "", "Ligne " + x.ligne + " : " + x.raison)); if (r.ignorees.length > 8) ul.append(el("li", "", "… et " + (r.ignorees.length - 8) + " autre(s).")); apercuImp.append(ul); }
      lancer.hidden = pret.length === 0;
    };
    fichier.addEventListener("change", async () => {
      apercuImp.replaceChildren(); lancer.hidden = true; pret = []; choix = {};
      const f = fichier.files?.[0]; if (!f) return;
      if (f.size > TAILLE_MAX_FICHIER) { apercuImp.textContent = "Fichier trop volumineux (25 Mo au plus). Pour un CSV, c\u2019est très large : vérifiez que ce n\u2019est pas un autre type de fichier."; return; }
      texteFichier = await f.text(); analyser();
    });
    lancer.addEventListener("click", async () => {
      if (!pret.length) return;
      lancer.disabled = true; apercuImp.textContent = "Import en cours…";
      const { data: ajoutees, error } = await client.from("client_crm_companies").insert(pret.map((e) => ({ ...e, mission_id: mission.id }))).select("id,siren,nom,commune,responsable,telephone,site_web,statut,relance_le,note,updated_at");
      lancer.disabled = false;
      if (error) { apercuImp.textContent = messageErreurCrm(error) + " Rien n’a été importé."; return; }
      rows = [...rows, ...(ajoutees || [])]; apercuImp.textContent = (ajoutees || []).length + " entreprise(s) importée(s)."; pret = []; lancer.hidden = true; fichier.value = ""; dessiner();
    });
    imp.append(fichier, apercuImp, source, lancer);
    const prosp = monterProspection({ client, getRows: () => rows, el, onChange: dessiner, missionId: mission.id });
    prosp.open = true;
    // Missions : un fichier d'entreprises par mission, sans mélange.
    const barreMissions = el("div", "crm-missions");
    const selM = el("select"); selM.setAttribute("aria-label", "Choisir la mission");
    for (const m of missions) { const o = el("option", "", m.nom); o.value = m.id; if (m.id === mission.id) o.selected = true; selM.append(o); }
    selM.addEventListener("change", () => { memoriserMission(selM.value); rendre(); });
    const gerer = el("details", "crm-mission-gerer"); gerer.append(el("summary", "", "Gérer mes missions"));
    const etatM = el("p", "crm-etat", ""); etatM.setAttribute("role", "status");
    const nouvelle = el("input"); nouvelle.placeholder = "Nom de la nouvelle mission"; nouvelle.maxLength = 80; nouvelle.setAttribute("aria-label", "Nom de la nouvelle mission");
    const creer = el("button", "button-primary", "Créer une mission"); creer.type = "button";
    creer.addEventListener("click", async () => {
      const nom = nomMissionValide(nouvelle.value); if (!nom) { etatM.textContent = "Donnez un nom à la mission."; return; }
      creer.disabled = true; const { data: nv, error: e } = await client.from("client_crm_missions").insert({ nom }).select("id").single(); creer.disabled = false;
      if (e) { etatM.textContent = messageErreurMission(e); return; }
      memoriserMission(nv.id); rendre();
    });
    const renom = el("input"); renom.value = mission.nom; renom.maxLength = 80; renom.setAttribute("aria-label", "Nouveau nom de la mission actuelle");
    const renommer = el("button", "button-secondary button-compact", "Renommer cette mission"); renommer.type = "button";
    renommer.addEventListener("click", async () => {
      const nom = nomMissionValide(renom.value); if (!nom) { etatM.textContent = "Donnez un nom à la mission."; return; }
      const { error: e } = await client.from("client_crm_missions").update({ nom }).eq("id", mission.id);
      if (e) { etatM.textContent = messageErreurMission(e); return; } rendre();
    });
    const suppr = el("button", "crm-passer", "Supprimer cette mission"); suppr.type = "button";
    const confirmer = el("button", "crm-passer", "Oui, supprimer la mission et ses entreprises (irréversible)"); confirmer.type = "button"; confirmer.hidden = true;
    suppr.addEventListener("click", () => { if (missions.length <= 1) { etatM.textContent = "Gardez au moins une mission."; return; } confirmer.hidden = false; etatM.textContent = "Cette mission et ses " + rows.length + " entreprise(s) seront supprimées définitivement."; });
    confirmer.addEventListener("click", async () => {
      confirmer.disabled = true; const { error: e } = await client.from("client_crm_missions").delete().eq("id", mission.id);
      if (e) { etatM.textContent = messageErreurMission(e); confirmer.disabled = false; return; }
      memoriserMission(""); rendre();
    });
    const l1 = el("div", "crm-champs"); l1.append(nouvelle, creer);
    const l2 = el("div", "crm-champs"); l2.append(renom, renommer);
    const l3 = el("div", "crm-champs"); l3.append(suppr, confirmer);
    gerer.append(l1, l2, l3, etatM);
    barreMissions.append(el("label", "crm-sous", "Ma mission :"), selM, gerer);
    host.append(barreMissions, alerte, el("h3", "crm-titre-section", "J’appelle"), prosp, el("h3", "crm-titre-section", "Mes entreprises"), ajout, imp, vide, barre, compteurs, liste); dessiner();
  };
  rendre();
}

// Accompagnement aux appels d'offres, étape 1 : « Les appels d'offres faits pour vous ».
// Un SIREN (ou un métier + un département) → appels d'offres ouverts du BOAMP, puis, après quelques questions sur le dossier du candidat,
// pour chaque avis : les exigences lues dans l'avis (RGE, Qualibat, chiffre d'affaires, références…) face à ce que le candidat a, et un verdict.
// Aucune note chiffrée : seulement des éléments vérifiés, déclarés ou à vérifier. Rien n'est enregistré ni envoyé.
// Sources : BOAMP / DILA, liste RGE de l'ADEME, annuaire des entreprises (données ouvertes), lues depuis le navigateur.
import { METIERS_CHANTIER, SIREN_RE, entrepriseDepuisAnnuaire, departementsRegion } from "./cheexpeer-command.mjs";
import { CATALOGUE_QUALIFS, nettoyerAutres, classerAppels, piecesAPreparer, resoudreMetier, departementAvis, evaluerDossier, ligneSuivi, ligneFiche, depuisFiche } from "./chances-ao-core.mjs";
import { sessionMembre, suivre, lireFiche, enregistrerFiche, effacerFiche } from "./suivi-ao.mjs";

const BOAMP = "https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records";
const CHAMPS = "idweb,id,objet,dateparution,datelimitereponse,nomacheteur,code_departement,code_departement_prestation,type_marche,descripteur_libelle,url_avis";

const root = document.querySelector("#chances-ao");
if (root) {
  const form = root.querySelector("form"), status = root.querySelector("[data-ao-status]"), out = root.querySelector("[data-ao-out]");
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const say = (msg, error = false) => { status.textContent = msg; status.hidden = !msg; status.classList.toggle("is-error", error); };
  const fr = (n) => String(n).replace(".", ",");
  const dateFr = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "non renseignée" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); };

  const chercher = async (ent) => {
    const deps = [...new Set([ent.departement, ...(departementsRegion(ent.departement) || [])].filter(Boolean))];
    const variantes = deps.flatMap((d) => (/^0\d$/.test(d) ? [d, d.slice(1)] : [d]));
    const zone = variantes.map((d) => `code_departement = "${d}"`).join(" OR ");
    const aujourdhui = new Date().toISOString().slice(0, 10);
    let mots = ent.mots ?? METIERS_CHANTIER[ent.naf]?.mots ?? [];
    mots = mots.filter((m) => !/\s/.test(m)).concat(mots.filter((m) => /\s/.test(m))).slice(0, 3);
    const lots = await Promise.all(mots.map(async (m) => {
      const mot = m.replace(/["\\]/g, "");
      const u = new URL(BOAMP);
      u.searchParams.set("limit", "100"); u.searchParams.set("order_by", "dateparution desc"); u.searchParams.set("select", CHAMPS);
      u.searchParams.set("where", `nature = "APPEL_OFFRE" AND datelimitereponse >= "${aujourdhui}" AND (${zone}) AND (search(objet,"${mot}") OR search(descripteur_libelle,"${mot}"))`);
      const r = await fetch(u, { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error("boamp");
      const j = await r.json();
      return Array.isArray(j.results) ? j.results : [];
    }));
    return lots.flat();
  };

  const eur = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`.replace(/[\u202f\u00a0]/g, " ");
  const ICONE = { ok: "✔", manquant: "✖", "vérifier": "?" }, LIBELLE = { ok: "OK", manquant: "Manque", "vérifier": "À vérifier" };

  // Textes des exigences : lus dans l'avis (champ « donnees ») pour les meilleurs avis seulement.
  const chargerDonnees = async (liste) => {
    const ids = liste.map((x) => x.avis.idweb).filter(Boolean);
    if (!ids.length) return;
    const u = new URL(BOAMP);
    u.searchParams.set("limit", String(ids.length)); u.searchParams.set("select", "idweb,donnees");
    u.searchParams.set("where", ids.map((i) => `idweb = "${String(i).replace(/["\\]/g, "")}"`).join(" OR "));
    try {
      const r = await fetch(u, { headers: { Accept: "application/json" } });
      if (!r.ok) return;
      const par = new Map(((await r.json()).results || []).map((x) => [x.idweb, x.donnees]));
      for (const x of liste) x.avis = { ...x.avis, donnees: par.get(x.avis.idweb) };
    } catch { /* les exigences resteront « à vérifier » */ }
  };

  const rendu = (top, ent, profil, membre) => {
    const frag = document.createDocumentFragment(), ul = el("ul", "ao-liste");
    for (const { avis: a, dossier, jours } of top) {
      const li = el("li", "ao-carte"), tete = el("div", "ao-tete");
      tete.append(el("span", "ao-objet", a.objet || "Objet non renseigné"));
      const delai = jours === null ? "date limite à vérifier" : jours === 0 ? "dernier jour" : `${jours} jour(s) restant(s)`;
      li.append(tete, el("p", "ao-meta", `${a.nomacheteur || "Acheteur non renseigné"} · département ${departementAvis(a, ent.departement) || "?"} · réponse avant le ${a.datelimitereponse ? dateFr(a.datelimitereponse) : "—"} (${delai})`));
      li.append(el("p", `ao-verdict ao-verdict-${dossier.verdict.niveau}`, dossier.verdict.texte));
      const det = el("details", "ao-detail"); det.open = true; det.append(el("summary", "", "Ce que l'avis demande, face à votre dossier"));
      const crit = el("ul", "ao-exig");
      for (const l of dossier.lignes) {
        const item = el("li", `ao-ligne ao-${l.statut === "vérifier" ? "verifier" : l.statut}`);
        item.append(el("span", "ao-pastille", `${ICONE[l.statut]} ${LIBELLE[l.statut]}`), el("strong", "", ` ${l.label}`), el("small", "", l.detail));
        if (l.extrait) item.append(el("q", "ao-extrait", l.extrait));
        crit.append(item);
      }
      det.append(crit); det.append(el("p", "ao-mention", "Lu dans le texte de l'avis publié au BOAMP. Le règlement de consultation de l'acheteur fait foi."));
      const pie = el("details", "ao-detail"); pie.append(el("summary", "", "Pièces à préparer"));
      const liste = el("ul", "ao-pieces");
      for (const p of piecesAPreparer(a)) {
        const item = el("li"), lab = el("label"), cb = el("input"); cb.type = "checkbox";
        lab.append(cb, el("span", "", p.label)); item.append(lab, el("small", "", p.aide)); liste.append(item);
      }
      pie.append(liste, el("p", "ao-mention", "Liste habituelle : le règlement de consultation de l'avis fait foi. Cochez au fur et à mesure (rien n'est enregistré)."));
      const actions = el("p", "ao-actions");
      if (/^https:\/\//.test(a.url_avis || "")) { const v = el("a", "ao-lien", "Voir l'avis officiel"); v.href = a.url_avis; v.target = "_blank"; v.rel = "noopener noreferrer"; actions.append(v); }
      if (membre) {
        const b = el("button", "button-primary", "Suivre cet appel d'offres"); b.type = "button";
        const info = el("span", "ao-mention", "");
        b.addEventListener("click", async () => {
          const ligne = ligneSuivi(a, dossier, ent.departement);
          if (!ligne) return;
          b.disabled = true;
          try { await suivre(ligne); b.textContent = "Suivi ✔"; info.textContent = " Retrouvez-le dans « Mes appels d'offres suivis », en bas de page."; document.dispatchEvent(new CustomEvent("mj-suivi-change")); }
          catch (e) { b.disabled = false; info.textContent = e.message === "limite" ? " Vous suivez déjà 30 appels d'offres : retirez-en un d'abord." : " Le suivi n'a pas pu être enregistré. Réessayez dans un instant."; }
        });
        actions.append(b, info);
      } else {
        const c = el("a", "button-primary", "Être accompagné : créer mon espace");
        c.href = `espace-membre.html?retour=accompagnement&ao=${encodeURIComponent(String(a.idweb || a.id || "").slice(0, 40))}#creation`; actions.append(c);
      }
      li.append(det, pie, actions); ul.append(li);
    }
    frag.append(ul, el("p", "ao-mention", "Aucune note chiffrée : chaque ligne est vérifiée (source officielle), déclarée par vous, ou à vérifier. Le verdict ne prédit pas l'attribution du marché."));
    return frag;
  };

  // Vérifications publiques à partir du SIREN : certificats RGE actifs (ADEME) et chiffre d'affaires publié (annuaire).
  const verifierSiren = async (siren, fiche) => {
    const faits = { qualifs: {}, ca: null, notes: [] };
    try {
      const u = new URL("https://data.ademe.fr/data-fair/api/v1/datasets/liste-des-entreprises-rge-2/lines");
      u.searchParams.set("size", "100"); u.searchParams.set("qs", `siret:${siren}*`); u.searchParams.set("select", "organisme,nom_certificat,lien_date_fin");
      const r = await fetch(u);
      if (r.ok) {
        const auj = new Date().toISOString().slice(0, 10);
        const actifs = ((await r.json()).results || []).filter((x) => !x.lien_date_fin || x.lien_date_fin >= auj);
        if (actifs.length) {
          faits.qualifs.rge = "verifie";
          for (const o of new Set(actifs.map((x) => String(x.organisme || "").toLowerCase()))) {
            if (o === "qualibat") faits.qualifs.qualibat = "verifie";
            if (o === "qualifelec") faits.qualifs.qualifelec = "verifie";
            if (/qualit|qualipv/.test(o)) faits.qualifs.qualipv = "verifie";
          }
          faits.notes.push("Certificat RGE actif trouvé dans la liste officielle de l'ADEME.");
        } else faits.notes.push("Aucun certificat RGE actif trouvé dans la liste officielle de l'ADEME.");
      }
    } catch { faits.notes.push("La liste RGE de l'ADEME n'a pas répondu : indiquez vos qualifications vous-même."); }
    const f = fiche?.finances; const an = f ? Object.keys(f).sort().pop() : null;
    if (an && f[an]?.ca > 0) { faits.ca = { montant: f[an].ca, source: "annuaire", annee: an }; faits.notes.push(`Chiffre d'affaires ${an} publié : ${eur(f[an].ca)}.`); }
    else faits.notes.push("Chiffre d'affaires non publié dans l'annuaire : indiquez-le vous-même.");
    return faits;
  };

  const questions = (ent, faits, saved, membre) => new Promise((resolve) => {
    const box = el("form", "ao-questions"); box.noValidate = true;
    box.append(el("h3", "", "Quelques questions sur votre dossier"));
    box.append(el("p", "ao-mention", "Les appels d'offres exigent des certifications ou normes propres à chaque métier, un chiffre d'affaires et des références : sans vos réponses, nous ne pouvons pas dire ce qui vous manque. Rien n'est enregistré."));
    for (const n of faits.notes) box.append(el("p", "ao-fait", "ℹ " + n));
    const fs = el("fieldset"); fs.append(el("legend", "", "Vos certifications, qualifications et normes (cochez ce que vous avez)"));
    const plus = el("details", "ao-plus"); plus.append(el("summary", "", "Autres certifications courantes (ISO, MASE, amiante, CACES…)"));
    CATALOGUE_QUALIFS.forEach(({ cle, label }, i) => {
      const lab = el("label", "ao-check"), cb = el("input"); cb.type = "checkbox"; cb.name = "q-" + cle;
      if (faits.qualifs[cle] === "verifie") { cb.checked = true; cb.disabled = true; lab.append(cb, el("span", "", `${label} (vérifié)`)); }
      else { cb.checked = Boolean(saved?.qualifs?.[cle]); lab.append(cb, el("span", "", label)); }
      if (i < 4) fs.append(lab); else { plus.append(lab); if (cb.checked) plus.open = true; }
    });
    fs.append(plus);
    const au = el("label"), auIn = el("input"); auIn.type = "text"; auIn.name = "autres"; auIn.maxLength = 400; auIn.placeholder = "ex. Qualigaz, Certibat, agrément fluides frigorigènes";
    auIn.value = (saved?.autres || []).join(", ");
    au.append(el("span", "", "Une autre certification, norme ou agrément propre à votre métier ? (séparés par des virgules)"), auIn); fs.append(au);
    box.append(fs);
    const ca = el("label"), caIn = el("input"); caIn.type = "number"; caIn.name = "ca"; caIn.min = "0"; caIn.step = "1000"; caIn.placeholder = "ex. 450000";
    if (faits.ca) caIn.value = String(Math.round(faits.ca.montant)); else if (saved?.ca) caIn.value = String(Math.round(saved.ca.montant));
    ca.append(el("span", "", "Chiffre d'affaires du dernier exercice (€)"), caIn); box.append(ca);
    const ref = el("label"), sel = el("select"); sel.name = "references";
    for (const [v, t] of [["0", "Aucune"], ["2", "1 à 2 chantiers comparables"], ["3", "3 chantiers comparables ou plus"]]) { const o = el("option", "", t); o.value = v; sel.append(o); }
    if (saved?.references) sel.value = String(saved.references);
    ref.append(el("span", "", "Chantiers comparables réalisés ces 5 dernières années"), sel); box.append(ref);
    const dec = el("label"), sd = el("select"); sd.name = "decennale";
    for (const [v, t] of [["", "Je ne sais pas / non concerné"], ["oui", "Oui, à jour"], ["non", "Non"]]) { const o = el("option", "", t); o.value = v; sd.append(o); }
    if (saved?.decennale) sd.value = saved.decennale;
    dec.append(el("span", "", "Assurance décennale"), sd); box.append(dec);
    let garder = null;
    if (membre) {
      const lg = el("label", "ao-check"); garder = el("input"); garder.type = "checkbox"; garder.checked = Boolean(saved);
      lg.append(garder, el("span", "", saved ? "Mettre à jour ma fiche entreprise avec ces réponses" : "Garder ces réponses dans ma fiche entreprise (pour les prochains appels d'offres)")); box.append(lg);
      if (saved) { const ef = el("button", "ao-retirer", "Effacer ma fiche entreprise"); ef.type = "button"; ef.addEventListener("click", async () => { ef.disabled = true; try { await effacerFiche(); ef.textContent = "Fiche effacée ✔"; garder.checked = false; } catch { ef.disabled = false; ef.textContent = "Échec : réessayez"; } }); box.append(ef); }
    }
    const go = el("button", "", "Voir les appels d'offres adaptés"); go.type = "submit"; box.append(go);
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      const qualifs = { ...faits.qualifs };
      for (const { cle } of CATALOGUE_QUALIFS) if (!qualifs[cle] && box.elements["q-" + cle].checked) qualifs[cle] = "declare";
      const montant = Number(box.elements.ca.value);
      const caFinal = montant > 0 ? { montant, source: faits.ca && Math.round(faits.ca.montant) === Math.round(montant) ? "annuaire" : "declare" } : null;
      resolve({ qualifs, autres: nettoyerAutres(box.elements.autres.value), ca: caFinal, references: Number(box.elements.references.value), decennale: box.elements.decennale.value, garder: Boolean(garder?.checked) });
    });
    out.replaceChildren(box);
    box.querySelector("input:not([disabled]),select")?.focus();
  });

  const lancer = async (ent, faits, saved, membre) => {
    say(`${ent.nom} · ${ent.metier} · département ${ent.departement} : quelques questions avant de chercher.`);
    const profil = await questions(ent, faits, saved, membre);
    if (membre && profil.garder) { try { await enregistrerFiche(ligneFiche(ent, profil)); } catch { say("Votre fiche n'a pas pu être enregistrée ; la recherche continue.", true); } }
    say("Recherche des appels d'offres ouverts et lecture de leurs exigences…");
    out.replaceChildren();
    try {
      const classes = classerAppels(await chercher(ent), ent).slice(0, 8);
      if (!classes.length) { say("Aucun appel d'offres ouvert trouvé pour ce métier dans votre région. Essayez un autre mot.", false); return; }
      await chargerDonnees(classes);
      const evalues = classes.map((x) => ({ ...x, dossier: evaluerDossier(x.avis, profil) }));
      const rang = { ok: 0, verifier: 1, manque: 2 };
      evalues.sort((a, b) => rang[a.dossier.verdict.niveau] - rang[b.dossier.verdict.niveau]);
      say(`${ent.nom} · ${ent.metier} · département ${ent.departement} et région`);
      out.replaceChildren(rendu(evalues.slice(0, 5), ent, profil, membre));
    } catch { say("La source officielle (BOAMP) ne répond pas pour le moment. Réessayez dans un instant.", true); }
  };

  // Membre connecté avec une fiche : le formulaire est prérempli.
  (async () => { if (!(await sessionMembre())) return; try { const f = depuisFiche(await lireFiche()); if (f && !form.elements.siren.value) { form.elements.siren.value = f.siren || f.metier || ""; if (!f.siren && f.departement) form.elements.dep.value = f.departement; if (f.siren || f.metier) say("Votre fiche entreprise est prête : lancez la recherche."); } } catch { /* sans fiche */ } })();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const saisie = form.elements.siren.value.trim(), siren = saisie.replace(/\s/g, ""), bouton = form.querySelector("button");
    out.replaceChildren();
    bouton.disabled = true;
    try {
      if (SIREN_RE.test(siren)) {
        say("Lecture de votre entreprise…");
        let ent = null, fiche = null;
        try { const r = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${siren}&per_page=1`); fiche = ((await r.json()).results || []).find((x) => String(x.siren) === siren); ent = entrepriseDepuisAnnuaire(fiche); } catch { ent = null; }
        if (!ent) { say("Entreprise introuvable : vérifiez le numéro SIREN.", true); return; }
        if (!ent.departement) { say(`${ent.nom} : département introuvable dans l'annuaire.`, true); return; }
        if (!METIERS_CHANTIER[ent.naf]) {
          say(`${ent.nom} : son activité officielle n'est pas un métier du bâtiment connu. Choisissez votre métier dans la liste.`, true);
          const lab = document.createElement("label"), sel = document.createElement("select"), o0 = document.createElement("option");
          lab.textContent = "Votre métier : "; o0.value = ""; o0.textContent = "— choisir —"; sel.append(o0);
          for (const nom of [...new Set(Object.values(METIERS_CHANTIER).map((x) => x.nom))]) { const o = document.createElement("option"); o.value = nom; o.textContent = nom; sel.append(o); }
          sel.addEventListener("change", () => { if (!sel.value) return; form.elements.siren.value = sel.value; if (ent.departement && !form.elements.dep.value) form.elements.dep.value = ent.departement; form.requestSubmit(); });
          lab.append(sel); out.append(lab); return;
        }
        ent.metier = METIERS_CHANTIER[ent.naf].nom;
        const m = Boolean(await sessionMembre()); let saved = null; if (m) { try { saved = depuisFiche(await lireFiche()); } catch { saved = null; } }
        await lancer(ent, await verifierSiren(siren, fiche), saved, m);
      } else {
        const dep = (form.elements.dep?.value || "").trim().toUpperCase().replace(/^0+(?=\d{2})/, "");
        if (!/^(\d{2}|2[AB]|97\d)$/.test(dep)) { say("Pour chercher par métier, indiquez aussi votre département (ex. : 69).", true); return; }
        const mt = resoudreMetier(saisie); if (mt.erreur) { say(mt.erreur, true); return; }
        const m = Boolean(await sessionMembre()); let saved = null; if (m) { try { saved = depuisFiche(await lireFiche()); } catch { saved = null; } }
        await lancer({ siren: "", nom: "Votre recherche", departement: dep, effectif: null, tranche: "", ...mt }, { qualifs: {}, ca: null, notes: ["Sans SIREN, rien n'est vérifié automatiquement : tout repose sur vos réponses."] }, saved, m);
      }
    } finally { bouton.disabled = false; }
  });
}

// Écran « Mode prospection téléphonique » du CRM : une entreprise à la fois, appel en un clic, résultat noté en un clic.
import { lienAppel, RESULTATS, fileAppels, villesDeLaFile, appliquerResultat, compterAppels, debutDuJour } from "./crm-prospection.mjs";
import { messageErreurCrm, typeEchangeLibelle } from "./crm-perso.mjs";

const CLE_TRAME = "majestios-crm-trame-appel";
const lire = () => { try { return localStorage.getItem(CLE_TRAME) || ""; } catch { return ""; } };
const ecrire = (v) => { try { localStorage.setItem(CLE_TRAME, v.slice(0, 4000)); } catch { /* facultatif */ } };

export function monterProspection({ client, getRows, el, onChange, missionId }) {
  const d = el("details", "crm-prospection"); d.append(el("summary", "", "Mode prospection téléphonique"));
  d.append(el("p", "crm-aide", "Les entreprises avec un téléphone s’affichent une par une : relances du jour d’abord, puis « À contacter ». Cliquez sur « Appeler », puis notez le résultat en un clic."));
  const barre = el("div", "crm-champs");
  const ville = el("select"); ville.setAttribute("aria-label", "Filtrer la file d’appels par ville");
  const start = el("button", "button-primary", "Démarrer"); start.type = "button";
  barre.append(ville, start);
  const trameLabel = el("label", "crm-trame-label", "Ma trame d’appel (gardée sur cet appareil)");
  const trame = el("textarea"); trame.rows = 3; trame.maxLength = 4000; trame.placeholder = "Bonjour, … (votre accroche, vos 2-3 questions, votre proposition de rendez-vous)"; trame.value = lire(); trame.addEventListener("input", () => ecrire(trame.value)); trameLabel.append(trame);
  const stats = el("p", "crm-prosp-stats"); stats.setAttribute("role", "status");
  const scene = el("div", "crm-prosp-scene");
  d.append(barre, trameLabel, stats, scene);

  let file = [], idx = 0, appels = 0, rdvs = 0;
  const majStats = () => { stats.textContent = file.length ? "Appels aujourd’hui dans cette mission : " + appels + " · Rendez-vous pris (cette séance) : " + rdvs + " · Entreprise " + Math.min(idx + 1, file.length) + " sur " + file.length : ""; };
  const remplirVilles = () => {
    const v = villesDeLaFile(getRows()); const cur = ville.value;
    ville.replaceChildren(); const t = el("option", "", "Toutes les villes"); t.value = ""; ville.append(t);
    for (const x of v) { const o = el("option", "", x); o.value = x; ville.append(o); }
    ville.value = v.includes(cur) ? cur : "";
  };
  d.addEventListener("toggle", () => { if (d.open) { remplirVilles(); const n = fileAppels(getRows()).length; if (!file.length) stats.textContent = n + " entreprise(s) à appeler dans votre file."; } });

  const montrer = async () => {
    scene.replaceChildren(); majStats();
    if (idx >= file.length) {
      scene.append(el("p", "crm-prosp-fin", file.length ? "File terminée : " + appels + " appel(s) aujourd’hui, " + rdvs + " rendez-vous pris. Bravo !" : "Aucune entreprise à appeler : il faut des entreprises « À contacter » (ou à relancer) avec un numéro de téléphone."));
      return;
    }
    const row = file[idx];
    const carte = el("article", "crm-prosp-carte");
    carte.append(el("h3", "", row.nom), el("p", "crm-sous", [row.responsable && "Responsable : " + row.responsable, row.commune, "SIREN " + row.siren].filter(Boolean).join(" · ")));
    const tel = el("a", "crm-appeler", "📞 Appeler " + row.telephone); tel.href = lienAppel(row.telephone);
    carte.append(tel);
    if (row.relance_le) carte.append(el("p", "crm-sous", "Relance prévue le " + row.relance_le.split("-").reverse().join("/")));
    if (row.note) carte.append(el("p", "crm-prosp-note", "Note : " + row.note));
    const dern = el("ul", "crm-prosp-histo"); carte.append(dern);
    client.from("client_crm_events").select("kind,body,happened_at").eq("company_id", row.id).order("happened_at", { ascending: false }).limit(3).then(({ data }) => {
      for (const ev of data || []) dern.append(el("li", "", new Date(ev.happened_at).toLocaleDateString("fr-FR") + " · " + typeEchangeLibelle(ev.kind) + (ev.body ? " : " + ev.body : "")));
    }, () => {});
    const note = el("textarea"); note.rows = 2; note.maxLength = 800; note.placeholder = "Note rapide sur cet appel (facultatif)"; note.setAttribute("aria-label", "Note sur l’appel");
    const rappel = el("input"); rappel.type = "date"; rappel.setAttribute("aria-label", "Date du rappel (pour « À rappeler le… »)");
    const rdv = el("input"); rdv.type = "datetime-local"; rdv.setAttribute("aria-label", "Date et heure du rendez-vous (facultatif)");
    const dates = el("div", "crm-champs"); dates.append(el("span", "crm-sous", "Rappel :"), rappel, el("span", "crm-sous", "Rendez-vous :"), rdv);
    const retour = el("p", "crm-etat", ""); retour.setAttribute("role", "status");
    const boutons = el("div", "crm-prosp-resultats");
    const tous = [];
    const suivant = () => { idx++; montrer(); };
    for (const res of RESULTATS) {
      const b = el("button", "crm-resultat crm-res-" + res.id, res.libelle); b.type = "button"; tous.push(b);
      b.addEventListener("click", async () => {
        const r = appliquerResultat(row, res.id, { note: note.value, dateRappel: rappel.value, dateRdv: rdv.value });
        if (r.erreur) { retour.textContent = r.erreur; return; }
        tous.forEach((x) => { x.disabled = true; }); retour.textContent = "Enregistrement…";
        const { error: e1 } = await client.from("client_crm_companies").update(r.maj).eq("id", row.id);
        if (e1) { retour.textContent = messageErreurCrm(e1); tous.forEach((x) => { x.disabled = false; }); return; }
        Object.assign(row, r.maj); row.updated_at = new Date().toISOString();
        const { error: e2 } = await client.from("client_crm_events").insert(r.event);
        appels++; if (res.id === "rdv") rdvs++;
        onChange();
        if (e2) { retour.textContent = "Statut enregistré, mais la note n’a pas pu être ajoutée à l’historique."; setTimeout(suivant, 1500); return; }
        suivant();
      });
      boutons.append(b);
    }
    const passer = el("button", "crm-passer", "Passer sans noter"); passer.type = "button"; passer.addEventListener("click", suivant);
    carte.append(note, dates, boutons, retour, passer);
    scene.append(carte);
  };

  start.addEventListener("click", async () => {
    file = fileAppels(getRows(), { commune: ville.value }); idx = 0; rdvs = 0; appels = 0;
    try { const { data } = await client.from("client_crm_events").select("kind, client_crm_companies!inner(mission_id)").eq("client_crm_companies.mission_id", missionId).gte("happened_at", debutDuJour()); appels = compterAppels(data); } catch { /* compteur facultatif */ }
    montrer();
  });
  return d;
}

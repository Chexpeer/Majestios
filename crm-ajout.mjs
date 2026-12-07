// Bouton « Ajouter à mon CRM » des fiches BODACC (membres connectés).
import { sharedClient, sessionToken } from "./visiteur-limite.mjs";
import { buildEntry, messageErreurCrm } from "./crm-perso.mjs";
import { chargerMissionActive, memoriserMission, nomMissionValide, messageErreurMission, separerNouvelles } from "./crm-missions.mjs";

export function brancherAjout(container) {
  container.addEventListener("click", async (event) => {
    const btn = event.target.closest?.("button[data-crm-siren]");
    if (!btn || btn.disabled) return;
    const note = btn.parentElement.querySelector(".bodacc-crm-note");
    const token = await sessionToken();
    if (!token) { note.textContent = "Créez votre espace personnel (gratuit) ou connectez-vous pour utiliser votre CRM."; return; }
    const zone = btn.closest("article")?.querySelector(".bodacc-contact-resultat");
    const entry = buildEntry({ siren: btn.dataset.crmSiren, nom: btn.dataset.crmNom, commune: btn.dataset.crmCommune, telephone: zone?.dataset.telephone, site_web: zone?.dataset.site });
    if (!entry) { note.textContent = "Cette fiche n’a pas d’identifiant d’entreprise exploitable."; return; }
    btn.disabled = true; note.textContent = "Ajout en cours…";
    const client = await sharedClient();
    const charge = client ? await chargerMissionActive(client) : { error: {} };
    const { error } = charge.error ? { error: charge.error } : await client.from("client_crm_companies").insert({ ...entry, mission_id: charge.mission.id });
    if (error) { note.textContent = messageErreurCrm(error); btn.disabled = String(error.code) === "23505"; return; }
    btn.hidden = true;
    note.replaceChildren(document.createTextNode("Ajoutée à votre CRM (mission : " + charge.mission.nom + "). "));
    const a = document.createElement("a"); a.href = "suivi-commercial.html"; a.textContent = "Ouvrir mon CRM →"; note.append(a);
  });
}

/** Bloc « Tout ajouter à mon CRM » au-dessus des fiches affichées : l'utilisateur choisit la mission (ou en crée une), puis ajoute d'un coup toutes les entreprises affichées. */
export async function brancherToutAjouter(results) {
  const parent = results?.parentElement; if (!parent) return;
  const retirer = () => parent.querySelectorAll(":scope > .bodacc-crm-tout").forEach((n) => n.remove());
  retirer();
  if (!results.querySelector("button[data-crm-siren]")) return;
  if (!(await sessionToken())) return;
  const client = await sharedClient(); if (!client) return;
  const charge = await chargerMissionActive(client); if (charge.error) return;
  retirer(); if (!results.isConnected) return;
  const { missions } = charge; let mission = charge.mission;
  const bloc = document.createElement("div"); bloc.className = "bodacc-crm-tout";
  const lab = document.createElement("span"); lab.className = "bodacc-crm-tout-lib"; lab.textContent = "Mission du CRM : ";
  const sel = document.createElement("select"); sel.setAttribute("aria-label", "Mission du CRM");
  for (const m of missions) { const o = document.createElement("option"); o.value = m.id; o.textContent = m.nom; if (m.id === mission.id) o.selected = true; sel.append(o); }
  const nv = document.createElement("option"); nv.value = "__nouvelle"; nv.textContent = "+ Nouvelle mission…"; sel.append(nv);
  lab.append(sel);
  const nom = document.createElement("input"); nom.placeholder = "Nom de la nouvelle mission"; nom.maxLength = 80; nom.hidden = true; nom.setAttribute("aria-label", "Nom de la nouvelle mission");
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "button-primary button-compact";
  const etat = document.createElement("p"); etat.className = "small-note"; etat.setAttribute("role", "status");
  const nbAffichees = () => results.querySelectorAll("button[data-crm-siren]:not([hidden])").length;
  const majBouton = () => { btn.textContent = "Tout ajouter à mon CRM (" + nbAffichees() + ")"; nom.hidden = sel.value !== "__nouvelle"; };
  sel.addEventListener("change", majBouton); majBouton();
  btn.addEventListener("click", async () => {
    btn.disabled = true; etat.textContent = "Ajout en cours…";
    try {
      let cible = mission;
      if (sel.value === "__nouvelle") {
        const n = nomMissionValide(nom.value); if (!n) { etat.textContent = "Donnez un nom à la nouvelle mission."; return; }
        const cree = await client.from("client_crm_missions").insert({ nom: n }).select("id,nom").single();
        if (cree.error) { etat.textContent = messageErreurMission(cree.error); return; }
        cible = cree.data;
        const o = document.createElement("option"); o.value = cible.id; o.textContent = cible.nom; sel.insertBefore(o, nv); sel.value = cible.id; majBouton();
      } else cible = missions.find((m) => m.id === sel.value) || mission;
      mission = cible;
      const entrees = [...results.querySelectorAll("button[data-crm-siren]:not([hidden])")].map((b) => {
        const zone = b.closest("article")?.querySelector(".bodacc-contact-resultat");
        return buildEntry({ siren: b.dataset.crmSiren, nom: b.dataset.crmNom, commune: b.dataset.crmCommune, telephone: zone?.dataset.telephone, site_web: zone?.dataset.site });
      }).filter(Boolean);
      const sirens = entrees.map((e) => e.siren);
      const ex = await client.from("client_crm_companies").select("siren").eq("mission_id", cible.id).in("siren", sirens);
      if (ex.error) { etat.textContent = messageErreurCrm(ex.error); return; }
      const { nouvelles, dejaLa } = separerNouvelles(entrees, (ex.data || []).map((r) => r.siren));
      if (nouvelles.length) {
        const ins = await client.from("client_crm_companies").insert(nouvelles.map((e) => ({ ...e, mission_id: cible.id })));
        if (ins.error) { etat.textContent = messageErreurCrm(ins.error) + " Rien n’a été ajouté."; return; }
      }
      memoriserMission(cible.id);
      const ajoutes = new Set(nouvelles.map((e) => e.siren));
      results.querySelectorAll("button[data-crm-siren]").forEach((b) => { if (ajoutes.has(b.dataset.crmSiren)) { b.hidden = true; const n = b.parentElement.querySelector(".bodacc-crm-note"); if (n) n.textContent = "Ajoutée à votre CRM (mission : " + cible.nom + ")."; } });
      etat.replaceChildren(document.createTextNode(nouvelles.length + " entreprise(s) ajoutée(s) à la mission « " + cible.nom + " »" + (dejaLa ? " · " + dejaLa + " déjà présente(s), ignorée(s)" : "") + ". "));
      const lien = document.createElement("a"); lien.href = "suivi-commercial.html"; lien.textContent = "Ouvrir mon CRM →"; etat.append(lien);
      majBouton();
    } catch { etat.textContent = "Action momentanément indisponible. Réessayez."; }
    finally { btn.disabled = false; }
  });
  bloc.append(lab, nom, btn, etat);
  results.insertAdjacentElement("beforebegin", bloc);
}

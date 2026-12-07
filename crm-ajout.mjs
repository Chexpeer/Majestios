// Bouton « Ajouter à mon CRM » des fiches BODACC (membres connectés).
import { sharedClient, sessionToken } from "./visiteur-limite.mjs";
import { buildEntry, messageErreurCrm } from "./crm-perso.mjs";
import { chargerMissionActive } from "./crm-missions.mjs";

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

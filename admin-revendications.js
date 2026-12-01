import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { revendicationMessage } from "./annuaire-batiment-public.mjs";

// Validation à la main des demandes « C'est mon entreprise » (même habilitation que la relecture des annonces).
const box = document.querySelector("#rev-box");
if (box) {
  const supabase = createClient(ANNONCES_SUPABASE.url, ANNONCES_SUPABASE.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  const list = box.querySelector("#rev-list"), status = box.querySelector("#rev-status");
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const say = (m, error = false) => { status.textContent = m; status.classList.toggle("error", error); status.hidden = !m; };
  const card = (c) => {
    const a = el("article", "mod-card");
    a.append(el("p", "admin-kicker", `DEMANDE · SIREN ${c.siren}`), el("h2", "", c.company_name || "Entreprise inconnue"), el("p", "", [c.commune, `Demande du ${new Date(c.created_at).toLocaleDateString("fr-FR")}`].filter(Boolean).join(" · ")));
    a.append(el("p", "mod-contact", "Demandeur : " + [c.claimant_name, c.claimant_role, c.email, c.phone].filter(Boolean).join(" · ")));
    const lien = el("a", "", "Vérifier l'entreprise (annuaire officiel)"); lien.href = `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`; lien.target = "_blank"; lien.rel = "noopener noreferrer";
    const p = el("p", "small-note"); p.append(lien); a.append(p);
    if (c.status !== "pending") { a.append(el("p", "small-note", (c.status === "approved" ? "Approuvée" : "Refusée") + (c.decision_note ? " : " + c.decision_note : ""))); return a; }
    const note = el("input"); note.type = "text"; note.maxLength = 500; note.placeholder = "Motif (obligatoire pour refuser)";
    const label = el("label", "", "Motif"); label.append(note); a.append(label);
    const actions = el("div", "mod-actions"), fb = el("p", "mod-status"); fb.hidden = true;
    for (const [decision, texte] of [["approve", "Approuver"], ["reject", "Refuser"]]) {
      const b = el("button", decision === "approve" ? "mod-publish" : "", texte); b.type = "button";
      b.addEventListener("click", async () => {
        actions.querySelectorAll("button").forEach((x) => { x.disabled = true; });
        const { error } = await supabase.rpc("decide_company_claim", { p_id: c.id, p_decision: decision, p_note: note.value });
        if (error) { fb.hidden = false; fb.classList.add("error"); fb.textContent = revendicationMessage(error); actions.querySelectorAll("button").forEach((x) => { x.disabled = false; }); return; }
        say(`${texte === "Approuver" ? "Fiche rattachée" : "Demande refusée"} (SIREN ${c.siren}).`); await load();
      });
      actions.append(b);
    }
    a.append(actions, fb); return a;
  };
  const load = async () => {
    list.replaceChildren();
    const { data, error } = await supabase.rpc("company_claims_queue", { p_status: "pending", p_limit: 50 });
    if (error) { box.hidden = true; return; }
    box.hidden = false;
    for (const c of data || []) list.append(card(c));
    say((data || []).length ? `${data.length} demande(s) à examiner.` : "Aucune demande de rattachement en attente.");
  };
  supabase.auth.onAuthStateChange(() => { load(); });
  load();
}

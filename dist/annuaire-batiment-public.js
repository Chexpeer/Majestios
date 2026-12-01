import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { sessionToken, rpcHeaders } from "./visiteur-limite.mjs";
import { buildRequest, normalize, totalTexte, METIERS, buildClaim, buildProfile, revendicationMessage } from "./annuaire-batiment-public.mjs";

const root = document.querySelector("#annuaire-batiment");
if (root) {
  const form = root.querySelector("form"), list = root.querySelector("#annuaire-liste"), status = root.querySelector("#annuaire-statut"), more = root.querySelector("#annuaire-plus"), meta = root.querySelector("#annuaire-meta");
  for (const [code, label] of Object.entries(METIERS)) form.elements.metier.append(new Option(label.charAt(0).toUpperCase() + label.slice(1), code));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const rpc = async (name, body) => {
    const r = await fetch(ANNONCES_SUPABASE.url + "/rest/v1/rpc/" + name, { method: "POST", headers: rpcHeaders(await sessionToken()), body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  };
  const claimBox = (c) => {
    const d = el("details", "annonce-contact"); d.append(el("summary", "", "C'est mon entreprise"));
    const f = el("form", "annonce-contact-form"); f.noValidate = true;
    f.innerHTML = '<label class="form-field">Votre nom<input name="nom" maxlength="120" required></label><label class="form-field">Votre fonction dans l\'entreprise<input name="fonction" maxlength="80" placeholder="Ex. : gérant" required></label><label class="form-field">Téléphone (facultatif)<input name="telephone" maxlength="30"></label><label class="form-field"><span><input type="checkbox" name="confirme"> Je confirme représenter cette entreprise.</span></label>';
    const go = el("button", "button-primary button-compact", "Envoyer ma demande"); go.type = "submit";
    const info = el("p", "small-note", ""); info.setAttribute("role", "status");
    f.append(go, info);
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(f).entries());
      const built = buildClaim({ siren: c.siren, nom: v.nom, fonction: v.fonction, telephone: v.telephone, confirme: f.elements.confirme.checked });
      if (!built.ok) { info.textContent = built.erreur; return; }
      go.disabled = true; info.textContent = "Envoi…";
      try { await rpc("claim_company", built.params); info.textContent = "Demande envoyée. MajestiOS la vérifie avant de rattacher la fiche à votre compte."; f.querySelectorAll("input").forEach((i) => { i.disabled = true; }); }
      catch (e) { info.textContent = revendicationMessage(e); go.disabled = false; }
    });
    d.append(f); return d;
  };
  const profileBox = (c, mine) => {
    const d = el("details", "annonce-contact"); d.append(el("summary", "", "Rédiger ma présentation"));
    const f = el("form", "annonce-contact-form"); f.noValidate = true;
    f.innerHTML = '<label class="form-field">Présentation (600 caractères au maximum)<textarea name="presentation" rows="4" maxlength="600"></textarea></label><label class="form-field">Références (une par ligne, cinq au maximum)<textarea name="references" rows="4" maxlength="800"></textarea></label>';
    f.elements.presentation.value = mine.presentation ?? ""; f.elements.references.value = mine.company_references ?? "";
    const go = el("button", "button-primary button-compact", "Envoyer pour relecture"); go.type = "submit";
    const info = el("p", "small-note", mine.status === "pending" ? "En cours de relecture par MajestiOS." : mine.status === "rejected" ? "Refusée" + (mine.decision_note ? " : " + mine.decision_note : "") + ". Vous pouvez corriger et renvoyer." : "Ni coordonnées ni liens dans le texte. MajestiOS relit avant publication ; le texte est présenté comme rédigé par l'entreprise.");
    info.setAttribute("role", "status"); f.append(go, info);
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const built = buildProfile({ siren: c.siren, presentation: f.elements.presentation.value, references: f.elements.references.value });
      if (!built.ok) { info.textContent = built.erreur; return; }
      go.disabled = true; info.textContent = "Envoi…";
      try { await rpc("save_company_profile", built.params); info.textContent = "Envoyé. MajestiOS relit votre texte avant de l'afficher."; }
      catch (e) { info.textContent = revendicationMessage(e); }
      go.disabled = false;
    });
    d.append(f); return d;
  };
  let connecte = false; const miennes = new Map();
  sessionToken().then(async (t) => { connecte = Boolean(t); if (t) { try { for (const m of await rpc("my_verified_companies", {})) miennes.set(m.siren, m); } catch { /* sans importance */ } } });
  let page = 0, loading = false, pending = false;
  const load = async (reset) => {
    if (loading) { if (reset) pending = true; return; }
    const req = buildRequest({ departement: form.elements.departement.value, metier: form.elements.metier.value, page: reset ? 0 : page });
    if (!req) { status.textContent = "Indiquez un département (par exemple 86)."; return; }
    loading = true;
    if (reset) { page = 0; list.replaceChildren(); meta.textContent = ""; }
    status.textContent = "Chargement…"; more.hidden = true;
    try {
      const raw = await rpc("search_building_companies", req), rows = normalize(raw);
      if (reset) meta.textContent = totalTexte(raw, req.p_department, req.p_naf) ?? "";
      for (const c of rows) {
        const card = el("article", "annonce-card");
        card.append(el("h3", "", c.nom), el("p", "", [c.metier, c.lieu].filter(Boolean).join(" · ")), el("p", "small-note", [c.effectif, c.creation].filter(Boolean).join(" · ")));
        const a = el("a", "", "Fiche officielle de l'entreprise"); a.href = c.lien; a.target = "_blank"; a.rel = "noopener noreferrer";
        const p = el("p", "small-note"); p.append(a); card.append(p);
        if (c.verifiee) card.append(el("p", "small-note", "✔ Fiche vérifiée par MajestiOS"));
        if (c.presentation || c.references.length) {
          const bloc = el("div", "annuaire-texte"); bloc.append(el("p", "small-note", "Rédigé par l'entreprise :"));
          if (c.presentation) bloc.append(el("p", "", c.presentation));
          if (c.references.length) { const ul = el("ul", ""); for (const r of c.references) ul.append(el("li", "", r)); bloc.append(ul); }
          card.append(bloc);
        }
        if (c.verifiee && miennes.has(c.siren)) card.append(profileBox(c, miennes.get(c.siren)));
        if (!c.verifiee) card.append(connecte ? claimBox(c) : el("p", "small-note", "Vous dirigez cette entreprise ? Connectez-vous à votre espace pour revendiquer la fiche."));
        list.append(card);
      }
      status.textContent = rows.length || page ? "" : "Aucune entreprise trouvée : essayez un autre métier.";
      more.hidden = rows.length < 20; page += 1;
    } catch { status.textContent = "L'annuaire est momentanément inaccessible."; }
    loading = false;
    if (pending) { pending = false; load(true); }
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); load(true); });
  form.elements.metier.addEventListener("change", () => { if (form.elements.departement.value.trim()) load(true); });
  more.addEventListener("click", () => load(false));
}

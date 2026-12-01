import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { sessionToken, rpcHeaders } from "./visiteur-limite.mjs";
import { buildRequest, normalize, totalTexte, METIERS } from "./annuaire-batiment-public.mjs";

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

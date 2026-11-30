import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { sessionToken, rpcHeaders } from "./visiteur-limite.mjs";
import { buildRequest, normalize, metaText, DESTINATIONS } from "./chantiers-prives-public.mjs";

const root = document.querySelector("#chantiers-prives");
if (root) {
  const form = root.querySelector("form"), list = root.querySelector("#chantiers-liste"), status = root.querySelector("#chantiers-statut"), more = root.querySelector("#chantiers-plus"), meta = root.querySelector("#chantiers-meta");
  for (const [code, label] of Object.entries(DESTINATIONS)) form.elements.destination.append(new Option(label, code));
  let page = 0, loading = false, pending = false;
  const rpc = async (name, body) => {
    const r = await fetch(ANNONCES_SUPABASE.url + "/rest/v1/rpc/" + name, { method: "POST", headers: rpcHeaders(await sessionToken()), body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const load = async (reset) => {
    if (loading) { if (reset) pending = true; return; } loading = true;
    if (reset) { page = 0; list.replaceChildren(); }
    status.textContent = "Chargement…"; more.hidden = true;
    try {
      const rows = normalize(await rpc("list_private_works", buildRequest({ departement: form.elements.departement.value, destination: form.elements.destination.value, page, famille: form.elements.famille.value })));
      for (const c of rows) {
        const card = el("article", "annonce-card");
        if (c.note !== null) { const n = el("p", "chantier-note", `Note ${c.note}/20`); if (c.noteDetail) n.title = c.noteDetail; card.append(n); }
        card.append(el("h3", "", c.nom), el("p", "", [c.type, c.nature, c.surface].filter(Boolean).join(" · ")), el("p", "small-note", [c.lieu, c.date ? `autorisé le ${c.date}` : null].filter(Boolean).join(" · ")));
        if (c.noteDetail) card.append(el("p", "small-note", "Note : " + c.noteDetail));
        list.append(card);
      }
      status.textContent = rows.length || page ? "" : "Aucun chantier trouvé : essayez un autre département.";
      more.hidden = rows.length < 10; page += 1;
    } catch { status.textContent = "Les chantiers privés sont momentanément inaccessibles."; }
    loading = false;
    if (pending) { pending = false; load(true); }
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); load(true); });
  more.addEventListener("click", () => load(false));
  rpc("private_works_meta", {}).then((rows) => { meta.textContent = metaText(rows); }).catch(() => { meta.textContent = metaText(null); });
  load(true);
}

// « Mes veilles » sur la page de résultats : enregistrer la recherche en cours (titulaires d'un espace) et relancer ses veilles.
import { sharedClient, sessionToken } from "./visiteur-limite.mjs";
import { MAX_VEILLES, buildSavedSearch, veilleUrl } from "./veilles.mjs";

const host = document.querySelector("#mes-veilles");
if (host) {
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const params = new URLSearchParams(window.location.search);
  const shown = () => {
    const out = {};
    const list = document.querySelector("#search-active-filters");
    if (list) for (const dt of list.querySelectorAll("dt")) out[dt.textContent.trim()] = dt.nextElementSibling?.textContent.trim() || "";
    return out;
  };
  const render = async () => {
    host.replaceChildren();
    host.append(el("h2", "", "Mes veilles"));
    const token = await sessionToken();
    if (!token) {
      const p = el("p", "", "Retrouvez cette recherche en un clic : ");
      const a = el("a", "", "créez votre espace personnel (gratuit)");
      a.href = "espace-membre.html#creation";
      p.append(a, document.createTextNode(" pour enregistrer vos veilles."));
      host.append(p);
      return;
    }
    const client = await sharedClient();
    if (!client) return;
    const { data, error } = await client.from("saved_searches").select("id,label,category,market,department,query").order("created_at");
    if (error) { host.append(el("p", "veilles-note", "Vos veilles sont momentanément indisponibles.")); return; }
    const veilles = data || [];
    const filters = shown();
    const current = buildSavedSearch(params, { categorie: filters["Catégorie"], departement: filters["Département"] === "Tous les départements" ? "" : filters["Département"] });
    const note = el("p", "veilles-note", "");
    if (current) {
      const save = el("button", "button-primary button-compact", "Enregistrer cette recherche");
      save.type = "button";
      save.addEventListener("click", async () => {
        if (veilles.length >= MAX_VEILLES) { note.textContent = "Vous avez déjà " + MAX_VEILLES + " veilles : supprimez-en une pour en enregistrer une autre."; return; }
        save.disabled = true;
        const { error: insertError } = await client.from("saved_searches").insert(current);
        if (insertError) { save.disabled = false; note.textContent = "La veille n’a pas pu être enregistrée. Réessayez plus tard."; return; }
        render();
      });
      host.append(save);
    }
    host.append(note);
    if (!veilles.length) host.append(el("p", "veilles-note", "Aucune veille enregistrée. Lancez une recherche par catégorie, puis enregistrez-la ici."));
    for (const v of veilles) {
      const row = el("div", "veille-ligne");
      row.append(el("p", "", v.label));
      const see = el("a", "button-primary button-compact", "Voir");
      see.href = veilleUrl(v);
      const del = el("button", "button-primary button-compact", "Supprimer");
      del.type = "button";
      del.addEventListener("click", async () => { await client.from("saved_searches").delete().eq("id", v.id); render(); });
      row.append(see, del);
      host.append(row);
    }
    host.append(el("p", "veilles-note", "L’alerte par e-mail des nouvelles opportunités arrivera prochainement ; en attendant, relancez vos veilles ici."));
  };
  render();
}

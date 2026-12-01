import { ANNONCES_SUPABASE } from "./annonces-config.mjs";
import { sessionToken, rpcHeaders } from "./visiteur-limite.mjs";
import { buildRequest, normalize, entreprisesLocales, METIERS, metaText, buildContactMessage, DESTINATIONS } from "./chantiers-prives-public.mjs";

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
  const lm = el("label", "form-field", "Votre métier"); const sm = el("select", ""); sm.name = "metier"; sm.append(new Option("Tous les métiers", ""));
  for (const [code, label] of Object.entries(METIERS)) sm.append(new Option(label, code));
  lm.append(sm); form.querySelector("button[type=submit]").before(lm);
  const MEMO = "majestios.prise-de-contact";
  const lireMemo = () => { try { return JSON.parse(localStorage.getItem(MEMO) || "{}") || {}; } catch { return {}; } };
  const ecrireMemo = (v) => { try { localStorage.setItem(MEMO, JSON.stringify(v)); } catch { /* sans importance */ } };
  const contactBox = (c) => {
    const d = el("details", "annonce-contact"); d.append(el("summary", "", "Préparer ma prise de contact"));
    const f = el("form", "annonce-contact-form"); f.noValidate = true;
    f.innerHTML = '<label class="form-field">Votre entreprise<input name="entreprise" maxlength="120" required></label><label class="form-field">Votre métier<input name="metier" maxlength="80" placeholder="Ex. : électricité, plomberie, gros œuvre" required></label><label class="form-field">Vos références (une par ligne, facultatif)<textarea name="references" rows="3" maxlength="800"></textarea></label><label class="form-field">Vos coordonnées (facultatif)<input name="contact" maxlength="160" placeholder="Téléphone, e-mail"></label>';
    const memo = lireMemo(); const choisi = METIERS[form.elements.metier.value]; if (choisi) memo.metier = choisi; for (const k of ["entreprise", "metier", "references", "contact"]) if (memo[k]) f.elements[k].value = memo[k];
    const go = el("button", "button-primary button-compact", "Préparer le message"); go.type = "submit";
    const sortie = el("textarea", ""); sortie.rows = 9; sortie.readOnly = true; sortie.hidden = true; sortie.setAttribute("aria-label", "Message à copier");
    const copier = el("button", "button-primary button-compact", "Copier le message"); copier.type = "button"; copier.hidden = true;
    const info = el("p", "small-note", ""); info.setAttribute("role", "status");
    f.append(go, sortie, copier, info);
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(f).entries());
      const msg = buildContactMessage({ chantier: c, ...v });
      if (!msg) { info.textContent = "Indiquez votre entreprise et votre métier."; return; }
      ecrireMemo({ entreprise: v.entreprise, metier: v.metier, references: v.references, contact: v.contact });
      sortie.value = msg; sortie.hidden = false; copier.hidden = false;
      info.textContent = "Relisez, adaptez, puis envoyez-le vous-même au maître d'ouvrage (courrier, LinkedIn ou coordonnées de l'entreprise). Rien n'est envoyé par MajestiOS.";
    });
    copier.addEventListener("click", async () => { try { await navigator.clipboard.writeText(sortie.value); info.textContent = "Message copié."; } catch { sortie.select(); info.textContent = "Sélectionnez le texte et copiez-le (Ctrl+C)."; } });
    d.append(f); return d;
  };
  const locales = new Map();
  const localesDe = (dep) => { if (!dep) return Promise.resolve(null); if (!locales.has(dep)) locales.set(dep, rpc("building_companies_by_trade", { p_department: dep }).catch(() => null)); return locales.get(dep).then((r) => (r ? entreprisesLocales(r, dep, form.elements.metier.value) : null)); };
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
        if (c.detail.length || c.siren) {
          const dt = el("details", "chantier-detail"); dt.append(el("summary", "", "Voir le détail"));
          const ul = el("dl", "chantier-detail-liste");
          for (const [k, v] of c.detail) ul.append(el("dt", "", k), el("dd", "", v));
          if (c.siren) { const dd = el("dd", ""), a = el("a", "", "Fiche officielle de l'entreprise"); a.href = c.siren; a.target = "_blank"; a.rel = "noopener noreferrer"; dd.append(a); ul.append(el("dt", "", "Registre"), dd); }
          dt.append(ul); card.append(dt);
        }
        if (c.dep) { const loc = el("p", "small-note", ""); loc.hidden = true; card.append(loc); localesDe(c.dep).then((t) => { if (t) { loc.textContent = t; loc.hidden = false; } }); }
        card.append(contactBox(c));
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
  sm.addEventListener("change", () => load(true));
  rpc("private_works_meta", {}).then((rows) => { meta.textContent = metaText(rows); }).catch(() => { meta.textContent = metaText(null); });
  load(true);
}

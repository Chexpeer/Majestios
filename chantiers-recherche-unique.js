// Une seule recherche pour les pistes privées : type d'annonce, type de marché, type de bâtiment, département.
// Elle pilote les deux listes existantes (chantiers autorisés, annonces d'entreprises) sans les remplacer.
const chantiers = document.querySelector("#chantiers-prives"), annonces = document.querySelector("#annonces-privees"), mount = document.querySelector("#recherche-privee");
if (chantiers && annonces && mount) {
  const cForm = chantiers.querySelector("form"), aForm = annonces.querySelector("#annonces-filtres");
  const aKind = aForm.elements.kind, cDest = cForm.elements.destination;
  cForm.hidden = true; aForm.hidden = true; cForm.style.display = "none"; aForm.style.display = "none";
  const origine = mount.querySelector("[name=origine]"), marche = mount.querySelector("[name=marche]"), bat = mount.querySelector("[name=batiment]"), dep = mount.querySelector("[name=departement]");
  const fill = (select, options, first) => { select.replaceChildren(new Option(first, "")); for (const [v, l] of options) select.append(new Option(l, v)); };
  const CHANTIERS = [["locaux", "Bâtiments d'activité"], ["logements", "Logements neufs"]];
  const kinds = () => [...aKind.options].filter((o) => o.value).map((o) => [o.value, o.textContent]);
  const sync = () => {
    const o = origine.value;
    chantiers.hidden = o === "annonces"; annonces.hidden = o === "chantiers";
    chantiers.style.display = chantiers.hidden ? "none" : ""; annonces.style.display = annonces.hidden ? "none" : "";
    marche.disabled = o === "";
    if (o === "chantiers" && marche.dataset.mode !== "chantiers") { fill(marche, CHANTIERS, "Tous les chantiers"); marche.dataset.mode = "chantiers"; }
    if (o === "annonces" && marche.dataset.mode !== "annonces") { fill(marche, kinds(), "Toutes les annonces"); marche.dataset.mode = "annonces"; }
    if (o === "") { fill(marche, [], "Choisir d'abord un type d'annonce"); marche.dataset.mode = ""; }
    bat.disabled = !(o === "chantiers" || o === "") || (o === "chantiers" && marche.value === "logements");
    if (bat.disabled) bat.value = "";
  };
  const apply = () => {
    const o = origine.value;
    cForm.elements.departement.value = dep.value; aForm.elements.department.value = dep.value;
    cForm.elements.famille.value = o === "chantiers" || o === "" ? (o === "chantiers" ? marche.value : "") : "";
    cForm.elements.destination.value = bat.disabled ? "" : bat.value;
    aKind.value = o === "annonces" ? marche.value : "";
    if (o !== "annonces") cForm.requestSubmit();
    if (o !== "chantiers") aForm.dispatchEvent(new Event("change", { bubbles: true }));
  };
  fill(bat, [...cDest.options].filter((o) => o.value).map((o) => [o.value, o.textContent]), "Tous les bâtiments");
  origine.addEventListener("change", () => { sync(); apply(); });
  marche.addEventListener("change", () => { sync(); apply(); });
  mount.addEventListener("submit", (e) => { e.preventDefault(); apply(); });
  sync();
}

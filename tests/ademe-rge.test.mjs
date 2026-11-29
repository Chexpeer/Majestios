import { filtrerEmailsSite, memeDomaine } from "../supabase/functions/_shared/mission-fiches-core.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { nettoyerTelephone, nettoyerEmail, classerSite, fusionnerLignes, lireRgeParSiren, lireRgeParSirets, SOURCE_ADEME } from "../supabase/functions/_shared/ademe-rge-core.mjs";
import { runFichesMission } from "../supabase/functions/_shared/mission-fiches-core.mjs";
import { runProspectsMission } from "../supabase/functions/_shared/mission-prospects-core.mjs";

const SIREN = "878676063", SIRET = "87867606300018";
const ligne = (extra = {}) => ({ nom_entreprise: "REGIESOLAIRE", adresse: "98 RUE DES ARTISANS", telephone: "05 49 11 36 80", email: "Contact@RegieSolaire.fr", site_internet: "http://www.regiesolaire.fr", siret: SIRET, code_postal: "86550", commune: "MIGNALOUX", ...extra });
const json = (results) => ({ ok: true, json: async () => ({ results }) });

test("nettoyage : téléphone, e-mail, et site (la fiche Qualit'EnR n'est pas un site d'entreprise)", () => {
  assert.equal(nettoyerTelephone("05 49 11 36 80"), "05 49 11 36 80");
  assert.equal(nettoyerTelephone("12"), null);
  assert.equal(nettoyerEmail(" Contact@RegieSolaire.fr "), "contact@regiesolaire.fr");
  assert.equal(nettoyerEmail("pas un mail"), null);
  assert.deepEqual(classerSite("http://www.regiesolaire.fr"), { site_web: "http://www.regiesolaire.fr/", fiche_qualitenr: null });
  assert.deepEqual(classerSite("https://www.qualit-enr.org/entreprises/ent-pereira"), { site_web: null, fiche_qualitenr: "https://www.qualit-enr.org/entreprises/ent-pereira" });
  assert.deepEqual(classerSite("http://localhost/x"), { site_web: null, fiche_qualitenr: null });
  assert.deepEqual(classerSite(""), { site_web: null, fiche_qualitenr: null });
});

test("plusieurs lignes d'un même établissement : première valeur non vide de chaque champ", () => {
  const par = fusionnerLignes([ligne({ telephone: "", email: "" }), ligne({ telephone: "06 11 22 33 44" }), { siret: "pas-un-siret" }]);
  assert.equal(par.size, 1);
  const r = par.get(SIRET);
  assert.equal(r.telephone, "06 11 22 33 44"); assert.equal(r.email, "contact@regiesolaire.fr");
});

test("lireRgeParSiren : interroge par SIREN, choisit l'établissement du code postal, null si absent, erreur si l'ADEME est en panne", async () => {
  const vus = [];
  const f = async (url) => { vus.push(url.searchParams.get("qs")); return json([ligne(), ligne({ siret: "87867606300026", code_postal: "75001", email: "paris@regiesolaire.fr" })]); };
  const r = await lireRgeParSiren(SIREN, { fetchImpl: f, codePostal: "75001" });
  assert.equal(vus[0], `siret:${SIREN}*`); assert.equal(r.email, "paris@regiesolaire.fr"); assert.equal(r.source, SOURCE_ADEME); assert.equal(r.etablissements_rge, 2);
  assert.equal(await lireRgeParSiren(SIREN, { fetchImpl: async () => json([]) }), null);
  await assert.rejects(lireRgeParSiren(SIREN, { fetchImpl: async () => ({ ok: false, status: 503 }) }));
  assert.equal(await lireRgeParSiren("12", { fetchImpl: f }), null);
});

test("lot de SIRET : paquets de 20, panne comptée sans exception", async () => {
  const sirets = Array.from({ length: 45 }, (_, i) => String(10000000000000 + i));
  let n = 0; const f = async () => { n++; if (n === 2) return { ok: false, status: 500 }; return json([ligne({ siret: sirets[0] })]); };
  const r = await lireRgeParSirets(sirets, { fetchImpl: f, pauseMs: 0 });
  assert.equal(n, 3); assert.equal(r.erreurs, 1); assert.equal(r.coordonnees.size, 1);
});

const annuaire = (siren = SIREN) => ({ ok: true, json: async () => ({ results: [{ siren, nom_complet: "REGIE SOLAIRE", dirigeants: [], siege: { siret: SIRET } }] }) });
function reseau({ rge, google = null, site = null }) {
  const appels = [];
  const f = async (url, opts) => {
    const h = url.hostname; appels.push(h);
    if (h === "data.ademe.fr") return rge === "panne" ? { ok: false, status: 503 } : json(rge);
    if (h === "recherche-entreprises.api.gouv.fr") return annuaire();
    if (h === "places.googleapis.com") return { ok: true, json: async () => ({ places: google ? [google] : [] }) };
    return site ? { ok: true, headers: { get: () => "text/html" }, text: async () => site } : { ok: false };
  };
  f.appels = appels; return f;
}

test("fiches : l'ADEME suffit → ni Google ni lecture de site, provenance ADEME sur chaque champ", async () => {
  const f = reseau({ rge: [ligne()] });
  const r = await runFichesMission({ entreprises: [{ siren: SIREN, nom: "REGIE SOLAIRE", commune: "MIGNALOUX", code_postal: "86550" }] }, { fetchImpl: f, pauseMs: 0, googleKey: "cle" });
  const fi = r.fiches[0];
  assert.equal(fi.telephone, "05 49 11 36 80"); assert.equal(fi.telephone_source, SOURCE_ADEME);
  assert.deepEqual(fi.emails, ["contact@regiesolaire.fr"]); assert.equal(fi.email_source, SOURCE_ADEME);
  assert.equal(fi.site_web, "http://www.regiesolaire.fr/"); assert.equal(fi.site_source, SOURCE_ADEME);
  assert.equal(fi.adresse, "98 RUE DES ARTISANS 86550 MIGNALOUX"); assert.equal(fi.adresse_source, SOURCE_ADEME);
  assert.ok(!f.appels.includes("places.googleapis.com"), "Google non appelé");
  assert.ok(!f.appels.includes("www.regiesolaire.fr"), "site non lu");
  assert.ok(fi.sources.some((s) => /ADEME/.test(s))); assert.deepEqual(r.manquant, []);
});

test("fiches : fiche Qualit'EnR = pas un site, jamais lue ; le site manquant ne déclenche pas Google (priorité aux coordonnées)", async () => {
  const f = reseau({ rge: [ligne({ site_internet: "https://www.qualit-enr.org/entreprises/regie" })], google: { id: "p1", displayName: { text: "Regie Solaire" }, formattedAddress: "86550 Mignaloux", websiteUri: "https://www.regiesolaire.fr" } });
  const r = await runFichesMission({ entreprises: [{ siren: SIREN, nom: "REGIE SOLAIRE", commune: "MIGNALOUX", code_postal: "86550" }] }, { fetchImpl: f, pauseMs: 0, googleKey: "cle" });
  const fi = r.fiches[0];
  assert.ok(!f.appels.includes("www.qualit-enr.org")); assert.ok(!f.appels.includes("places.googleapis.com"));
  assert.equal(fi.ademe.fiche_qualitenr, "https://www.qualit-enr.org/entreprises/regie");
  assert.equal(fi.site_web, null); assert.equal(fi.telephone, "05 49 11 36 80"); assert.deepEqual(fi.emails, ["contact@regiesolaire.fr"]);
});

test("fiches : téléphone manquant chez l'ADEME → Google le complète, la provenance le dit, l'e-mail ADEME reste", async () => {
  const f = reseau({ rge: [ligne({ telephone: "" })], google: { id: "p1", displayName: { text: "Regie Solaire" }, formattedAddress: "86550 Mignaloux", nationalPhoneNumber: "09 99 99 99 99" } });
  const r = await runFichesMission({ entreprises: [{ siren: SIREN, nom: "REGIE SOLAIRE", commune: "MIGNALOUX", code_postal: "86550" }] }, { fetchImpl: f, pauseMs: 0, googleKey: "cle" });
  const fi = r.fiches[0];
  assert.equal(fi.telephone, "09 99 99 99 99"); assert.equal(fi.telephone_source, "Google Maps"); assert.equal(fi.email_source, SOURCE_ADEME);
});

test("fiches : entreprise absente de la liste RGE ou ADEME en panne → Google puis site, comme avant", async () => {
  const html = '<a href="mailto:info@exemple-btp.fr">écrire</a> 04 11 22 33 44';
  for (const rge of [[], "panne"]) {
    const f = reseau({ rge, google: { id: "p1", displayName: { text: "Regie Solaire" }, formattedAddress: "86550 Mignaloux", websiteUri: "https://www.exemple-btp.fr" }, site: html });
    const r = await runFichesMission({ entreprises: [{ siren: SIREN, nom: "REGIE SOLAIRE", commune: "MIGNALOUX", code_postal: "86550" }] }, { fetchImpl: f, pauseMs: 0, googleKey: "cle" });
    const fi = r.fiches[0];
    assert.match(fi.ademe.statut, rge === "panne" ? /indisponible/ : /non trouvé/);
    assert.deepEqual(fi.emails, ["info@exemple-btp.fr"]); assert.equal(fi.email_source, "site de l'entreprise");
    assert.equal(fi.telephone_source, "site de l'entreprise");
  }
});

test("prospects : coordonnées ADEME ajoutées avec provenance ; l'ADEME en panne n'interrompt pas la mission", async () => {
  const mk = (i) => ({ siren: String(100000000 + i), nom_complet: "ENT " + i, activite_principale: "43.22B", siege: { siret: String(10000000000000 + i), activite_principale: "43.22B", etat_administratif: "A", departement: "81", est_siege: true, code_postal: "81000", libelle_commune: "ALBI" } });
  const base = async (url) => ({ ok: true, json: async () => ({ results: url.searchParams.get("page") === "1" ? [mk(1), mk(2)] : [] }) });
  const ok = async (url) => url.hostname === "data.ademe.fr" ? json([ligne({ siret: "10000000000001", email: "a@ent1.fr", telephone: "05 63 00 00 01" })]) : base(url);
  const r = await runProspectsMission({ naf: "43.22B", departement: "81", limite: 20 }, { fetchImpl: ok, pauseMs: 0 });
  const e1 = r.entreprises.find((e) => e.siren === "100000001"), e2 = r.entreprises.find((e) => e.siren === "100000002");
  assert.equal(e1.email, "a@ent1.fr"); assert.equal(e1.coordonnees_source, SOURCE_ADEME); assert.equal(e2.email, null);
  assert.ok(r.sources.some((s) => /ADEME/.test(s))); assert.ok(r.manquant.includes("email"));
  const panne = async (url) => url.hostname === "data.ademe.fr" ? { ok: false, status: 503 } : base(url);
  const p = await runProspectsMission({ naf: "43.22B", departement: "81", limite: 20 }, { fetchImpl: panne, pauseMs: 0 });
  assert.equal(p.nombre, 2); assert.equal(p.coordonnees_ademe.erreurs, 1); assert.ok(!p.sources.some((s) => /ADEME/.test(s)));
});

test("e-mails du site : domaine de l'entreprise d'abord, boîtes personnelles ensuite, jamais un tiers (webflow…)", () => {
  assert.deepEqual(filtrerEmailsSite(["jade@alterna-energie.fr", "contact@webflow.com", "haulogy_contact@haulogy.net"], "www.alterna-energie.fr".replace(/^www\./, "")), ["jade@alterna-energie.fr"]);
  assert.deepEqual(filtrerEmailsSite(["contact@webflow.com", "dupont@orange.fr"], "plomberie-x.fr"), ["dupont@orange.fr"]);
  assert.deepEqual(filtrerEmailsSite(["contact@webflow.com"], "plomberie-x.fr"), []);
  assert.ok(memeDomaine("a@mail.entreprise.fr", "entreprise.fr"));
});

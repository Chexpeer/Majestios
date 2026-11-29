import test from "node:test";
import assert from "node:assert/strict";
import { departementsAvis, noteAppelOffres, classerAppels, piecesAPreparer, resoudreMetier, joursRestants, departementAvis } from "../chances-ao-core.mjs";

const NOW = new Date("2026-11-28T10:00:00Z");
const ent = { naf: "43.22A", departement: "81", mots: undefined };
const jour = (n) => new Date(NOW.getTime() + n * 86400000).toISOString();

test("avis dans le département, métier cité, 30 jours : note maximale", () => {
  const s = noteAppelOffres({ objet: "Travaux de plomberie école", code_departement_prestation: "81", datelimitereponse: jour(30) }, ent, NOW);
  assert.equal(s.note, 20);
  assert.deepEqual(s.criteres.map((c) => c.cle), ["metier", "proximite", "delai"]);
});

test("avis hors région, métier non cité, délai très court : note basse", () => {
  const s = noteAppelOffres({ objet: "Fourniture de papier", code_departement: "59", datelimitereponse: jour(2) }, ent, NOW);
  assert.ok(s.note < 8, String(s.note));
});

test("date limite absente : critère non évalué, exclu du calcul", () => {
  const s = noteAppelOffres({ objet: "Plomberie", code_departement_prestation: "81" }, ent, NOW);
  assert.equal(s.criteres.find((c) => c.cle === "delai").etat, "non évalué");
  assert.equal(s.note, 20);
});

test("région : un département voisin vaut 3/5", () => {
  const s = noteAppelOffres({ objet: "Plomberie", code_departement_prestation: "31", datelimitereponse: jour(30) }, ent, NOW);
  assert.equal(s.criteres.find((c) => c.cle === "proximite").points, 3);
});

test("classement : expirés écartés, doublons retirés, meilleure note d'abord", () => {
  const r = classerAppels([
    { idweb: "a", objet: "Plomberie", code_departement: "81", datelimitereponse: jour(30) },
    { idweb: "a", objet: "Plomberie", code_departement: "81", datelimitereponse: jour(30) },
    { idweb: "b", objet: "Papier", code_departement: "59", datelimitereponse: jour(30) },
    { idweb: "c", objet: "Plomberie", code_departement: "81", datelimitereponse: jour(-3) }
  ], ent, NOW);
  assert.deepEqual(r.map((x) => x.avis.idweb), ["a", "b"]);
});

test("pièces : travaux ajoute assurances et qualifications, services non", () => {
  const travaux = piecesAPreparer({ type_marche: "TRAVAUX" }).map((p) => p.id);
  const services = piecesAPreparer({ type_marche: "SERVICES" }).map((p) => p.id);
  assert.ok(travaux.includes("assurances") && travaux.includes("qualifications"));
  assert.ok(!services.includes("assurances"));
  assert.ok(services.includes("memoire") && services.includes("candidature"));
});

test("métier saisi : mot connu, code NAF, code inconnu, mots libres", () => {
  assert.equal(resoudreMetier("plomberie").naf, "43.22A");
  assert.equal(resoudreMetier("4322a").naf, "43.22A");
  assert.match(resoudreMetier("99.99Z").erreur, /pas encore reconnu/);
  const libre = resoudreMetier("charpente et désamiantage");
  assert.equal(libre.naf, null);
  assert.deepEqual(libre.mots, ["charpente", "désamiantage"]);
  assert.match(resoudreMetier("ab").erreur, /3 lettres/);
});

test("jours restants et département de l'avis", () => {
  assert.equal(joursRestants({ datelimitereponse: jour(5) }, NOW), 5);
  assert.equal(joursRestants({}, NOW), null);
  assert.equal(departementAvis({ code_departement_prestation: '["69","01"]' }), "69");
});

test("départements en liste, sans zéro initial, le vôtre prioritaire", () => {
  const avis = { code_departement: ["5", "1", "81", "69"] };
  assert.deepEqual(departementsAvis(avis), ["05", "01", "81", "69"]);
  assert.equal(departementAvis(avis, "81"), "81");
  assert.equal(departementAvis(avis, "01"), "01");
  assert.equal(departementAvis({ code_departement: ["59"] }, "81"), "59");
});

import { exigencesAvis, evaluerDossier } from "../chances-ao-core.mjs";
const avisFNS = (cap) => ({ idweb: "x", donnees: JSON.stringify({ FNSimple: { initial: { procedure: cap } } }) });

test("exigences : RGE, Qualibat, chiffre d'affaires et références lus dans l'avis, avec la phrase citée", () => {
  const a = avisFNS({ capaciteEcoFin: "Déclaration du chiffre d'affaires global. Chiffre d'affaires minimum de 300 000 €.", capaciteTech: "Qualification RGE exigée. Qualibat ou équivalent. Liste des travaux exécutés ces cinq dernières années." });
  const { exigences, renvoiReglement } = exigencesAvis(a);
  assert.deepEqual(exigences.map((e) => e.cle).sort(), ["ca", "qualibat", "references", "rge"]);
  assert.equal(exigences.find((e) => e.cle === "ca").seuil, 300000);
  assert.match(exigences.find((e) => e.cle === "rge").extrait, /RGE/);
  assert.equal(renvoiReglement, false);
});

test("avis qui renvoie au règlement : rien n'est inventé, la ligne est « à vérifier »", () => {
  const d = evaluerDossier(avisFNS({ capaciteEcoFin: "Cf. RC", capaciteTech: "Renvoi au règlement de la consultation", capaciteExercice: "Cf. RC" }), {});
  assert.equal(d.lignes.length, 1);
  assert.equal(d.lignes[0].statut, "vérifier");
  assert.equal(d.verdict.niveau, "verifier");
});

test("dossier : manque RGE et références → verdict « il vous manque »", () => {
  const a = avisFNS({ capaciteTech: "Qualification RGE exigée. Références de travaux comparables." });
  const d = evaluerDossier(a, { qualifs: {}, references: 0 });
  assert.equal(d.verdict.niveau, "manque");
  assert.match(d.verdict.texte, /qualification rge/);
  assert.match(d.verdict.texte, /références/);
});

test("dossier : RGE vérifié ADEME et références → ok ; seuil de CA comparé", () => {
  const a = avisFNS({ capaciteEcoFin: "Chiffre d'affaires minimum de 300 000 €.", capaciteTech: "Qualification RGE exigée. Références comparables." });
  const ok = evaluerDossier(a, { qualifs: { rge: "verifie" }, ca: { montant: 500000, source: "annuaire" }, references: 3 });
  assert.equal(ok.verdict.niveau, "ok");
  assert.match(ok.lignes.find((l) => l.cle === "rge").detail, /ADEME/);
  const bas = evaluerDossier(a, { qualifs: { rge: "verifie" }, ca: { montant: 100000, source: "declare" }, references: 3 });
  assert.equal(bas.verdict.niveau, "manque");
  assert.match(bas.verdict.texte, /chiffre d'affaires/);
});

test("eForms : critères de sélection lus dans la structure européenne", () => {
  const d = JSON.stringify({ "cac:TenderingTerms": { "cac:TendererQualificationRequest": { "cbc:Description": [{ "#text": "Certificats de qualifications professionnelles Qualibat ou équivalent, Qualifelec ou équivalent" }] } } });
  const { exigences } = exigencesAvis({ donnees: d });
  assert.ok(exigences.some((e) => e.cle === "qualibat") && exigences.some((e) => e.cle === "qualifelec"));
});

test("qualification non précisée : jamais validée automatiquement", () => {
  const d = evaluerDossier(avisFNS({ capaciteTech: "Les certificats de qualification professionnelle, le cas échéant." }), { qualifs: { qualibat: "verifie" } });
  assert.equal(d.lignes[0].statut, "vérifier");
  assert.equal(d.verdict.niveau, "verifier");
});

import { ligneSuivi, STATUTS_SUIVI } from "../chances-ao-core.mjs";
test("ligne de suivi : repères de l'avis, verdict conservé, lien non https écarté", () => {
  const avis = { idweb: "26-1", objet: "Travaux", nomacheteur: "Ville", code_departement: ["73", "81"], datelimitereponse: "2027-01-08T11:00:00+00:00", type_marche: ["TRAVAUX"], url_avis: "javascript:alert(1)" };
  const l = ligneSuivi(avis, { verdict: { niveau: "manque", texte: "Il vous manque : rge." }, lignes: [{ label: "RGE", statut: "manquant", detail: "x" }] }, "81");
  assert.equal(l.reference, "26-1"); assert.equal(l.source, "BOAMP"); assert.equal(l.department, "81");
  assert.equal(l.deadline, "2027-01-08T11:00:00.000Z"); assert.equal(l.official_url, null);
  assert.equal(l.verdict.niveau, "manque"); assert.equal(l.verdict.type_marche, "TRAVAUX"); assert.equal(l.verdict.lignes.length, 1);
  assert.equal(ligneSuivi({ objet: "x" }, {}, "81"), null);
  assert.deepEqual(Object.keys(STATUTS_SUIVI), ["suivi", "en_preparation", "depose", "abandonne"]);
});

import { ligneFiche, depuisFiche } from "../chances-ao-core.mjs";
test("fiche entreprise : seules les qualifications déclarées ou vérifiées sont gardées, aller-retour sans perte", () => {
  const ent = { siren: "123456789", nom: "Plomberie Test", departement: "81", metier: "Plomberie – sanitaire" };
  const l = ligneFiche(ent, { qualifs: { rge: "verifie", qualibat: "declare", qualifelec: undefined }, ca: { montant: 500000.4, source: "annuaire" }, references: 2, decennale: "oui" });
  assert.deepEqual(l.qualifs, { rge: true, qualibat: true });
  assert.equal(l.siren, "123456789"); assert.equal(l.revenue, 500000); assert.equal(l.references_level, 2); assert.equal(l.company_name, "Plomberie Test");
  const p = depuisFiche({ ...l });
  assert.deepEqual(p.qualifs, { rge: "declare", qualibat: "declare" });
  assert.equal(p.ca.montant, 500000); assert.equal(p.references, 2); assert.equal(p.decennale, "oui"); assert.equal(p.departement, "81");
  const sans = ligneFiche({ siren: "", nom: "Votre recherche", departement: "69", metier: "plomberie" }, { qualifs: {}, references: 9, decennale: "peut-être" });
  assert.equal(sans.siren, null); assert.equal(sans.company_name, null); assert.equal(sans.references_level, 0); assert.equal(sans.decennale, null);
  assert.equal(depuisFiche(null), null);
});

import { CATALOGUE_QUALIFS } from "../chances-ao-core.mjs";
test("certifications de tous métiers : catalogue, ISO dynamique, champ libre, aller-retour fiche", () => {
  const avis = (t) => avisFNS({ capaciteTech: t });
  const statut = (a, p, cle) => evaluerDossier(a, p).lignes.find((l) => l.cle === cle)?.statut;
  const a1 = avis("Le candidat devra justifier d'une certification ISO 9001 et d'une certification MASE.");
  assert.equal(statut(a1, { qualifs: {}, autres: [] }, "iso9001"), "manquant");
  assert.equal(statut(a1, { qualifs: { iso9001: "declare" } }, "iso9001"), "ok");
  assert.equal(statut(a1, { qualifs: {}, autres: ["MASE"] }, "mase"), "ok");
  const a2 = avis("Certification ISO 27001 exigée.");
  assert.equal(statut(a2, { qualifs: {}, autres: [] }, "iso27001"), "manquant");
  assert.equal(statut(a2, { qualifs: {}, autres: ["ISO 27001"] }, "iso27001"), "ok");
  assert.ok(CATALOGUE_QUALIFS.length >= 14);
  const l = ligneFiche({ siren: "", nom: "x", departement: "81", metier: "plomberie" }, { qualifs: { mase: "declare", bidon: "declare" }, autres: ["Qualigaz", " ", "Qualigaz", "ab"] });
  assert.deepEqual(l.qualifs, { mase: true, autres: ["Qualigaz"] });
  const p = depuisFiche({ ...l });
  assert.deepEqual(p.qualifs, { mase: "declare" }); assert.deepEqual(p.autres, ["Qualigaz"]);
});

import { dossierCandidature } from "../chances-ao-core.mjs";
test("trame de dossier : préremplie par la fiche, ce qui manque est signalé, rien d'inventé", () => {
  const suivi = { title: "Rénovation école", buyer: "Mairie", deadline: "2027-01-08T11:00:00Z", pieces: {}, verdict: { type_marche: "TRAVAUX", lignes: [{ cle: "mase", label: "Certification MASE", statut: "manquant", detail: "Non déclarée" }] } };
  const t = dossierCandidature(suivi, { siren: "123456789", nom: "Plomberie Test", metier: "plomberie", departement: "81", qualifs: { mase: "declare" }, autres: ["Qualigaz"], ca: { montant: 500000, source: "annuaire" }, references: 2, decennale: "oui" });
  assert.match(t, /Plomberie Test/); assert.match(t, /MASE \(sécurité\), Qualigaz/); assert.match(t, /\[MANQUE\] Certification MASE/); assert.match(t, /500[\s ]000 € \(publié/); assert.match(t, /MÉMOIRE TECHNIQUE/);
  const vide = dossierCandidature(suivi, null);
  assert.match(vide, /Raison sociale : à compléter/); assert.match(vide, /aucun déclaré/);
});

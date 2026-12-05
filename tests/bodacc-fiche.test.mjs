import test from "node:test";
import assert from "node:assert/strict";
import { extraitLisible, identite, sirenOf, ficheOfficielleUrl, rechercheWebUrl } from "../bodacc-fiche.mjs";

test("un extrait JSON devient une phrase lisible, avec les dates en français", () => {
  const acte = JSON.stringify({ descriptif: "immatriculation suite à transfert de son siège social hors ressort.", dateImmatriculation: "2026-12-01", dateCommencementActivite: "2026-06-26", immatriculation: { categorieImmatriculation: "Immatriculation d'une personne morale suite à transfert de son siège social" } });
  assert.equal(extraitLisible({ acte }), "Immatriculation suite à transfert de son siège social hors ressort. Immatriculation d'une personne morale suite à transfert de son siège social. Immatriculation le 1er décembre 2026. Début d’activité le 26 juin 2026.");
});
test("création sans activité et texte brut simple", () => {
  assert.equal(extraitLisible({ acte: { descriptif: "Cette société n'exerce aucune activité.", creation: { categorieCreation: "Immatriculation d'une personne morale (B, D) sans activité" } } }), "Cette société n'exerce aucune activité. Immatriculation d'une personne morale (B, D) sans activité.");
  assert.equal(extraitLisible({ modificationsgenerales: "Modification survenue sur l'administration" }), "Modification survenue sur l'administration.");
  assert.equal(extraitLisible({}), "");
  assert.equal(extraitLisible({ acte: "{pas du json" }), "{pas du json.");
});
test("identité : forme juridique, capital, dirigeants sans noms d'usage, adresse du siège", () => {
  const listepersonnes = JSON.stringify({ personne: { typePersonne: "pm", denomination: "LE FOURNIL DE MERYL", formeJuridique: "Société à Responsabilité Limitée", capital: { montantCapital: "1000.00", devise: "EUR" }, administration: "Gérant : PRESI Adrien Valentin Mathias nom d'usage : PRESI. Gérant : LAM Léna nom d'usage : LAM", adresseSiegeSocial: { numeroVoie: "55", typeVoie: "Route", nomVoie: "De Grasse", codePostal: "06560", ville: "Valbonne" } } });
  const id = identite({ listepersonnes });
  assert.equal(id.forme, "Société à Responsabilité Limitée");
  assert.equal(id.capital.replace(/\s/g, " "), "1 000 €");
  assert.equal(id.dirigeants, "Gérant : PRESI Adrien Valentin Mathias. Gérant : LAM Léna");
  assert.equal(id.adresse, "55 Route De Grasse, 06560 Valbonne");
});
test("identité : champs absents ou illisibles donnent des chaînes vides, personne physique et établissement", () => {
  assert.deepEqual(identite({}), { forme: "", capital: "", dirigeants: "", adresse: "" });
  assert.deepEqual(identite({ listepersonnes: "n'importe quoi" }), { forme: "", capital: "", dirigeants: "", adresse: "" });
  const pp = identite({ listepersonnes: { personne: { typePersonne: "pp", prenom: "Marie", nom: "Durand" } }, listeetablissements: { etablissement: { adresse: { codePostal: "75001", ville: "Paris" } } } });
  assert.equal(pp.dirigeants, "Marie Durand"); assert.equal(pp.adresse, "75001 Paris");
});
test("SIREN et liens", () => {
  assert.equal(sirenOf({ registre: ["133374033", "133 374 033"] }), "133374033");
  assert.equal(sirenOf({ registre: "123" }), ""); assert.equal(sirenOf({}), "");
  assert.equal(ficheOfficielleUrl("133374033"), "https://annuaire-entreprises.data.gouv.fr/entreprise/133374033");
  assert.equal(ficheOfficielleUrl("12"), "");
  assert.equal(rechercheWebUrl("LE FOURNIL", "Valbonne"), "https://www.google.com/search?q=LE%20FOURNIL%20Valbonne%20t%C3%A9l%C3%A9phone");
  assert.equal(rechercheWebUrl("", ""), "");
});

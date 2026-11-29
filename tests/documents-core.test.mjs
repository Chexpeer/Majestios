import test from "node:test";
import assert from "node:assert/strict";
import { validerFichier, nomSur, cheminStockage, statutValidite, piecesManquantes, piecesPerimees, tailleLisible, libelleType } from "../documents-core.mjs";

const AUJ = new Date("2026-11-29T10:00:00Z");

test("validerFichier : formats, taille, fichier vide", () => {
  assert.equal(validerFichier({ type: "application/pdf", size: 5000 }), null);
  assert.equal(validerFichier({ type: "image/png", size: 5000 }), null);
  assert.match(validerFichier({ type: "application/zip", size: 5000 }), /Formats acceptés/);
  assert.match(validerFichier({ type: "application/pdf", size: 0 }), /vide/);
  assert.match(validerFichier({ type: "application/pdf", size: 11 * 1024 * 1024 }), /10 Mo/);
  assert.match(validerFichier(undefined), /Choisissez/);
});

test("nomSur : pas d'accent, d'espace ni de séparateur de dossier", () => {
  assert.equal(nomSur("Kbis été 2026.pdf"), "Kbis-ete-2026.pdf");
  assert.ok(!nomSur("../../etc/passwd").includes("/"));
  assert.ok(!nomSur("../../etc/passwd").startsWith("."));
  assert.equal(nomSur(""), "document");
  assert.ok(nomSur("a".repeat(500) + ".pdf").length <= 80);
  const c = cheminStockage("u1", "d1", "Mon fichier.pdf");
  assert.equal(c, "u1/d1-Mon-fichier.pdf");
});

test("statutValidite : périmé, bientôt, valide, inconnue", () => {
  assert.equal(statutValidite("2026-11-28", AUJ), "perime");
  assert.equal(statutValidite("2026-11-29", AUJ), "bientot");
  assert.equal(statutValidite("2026-12-20", AUJ), "bientot");
  assert.equal(statutValidite("2027-06-01", AUJ), "valide");
  assert.equal(statutValidite(null, AUJ), "inconnue");
  assert.equal(statutValidite("pas une date", AUJ), "inconnue");
});

test("piecesManquantes : décennale remplaçable par la RC pro, pièces périmées ignorées", () => {
  assert.deepEqual(piecesManquantes([], AUJ), ["kbis", "urssaf", "fiscale", "decennale"]);
  const ok = [{ kind: "kbis" }, { kind: "urssaf" }, { kind: "fiscale" }, { kind: "rc_pro" }];
  assert.deepEqual(piecesManquantes(ok, AUJ), []);
  const perime = [{ kind: "kbis", valid_until: "2026-01-01" }, ...ok.slice(1)];
  assert.deepEqual(piecesManquantes(perime, AUJ), ["kbis"]);
  assert.equal(piecesPerimees(perime, AUJ).length, 1);
});

test("libellés et tailles", () => {
  assert.equal(libelleType("urssaf"), "Attestation de vigilance URSSAF");
  assert.equal(libelleType("inconnu"), "Autre pièce");
  assert.equal(tailleLisible(500), "1 Ko");
  assert.equal(tailleLisible(3 * 1024 * 1024), "3,0 Mo");
});

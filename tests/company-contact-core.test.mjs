import test from "node:test";
import assert from "node:assert/strict";
import { LIMITE_JOUR, validateContactInput, simplifierFiche, trouverCoordonnees, chercherReel } from "../supabase/functions/_shared/company-contact-core.mjs";

const input = { siren: "133 374 033", nom: "LE FOURNIL DE MERYL", commune: "Valbonne", code_postal: "06560" };
const fiche = { siren: "133374033", nom: "LE FOURNIL DE MERYL", telephone: "04 93 00 00 00", telephone_source: "Google Maps", emails: [], sources: ["Google Maps"], google: { statut: "correspondance probable", telephone: "04 93 00 00 00", lien_google_maps: "https://maps.google.com/?cid=1" } };

test("entrée : SIREN à 9 chiffres obligatoire", () => {
  assert.equal(validateContactInput({ siren: "12" }).ok, false);
  assert.equal(validateContactInput(null).ok, false);
  assert.equal(validateContactInput(input).value.siren, "133374033");
});
test("on ne montre que ce qui a été trouvé, avec sa source", () => {
  const s = simplifierFiche(fiche);
  assert.equal(s.telephone, "04 93 00 00 00"); assert.equal(s.telephone_source, "Google Maps"); assert.equal(s.confiance, "correspondance probable");
  assert.deepEqual(simplifierFiche({}).emails, []);
});
test("une entreprise déjà cherchée vient de la mémoire : pas de nouvelle recherche, pas de décompte", async () => {
  let cherche = 0, stocke = 0;
  const r = await trouverCoordonnees({ input, userId: "u", etat: async () => ({ cached: simplifierFiche(fiche), collected_on: "2026-12-01", used_today: 99 }), stocker: async () => { stocke++; }, chercher: async () => { cherche++; } , maintenant: new Date("2026-12-05") });
  assert.equal(r.ok, true); assert.equal(r.memoire, true); assert.equal(cherche, 0); assert.equal(stocke, 0);
});
test("limite quotidienne par membre : refus clair, aucune recherche", async () => {
  let cherche = 0;
  const r = await trouverCoordonnees({ input, userId: "u", etat: async () => ({ cached: null, used_today: LIMITE_JOUR }), stocker: async () => {}, chercher: async () => { cherche++; } });
  assert.deepEqual(r, { ok: false, error: "DAILY_LIMIT", limite: LIMITE_JOUR }); assert.equal(cherche, 0);
});
test("première recherche : on cherche une fois, on stocke, on rend le résultat", async () => {
  let stocke = null;
  const r = await trouverCoordonnees({ input, userId: "u", etat: async () => ({ cached: null, used_today: 0 }), stocker: async (u, s, f) => { stocke = { u, s, f }; }, chercher: async () => ({ fiches: [fiche] }) });
  assert.equal(r.ok, true); assert.equal(r.memoire, false); assert.equal(stocke.s, "133374033"); assert.equal(stocke.f.telephone, "04 93 00 00 00");
});
test("fiche vide en mémoire : on ne la refait qu'après 30 jours", async () => {
  const vide = simplifierFiche({ siren: "133374033" });
  let cherche = 0;
  const base = { input, userId: "u", stocker: async () => {}, chercher: async () => { cherche++; return { fiches: [fiche] }; } };
  const recent = await trouverCoordonnees({ ...base, etat: async () => ({ cached: vide, collected_on: "2026-11-20", used_today: 0 }), maintenant: new Date("2026-12-05") });
  assert.equal(recent.memoire, true); assert.equal(cherche, 0);
  const ancien = await trouverCoordonnees({ ...base, etat: async () => ({ cached: vide, collected_on: "2026-10-01", used_today: 0 }), maintenant: new Date("2026-12-05") });
  assert.equal(ancien.memoire, false); assert.equal(cherche, 1);
});
test("échec de la recherche : erreur claire", async () => {
  const r = await trouverCoordonnees({ input, userId: "u", etat: async () => ({ cached: null, used_today: 0 }), stocker: async () => {}, chercher: async () => ({ fiches: [] }) });
  assert.deepEqual(r, { ok: false, error: "LOOKUP_FAILED" });
});

test("recherche réelle : Google seulement, erreur Google non mémorisée, clé absente = échec", async () => {
  const ok = await chercherReel({ googleKey: "k", fetchImpl: async () => ({ ok: true, json: async () => ({ places: [{ id: "p", displayName: { text: "LE FOURNIL DE MERYL" }, formattedAddress: "1 rue, 06560 Valbonne", googleMapsUri: "https://maps.google.com/?cid=1", nationalPhoneNumber: "04 93 00 00 00" }] }) }) })(input2);
  assert.equal(ok.fiches[0].telephone, "04 93 00 00 00"); assert.equal(ok.fiches[0].telephone_source, "Google Maps");
  const ko = await chercherReel({ googleKey: "k", fetchImpl: async () => ({ ok: false, status: 500 }) })(input2);
  assert.deepEqual(ko.fiches, []);
  assert.deepEqual((await chercherReel({})(input2)).fiches, []);
});
const input2 = { siren: "133374033", nom: "LE FOURNIL DE MERYL", commune: "Valbonne", code_postal: "06560" };

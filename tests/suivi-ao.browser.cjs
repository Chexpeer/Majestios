// Test navigateur : suivi des appels d'offres (membre connecté). Supabase simulé en mémoire ; sans session, rien n'est proposé.
const assert = require("node:assert/strict");
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..", "dist");
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript" };
const CORS = { "access-control-allow-origin": "*" };
const jour = (n) => new Date(Date.now() + n * 86400000).toISOString();
const sdk = (connecte) => `
const rows = []; let seq = 0; window.__calls = []; let fiche = null;
export function createClient(){
  const q = (table) => table === 'candidate_profiles' ? ({
    select: () => ({ maybeSingle: async () => ({ data: fiche ? { ...fiche } : null, error: null }) }),
    upsert: async (ligne, opts) => { window.__calls.push(['upsert', table, ligne, opts]); fiche = { ...ligne }; return { error: null }; },
    delete: () => ({ eq: async (c, id) => { window.__calls.push(['delete', table, id]); fiche = null; return { error: null }; } })
  }) : ({
    upsert: async (ligne, opts) => { window.__calls.push(["upsert", table, ligne, opts]); if (!rows.some((r) => r.reference === ligne.reference)) rows.push({ id: "id" + (++seq), status: "suivi", pieces: {}, ...ligne }); return { error: null }; },
    select: () => ({ order: () => ({ limit: async () => ({ data: rows.map((r) => ({ ...r })), error: null }) }) }),
    update: (patch) => ({ eq: async (c, id) => { window.__calls.push(["update", id, patch]); Object.assign(rows.find((r) => r.id === id), patch); return { error: null }; } }),
    delete: () => ({ eq: async (c, id) => { window.__calls.push(["delete", id]); rows.splice(rows.findIndex((r) => r.id === id), 1); return { error: null }; } })
  });
  return { auth: { getSession: async () => ({ data: { session: ${connecte ? "{ user: { id: 'u1' } }" : "null"} } }) }, from: q };
}`;
async function ouvrir(browser, origin, connecte, garder = false) {
  const page = await (await browser.newContext()).newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://esm.sh/**", (r) => r.fulfill({ contentType: "text/javascript", body: sdk(connecte) }));
  await page.route("https://boamp-datadila.opendatasoft.com/**", (r) => {
    const w = decodeURIComponent(r.request().url().replace(/\+/g, " "));
    if (/idweb = "/.test(w)) return r.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify({ results: [{ idweb: "26-1", donnees: JSON.stringify({ FNSimple: { initial: { procedure: { capaciteTech: "Qualification RGE exigée. Références comparables." } } } }) }] }) });
    r.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify({ results: [{ idweb: "26-1", objet: "Travaux de plomberie école", nomacheteur: "Ville d'Albi", code_departement: ["81"], datelimitereponse: jour(30), type_marche: ["TRAVAUX"], url_avis: "https://www.boamp.fr/avis/detail/26-1" }] }) });
  });
  await page.goto(origin + "/accompagnement-appels-offres.html");
  await page.waitForSelector("#chances-ao form");
  await page.fill('#chances-ao input[name="siren"]', "plomberie");
  await page.fill('#chances-ao input[name="dep"]', "81");
  await page.click('#chances-ao form:not(.ao-questions) button[type="submit"]');
  await page.waitForSelector(".ao-questions");
  await page.selectOption('.ao-questions select[name="references"]', "3");
  await page.check('.ao-questions input[name="q-rge"]');
  await page.fill('.ao-questions input[name="autres"]', "Qualigaz, MASE");
  await page.selectOption('.ao-questions select[name="decennale"]', 'oui');
  if (garder) await page.check('.ao-questions input[type=checkbox]:not([name]) ');
  await page.click('.ao-questions button[type="submit"]');
  await page.waitForSelector("#chances-ao .ao-carte");
  return { page, errors };
}
(async () => {
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname, f = path.join(root, p === "/" ? "/index.html" : p);
    if (!f.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(f, (e, d) => e ? res.writeHead(404).end() : (res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }), res.end(d)));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    // Sans session : invitation à créer l'espace, section de suivi masquée.
    { const { page, errors } = await ouvrir(browser, origin, false);
      assert.equal(await page.isHidden("#suivi-ao"), true);
      assert.equal(await page.locator("#chances-ao button:has-text('Suivre')").count(), 0);
      const href = await page.getAttribute("#chances-ao .ao-carte a.button-primary", "href");
      assert.equal(href, "espace-membre.html?retour=accompagnement&ao=26-1#creation");
      assert.deepEqual(errors, []); await page.context().close(); }
    // Membre connecté : suivre, statut, pièces, retrait.
    { const { page, errors } = await ouvrir(browser, origin, true);
      assert.equal(await page.locator("#chances-ao a.button-primary").count(), 0, "plus d'invitation à créer l'espace");
      await page.click("#chances-ao button:has-text('Suivre cet appel d\\'offres')");
      await page.waitForSelector("#suivi-ao .ao-carte");
      assert.equal(await page.isVisible("#suivi-ao"), true);
      const calls = await page.evaluate(() => window.__calls);
      const up = calls.find((c) => c[0] === "upsert");
      assert.equal(up[1], "tender_follows"); assert.equal(up[2].reference, "26-1"); assert.equal(up[2].source, "BOAMP");
      assert.equal(up[2].official_url, "https://www.boamp.fr/avis/detail/26-1"); assert.ok(up[2].verdict.lignes.length >= 1);
      assert.equal(up[3].onConflict, "user_id,source,reference");
      assert.match(await page.textContent("#suivi-ao .ao-carte"), /Travaux de plomberie école/);
      await page.selectOption("#suivi-ao select", "en_preparation");
      await page.check("#suivi-ao .ao-pieces input >> nth=0");
      await page.waitForFunction(() => window.__calls.some((c) => c[0] === "update" && c[2].pieces));
      const maj = await page.evaluate(() => window.__calls.filter((c) => c[0] === "update").map((c) => c[2]));
      assert.ok(maj.some((m) => m.status === "en_preparation")); assert.ok(maj.some((m) => m.pieces && Object.values(m.pieces).includes(true)));
      { const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#suivi-ao button:has-text('Préparer mon dossier')")]);
        assert.equal(dl.suggestedFilename(), "dossier-candidature.txt");
        const txt = require("fs").readFileSync(await dl.path(), "utf8"); assert.match(txt, /DOSSIER DE CANDIDATURE/); assert.match(txt, /Travaux de plomberie école/); assert.match(txt, /MÉMOIRE TECHNIQUE/); }
      await page.click("#suivi-ao button:has-text('Ne plus suivre')");
      await page.waitForFunction(() => /ne suivez aucun appel/.test(document.querySelector("[data-suivi-status]").textContent));
      assert.deepEqual(errors, []); await page.context().close(); }
    // Fiche entreprise : enregistrée sur demande, puis préremplie, puis effaçable.
    { const { page, errors } = await ouvrir(browser, origin, true, true);
      const calls = await page.evaluate(() => window.__calls);
      const f = calls.find((c) => c[0] === "upsert" && c[1] === "candidate_profiles");
      assert.ok(f, "fiche enregistrée");
      assert.equal(f[2].department, "81"); assert.equal(f[2].references_level, 3); assert.equal(f[2].qualifs.rge, true); assert.deepEqual(f[2].qualifs.autres, ["Qualigaz", "MASE"]); assert.equal(f[2].decennale, "oui"); assert.equal(f[2].siren, null);
      assert.equal(f[3].onConflict, "user_id");
      await page.fill('#chances-ao input[name="siren"]', "plomberie");
      await page.fill('#chances-ao input[name="dep"]', "81");
      await page.click('#chances-ao form:not(.ao-questions) button[type="submit"]');
      await page.waitForSelector(".ao-questions");
      assert.equal(await page.isChecked('.ao-questions input[name="q-rge"]'), true, "qualification reprise de la fiche");
      assert.equal(await page.inputValue('.ao-questions input[name="autres"]'), "Qualigaz, MASE", "autres certifications reprises");
      assert.equal(await page.inputValue('.ao-questions select[name="references"]'), "3");
      assert.equal(await page.inputValue('.ao-questions select[name="decennale"]'), "oui");
      await page.click(".ao-questions button:has-text('Effacer ma fiche entreprise')");
      await page.waitForFunction(() => window.__calls.some((c) => c[0] === "delete" && c[1] === "candidate_profiles"));
      assert.deepEqual(errors, []); await page.context().close(); }
    console.log("suivi-ao.browser: OK");
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

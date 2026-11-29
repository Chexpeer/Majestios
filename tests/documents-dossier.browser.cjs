// Test navigateur : « Mes documents » et « Mes dossiers à soumettre ». Supabase simulé en mémoire ; sans session, rien n'est proposé.
const assert = require("node:assert/strict");
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..", "dist");
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript" };
const sdk = (connecte) => `
const docs = [], dossiers = []; let seq = 0; window.__calls = []; const objets = [];
const lignes = (t) => t === 'client_documents' ? docs : dossiers;
export function createClient(){
  const from = (t) => ({
    select: () => ({ order: () => ({ limit: async () => ({ data: lignes(t).map((r) => ({ ...r })), error: null }) }) }),
    insert: (l) => ({ select: () => ({ single: async () => { const r = { id: 'id' + (++seq), status: 'brouillon', document_ids: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...l }; lignes(t).push(r); window.__calls.push(['insert', t, l]); return { data: { ...r }, error: null }; } }) }),
    update: (p) => ({ eq: async (c, id) => { window.__calls.push(['update', t, id, p]); Object.assign(lignes(t).find((r) => r.id === id), p); return { error: null }; } }),
    delete: () => ({ eq: async (c, id) => { window.__calls.push(['delete', t, id]); const a = lignes(t); a.splice(a.findIndex((r) => r.id === id), 1); return { error: null }; } })
  });
  const storage = { from: () => ({ upload: async (p, f, o) => { objets.push(p); window.__calls.push(['upload', p, o.contentType]); return { error: null }; }, remove: async (l) => { window.__calls.push(['remove', l]); return { error: null }; }, createSignedUrl: async () => ({ data: { signedUrl: 'https://example.test/signed' }, error: null }) }) };
  const rpc = async (n, a) => { window.__calls.push(['rpc', n, a]); const d = dossiers.find((x) => x.id === a.p_id); if (d) { d.status = 'soumis'; d.submitted_at = new Date().toISOString(); } return { data: true, error: null }; };
  return { auth: { getSession: async () => ({ data: { session: ${connecte ? "{ user: { id: 'u1' } }" : "null"} } }) }, from, storage, rpc };
}`;
async function ouvrir(browser, origin, connecte) {
  const page = await (await browser.newContext()).newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://esm.sh/**", (r) => r.fulfill({ contentType: "text/javascript", body: sdk(connecte) }));
  await page.goto(origin + "/accompagnement-appels-offres.html");
  await page.waitForSelector("#chances-ao form");
  await page.waitForTimeout(300);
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
    { const { page, errors } = await ouvrir(browser, origin, false);
      assert.equal(await page.isHidden("#mes-documents"), true);
      assert.equal(await page.isHidden("#mes-dossiers"), true);
      assert.deepEqual(errors, []); await page.context().close(); }
    { const { page, errors } = await ouvrir(browser, origin, true);
      assert.equal(await page.isVisible("#mes-documents"), true);
      // Fichier refusé : mauvais format.
      await page.setInputFiles('#mes-documents input[name="fichier"]', { name: "x.zip", mimeType: "application/zip", buffer: Buffer.from("zip") });
      await page.click('#mes-documents button[type="submit"]');
      assert.match(await page.textContent("[data-docs-status]"), /Formats acceptés/);
      // Dépôt d'un Kbis.
      await page.selectOption('#mes-documents select[name="kind"]', "kbis");
      await page.setInputFiles('#mes-documents input[name="fichier"]', { name: "Kbis été.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") });
      await page.click('#mes-documents button[type="submit"]');
      await page.waitForSelector("#mes-documents .ao-carte");
      assert.match(await page.textContent("#mes-documents .ao-carte"), /Extrait Kbis/);
      const up = await page.evaluate(() => window.__calls.find((c) => c[0] === "upload"));
      assert.match(up[1], /^u1\/[0-9a-f-]{36}-Kbis-ete\.pdf$/);
      // Dossier : création, jonction d'une pièce, message, soumission.
      await page.fill('#mes-dossiers input[name="title"]', "Rénovation école");
      await page.click('#mes-dossiers form button[type="submit"]');
      await page.waitForSelector("#mes-dossiers .ao-carte");
      assert.equal(await page.isDisabled("#mes-dossiers .ao-actions .ao-lien"), true);
      await page.check('#mes-dossiers .ao-pieces input[type="checkbox"]');
      await page.waitForFunction(() => /Pièces habituellement demandées/.test(document.querySelector("#mes-dossiers").textContent));
      assert.match(await page.textContent("#mes-dossiers"), /Attestation de vigilance URSSAF/);
      await page.click("#mes-dossiers .ao-actions .ao-lien");
      await page.waitForFunction(() => /Dossier envoyé/.test(document.querySelector("[data-dos-status]").textContent));
      assert.match(await page.textContent("#mes-dossiers .ao-carte"), /Envoyé à MajestiOS/);
      assert.equal(await page.locator('#mes-dossiers .ao-pieces').count(), 0, "plus modifiable après envoi");
      const rpc = await page.evaluate(() => window.__calls.find((c) => c[0] === "rpc"));
      assert.equal(rpc[1], "submit_dossier");
      assert.deepEqual(errors, []); await page.context().close(); }
    console.log("documents-dossier.browser : OK");
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

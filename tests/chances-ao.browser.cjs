// Test navigateur : « Mes chances sur un appel d'offres » (accompagnement). Réseau simulé (BOAMP, annuaire).
const assert = require("node:assert/strict");
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..", "dist");
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript" };
const CORS = { "access-control-allow-origin": "*" };
const jour = (n) => new Date(Date.now() + n * 86400000).toISOString();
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
    const page = await (await browser.newContext()).newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    const sdk = "export function createClient(){ return { auth:{ getSession: async()=>({data:{session:null}}) } }; }";
    await page.route("https://esm.sh/**", (r) => r.fulfill({ contentType: "text/javascript", body: sdk }));
    let boampUrls = [];
    const DON = (cap) => JSON.stringify({ FNSimple: { initial: { procedure: cap } } });
    const DONNEES = { "26-1": DON({ capaciteEcoFin: "Déclaration du chiffre d'affaires. Chiffre d'affaires minimum de 300 000 €.", capaciteTech: "Qualification RGE exigée. Liste des travaux exécutés ces cinq dernières années." }), "26-2": DON({ capaciteEcoFin: "Cf. RC", capaciteTech: "Cf. RC" }) };
    await page.route("https://boamp-datadila.opendatasoft.com/**", (r) => {
      const url = r.request().url(); boampUrls.push(url);
      const where = decodeURIComponent(url.replace(/\+/g, " "));
      if (/idweb = "/.test(where) && /select=idweb,donnees|select=idweb%2Cdonnees/.test(url)) return r.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify({ results: Object.entries(DONNEES).map(([idweb, donnees]) => ({ idweb, donnees })) }) });
      r.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify({ results: [
        { idweb: "26-1", objet: "Travaux de plomberie école", nomacheteur: "Ville d'Albi", code_departement: ["73", "81"], datelimitereponse: jour(30), type_marche: ["TRAVAUX"], url_avis: "https://www.boamp.fr/avis/detail/26-1" },
        { idweb: "26-2", objet: "Plomberie mairie", nomacheteur: "Mairie X", code_departement: ["81"], datelimitereponse: jour(20), url_avis: "javascript:alert(1)" },
        { idweb: "26-3", objet: "Plomberie ancien", nomacheteur: "Vieille Ville", code_departement: ["81"], datelimitereponse: jour(-4) },
        { idweb: "26-1", objet: "Travaux de plomberie école", code_departement: ["81"], datelimitereponse: jour(30) }] }) });
    });
    await page.route("https://data.ademe.fr/**", (r) => r.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify({ results: [{ organisme: "qualibat", nom_certificat: "QUALIBAT-RGE", lien_date_fin: "2099-01-01" }] }) }));
    await page.route("https://recherche-entreprises.api.gouv.fr/**", (r) => r.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify({ results: [{ siren: "123456789", nom_complet: "Plomberie Test", activite_principale: "43.22A", tranche_effectif_salarie: "11", siege: { departement: "81" }, finances: { 2024: { ca: 200000 }, 2025: { ca: 500000 } } }] }) }));
    await page.goto(origin + "/accompagnement-appels-offres.html");
    await page.waitForSelector("#chances-ao form");
    // Métier sans département : message clair.
    await page.fill('#chances-ao input[name="siren"]', "plomberie");
    await page.click('#chances-ao form:not(.ao-questions) button[type="submit"]');
    assert.match(await page.textContent("[data-ao-status]"), /indiquez aussi votre département/);
    // SIREN : vérifications publiques, puis questions, puis résultats (aucune note chiffrée).
    await page.fill('#chances-ao input[name="siren"]', "123 456 789");
    await page.click('#chances-ao form:not(.ao-questions) button[type="submit"]');
    await page.waitForSelector(".ao-questions");
    const qtxt = await page.textContent(".ao-questions");
    assert.match(qtxt, /Certificat RGE actif trouvé dans la liste officielle de l'ADEME/);
    assert.match(qtxt, /Chiffre d'affaires 2025 publié : 500 000 €/.test(qtxt.replace(/[\s\u202f\u00a0]/g, " ")) ? /./ : /Chiffre d'affaires 2025 publié/);
    assert.equal(await page.inputValue('.ao-questions input[name="ca"]'), "500000");
    assert.equal(await page.isDisabled('.ao-questions input[name="q-rge"]'), true);
    assert.equal(await page.isChecked('.ao-questions input[name="q-qualibat"]'), true);
    assert.equal(boampUrls.length, 0, "aucune recherche avant les réponses");
    if (process.env.SHOT) { await page.setViewportSize({ width: 1100, height: 900 }); await page.locator("#chances-ao").scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT + "-1.png" }); }
    await page.selectOption('.ao-questions select[name="references"]', "3");
    await page.click('.ao-questions button[type="submit"]');
    await page.waitForSelector(".ao-carte");
    assert.equal((await page.$$(".ao-carte")).length, 2, "expiré et doublon écartés");
    if (process.env.SHOT) { await page.locator(".ao-carte").first().scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT + "-2.png" }); }
    assert.ok(!(await page.textContent("#chances-ao")).match(/\/20/), "aucune note chiffrée");
    assert.ok(boampUrls.some((u) => { const w = decodeURIComponent(u.replace(/\+/g, " ")); return /v2\.1\//.test(u) && /search\(objet/.test(w) && /datelimitereponse >=/.test(w); }));
    const verdicts = await page.$$eval(".ao-verdict", (n) => n.map((x) => x.textContent));
    assert.match(verdicts[0], /Vous remplissez toutes les exigences lisibles/);
    assert.match(verdicts[1], /point\(s\) à confirmer dans le règlement de consultation/);
    const premiere = await page.textContent(".ao-carte:first-child .ao-exig");
    assert.match(premiere, /Vérifié : certificat actif dans la liste officielle ADEME/);
    assert.match(premiere, /Qualification RGE exigée/, "phrase de l'avis citée");
    assert.match(premiere.replace(/[\s\u202f\u00a0]/g, " "), /500 000 € \(annuaire des entreprises\) pour un minimum cité de 300 000 €/);
    assert.ok((await page.$$(".ao-carte:first-child .ao-pieces input[type=checkbox]")).length >= 8);
    const hrefs = await page.$$eval(".ao-carte a", (a) => a.map((x) => x.getAttribute("href")));
    assert.ok(hrefs.includes("https://www.boamp.fr/avis/detail/26-1"));
    assert.ok(hrefs.includes("espace-membre.html?retour=accompagnement&ao=26-1#creation"));
    assert.ok(!hrefs.some((h) => /^javascript:/.test(h)), "lien non https refusé");
    // Métier + département : rien n'est vérifié, l'absence de qualification est signalée.
    boampUrls = [];
    await page.fill('#chances-ao input[name="siren"]', "plomberie");
    await page.fill('#chances-ao input[name="dep"]', "81");
    await page.click('#chances-ao form:not(.ao-questions) button[type="submit"]');
    await page.waitForSelector(".ao-questions");
    assert.match(await page.textContent(".ao-questions"), /Sans SIREN, rien n'est vérifié automatiquement/);
    await page.click('.ao-questions button[type="submit"]');
    await page.waitForSelector(".ao-carte");
    const v2 = await page.$$eval(".ao-verdict", (n) => n.map((x) => x.textContent));
    assert.match(v2[0], /Rien ne vous bloque/, "l'avis qui renvoie au règlement passe avant celui qui a un manque");
    assert.match(v2[1], /Il vous manque : qualification rge, références de travaux comparables/);
    // Source en panne.
    await page.unroute("https://boamp-datadila.opendatasoft.com/**");
    await page.route("https://boamp-datadila.opendatasoft.com/**", (r) => r.fulfill({ status: 500, headers: CORS, body: "{}" }));
    await page.fill('#chances-ao input[name="siren"]', "charpente et désamiantage");
    await page.fill('#chances-ao input[name="dep"]', "69");
    await page.click('#chances-ao form:not(.ao-questions) button[type="submit"]');
    await page.waitForSelector(".ao-questions");
    await page.click('.ao-questions button[type="submit"]');
    await page.waitForFunction(() => /BOAMP\) ne répond pas/.test(document.querySelector("[data-ao-status]").textContent), null, { timeout: 5000 });
    assert.deepEqual(errors, []);
    console.log("chances-ao.browser: OK");
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

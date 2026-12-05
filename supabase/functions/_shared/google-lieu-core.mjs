// Recherche d'un lieu sur Google Places et validation d'une liste d'entreprises (partagé : fiches de contacts et « Trouver le téléphone »).
const PLACES_URL = "https://places.googleapis.com/v1/places:searchText";
export const MAX_ENTREPRISES = 30;
const SIREN = /^\d{9}$/;
export const clean = (v, n = 160) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export const norm = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function validateFichesInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some((k) => k !== "entreprises")) return { ok: false, error: "Champs non reconnus." };
  if (!Array.isArray(input.entreprises) || input.entreprises.length < 1 || input.entreprises.length > MAX_ENTREPRISES) return { ok: false, error: `Entre 1 et ${MAX_ENTREPRISES} entreprises.` };
  const seen = new Set(), out = [];
  for (const e of input.entreprises) {
    if (!e || typeof e !== "object" || Array.isArray(e)) return { ok: false, error: "Entreprise invalide." };
    const siren = String(e.siren ?? "").replace(/\s/g, "");
    if (!SIREN.test(siren)) return { ok: false, error: "SIREN invalide (9 chiffres)." };
    if (seen.has(siren)) continue; seen.add(siren);
    out.push({ siren, nom: clean(e.nom, 140) || null, commune: clean(e.commune, 80) || null, code_postal: clean(e.code_postal, 10) || null });
  }
  return { ok: true, value: { entreprises: out } };
}

/** Recherche Google Places (identifiant, nom, adresse, lien, site web, téléphone). Correspondance vérifiée sur le code postal ou la commune. */
export async function chercherLieu(e, key, fetchImpl) {
  const q = [e.nom, e.commune].filter(Boolean).join(" ");
  if (!q) return { statut: "non cherché" };
  const res = await fetchImpl(new URL(PLACES_URL), {
    method: "POST", signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.googleMapsUri,places.websiteUri,places.nationalPhoneNumber" },
    body: JSON.stringify({ textQuery: q, maxResultCount: 3, languageCode: "fr", regionCode: "FR" })
  });
  if (!res.ok) return { statut: "erreur Google", code: res.status };
  const places = (await res.json())?.places ?? [];
  if (!places.length) return { statut: "non trouvé" };
  const cp = clean(e.code_postal, 10), com = norm(e.commune), nom = norm(e.nom);
  const score = (p) => { const adr = norm(p.formattedAddress); const n = norm(p.displayName?.text); return (cp && adr.includes(cp) ? 2 : 0) + (com && adr.includes(com) ? 1 : 0) + (nom && n && (n.includes(nom) || nom.includes(n)) ? 2 : 0); };
  const best = [...places].sort((a, b) => score(b) - score(a))[0];
  const s = score(best);
  return { statut: s >= 3 ? "correspondance probable" : s >= 1 ? "à vérifier" : "à vérifier (adresse différente)", place_id: best.id ?? null, lien_google_maps: best.googleMapsUri ?? null, nom_google: clean(best.displayName?.text, 140) || null, site_web: safeUrl(best.websiteUri), telephone: clean(best.nationalPhoneNumber, 30) || null };
}


const BAD_HOST = /^(localhost|.*\.local|.*\.internal)$|^\d{1,3}(\.\d{1,3}){3}$|^\[/i;
export function safeUrl(u) {
  try { const x = new URL(String(u ?? "")); if (!/^https?:$/.test(x.protocol) || BAD_HOST.test(x.hostname) || x.username || x.password) return null; return x.href.slice(0, 300); } catch { return null; }
}

import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { apiResponse, authorizeOrganizationAdmin, isAllowedOrigin, isUuid, readJsonLimited } from "../_shared/cheexpeer-api.mjs";
import { synchroniserAnnuaireBatiment } from "../_shared/annuaire-batiment-core.mjs";

// Met à jour l'annuaire du bâtiment (entreprises du BTP, annuaire officiel DINUM). Réservé aux propriétaires et administrateurs internes.
// Chaque appel avance d'environ 90 secondes ; on le rappelle jusqu'à « termine : true ».
Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  const configuredOrigins = Deno.env.get("ALLOWED_ORIGINS") ?? "";
  if (origin && !isAllowedOrigin(origin, configuredOrigins)) return apiResponse(403, { ok: false, error: "ACCESS_DENIED" });
  if (request.method === "OPTIONS") return apiResponse(204, {}, origin, configuredOrigins);
  if (request.method !== "POST") return apiResponse(405, { ok: false, error: "METHOD_NOT_ALLOWED" }, origin, configuredOrigins);
  const token = (request.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return apiResponse(401, { ok: false, error: "AUTH_REQUIRED" }, origin, configuredOrigins);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return apiResponse(503, { ok: false, error: "SERVICE_UNAVAILABLE" }, origin, configuredOrigins);
  const parsed = await readJsonLimited(request, 2 * 1024);
  if (!parsed.ok) return apiResponse(parsed.status, { ok: false, error: parsed.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON" }, origin, configuredOrigins);
  const keys = Object.keys(parsed.value ?? {});
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  // Appel automatique mensuel : le secret partagé n'existe que dans le coffre de la base (jamais dans le navigateur ni dans Git).
  const recu = request.headers.get("x-cron-secret") ?? "";
  let planifie = false;
  if (recu.length >= 32 && keys.length === 1 && parsed.value.planifie === true) {
    const { data } = await admin.rpc("cheexpeer_cron_secret_ok", { p_secret: recu });
    planifie = data === true;
  }
  if (!planifie) {
    const extra = keys.filter((k) => !["organization_id", "recommencer"].includes(k));
    if (extra.length || !isUuid(parsed.value.organization_id)) return apiResponse(400, { ok: false, error: "INVALID_PAYLOAD" }, origin, configuredOrigins);
    const access = await authorizeOrganizationAdmin({ admin, token, organizationId: parsed.value.organization_id });
    if (!access.ok) return apiResponse(access.status, { ok: false, error: access.code }, origin, configuredOrigins);
  }
  try {
    const resume = await synchroniserAnnuaireBatiment(admin, { recommencer: !planifie && parsed.value.recommencer === true, planifie });
    return apiResponse(200, { ok: true, ...resume }, origin, configuredOrigins);
  } catch (e) {
    console.error("cheexpeer-annuaire-batiment-sync failed", String((e as Error)?.message ?? e).slice(0, 120));
    return apiResponse(502, { ok: false, error: "SYNC_FAILED" }, origin, configuredOrigins);
  }
});

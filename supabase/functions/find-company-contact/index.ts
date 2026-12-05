import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { apiResponse, isAllowedOrigin, readJsonLimited } from "../_shared/cheexpeer-api.mjs";
import { trouverCoordonnees, chercherReel } from "../_shared/company-contact-core.mjs";

// Réservée aux membres connectés : jeton valide obligatoire, aucune action sans session.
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

  const parsed = await readJsonLimited(request, 4 * 1024);
  if (!parsed.ok) return apiResponse(parsed.status, { ok: false, error: parsed.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON" }, origin, configuredOrigins);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: who, error: authError } = await admin.auth.getUser(token);
  if (authError || !who?.user?.id) return apiResponse(401, { ok: false, error: "AUTH_REQUIRED" }, origin, configuredOrigins);
  const googleKey = Deno.env.get("GOOGLE_MAPS_API_KEY") ?? undefined;

  try {
    const result = await trouverCoordonnees({
      input: parsed.value,
      userId: who.user.id,
      etat: async (user: string, siren: string) => (await admin.rpc("company_contact_state", { p_user: user, p_siren: siren })).data,
      stocker: async (user: string, siren: string, fiche: unknown) => { await admin.rpc("company_contact_store", { p_user: user, p_siren: siren, p_fiche: fiche }); },
      chercher: chercherReel({ admin, googleKey })
    });
    if (!result.ok) return apiResponse(result.error === "DAILY_LIMIT" ? 429 : result.error === "INVALID_INPUT" ? 400 : 502, result, origin, configuredOrigins);
    return apiResponse(200, result, origin, configuredOrigins);
  } catch {
    return apiResponse(502, { ok: false, error: "LOOKUP_FAILED" }, origin, configuredOrigins);
  }
});

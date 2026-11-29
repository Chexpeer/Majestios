// Suivi des appels d'offres du membre connecté (public.tender_follows : chaque membre ne voit que ses lignes).
// Sans session, rien n'est proposé : le visiteur est invité à créer son espace personnel.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { MAJESTIOS_SUPABASE } from "./supabase-config.js";

let client = null;
const sb = () => (client ||= createClient(MAJESTIOS_SUPABASE.url, MAJESTIOS_SUPABASE.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));

export async function sessionMembre() {
  try { const { data } = await sb().auth.getSession(); return data?.session || null; } catch { return null; }
}
export async function suivre(ligne) {
  const { error } = await sb().from("tender_follows").upsert(ligne, { onConflict: "user_id,source,reference", ignoreDuplicates: true });
  if (error) throw new Error(/follow_limit_reached/.test(error.message || "") ? "limite" : "erreur");
}
export async function listerSuivis() {
  const { data, error } = await sb().from("tender_follows").select("id,reference,title,buyer,department,deadline,official_url,verdict,pieces,status").order("deadline", { ascending: true, nullsFirst: false }).limit(30);
  if (error) throw new Error("erreur");
  return data || [];
}
export async function majSuivi(id, patch) {
  const { error } = await sb().from("tender_follows").update(patch).eq("id", id);
  if (error) throw new Error("erreur");
}
export async function supprimerSuivi(id) {
  const { error } = await sb().from("tender_follows").delete().eq("id", id);
  if (error) throw new Error("erreur");
}

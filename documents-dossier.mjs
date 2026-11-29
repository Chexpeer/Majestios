// Accès aux données du coffre « Mes documents » et des dossiers à soumettre (RLS : chaque membre ne voit que les siens).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { MAJESTIOS_SUPABASE } from "./supabase-config.js";
import { cheminStockage } from "./documents-core.mjs";

let client = null;
export const sb = () => (client ||= createClient(MAJESTIOS_SUPABASE.url, MAJESTIOS_SUPABASE.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));
const BUCKET = "client-documents";
const COLS = "id,kind,label,file_name,file_path,mime,size_bytes,valid_until,created_at";
const fail = (e, def = "erreur") => { throw new Error(/document_limit_reached/.test(e?.message || "") ? "limite" : /document_in_submitted_dossier/.test(e?.message || "") ? "soumis" : def); };

export async function sessionMembre() {
  try { const { data } = await sb().auth.getSession(); return data?.session || null; } catch { return null; }
}
export async function listerDocuments() {
  const { data, error } = await sb().from("client_documents").select(COLS).order("created_at", { ascending: false }).limit(40);
  if (error) fail(error);
  return data || [];
}
export async function deposerDocument(fichier, { kind, label, valid_until }, userId) {
  const id = crypto.randomUUID(), chemin = cheminStockage(userId, id, fichier.name);
  const up = await sb().storage.from(BUCKET).upload(chemin, fichier, { contentType: fichier.type, upsert: false });
  if (up.error) fail(up.error);
  const { data, error } = await sb().from("client_documents").insert({ kind, label: label || null, file_path: chemin, file_name: String(fichier.name).slice(0, 200), mime: fichier.type, size_bytes: fichier.size, valid_until: valid_until || null }).select(COLS).single();
  if (error) { await sb().storage.from(BUCKET).remove([chemin]); fail(error); }
  return data;
}
export async function majDocument(id, patch) {
  const { error } = await sb().from("client_documents").update(patch).eq("id", id);
  if (error) fail(error);
}
export async function supprimerDocument(doc) {
  const { error } = await sb().from("client_documents").delete().eq("id", doc.id);
  if (error) fail(error);
  await sb().storage.from(BUCKET).remove([doc.file_path]);
}
export async function lienDocument(chemin) {
  const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(chemin, 60);
  if (error || !data?.signedUrl) fail(error);
  return data.signedUrl;
}

const DCOLS = "id,follow_id,title,message,document_ids,status,submitted_at,admin_note,updated_at";
export async function listerDossiers() {
  const { data, error } = await sb().from("client_dossiers").select(DCOLS).order("updated_at", { ascending: false }).limit(30);
  if (error) fail(error);
  return data || [];
}
export async function creerDossier({ title, follow_id }) {
  const { data, error } = await sb().from("client_dossiers").insert({ title, follow_id: follow_id || null }).select(DCOLS).single();
  if (error) fail(error);
  return data;
}
export async function majDossier(id, patch) {
  const { error } = await sb().from("client_dossiers").update(patch).eq("id", id);
  if (error) fail(error);
}
export async function soumettreDossier(id) {
  const { data, error } = await sb().rpc("submit_dossier", { p_id: id });
  if (error || data !== true) fail(error);
}
export async function supprimerDossier(id) {
  const { error } = await sb().from("client_dossiers").delete().eq("id", id);
  if (error) fail(error);
}

// Administrateur interne : dossiers reçus et pièces jointes (les droits sont vérifiés côté base).
export async function adminListerDossiers() {
  const { data, error } = await sb().rpc("admin_list_dossiers");
  if (error) fail(error);
  return data || [];
}
export async function adminPieces(ids) {
  if (!ids?.length) return [];
  const { data, error } = await sb().from("client_documents").select(COLS).in("id", ids);
  if (error) fail(error);
  return data || [];
}
export async function adminDecider(id, status, note) {
  const { data, error } = await sb().rpc("admin_review_dossier", { p_id: id, p_status: status, p_note: note || "" });
  if (error || data !== true) fail(error);
}

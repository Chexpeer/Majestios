// Annuaire public du bâtiment (Sirene) : requêtes et libellés, sans effet de bord.
import { METIERS } from "./chantiers-prives-public.mjs";
export { METIERS };
const DEP = /^(0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|97[1-6])$/;
export const TRANCHES = Object.freeze({ "01": "1 à 2 salariés", "02": "3 à 5 salariés", "03": "6 à 9 salariés", 11: "10 à 19 salariés", 12: "20 à 49 salariés", 21: "50 à 99 salariés", 22: "100 à 199 salariés", 31: "200 à 249 salariés", 32: "250 à 499 salariés", 41: "500 à 999 salariés", 42: "1 000 à 1 999 salariés", 51: "2 000 à 4 999 salariés", 52: "5 000 à 9 999 salariés", 53: "10 000 salariés et plus" });
export function buildRequest({ departement, metier, page = 0 } = {}) {
  const dep = String(departement ?? "").trim().toUpperCase(), p = Number(page);
  if (!DEP.test(dep)) return null;
  return { p_department: dep, p_naf: METIERS[metier] ? metier : null, p_offset: Number.isInteger(p) && p > 0 ? Math.min(p, 20) * 20 : 0 };
}
const metierDe = (naf) => METIERS[String(naf ?? "").slice(0, 5)] ?? null;
const nettoyer = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
export function normalize(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && r.nom && /^[0-9]{9}$/.test(String(r.siren ?? ""))).map((r) => {
    const m = metierDe(r.naf), annee = /^\d{4}/.test(String(r.date_creation ?? "")) ? String(r.date_creation).slice(0, 4) : null;
    return {
      nom: String(r.nom).slice(0, 160),
      metier: m ? m.charAt(0).toUpperCase() + m.slice(1) : null,
      lieu: [r.commune, r.code_postal ? `(${r.code_postal})` : null].filter(Boolean).join(" "),
      effectif: TRANCHES[String(r.tranche_effectif)] ?? null,
      creation: annee ? `créée en ${annee}` : null,
      siren: String(r.siren),
      verifiee: r.verifiee === true,
      presentation: nettoyer(r.presentation, 600),
      references: String(r.company_references ?? "").split(/\n+/).map((l) => nettoyer(l, 160)).filter(Boolean).slice(0, 5),
      lien: `https://annuaire-entreprises.data.gouv.fr/entreprise/${r.siren}`
    };
  });
}
export const totalTexte = (rows, departement, metier) => {
  const t = Number(rows?.[0]?.total);
  return Number.isFinite(t) && t > 0 ? `${t.toLocaleString("fr-FR")} entreprises ${METIERS[metier] ? `en ${METIERS[metier]}` : "du bâtiment"} (société, au moins un salarié) dans le département ${departement}, les plus grandes en premier. Source : Sirene.` : null;
};

const MESSAGES = Object.freeze({
  account_required: "Connectez-vous à votre espace MajestiOS pour revendiquer une fiche.",
  consent_required: "Cochez la case pour confirmer que vous représentez cette entreprise.",
  unknown_company: "Cette entreprise n'est pas dans l'annuaire.",
  invalid_text: "Vérifiez votre nom et votre fonction.",
  already_claimed: "Cette fiche a déjà été rattachée à un compte.",
  already_pending: "Votre demande pour cette fiche est déjà en cours d'examen.",
  rate_limited: "Trop de demandes aujourd'hui : réessayez demain.",
  forbidden: "Accès refusé.",
  note_required: "Indiquez un motif pour refuser.",
  not_pending: "Cette demande a déjà été traitée.",
  not_verified: "Votre fiche doit d'abord être vérifiée par MajestiOS.",
  contact_in_text: "Retirez les numéros de téléphone, adresses e-mail et liens du texte : les coordonnées ne sont pas publiées."
});
export const revendicationMessage = (error) => {
  const t = String(error?.message ?? error ?? "");
  const code = Object.keys(MESSAGES).find((k) => t.includes(k));
  return code ? MESSAGES[code] : "L'envoi n'a pas pu aboutir : réessayez plus tard.";
};
export function buildClaim({ siren, nom, fonction, telephone, confirme } = {}) {
  const n = String(nom ?? "").replace(/\s+/g, " ").trim(), f = String(fonction ?? "").replace(/\s+/g, " ").trim(), t = String(telephone ?? "").trim();
  if (!/^[0-9]{9}$/.test(String(siren ?? ""))) return { ok: false, erreur: "Entreprise inconnue." };
  if (n.length < 2 || n.length > 120 || f.length < 2 || f.length > 80) return { ok: false, erreur: "Indiquez votre nom et votre fonction dans l'entreprise." };
  if (t.length > 30) return { ok: false, erreur: "Numéro de téléphone trop long." };
  if (confirme !== true) return { ok: false, erreur: "Cochez la case pour confirmer que vous représentez cette entreprise." };
  return { ok: true, params: { p_siren: String(siren), p_name: n, p_role: f, p_phone: t || null, p_consent: true } };
}

export function buildProfile({ siren, presentation, references } = {}) {
  const p = String(presentation ?? "").trim(), r = String(references ?? "").split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 5).join("\n");
  if (!/^[0-9]{9}$/.test(String(siren ?? ""))) return { ok: false, erreur: "Entreprise inconnue." };
  if (p.length > 600) return { ok: false, erreur: "La présentation dépasse 600 caractères." };
  if (r.length > 800) return { ok: false, erreur: "Les références dépassent 800 caractères." };
  if (p.length + r.length < 20) return { ok: false, erreur: "Rédigez au moins une phrase de présentation ou une référence." };
  return { ok: true, params: { p_siren: String(siren), p_presentation: p || null, p_references: r || null } };
}

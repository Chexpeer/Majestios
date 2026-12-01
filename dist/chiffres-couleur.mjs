// Met les chiffres en évidence (couleur dorée) dans les listes de chantiers et d'entreprises : traitement du texte affiché, aucune donnée modifiée.
const CHIFFRE = /\d+(?:[   ]\d{3})*(?:[.,]\d+)?/g;
export function decouper(texte) {
  const parts = []; let dernier = 0;
  for (const m of String(texte).matchAll(CHIFFRE)) {
    if (m.index > dernier) parts.push({ texte: texte.slice(dernier, m.index), chiffre: false });
    parts.push({ texte: m[0], chiffre: true }); dernier = m.index + m[0].length;
  }
  if (dernier < texte.length) parts.push({ texte: texte.slice(dernier), chiffre: false });
  return parts;
}
export function surligner(racine) {
  const walker = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && !n.parentElement.closest("script,style,textarea,input,select,.chiffre") && /\d/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const noeuds = []; while (walker.nextNode()) noeuds.push(walker.currentNode);
  for (const n of noeuds) {
    const frag = document.createDocumentFragment();
    for (const p of decouper(n.nodeValue)) { if (p.chiffre) { const s = document.createElement("span"); s.className = "chiffre"; s.textContent = p.texte; frag.append(s); } else frag.append(p.texte); }
    n.replaceWith(frag);
  }
}

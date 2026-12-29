// Polje popravke prima i naziv dijela i kataloški broj.
export function kataloski(unos) {
  const tekst=String(unos || '').trim();
  const oznacen=/^OEM[\s:]+/i.test(tekst);
  const vrijednost=tekst.replace(/^OEM[\s:]+/i,'');
  if (!/^[a-z0-9.\s/_–—-]+$/i.test(vrijednost)) return '';
  const broj=vrijednost.toUpperCase().replace(/[^A-Z0-9]/g,'');
  if (broj.length<4 || broj.length>64) return '';
  if (oznacen) return broj;
  if (!/\d.*\d.*\d/.test(broj) || vrijednost.split(/\s+/).some(x=>/^[a-z]{4,}$/i.test(x))) return '';
  return broj;
}

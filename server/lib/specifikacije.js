import { podaciTocka } from '../../tockovi.mjs';
// Stari izvoz stavlja podatke u opis. Izvorni opis ostaje sačuvan u bazi.
const oznake = {
  'drugi kat. broj': 'drugi_oem',
  'kod boje': 'kod_boje', 'mjenjač': 'mjenjac', 'mjenjac': 'mjenjac',
  'kod mjenjača': 'kod_mjenjaca', 'broj brzina': 'broj_brzina',
  karoserija: 'karoserija', pogon: 'pogon', 'šifra u otpadu': 'interna_sifra',
};
const zaglavlje = new RegExp('(?:^|\\s)(' + Object.keys(oznake).map(k => k.replaceAll(".", "[.]")).join('|') + '):[ \\t]*', 'giu');

export function izOpisa(opis = '') {
  const tekst = String(opis || '');
  const podaci = {};
  const polja = [...tekst.matchAll(zaglavlje)];
  let ostatak = '', kraj = 0;
  for (const [i, m] of polja.entries()) {
    const kljuc = oznake[m[1].toLowerCase()];
    const od = m.index + m[0].length;
    const dio = tekst.slice(od, polja[i+1]?.index).split(/[\r\n]/)[0];
    const v = dio.trim();
    if (!v || v.length > 80) continue;
    if (kljuc === 'mjenjac') {
      const [, tip, brzine, kod] = v.match(/^(.+?)(?:\s+(\d{1,2})\s*brz(?:ina|ine)?\.?)?(?:\s*\(([^()]+)\))?$/i);
      podaci.mjenjac = tip.trim();
      if (brzine) podaci.broj_brzina = brzine;
      if (kod) podaci.kod_mjenjaca = kod.trim();
    } else podaci[kljuc] = v;
    ostatak += tekst.slice(kraj, m.index);
    kraj = od + dio.length;
  }
  return { podaci, opis: (ostatak + tekst.slice(kraj)).trim() };
}

export const atributi = ['marka_izvora','model_izvora','tip_izvora','kw','ccm','euro_norma','kod_motora','strana_dijela','vozilo',...new Set(Object.values(oznake))];
export function specifikacije(red, izvor = '') {
  const { podaci } = izOpisa(red.opis);
  for (const k of atributi) {
    if (red[k] != null && String(red[k]).trim()) podaci[k] = String(red[k]).trim();
  }
  if (podaci.euro_norma) {
    const norma = podaci.euro_norma.match(/^(?:euro[\s-]*)?([2-7])$/i);
    if (norma) podaci.euro_norma = 'Euro ' + norma[1];
    else delete podaci.euro_norma;
  }
  if (!podaci.interna_sifra && red.sifra && izvor !== 'program') podaci.interna_sifra = red.sifra;
  return { ...podaci, ...podaciTocka(red) };
}

// Obrada starih oglasa u malim grupama, bez prepisivanja novijeg uvoza.
export async function dopuniSpecifikacije(q) {
  let zadnji = 0;
  for (;;) {
    const { rows } = await q(`SELECT d.id, d.opis, d.vanjska_sifra, o.izvor_url IS NOT NULL AS program
      FROM dijelovi d JOIN otpadi o ON d.otpad_id = o.id
      WHERE d.spec IS NULL AND d.id > $1 ORDER BY d.id LIMIT 500`, [zadnji]);
    if (!rows.length) break;
    const grupa = rows.map(d => ({ id: d.id, spec: specifikacije({ opis: d.opis, sifra: d.vanjska_sifra }, d.program ? 'program' : 'csv') }));
    await q(`UPDATE dijelovi d SET spec = x.spec FROM jsonb_to_recordset($1::jsonb) AS x(id int, spec jsonb)
      WHERE d.id = x.id AND d.spec IS NULL`, [JSON.stringify(grupa)]);
    zadnji = rows.at(-1).id;
  }
}

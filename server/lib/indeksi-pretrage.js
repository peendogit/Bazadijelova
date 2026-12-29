// Isti izrazi u GIN indeksima i WHERE uslovima. Katalog vozila ostaje živ
// pa preimenovanje marke ili generacije ne traži izmjenu oglasa.
export const bezKvacica = sql => `replace(translate(lower(${sql}), 'čćšž', 'ccsz'), 'đ', 'dj')`;
export const opisDijela = bezKvacica(`d.naziv || ' ' || coalesce(d.oem,'') || ' ' ||
  coalesce(CASE WHEN NOT d.rucno_vozilo THEN d.model_izvora END,'') || ' ' || coalesce(d.motor,'')`);
export const izvorModela = bezKvacica(`CASE WHEN NOT d.rucno_vozilo THEN
  coalesce(d.model_izvora,'') || ' ' || coalesce(d.spec->>'model_izvora','') || ' ' || coalesce(d.spec->>'vozilo','')
  ELSE '' END`);

export async function pripremiIndekse(q) {
  await q(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ponuda_generacija
    ON dijelovi (generacija_id, otpad_id) INCLUDE (id, kreiran)
    WHERE status='aktivan' AND kolicina>0`);
  await q(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ponuda_otpad
    ON dijelovi (otpad_id) WHERE status='aktivan' AND kolicina>0`);
  await q('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  for (const [ime, izraz] of [['model', izvorModela], ['opis', opisDijela], ['oem', 'd.oem_norm']]) {
    await q(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ponuda_${ime}_trgm
      ON dijelovi USING gin ((${izraz.replaceAll('d.', '')}) gin_trgm_ops)
      WHERE status='aktivan' AND kolicina>0`);
  }
}

// Jedna riječ ne prelazi razmak između kolona. Katalog se pretražuje
// jednom po upitu, a sa oglasima se porede samo odgovarajući ID-ovi.
export function katalogUslov(param, detaljno = false) {
  const polja = detaljno
    ? "concat_ws(' ', mo.naziv, g.naziv, g.kod, CASE WHEN g.od_god IS NOT NULL THEN concat('(',g.od_god,'–',g.do_god,')') END)"
    : "concat_ws(' ', mo.naziv, g.naziv)";
  return `d.marka_id = ANY(ARRAY(SELECT id FROM marke WHERE ${bezKvacica('naziv')} LIKE ANY(${param})))
    OR d.generacija_id = ANY(ARRAY(SELECT g.id FROM generacije g JOIN modeli mo ON mo.id=g.model_id
      WHERE ${bezKvacica(polja)} LIKE ANY(${param})))`;
}

import { upitModela } from '../../model.mjs';
export function filterModela(vrijednost,uslovi,p) {
    const upit = upitModela(vrijednost);
    const [prva, ...ostalo] = upit.split(' ');
    const marka = "coalesce(m.naziv, d.spec->>'marka_izvora')";
    const model = "concat_ws(' ', mo.naziv, g.naziv, CASE WHEN g.od_god IS NOT NULL THEN concat('(',g.od_god,'–',g.do_god,')') END, g.kod, CASE WHEN NOT d.rucno_vozilo THEN concat_ws(' ', d.model_izvora, d.spec->>'model_izvora', d.spec->>'vozilo') END)";
    // Svaka višerječna pretraga mora sadržati i najdužu riječ.
    const token = [prva, ...ostalo].sort((a,b) => b.length - a.length)[0];
    if (token && (!ostalo.length || token.length >= 3)) {
      const param = '$' + p.push(['%' + token.replace(/[\\%_]/g, '\\$&') + '%']) + '::text[]';
      uslovi.push(`(${katalogUslov(param, true)} OR ${izvorModela} LIKE ANY(${param})
        OR (d.marka_id IS NULL AND ${bezKvacica("d.spec->>'marka_izvora'")} LIKE ANY(${param})))`);
    }
    if (ostalo.length) {
      // Marka i model mogu biti razdvojeni klasom, npr. Mercedes-Benz E W212.
      const cijeli = p.push(upit);
      const pocetak = p.push(prva);
      const nastavak = p.push(ostalo.join(' '));
      uslovi.push(`(strpos(${bezKvacica(`concat_ws(' ', ${marka}, ${model})`)}, $${cijeli}) > 0 OR
        (strpos(${bezKvacica(marka)}, $${pocetak}) > 0 AND strpos(${bezKvacica(model)}, $${nastavak}) > 0))`);
    }
}

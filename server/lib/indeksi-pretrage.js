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
    ON dijelovi (generacija_id, otpad_id) INCLUDE (id, kreiran, izdvojen_do)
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
